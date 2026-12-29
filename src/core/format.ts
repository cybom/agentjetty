import { check, fold, uid, UserError } from "./types.ts";
import type { Blueprint, Matcher, Pipeline, Project, TestCase, TrialOptions } from "./types.ts";

export const LIMITS = {
  cases: 180,
  input: 3500,
  output: 4500,
  docs: 32,
  sourceChars: 280000,
  labels: 30,
};
export function record(v: unknown): Record<string, unknown> {
  check(v && typeof v === "object" && !Array.isArray(v), "Expected an object.");
  return v as Record<string, unknown>;
}
export function str(v: unknown, field: string, max = 160, allowEmpty = false): string {
  check(
    typeof v === "string" && (allowEmpty || v.trim()) && v.length <= max && !v.includes("\0"),
    field + " must contain " + (allowEmpty ? "0" : "1") + "–" + max + " characters.",
  );
  return v.trim();
}
export function integer(v: unknown, field: string, min: number, max: number): number {
  check(
    Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max,
    field + " must be an integer from " + min + " to " + max + ".",
  );
  return v as number;
}
export function bool(v: unknown, field: string): boolean {
  check(typeof v === "boolean", field + " must be true or false.");
  return v;
}
export function list(v: unknown, field: string, max: number): unknown[] {
  check(Array.isArray(v) && v.length <= max, field + " must be an array of at most " + max + " items.");
  return v;
}
function choice<T extends string>(v: unknown, field: string, values: readonly T[]): T {
  check(typeof v === "string" && values.includes(v as T), "Invalid " + field + ".");
  return v as T;
}
function unique(values: string[], field: string) {
  check(new Set(values).size === values.length, "Duplicate " + field + ".");
}
export function parseJSON(data: string, context = "file"): unknown {
  try {
    return JSON.parse(data.replace(/^\uFEFF/, ""));
  } catch {
    throw new UserError("Invalid JSON in " + context + ".");
  }
}
export function identifier(value: unknown): string {
  const id = str(value, "ID", 80);
  check(/^[a-zA-Z0-9_.-]+$/.test(id), "Use a short alphanumeric ID.");
  return id;
}
export function validateCase(raw: unknown): TestCase {
  const row = record(raw);
  const matcher = choice<Matcher>(row.matcher ?? "exact", "matcher", ["exact", "contains", "json"]);
  const expected = str(row.expected, "Expected output", LIMITS.output);
  if (matcher === "json") {
    const value = parseJSON(expected, "expected output");
    check(
      value != null && typeof value === "object" && Object.keys(value).length,
      "Expected JSON must be a nonempty object or array.",
    );
    let nodes = 0;
    function visit(v: unknown, depth: number) {
      check(depth < 16 && ++nodes <= 600, "Expected JSON is too deeply nested or large.");
      if (v && typeof v === "object") Object.values(v).forEach((child) => visit(child, depth + 1));
      if (typeof v === "number") check(Number.isFinite(v), "Invalid number in expected JSON.");
    }
    visit(value, 0);
  }
  return {
    id: identifier(row.id ?? uid()),
    input: str(row.input, "Input", LIMITS.input),
    expected,
    matcher,
    split: choice(row.split ?? "learn", "split", ["learn", "holdout"]),
    critical: bool(row.critical ?? false, "critical"),
    forbidden: list(row.forbidden ?? [], "Forbidden terms", 12).map((x) =>
      str(x, "Forbidden term", 200),
    ),
    grounded: bool(row.grounded ?? false, "grounded"),
  };
}
export function validatePipeline(p: unknown, engines?: string[]): Pipeline {
  const raw = record(p);
  const task = choice(raw.task, "task", ["route", "answer", "extract"]);
  const labels = list(raw.labels ?? [], "Labels", LIMITS.labels).map((item) => {
    const label = record(item);
    return {
      name: str(label.name, "Label name", 64),
      description: str(label.description, "Label description", 650),
    };
  });
  unique(
    labels.map((l) => fold(l.name)),
    "label names",
  );
  if (task === "route") check(labels.length >= 2, "Add at least two labels for a routing app.");
  const sources = list(raw.sources ?? [], "Sources", LIMITS.docs).map((item) => {
    const src = record(item);
    return {
      title: str(src.title, "Source title", 120),
      text: str(src.text, "Source", LIMITS.sourceChars),
    };
  });
  check(
    sources.reduce((n, s) => n + s.text.length, 0) <= LIMITS.sourceChars,
    "Combined source text exceeds 280,000 characters.",
  );
  const engine = identifier(raw.engine ?? "local");
  if (engines) check(engines.includes(engine), "Select an available model in the builder.");
  if (task === "extract")
    check(engine !== "local", "Structured extraction needs a connected language model.");
  const passages = integer(raw.passages ?? 3, "Passages", 0, 6);
  if (engine === "local" && task === "answer")
    check(
      sources.length && passages,
      "The built-in answer engine needs a source and at least one passage.",
    );
  return {
    task,
    engine,
    labels,
    sources,
    passages,
    instruction: str(raw.instruction, "Instructions", 6500),
    shots: integer(raw.shots ?? 0, "Examples", 0, 5),
    features: choice(raw.features ?? "hybrid", "features", ["word", "hybrid"]),
    maxTokens: integer(raw.maxTokens ?? 400, "Output limit", 16, 2048),
  };
}
export function blueprint(v: unknown, engines?: string[]): Blueprint {
  const raw = record(v);
  check(raw.format == null || raw.format === "agentjetty/v1", "Unsupported app format.");
  const p = validatePipeline(raw.pipeline, engines);
  const cases = list(raw.cases ?? [], "Cases", LIMITS.cases).map(validateCase);
  unique(
    cases.map((c) => c.id),
    "case IDs",
  );
  unique(
    cases.map((c) => fold(c.input)),
    "input across cases. Keep evaluation and learning inputs separate",
  );
  if (p.task === "route")
    for (const c of cases)
      check(
        c.matcher === "exact" && p.labels.some((label) => fold(label.name) === fold(c.expected)),
        "Each routing case needs an exact match to a label.",
      );
  if (p.task === "extract")
    for (const c of cases) check(c.matcher === "json", "Use a JSON matcher for extraction.");
  return {
    name: str(raw.name, "App name", 65),
    threshold: integer(raw.threshold ?? 85, "Threshold", 1, 100),
    pipeline: p,
    cases,
  };
}
export function options(v: unknown, engines: string[]): TrialOptions {
  const data = record(v);
  const optimize = bool(data.optimize, "optimize"),
    coach = bool(data.coach, "coach");
  const challenger = str(data.challenger, "Challenger", 80, true);
  check(!challenger || engines.includes(challenger), "Unknown challenger model.");
  check(optimize || (!coach && !challenger), "Select optimization to use a coach or challenger.");
  return { optimize, coach, challenger };
}
export function serializeApp(b: Blueprint) {
  return {
    format: "agentjetty/v1",
    name: b.name,
    threshold: b.threshold,
    pipeline: b.pipeline,
    cases: b.cases,
  };
}
export function newProject(b: Blueprint): Project {
  const now = Date.now();
  return { ...b, id: uid(), revision: 1, created: now, updated: now, live: null };
}
/** Import a minimal two-column dataset without executing any user expressions. */
export function readCases(text: string): TestCase[] {
  check(text.length <= 2_000_000, "Use a dataset smaller than 2 MB.");
  const data = text.replace(/^\uFEFF/, "").trim();
  const rows = data.startsWith("[")
    ? list(parseJSON(data), "Cases", LIMITS.cases)
    : data
        .split(/\r?\n/)
        .filter((s) => s.trim())
        .map((line, i) => parseJSON(line, "line " + (i + 1)));
  check(rows.length && rows.length <= LIMITS.cases, "Use 1–180 cases.");
  return rows.map(validateCase);
}
