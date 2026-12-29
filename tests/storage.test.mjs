import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Studio, seed, offlineOnly, MemoryRepository } from "../src/core/studio.ts";
import { SqliteRepository } from "../src/server/sqlite.ts";
import { serializeApp } from "../src/core/format.ts";
import { builtin } from "../src/core/types.ts";
import { startTrial, execute, progress } from "../src/core/trial.ts";
import { optimized, lab, plain, response, fake } from "./helpers.mjs";
import { extraction } from "../src/core/samples.ts";

for (const [name, factory] of [
  ["memory", () => new MemoryRepository()],
  ["sqlite", () => new SqliteRepository(":memory:")],
]) {
  test(name + " · publish → edit draft → publish v2 → rollback → stop", async (t) => {
    const { studio, project: p, run } = await lab({}, factory());
    t.after(() => studio.repo.close?.());
    const id = p.id;
    const v1 = (await studio.act({ type: "publish", id, runId: run.id })).current.releases[0];
    assert.equal(v1.sequence, 1);
    assert.deepEqual(Object.keys(v1.examples[0]).sort(), ["expected", "input"]);
    const b = serializeApp(p);
    b.name = "Version 2";
    b.pipeline = { ...v1.pipeline, instruction: "New instructions." };
    await studio.act({ type: "save", id, revision: p.revision, blueprint: b });
    assert.notEqual(studio.repo.release(v1.id).pipeline.instruction, b.pipeline.instruction);
    const r = (await studio.act({ type: "run", id, revision: 2, options: plain })).current.runs[0];
    await studio.idle();
    const v2 = (await studio.act({ type: "publish", id, runId: r.id })).current.releases[0];
    assert.equal(v2.sequence, 2);
    assert.equal((await studio.predict(id, "My card was declined.", true)).sequence, 2);
    await studio.act({ type: "switch", id, from: v2.id, releaseId: v1.id });
    assert.equal((await studio.predict(id, "My card was declined.", true)).sequence, 1);
    await assert.rejects(studio.act({ type: "switch", id, from: v2.id, releaseId: null }), /changed/);
    await studio.act({ type: "switch", id, from: v1.id, releaseId: null });
    await assert.rejects(studio.predict(id, "hello", true), /Publish/);
    const ws = studio.session(id).current;
    assert.equal(ws.traces.length, 2);
    assert.equal(ws.traces[0].releaseId, v1.id);
  });
  test(name + " · stale writes and cross-project operations are refused", async (t) => {
    const { studio, project: p, run } = await lab({}, factory());
    t.after(() => studio.repo.close?.());
    const stale = { type: "save", id: p.id, revision: 1, blueprint: serializeApp(p) };
    await studio.act(stale);
    await assert.rejects(studio.act(stale), /changed/);
    await assert.rejects(studio.act({ type: "publish", id: p.id, runId: run.id }), /changed/);
    const other = studio.repo.projects()[1].id;
    await assert.rejects(studio.act({ type: "publish", id: other, runId: run.id }), /not found/);
    await assert.rejects(
      studio.act({ type: "switch", id: p.id, from: null, releaseId: "missing" }),
      /not found/,
    );
  });
}
test("restart recovers the last durable checkpoint without repeating completed predictions", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "jetty-recovery-"));
  const file = join(dir, "studio.sqlite");
  let repo = new SqliteRepository(file);
  t.after(async () => {
    repo.close();
    await rm(dir, { recursive: true, force: true });
  });
  const initial = new Studio(repo, offlineOnly, [builtin], "local");
  await seed(initial);
  const { project } = (await initial.init()).current;
  const run = startTrial(project, null, optimized);
  const ctrl = new AbortController();
  await execute(
    run,
    offlineOnly,
    (r) => {
      // Simulate loss of the process just after the third durable outcome, before the paused state is saved.
      if (ctrl.signal.aborted) return;
      repo.putTrial(r);
      if (progress(r).count === 3) ctrl.abort();
    },
    ctrl.signal,
  );
  const persisted = repo.trial(run.id);
  assert.equal(persisted.status, "running");
  const first = structuredClone(persisted.variants[0].outcomes);
  repo.close();
  repo = new SqliteRepository(file);
  assert.equal(repo.trial(run.id).status, "paused");
  const next = new Studio(repo, offlineOnly, [builtin], "local");
  await next.act({ type: "resume", id: project.id, runId: run.id });
  await next.idle();
  const resumed = repo.trial(run.id);
  assert.equal(resumed.status, "complete");
  assert.deepEqual(resumed.variants[0].outcomes.slice(0, 3), first);
  assert.equal(progress(resumed).count, 84);
  assert.equal(resumed.gate.candidate.passed, 12);
});
test("call cap is checked before the model is invoked", async () => {
  let called = false;
  const s = new Studio(
    new MemoryRepository(),
    async () => {
      called = true;
      return response("{}");
    },
    [builtin, fake],
    "local",
    { maxCalls: 1 },
  );
  const p = s.create(extraction(fake.id));
  await assert.rejects(s.act({ type: "run", id: p.id, revision: 1, options: optimized }), /budget/);
  assert.equal(called, false);
});
test("one active run per app, pausing a queued app does not interrupt the first", async () => {
  const { studio, project: p } = await lab({ tickMs: 2 });
  const first = await studio.act({ type: "run", id: p.id, revision: 1, options: plain });
  await assert.rejects(studio.act({ type: "run", id: p.id, revision: 1, options: plain }), /Pause/);
  const id = first.projects[1].id;
  const second = await studio.act({ type: "run", id, revision: 1, options: plain });
  const job = second.current.runs[0];
  assert.equal(job.status, "queued");
  await studio.act({ type: "pause", id, runId: job.id });
  await studio.idle();
  assert.equal(studio.repo.trial(job.id).status, "paused");
  assert.equal(studio.repo.trial(first.current.runs[0].id).status, "complete");
});
test("provider errors can be resumed from their last successful outcome", async () => {
  let calls = 0;
  const service = new Studio(
    new MemoryRepository(),
    async () => {
      if (++calls === 3) throw new Error("temporary outage");
      return response("{}");
    },
    [builtin, fake],
    "local",
  );
  const { id } = service.create(extraction(fake.id));
  await service.act({ type: "run", id, revision: 1, options: plain });
  await service.idle();
  const run = service.session(id).current.runs[0];
  assert.equal(run.status, "failed");
  assert.equal(progress(run).count, 2);
  await service.act({ type: "resume", runId: run.id, id });
  await service.idle();
  assert.equal(service.repo.trial(run.id).status, "complete");
  assert.equal(calls, 7);
});
