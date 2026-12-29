import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { makeServer } from "../src/server/http.ts";
import { providers, counters, serial } from "../src/server/providers.ts";
import { lab } from "./helpers.mjs";

test("the default installation has no provider and does not read a generic API key", () => {
  const api = providers({ OPENAI_API_KEY: "not-an-operator-setting" });
  assert.equal(api.models.length, 1);
  assert.equal(api.models[0].id, "local");
});
test("explicit remote opt-in, HTTPS, and a server-owned endpoint are required", () => {
  const env = { JETTY_MODEL: "test", JETTY_BASE_URL: "https://example.invalid/v1" };
  assert.throws(() => providers(env), /Remote models/);
  const remote = { ...env, JETTY_ALLOW_REMOTE: "1" };
  assert.equal(providers(remote).models[1].remote, true);
  for (const bad of [
    "http://example.invalid",
    "https://user@example.invalid",
    "http://localhost:1234?a=b",
    "file:///local",
  ])
    assert.throws(() => providers({ ...remote, JETTY_BASE_URL: bad }));
  assert.notEqual(
    providers(remote).models[1].id,
    providers({ ...remote, JETTY_MODEL: "test-2" }).models[1].id,
  );
});
test("adapter sends Chat Completions parameters and preserves unknown cache counts", async () => {
  const messages = [{ role: "user", content: "hello" }];
  const raw = {
    choices: [{ finish_reason: "stop", message: { content: "yes" } }],
    usage: { prompt_tokens: 12, completion_tokens: 1 },
  };
  const api = providers({ JETTY_MODEL: "unit", JETTY_API_KEY: "test-only" }, async (url, opts) => {
    assert.equal(url.href, "http://127.0.0.1:11434/v1/chat/completions");
    assert.equal(opts.redirect, "error");
    assert.equal(opts.headers.Authorization, "Bearer test-only");
    const body = JSON.parse(opts.body);
    assert.equal(body.max_tokens, 100);
    assert.deepEqual(body.messages, messages);
    return Response.json(raw);
  });
  assert.deepEqual(await api.generate(api.models[1].id, messages, 100), {
    text: "yes",
    usage: { input: 12, output: 1, cached: null },
  });
  assert.equal(counters({ prompt_tokens: 15, prompt_tokens_details: { cached_tokens: 0 } }).cached, 0);
  assert.equal(
    counters({ prompt_tokens: 15, prompt_tokens_details: { cached_tokens: 20 } }).cached,
    null,
  );
});
test("rate limit bodies, transport details and truncated data stay out of error messages", async () => {
  const replies = [
    () => new Response("secret-prompt", { status: 429 }),
    () => {
      throw new Error("secret-prompt");
    },
    () =>
      Response.json({ choices: [{ finish_reason: "length", message: { content: "secret-prompt" } }] }),
    () => new Response("not JSON · secret-prompt"),
  ];
  for (const send of replies) {
    const api = providers({ JETTY_MODEL: "unit" }, send);
    await assert.rejects(
      api.generate(api.models[1].id, [], 100),
      (e) => !e.message.includes("secret-prompt"),
    );
  }
});
test("a stalled provider is aborted on the configured timeout", async () => {
  const api = providers(
    { JETTY_MODEL: "test", JETTY_TIMEOUT_SECONDS: "2" },
    async (url, opts) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(new Response("late")), 5000);
        opts.signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            reject(opts.signal.reason);
          },
          { once: true },
        );
      }),
  );
  await assert.rejects(api.generate(api.models[1].id, [], 100), /timed out/);
});
test("concurrent requests use at most one provider slot", async () => {
  let count = 0,
    max = 0;
  const send = serial(async () => {
    max = Math.max(max, ++count);
    await new Promise((r) => setTimeout(r, 15));
    count--;
  });
  await Promise.all([send(), send(), send()]);
  assert.equal(max, 1);
});
async function listen(t) {
  const { studio, project, run } = await lab();
  const token = randomUUID();
  const server = makeServer(studio, token);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await studio.stop();
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  });
  const origin = "http://127.0.0.1:" + server.address().port;
  const get = (path, headers = {}) => fetch(origin + path, { headers });
  const auth = { Authorization: "Bearer " + token };
  const post = (path, body, headers = auth) =>
    fetch(origin + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  const path = "/v1/apps/" + project.id + "/predict";
  const publish = () => studio.act({ type: "publish", id: project.id, runId: run.id });
  return { get, post, auth, path, publish, studio, project };
}
test("API and browser controls check their own access requirements", async (t) => {
  const { get, post, path, auth } = await listen(t);
  assert.equal((await get("/health")).status, 200);
  assert.equal((await get("/api/session")).status, 403);
  assert.equal((await get("/api/session", { "X-AgentJetty": "studio" })).status, 200);
  assert.equal(
    (await get("/api/session", { "X-AgentJetty": "studio", origin: "https://example.invalid" })).status,
    403,
  );
  assert.equal((await post(path, { input: "hi" }, {})).status, 401);
  assert.equal((await post(path, { input: "hi" }, auth)).status, 404);
  assert.equal((await get("/v1/models")).status, 401);
  assert.equal((await get("/.env")).status, 404);
  assert.equal((await get("/index.html")).status, 404);
  assert.match(await (await get("/")).text(), /data-jetty="local"/);
  assert.equal((await get("/")).headers.get("x-frame-options"), "DENY");
});
test("only a released version can serve input and training data stays off the wire", async (t) => {
  const { get, post, publish, auth, path, project, studio } = await listen(t);
  await publish();
  const app = (await (await get("/v1/apps", auth)).json()).apps[0];
  assert.equal(app.id, project.id);
  const output = await (await post(path, { input: "Reset my password please." })).json();
  assert.equal(output.answer, "Account");
  assert.equal(output.version, 1);
  assert.ok(!("examples" in output) && !("instruction" in output));
  assert.equal(studio.session(project.id).current.traces[0].id, output.trace);
  assert.equal((await post(path, { input: "" })).status, 400);
});
test("model discovery, buffered SSE and single-message chat agree with the public API", async (t) => {
  const { get, post, publish, auth } = await listen(t);
  await publish();
  const { data } = await (await get("/v1/models", auth)).json();
  const path = "/v1/chat/completions";
  const body = { model: data[0].id, messages: [{ role: "user", content: "Track the package." }] };
  const plain = await (await post(path, body)).json();
  assert.equal(plain.choices[0].message.content, "Delivery");
  const sse = await post(path, { ...body, stream: true });
  assert.match(sse.headers.get("content-type"), /event-stream/);
  const chunks = (await sse.text())
    .trim()
    .split("\n\n")
    .map((c) => c.slice(6));
  assert.equal(chunks.pop(), "[DONE]");
  assert.equal(JSON.parse(chunks[0]).choices[0].delta.content, "Delivery");
  assert.equal(JSON.parse(chunks[1]).choices[0].finish_reason, "stop");
  for (const patch of [
    { messages: [] },
    { messages: [...body.messages, ...body.messages] },
    { tools: [] },
    { model: "other" },
    { n: 4 },
  ])
    assert.equal((await post(path, { ...body, ...patch })).status, 400);
});
test("CLI provides three distinct exit codes and a machine-readable scorecard", () => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("JETTY_")));
  const cmd = (...args) =>
    spawnSync(process.execPath, ["bin/agentjetty.ts", "check", ...args], { env, encoding: "utf8" });
  const pass = cmd("examples/support.json", "--optimize", "--json");
  assert.equal(pass.status, 0);
  assert.equal(JSON.parse(pass.stdout).gate.pass, true);
  assert.equal(cmd("examples/support.zh-CN.json", "--optimize").status, 1);
  assert.equal(cmd("missing.json").status, 2);
  const tpl = JSON.parse(
    execFileSync(process.execPath, ["bin/agentjetty.ts", "example", "answer"], {
      env,
      encoding: "utf8",
    }),
  );
  assert.equal(tpl.pipeline.task, "answer");
});
