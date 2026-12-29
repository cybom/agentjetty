import { builtin, check, UserError } from "./types.ts";
import type {
  Action,
  Blueprint,
  Client,
  Generate,
  ModelInfo,
  Project,
  Release,
  Session,
  Summary,
  Trace,
  Trial,
  Workspace,
} from "./types.ts";
import {
  blueprint,
  identifier,
  newProject,
  options,
  record,
  str,
  integer,
  bool,
  LIMITS,
} from "./format.ts";
import { support, handbook } from "./samples.ts";
import { designCases } from "./design.ts";
import { callBudget, execute, predict, publish, startTrial } from "./trial.ts";

export interface Repository {
  projects(): Summary[];
  project(id: string): Project | null;
  putProject(p: Project): void;
  trial(id: string): Trial | null;
  putTrial(t: Trial): void;
  release(id: string): Release | null;
  commit(p: Project, r: Release): void;
  trace(t: Trace): void;
  workspace(p: Project): Workspace;
}
export function summary(p: Project): Summary {
  return { name: p.name, id: p.id, live: p.live, revision: p.revision, task: p.pipeline.task };
}
export class MemoryRepository implements Repository {
  private apps = new Map<string, Project>();
  private jobs = new Map<string, Trial>();
  private versions = new Map<string, Release>();
  private log = new Map<string, Trace>();
  projects() {
    return [...this.apps.values()].map(summary);
  }
  project(id: string) {
    return structuredClone(this.apps.get(id) ?? null);
  }
  putProject(p: Project) {
    this.apps.set(p.id, structuredClone(p));
  }
  trial(id: string) {
    return structuredClone(this.jobs.get(id) ?? null);
  }
  putTrial(t: Trial) {
    this.jobs.set(t.id, structuredClone(t));
  }
  release(id: string) {
    return structuredClone(this.versions.get(id) ?? null);
  }
  commit(p: Project, r: Release) {
    this.versions.set(r.id, structuredClone(r));
    this.putProject(p);
  }
  trace(t: Trace) {
    this.log.set(t.id, structuredClone(t));
  }
  workspace(p: Project) {
    function recent<T extends { projectId: string }>(map: Map<string, T>, max: number) {
      return structuredClone(
        [...map.values()]
          .reverse()
          .filter((item) => item.projectId === p.id)
          .slice(0, max),
      );
    }
    return {
      project: p,
      runs: recent(this.jobs, 10),
      releases: recent(this.versions, 80),
      traces: recent(this.log, 40),
    };
  }
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const offlineOnly: Generate = async () => {
  throw new UserError("Connect a language model in a local installation.");
};
export class Studio implements Client {
  readonly repo: Repository;
  readonly models: ModelInfo[];
  readonly mode: Session["mode"];
  private generate: Generate;
  private pending: string[] = [];
  private running = new Map<string, AbortController>();
  private pumping = false;
  private maxCalls: number;
  private closing = false;
  private tickMs: number;

  constructor(
    repo: Repository,
    generate: Generate,
    models: ModelInfo[],
    mode: Session["mode"],
    settings: { tickMs?: number; maxCalls?: number } = {},
  ) {
    this.repo = repo;
    this.generate = generate;
    this.models = models;
    this.mode = mode;
    this.maxCalls = settings.maxCalls ?? 500;
    this.tickMs = settings.tickMs ?? 0;
  }
  private engines() {
    return this.models.map((m) => m.id);
  }
  private project(id: string) {
    const p = this.repo.project(identifier(id));
    check(p, "App not found.");
    return p;
  }
  private relatedRun(p: Project, id: string) {
    const t = this.repo.trial(identifier(id));
    check(t && t.projectId === p.id, "Experiment not found.");
    return t;
  }
  private active(p: Project): Release | null {
    if (!p.live) return null;
    const r = this.repo.release(p.live);
    check(r && r.projectId === p.id, "Live release not found.");
    return r;
  }
  async init() {
    const apps = this.repo.projects();
    check(apps.length, "No apps. Initialize the workspace first.");
    return this.session(apps[0].id);
  }
  session(id: string): Session {
    return {
      current: this.repo.workspace(this.project(id)),
      projects: this.repo.projects(),
      mode: this.mode,
      models: this.models,
    };
  }
  create(raw: Blueprint): Project {
    const app = newProject(blueprint(raw, this.engines()));
    this.repo.putProject(app);
    return app;
  }
  async predict(id: string, value: string, live: boolean, signal?: AbortSignal) {
    const p = this.project(id);
    const release = live ? this.active(p) : null;
    if (live) check(release, "Publish a release first.");
    const input = str(value, "Input", LIMITS.input);
    const trace = await predict(p, release, input, this.generate, signal);
    this.repo.trace(trace);
    return { trace, sequence: release?.sequence ?? null };
  }

