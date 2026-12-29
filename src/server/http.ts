import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { check, UserError } from "../core/types.ts";
import type { Action } from "../core/types.ts";
import { record, parseJSON, identifier } from "../core/format.ts";
import type { Studio } from "../core/studio.ts";

const maxBody = 4_000_000;
const site = new URL("../../docs/", import.meta.url);
const types: Record<string, string> = {
  "/": "text/html; charset=utf-8",
  "/app.js": "text/javascript; charset=utf-8",
  "/app.css": "text/css; charset=utf-8",
  "/assets.txt": "text/plain; charset=utf-8",
};

async function payload(req: IncomingMessage) {
  check(
    req.headers["content-type"]?.split(";")[0].trim().toLowerCase() === "application/json",
    "Send application/json.",
  );
  let bytes = 0;
  const chunks: Buffer[] = [];
  for await (const piece of req) {
    const b = piece as Buffer;
    bytes += b.length;
    check(bytes <= maxBody, "Request exceeds 4 MB.");
    chunks.push(b);
  }
  return record(parseJSON(Buffer.concat(chunks).toString("utf8"), "request body"));
}
const auth = (req: IncomingMessage, token: string) => {
  const actual = Buffer.from(req.headers.authorization ?? ""),
    expected = Buffer.from("Bearer " + token);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};
