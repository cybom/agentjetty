import { builtin, UserError, check } from "../core/types.ts";
import { record, str, integer } from "../core/format.ts";
import type { ModelInfo, Generate, Usage } from "../core/types.ts";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

export interface ModelAdapter {
  models: ModelInfo[];
  generate: Generate;
}
function baseUrl(value: string, allowRemote: boolean) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new UserError("Invalid model base URL.");
  }
  check(
    !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      ["http:", "https:"].includes(url.protocol),
    "Provide a base URL without credentials, query or fragment.",
  );
  const remote = !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  check(
    !remote || (allowRemote && url.protocol === "https:"),
    "Remote models require HTTPS and JETTY_ALLOW_REMOTE=1.",
  );
  url.pathname = url.pathname.replace(/\/+$/, "") + "/chat/completions";
  return { url, remote };
}

export function counters(raw: unknown): Usage {
  const data = (typeof raw === "object" && raw ? raw : {}) as Record<string, unknown>;
  const n = (val: unknown) => (Number.isSafeInteger(val) && Number(val) >= 0 ? Number(val) : null);
  const input = n(data.prompt_tokens),
    output = n(data.completion_tokens);
  const cached = n(
    (data.prompt_tokens_details as { cached_tokens?: number } | undefined)?.cached_tokens,
  );
  return { input, output, cached: input != null && cached != null && cached <= input ? cached : null };
}
async function readReply(response: Response) {
  if (!response.body) throw new UserError("The provider returned an empty response.");
  const decoder = new TextDecoder();
  const reader = response.body.getReader();
  let bytes = 0,
    data = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      check(bytes < 2_000_000, "The model response is too large.");
      data += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  try {
    return record(JSON.parse(data + decoder.decode()));
  } catch {
    throw new UserError("Expected a Chat Completions JSON response.");
  }
}

/** All endpoint URLs and credentials belong to the server operator, never an imported app. */
export function providers(
  env: NodeJS.ProcessEnv = process.env,
  send: typeof fetch = fetch,
): ModelAdapter {
  const models = [builtin];
  const endpoints = new Map<string, { url: URL; model: string; key: string; format: boolean }>();
  for (const suffix of ["", "_B", "_C"]) {
    const get = (k: string) => env["JETTY_" + k + suffix];
    if (!get("MODEL")) continue;
    const model = str(get("MODEL"), "Model name", 150);
    const { url, remote } = baseUrl(
      get("BASE_URL") ?? "http://127.0.0.1:11434/v1",
      env.JETTY_ALLOW_REMOTE === "1",
    );
    // Bind a release to the endpoint/model tuple. A changed configuration cannot silently replace its model.
    const id =
      "m-" +
      createHash("sha256")
        .update(JSON.stringify([url.href, model, suffix, get("MODERN") === "1"]))
        .digest("hex")
        .slice(0, 18);
    models.push({ id, name: model + (suffix ? " · " + suffix.slice(1) : ""), remote });
    endpoints.set(id, { url, model, key: get("API_KEY") ?? "", format: get("MODERN") === "1" });
  }
  const timeout = integer(Number(env.JETTY_TIMEOUT_SECONDS ?? 100), "Model timeout", 2, 600);
  const generate: Generate = async (engine, messages, maxTokens, signal) => {
    const target = endpoints.get(engine);
    check(target, "The selected model is not configured on this server.");
    signal?.throwIfAborted();
    const time = AbortSignal.timeout(timeout * 1000);
    const combined = signal ? AbortSignal.any([signal, time]) : time;
    try {
      const response = await send(target.url, {
        method: "POST",
        redirect: "error",
        signal: combined,
        headers: {
          "Content-Type": "application/json",
          ...(target.key ? { Authorization: "Bearer " + target.key } : {}),
        },
        body: JSON.stringify({
          model: target.model,
          messages,
          stream: false,
          ...(target.format
            ? { max_completion_tokens: maxTokens }
            : { max_tokens: maxTokens, temperature: 0 }),
        }),
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        throw new UserError(
          "Model returned HTTP " +
            response.status +
            ". Check the endpoint, model name, quota and request format.",
        );
      }
      const data = await readReply(response);
      check(Array.isArray(data.choices) && data.choices.length, "No response choices received.");
      const first = record(data.choices[0]);
      check(first.finish_reason !== "length", "Model output was truncated. Increase the output limit.");
      const text = str(record(first.message).content, "Model reply", 16000);
      return { text, usage: counters(data.usage) };
    } catch (error) {
      if (signal?.aborted) throw new UserError("Experiment paused.");
      if (time.aborted)
        throw new UserError("Model request timed out. Check the server or raise JETTY_TIMEOUT_SECONDS.");
      if (error instanceof UserError) throw error;
      throw new UserError("Unable to contact the model. Check that the server and model are running.");
    }
  };
  return { models, generate };
}

/** One active provider request per server protects small local runtimes. */
export function serial(generate: Generate): Generate {
  let busy = false,
    waiting = 0;
  return async (engine, messages, tokens, signal) => {
    check(waiting < 24, "Model queue is full.");
    waiting++;
    try {
      while (busy) {
        await delay(20, undefined, { signal });
        signal?.throwIfAborted();
      }
    } finally {
      waiting--;
    }
    busy = true;
    try {
      return await generate(engine, messages, tokens, signal);
    } finally {
      busy = false;
    }
  };
}
