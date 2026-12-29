import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { check } from "../core/types.ts";

export function storage(env: NodeJS.ProcessEnv = process.env) {
  const home = resolve(env.JETTY_HOME || join(homedir(), ".agentjetty"));
  mkdirSync(home, { recursive: true, mode: 0o700 });
  let token = env.JETTY_TOKEN;
  const file = join(home, "api-token");
  if (!token) {
    try {
      writeFileSync(file, randomBytes(32).toString("base64url") + "\n", { flag: "wx", mode: 0o600 });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
    token = readFileSync(file, "utf8").trim();
  }
  check(/^[\x21-\x7e]{24,512}$/.test(token), "Use a printable local API token with 24–512 characters.");
  return { token, home, db: join(home, "studio.sqlite") };
}