function json(res: ServerResponse, status: number, body: unknown) {
  if (res.writableEnded || res.destroyed) return;
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}
function secure(res: ServerResponse) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  );
}
export function makeServer(studio: Studio, token: string) {
  check(token.length >= 24, "Use an API token with at least 24 characters.");
  return createServer({ maxHeaderSize: 16384, requestTimeout: 30000 }, async (req, res) => {
    secure(res);
    const host = req.headers.host;
    const port = req.socket.localPort;
    if (
      !host ||
      ![`127.0.0.1:${port}`, `localhost:${port}`].includes(host) ||
      (req.headers.origin != null && req.headers.origin !== "http://" + host) ||
      (req.headers["sec-fetch-site"] &&
        !["same-origin", "none"].includes(String(req.headers["sec-fetch-site"])))
    ) {
      json(res, 403, { error: "Local same-origin access only." });
      return;
    }
    try {
      const { pathname: path } = new URL(req.url ?? "/", "http://" + host);
      const get = req.method === "GET",
        post = req.method === "POST";
      if (get && path === "/health") {
        json(res, 200, { ok: true });
        return;
      }
      if (get && Object.hasOwn(types, path)) {
        const name = path === "/" ? "index.html" : path.slice(1);
        const content = await readFile(fileURLToPath(new URL(name, site)));
        res.setHeader("Content-Type", types[path]);
        if (path === "/") {
          // Only this trusted server marker enables API requests. The static build is a sandbox.
          res.end(
            content
              .toString("utf8")
              .replace('data-jetty="sandbox"', 'data-jetty="local"')
              .replace("connect-src 'none'", "connect-src 'self'"),
          );
        } else res.end(content);
        return;
      }
      if (path.startsWith("/api/")) {
        if (req.headers["x-agentjetty"] !== "studio") {
          json(res, 403, { error: "Missing studio header." });
          return;
        }
        if (get && path === "/api/session") {
          json(res, 200, await studio.init());
          return;
        }
        if (post && path === "/api/action") {
          const a = await payload(req);
          json(res, 200, await studio.act(a as unknown as Action));
          return;
        }
      }
      if (path.startsWith("/v1/")) {
        if (!auth(req, token)) {
          json(res, 401, { error: "Supply a valid local bearer token." });
          return;
        }
        if (get && path === "/v1/apps") {
          json(res, 200, { apps: studio.repo.projects().filter((p) => p.live) });
          return;
        }
        if (get && path === "/v1/models") {
          const data = studio.repo
            .projects()
            .filter((p) => p.live)
            .map((p) => ({
              id: "jetty/" + p.id,
              object: "model",
              owned_by: "agentjetty",
              created: Math.floor((studio.repo.release(p.live!)?.created ?? 0) / 1000),
            }));
          json(res, 200, { object: "list", data });
          return;
        }
        if (post && path === "/v1/chat/completions") {
          const data = await payload(req);
          check(
            typeof data.model === "string" && data.model.startsWith("jetty/"),
            "Choose a published jetty/{app} model.",
          );
          check(
            Array.isArray(data.messages) && data.messages.length === 1,
            "Supply a single user message. This endpoint evaluates stateless tasks.",
          );
          const message = record(data.messages[0]);
          const includeUsage =
            data.stream_options != null && record(data.stream_options).include_usage === true;
          check(
            message.role === "user" && typeof message.content === "string",
            "Expected one user text message.",
          );
          check(
            (data.stream == null || typeof data.stream === "boolean") &&
              (data.n == null || data.n === 1) &&
              data.tools == null &&
              data.functions == null &&
              data.response_format == null,
            "Only n=1 without extra tools or output schemas is supported.",
          );
          const app = studio.repo.project(identifier(data.model.slice("jetty/".length)));
          if (!app?.live) {
            json(res, 404, { error: "No published app at this address." });
            return;
          }
          const abort = new AbortController();
          res.on("close", () => {
            if (!res.writableEnded) abort.abort();
          });
          const { trace } = await studio.predict(app.id, message.content, true, abort.signal);
          const meta = {
            id: "chatcmpl-" + trace.id,
            created: Math.floor(trace.created / 1000),
            model: data.model,
          };
          const output = { role: "assistant", content: trace.prediction.answer };
          const u = trace.prediction.usage;
          const usage =
            u.input != null && u.output != null
              ? {
                  prompt_tokens: u.input,
                  completion_tokens: u.output,
                  total_tokens: u.input + u.output,
                  ...(u.cached != null ? { prompt_tokens_details: { cached_tokens: u.cached } } : {}),
                }
              : undefined;
          res.setHeader("X-AgentJetty-Release", trace.releaseId!);
          if (data.stream === true) {
            // The model adapter receives a complete result. Buffer it before returning one SSE content delta.
            res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
            for (const item of [
              { delta: output, finish_reason: null },
              { delta: {}, finish_reason: "stop" },
            ])
              res.write(
                "data: " +
                  JSON.stringify({
                    ...meta,
                    object: "chat.completion.chunk",
                    choices: [{ index: 0, ...item }],
                  }) +
                  "\n\n",
              );
            if (usage && includeUsage)
              res.write(
                "data: " +
                  JSON.stringify({ ...meta, object: "chat.completion.chunk", choices: [], usage }) +
                  "\n\n",
              );
            res.end("data: [DONE]\n\n");
          } else
            json(res, 200, {
              ...meta,
              object: "chat.completion",
              choices: [{ index: 0, message: output, finish_reason: "stop" }],
              usage,
            });
          return;
        }
        const match = /^\/v1\/apps\/([a-zA-Z0-9_-]+)\/predict$/.exec(path);
        if (post && match) {
          const id = identifier(match[1]);
          const app = studio.repo.project(id);
          if (!app?.live) {
            json(res, 404, { error: "No published app at this address." });
            return;
          }
          const body = await payload(req);
          const controller = new AbortController();
          res.on("close", () => {
            if (!res.writableEnded) controller.abort();
          });
          const { trace, sequence } = await studio.predict(
            id,
            body.input as string,
            true,
            controller.signal,
          );
          const { answer, ms, usage, evidence } = trace.prediction;
          // Keep training examples and internal ranking out of the public prediction contract.
          json(res, 200, {
            trace: trace.id,
            version: sequence,
            release: trace.releaseId,
            answer,
            ms,
            usage,
            citations: evidence
              .filter((e) => answer.includes("[" + e.id + "]"))
              .map(({ id, title, text }) => ({ id, title, text })),
          });
          return;
        }
      }
      json(res, 404, { error: "Route not found." });
    } catch (error) {
      if (error instanceof UserError) json(res, 400, { error: error.message });
      else
        json(res, 500, {
          error: "The local service could not complete this action. Check the app build and storage.",
        });
    }
  });
}
