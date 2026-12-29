#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readFile, stat } from "node:fs/promises";
import { once } from "node:events";
import { blueprint, parseJSON, integer, newProject, serializeApp, options } from "../src/core/format.ts";
import { report, reportMd } from "../src/core/report.ts";
import { execute, startTrial, callBudget } from "../src/core/trial.ts";
import { check, UserError } from "../src/core/types.ts";
import { handbook, support, extraction } from "../src/core/samples.ts";
import { seed, Studio } from "../src/core/studio.ts";
import { providers, serial } from "../src/server/providers.ts";
import { makeServer } from "../src/server/http.ts";
import { storage } from "../src/server/home.ts";
import { SqliteRepository } from "../src/server/sqlite.ts";

const help = `AgentJetty · AI app studio
  node bin/agentjetty.ts serve [--port 4389] [--zh]
  node bin/agentjetty.ts example [route|answer|extract] [--zh]
  node bin/agentjetty.ts check app.json [--optimize] [--coach] [--json]
  node bin/agentjetty.ts models
  node bin/agentjetty.ts token

Start without installing any packages on Node 24.12+. Models use server environment
variables. The default engine runs locally. Use --engine local, --engine A, B or C
or a configured model ID. A challenger requires --optimize. Check returns 0 for
a passing gate, 1 for a failing gate and 2 for an error. Token prints a secret.`;
async function main() {
  const {
    values: a,
    positionals: [command = "serve", file],
  } = parseArgs({
    allowPositionals: true,
    options: {
      port: { type: "string" },
      help: { type: "boolean", short: "h" },
      zh: { type: "boolean" },
      json: { type: "boolean" },
      optimize: { type: "boolean" },
      coach: { type: "boolean" },
      challenger: { type: "string" },
      engine: { type: "string" },
    },
  });
  if (a.help) {
    console.log(help);
    return;
  }
  const env = process.env;
  if (command === "token") {
    console.log(storage().token);
    return;
  }
  const { models, generate } = providers();
  const maxCalls = integer(Number(env.JETTY_MAX_CALLS ?? 500), "Call cap", 1, 2000);
  const id = (label: string) => {
    const name = ["A", "B", "C"].includes(label)
      ? models[["", "A", "B", "C"].indexOf(label)]?.id
      : label;
    check(name && models.some((m) => m.id === name), "Unknown model. Check the models command.");
    return name;
  };
  if (command === "models") {
    console.log(JSON.stringify(models, null, 2));
    return;
  }
  if (command === "example") {
    check(!file || ["route", "answer", "extract"].includes(file), "Choose route, answer or extract.");
    const b =
      file === "answer"
        ? handbook(a.zh)
        : file === "extract"
          ? extraction(id(a.engine ?? "A"), a.zh)
          : support(a.zh);
    if (a.engine) b.pipeline.engine = id(a.engine);
    console.log(JSON.stringify(serializeApp(b), null, 2));
    return;
  }
  if (command === "check") {
    check(file, "Specify a blueprint JSON file.");
    const info = await stat(file);
    check(info.isFile() && info.size <= 4e6, "Choose a regular file up to 4 MB.");
    const b = blueprint(parseJSON(await readFile(file, "utf8")));
    if (a.engine) b.pipeline.engine = id(a.engine);
    const engines = models.map((m) => m.id);
    const project = newProject(blueprint(b, engines));
    const opts = options(
      {
        optimize: a.optimize ?? false,
        coach: a.coach ?? false,
        challenger: a.challenger ? id(a.challenger) : "",
      },
      engines,
    );
    const run = startTrial(project, null, opts);
    check(callBudget(run) <= maxCalls, "Experiment exceeds JETTY_MAX_CALLS.");
    await execute(run, generate, () => {});
    check(run.status === "complete" && run.gate, run.error ?? "Experiment failed.");
    console.log(a.json ? JSON.stringify(report(run), null, 2) : reportMd(run, a.zh));
    if (run.gate.blockers.length) process.exitCode = 1;
    return;
  }
  check(command === "serve", "Unknown command. Run --help.");
  const port = integer(Number(a.port ?? env.JETTY_PORT ?? 4389), "Port", 1024, 65535);
  const address = env.JETTY_CONTAINER === "1" ? "0.0.0.0" : "127.0.0.1";
  const { db, token } = storage();
  const repo = new SqliteRepository(db);
  const studio = new Studio(repo, serial(generate), models, "local", { maxCalls });
  await seed(studio, a.zh);
  const server = makeServer(studio, token);
  server.listen(port, address);
  await once(server, "listening");
  console.log("AgentJetty   http://127.0.0.1:" + port + "/");
  console.log("Model engines · " + models.map((m) => m.name + (m.remote ? " (remote)" : "")).join(", "));
  if (address === "0.0.0.0")
    console.log("Container mode. Publish this port to the loopback interface only.");
  console.log("Stop with Ctrl+C. Interrupted experiments can be resumed in the studio.");
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    const stopped = once(server, "close");
    server.close();
    server.closeIdleConnections();
    await studio.stop();
    await stopped;
    repo.close();
  };
  process.once("SIGINT", () => void stop());
  process.once("SIGTERM", () => void stop());
}
main().catch((error) => {
  const code = (error as NodeJS.ErrnoException).code;
  console.error(
    "agentjetty · " +
      (error instanceof UserError
        ? error.message
        : code === "EADDRINUSE"
          ? "This port is busy. Choose another with --port."
          : code === "ENOENT"
            ? "File not found."
            : (code ?? "Unexpected failure.")),
  );
  process.exitCode = 2;
});
