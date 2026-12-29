import { DatabaseSync } from "node:sqlite";
import type { Repository } from "../core/studio.ts";
import { summary } from "../core/studio.ts";
import type { Project, Release, Trace, Trial, Workspace, Outcome } from "../core/types.ts";
import { check } from "../core/types.ts";

/** Local, single-server storage. Outcomes are append-only, one transaction per checkpoint. */
export class SqliteRepository implements Repository {
  private db: DatabaseSync;
  private marks = new WeakMap<Trial, Map<string, number>>();
  constructor(filename: string) {
    this.db = new DatabaseSync(filename, { allowExtension: false });
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 4000;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS projects(
        id TEXT PRIMARY KEY, revision INTEGER NOT NULL, data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS runs(
        id TEXT PRIMARY KEY, app TEXT NOT NULL REFERENCES projects(id), state TEXT NOT NULL,
        updated INTEGER NOT NULL, data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS outcomes(
        run TEXT NOT NULL REFERENCES runs(id), variant TEXT NOT NULL, test TEXT NOT NULL,
        data TEXT NOT NULL, PRIMARY KEY(run,variant,test)
      );
      CREATE TABLE IF NOT EXISTS releases(
        id TEXT PRIMARY KEY, app TEXT NOT NULL REFERENCES projects(id),
        run TEXT NOT NULL UNIQUE REFERENCES runs(id), seq INTEGER NOT NULL, data TEXT NOT NULL,
        UNIQUE(app,seq)
      );
      CREATE TABLE IF NOT EXISTS traces(
        id TEXT PRIMARY KEY, app TEXT NOT NULL REFERENCES projects(id), data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS traces_app ON traces(app);
      CREATE INDEX IF NOT EXISTS runs_app ON runs(app,updated DESC);
    `);
    const version = Number(this.db.prepare("PRAGMA user_version").get()?.user_version);
    check(version === 0 || version === 1, "This database needs a newer AgentJetty version.");
    this.db.exec("PRAGMA user_version = 1");
    // Never restart calls that may incur charges without an explicit resume.
    this.db.exec("UPDATE runs SET state='paused' WHERE state IN ('queued','running')");
  }
  private atomic(work: () => void) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      work();
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  private data<T>(sql: string, id: string): T | null {
    const row = this.db.prepare(sql).get(id);
    return row ? (JSON.parse(String(row.data)) as T) : null;
  }
  projects() {
    return this.db
      .prepare("SELECT data FROM projects ORDER BY rowid")
      .all()
      .map((r) => summary(JSON.parse(String(r.data))));
  }
  project(id: string) {
    return this.data<Project>("SELECT data FROM projects WHERE id=?", id);
  }
  putProject(p: Project) {
    this.db
      .prepare(
        "INSERT INTO projects VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,revision=excluded.revision",
      )
      .run(p.id, p.revision, JSON.stringify(p));
  }
  trial(id: string): Trial | null {
    const row = this.db.prepare("SELECT data,state FROM runs WHERE id=?").get(id);
    if (!row) return null;
    const t = JSON.parse(String(row.data)) as Trial;
    t.status = String(row.state) as Trial["status"];
    const variants = new Map(t.variants.map((v) => [v.id, v]));
    for (const r of this.db
      .prepare("SELECT variant,data FROM outcomes WHERE run=? ORDER BY rowid")
      .iterate(id)) {
      variants.get(String(r.variant))?.outcomes.push(JSON.parse(String(r.data)) as Outcome);
    }
    this.marks.set(t, new Map(t.variants.map((v) => [v.id, v.outcomes.length])));
    return t;
  }
  putTrial(t: Trial) {
    const prev = this.marks.get(t);
    const fresh = !prev;
    const shell = { ...t, variants: t.variants.map((v) => ({ ...v, outcomes: [] })) };
    this.atomic(() => {
      this.db
        .prepare(
          `INSERT INTO runs VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
       state=excluded.state, updated=excluded.updated, data=excluded.data`,
        )
        .run(t.id, t.projectId, t.status, t.updated, JSON.stringify(shell));
      const put = this.db.prepare(
        "INSERT INTO outcomes VALUES(?,?,?,?) ON CONFLICT(run,variant,test) DO NOTHING",
      );
      for (const v of t.variants) {
        const start = fresh ? 0 : (prev.get(v.id) ?? 0);
        for (const o of v.outcomes.slice(start)) put.run(t.id, v.id, o.caseId, JSON.stringify(o));
      }
    });
    this.marks.set(t, new Map(t.variants.map((v) => [v.id, v.outcomes.length])));
  }
  release(id: string) {
    return this.data<Release>("SELECT data FROM releases WHERE id=?", id);
  }
  commit(p: Project, r: Release) {
    this.atomic(() => {
      const current = this.project(p.id);
      check(
        current?.live === r.previous && current.revision === r.revision,
        "Project changed before release.",
      );
      this.db
        .prepare("INSERT INTO releases VALUES(?,?,?,?,?)")
        .run(r.id, p.id, r.runId, r.sequence, JSON.stringify(r));
      this.putProject(p);
    });
  }
  trace(t: Trace) {
    this.db.prepare("INSERT INTO traces VALUES(?,?,?)").run(t.id, t.projectId, JSON.stringify(t));
  }
  workspace(p: Project): Workspace {
    const jobs = this.db
      .prepare("SELECT id FROM runs WHERE app=? ORDER BY updated DESC,rowid DESC LIMIT 10")
      .all(p.id);
    const versions = this.db
      .prepare("SELECT data FROM releases WHERE app=? ORDER BY seq DESC LIMIT 80")
      .all(p.id);
    const traces = this.db
      .prepare("SELECT data FROM traces WHERE app=? ORDER BY rowid DESC LIMIT 40")
      .all(p.id);
    const releases: Release[] = versions.map((r) => JSON.parse(String(r.data)));
    if (p.live && !releases.some((r) => r.id === p.live)) {
      const active = this.release(p.live);
      if (active) releases.push(active);
    }
    return {
      project: p,
      runs: jobs.map((j) => this.trial(String(j.id))!),
      releases,
      traces: traces.map((t) => JSON.parse(String(t.data))),
    };
  }
  close() {
    this.db.close();
  }
}