  private enqueue(t: Trial) {
    check(!this.closing, "Server is shutting down.");
    check(
      callBudget(t) <= this.maxCalls,
      "Model call budget exceeded. Reduce the dataset or the number of variants.",
    );
    check(this.pending.length < 12, "The experiment queue is full.");
    check(!this.running.has(t.id) && !this.pending.includes(t.id), "This run is already in progress.");
    for (const v of t.variants)
      check(this.engines().includes(v.pipeline.engine), "A required model is unavailable.");
    t.status = "queued";
    t.error = null;
    this.repo.putTrial(t);
    this.pending.push(t.id);
    void this.pump();
  }
  private async pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.pending.length && !this.closing) {
        const id = this.pending.shift()!;
        const t = this.repo.trial(id);
        if (!t || t.status !== "queued") continue;
        const ctrl = new AbortController();
        this.running.set(id, ctrl);
        try {
          await execute(
            t,
            this.generate,
            async (run) => {
              this.repo.putTrial(run);
              // Yield between predictions so a cancel request is always actionable.
              if (run.status === "running") await wait(this.tickMs);
            },
            ctrl.signal,
          );
        } catch {
          t.status = "failed";
          t.error = "Could not save a checkpoint. Check storage availability.";
          try {
            this.repo.putTrial(t);
          } catch {
            /* the last durable checkpoint is recoverable */
          }
        } finally {
          this.running.delete(id);
        }
      }
    } finally {
      this.pumping = false;
    }
  }
  async idle() {
    while (this.pumping) await wait(8);
  }
  async stop() {
    this.closing = true;
    for (const ctrl of this.running.values()) ctrl.abort();
    for (const id of this.pending.splice(0)) {
      const t = this.repo.trial(id);
      if (t) {
        t.status = "paused";
        this.repo.putTrial(t);
      }
    }
    await this.idle();
  }

  async act(action: Action): Promise<Session> {
    const a = record(action) as unknown as Action;
    if (a.type === "create") return this.session(this.create(a.blueprint).id);
    const p = this.project(a.id);
    const fresh = (revision: number) =>
      check(
        integer(revision, "Revision", 1, 1e9) === p.revision,
        "Draft changed in another tab. Refresh before continuing.",
      );
    switch (a.type) {
      case "open":
        break;
      case "design": {
        fresh(a.revision);
        const proposals = await designCases(p, bool(a.zh, "zh"), this.generate);
        check(this.project(p.id).revision === p.revision, "Draft changed. Request new suggestions.");
        return { ...this.session(p.id), proposals };
      }
      case "save": {
        fresh(a.revision);
        const next = blueprint(a.blueprint, this.engines());
        check(next.pipeline.task === p.pipeline.task, "Create a separate app to change task type.");
        this.repo.putProject({ ...p, ...next, revision: p.revision + 1, updated: Date.now() });
        break;
      }
      case "predict":
        await this.predict(p.id, a.input, bool(a.live, "live"));
        break;
      case "run": {
        fresh(a.revision);
        const previous = this.repo.workspace(p).runs;
        check(
          !previous.some((r) => r.status === "queued" || r.status === "running"),
          "Pause the current experiment first.",
        );
        this.enqueue(startTrial(p, this.active(p), options(a.options, this.engines())));
        break;
      }
      case "pause": {
        const run = this.relatedRun(p, a.runId);
        check(
          run.status === "running" || run.status === "queued",
          "This experiment is no longer running.",
        );
        const ctrl = this.running.get(run.id);
        if (ctrl) ctrl.abort();
        else {
          this.pending = this.pending.filter((id) => id !== run.id);
          run.status = "paused";
          this.repo.putTrial(run);
        }
        break;
      }
      case "resume": {
        const run = this.relatedRun(p, a.runId);
        check(
          run.status === "paused" || run.status === "failed",
          "Only paused or failed experiments can be resumed.",
        );
        check(
          !this.repo.workspace(p).runs.some((r) => r.status === "queued" || r.status === "running"),
          "Pause the current experiment first.",
        );
        this.enqueue(run);
        break;
      }
      case "publish": {
        const run = this.relatedRun(p, a.runId);
        const releases = this.repo.workspace(p).releases;
        check(
          !releases.some((r) => r.runId === run.id),
          "This experiment was published already. Switch releases to roll back.",
        );
        const release = publish(p, run, (releases[0]?.sequence ?? 0) + 1);
        this.repo.commit({ ...p, live: release.id, updated: Date.now() }, release);
        break;
      }
      case "switch": {
        check(a.from === p.live, "Live release changed in another tab. Refresh first.");
        const r = a.releaseId === null ? null : this.repo.release(identifier(a.releaseId));
        check(a.releaseId === null || r?.projectId === p.id, "Release not found.");
        this.repo.putProject({ ...p, live: r?.id ?? null, updated: Date.now() });
        break;
      }
      default:
        throw new UserError("Unsupported action.");
    }
    return this.session(p.id);
  }
}

export async function seed(studio: Studio, zh = false) {
  if (studio.repo.projects().length) return;
  const app = studio.create(support(zh));
  studio.create(handbook(zh));
  const run = startTrial(app, null, { optimize: true, coach: false, challenger: "" });
  // Both sample results are computed with the real engine. The sample never calls a provider.
  await execute(run, offlineOnly, () => {});
  studio.repo.putTrial(run);
}
export async function sandbox(zh = false) {
  const studio = new Studio(new MemoryRepository(), offlineOnly, [builtin], "sandbox", { tickMs: 28 });
  await seed(studio, zh);
  return studio;
}
