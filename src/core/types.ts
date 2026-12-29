/** The evaluator and runner are shared by the local server, CLI and static practice lab. */
export type Task = "route" | "answer" | "extract";
export type Matcher = "exact" | "contains" | "json";
export interface TestCase {
  id: string;
  input: string;
  expected: string;
  matcher: Matcher;
  split: "learn" | "holdout";
  critical: boolean;
  forbidden: string[];
  grounded: boolean;
}
export interface Example {
  input: string;
  expected: string;
}
export interface Label {
  name: string;
  description: string;
}
export interface Source {
  title: string;
  text: string;
}
export interface Pipeline {
  task: Task;
  instruction: string;
  engine: string;
  labels: Label[];
  sources: Source[];
  /** Number of nearest labeled examples available to the model. */
  shots: number;
  /** Number of source passages to retrieve for each question. */
  passages: number;
  features: "word" | "hybrid";
  maxTokens: number;
}
export interface Blueprint {
  name: string;
  pipeline: Pipeline;
  cases: TestCase[];
  threshold: number;
}
export interface Project extends Blueprint {
  id: string;
  revision: number;
  created: number;
  updated: number;
  live: string | null;
}
export interface ModelInfo {
  id: string;
  name: string;
  remote: boolean;
}
export interface Usage {
  input: number | null;
  cached: number | null;
  output: number | null;
}
export interface Message {
  role: "user" | "assistant" | "system";
  content: string;
}
export interface ModelOutput {
  text: string;
  usage: Usage;
}
export type Generate = (
  engine: string,
  messages: Message[],
  maxTokens: number,
  signal?: AbortSignal,
) => Promise<ModelOutput>;
export interface Passage {
  id: string;
  title: string;
  text: string;
  score: number;
}
export interface Prediction {
  answer: string;
  ms: number;
  usage: Usage;
  evidence: Passage[];
  examples: Example[];
  /** Top route scores explain the built-in classifier. These are not probabilities. */
  ranking: { label: string; score: number }[];
}
export interface Judgement {
  pass: boolean;
  reasons: string[];
}
export interface Outcome extends Judgement {
  caseId: string;
  split: "learn" | "holdout";
  prediction: Prediction;
}
export interface Recipe {
  pipeline: Pipeline;
  examples: Example[];
}
export interface Variant extends Recipe {
  id: string;
  name: "baseline" | "draft" | "examples" | "retrieval" | "rewrite" | "challenger";
  outcomes: Outcome[];
}
export interface Metric {
  total: number;
  passed: number;
  criticalFailures: number;
  rate: number;
  meanMs: number;
  tokens: number;
  measured: number;
}
export type GateBlocker = "coverage" | "critical" | "regression" | "threshold" | "incomplete";
export interface Gate {
  baseline: Metric;
  candidate: Metric;
  regressions: string[];
  fixes: string[];
  blockers: GateBlocker[];
}
export type Stage = "learn" | "rewrite" | "holdout" | "complete";
export type Status = "queued" | "running" | "paused" | "failed" | "complete";
export interface TrialOptions {
  optimize: boolean;
  coach: boolean;
  challenger: string;
}
export interface Trial {
  id: string;
  projectId: string;
  revision: number;
  against: string | null;
  created: number;
  updated: number;
  status: Status;
  stage: Stage;
  options: TrialOptions;
  threshold: number;
  cases: TestCase[];
  variants: Variant[];
  selected: string | null;
  gate: Gate | null;
  coachUsage: Usage | null;
  error: string | null;
}
export interface Release extends Recipe {
  id: string;
  sequence: number;
  projectId: string;
  runId: string;
  created: number;
  previous: string | null;
  revision: number;
  metric: Metric;
}
export interface Trace {
  id: string;
  projectId: string;
  releaseId: string | null;
  created: number;
  engine: string;
  input: string;
  prediction: Prediction;
}
export interface Workspace {
  project: Project;
  runs: Trial[];
  releases: Release[];
  traces: Trace[];
}
export interface Summary {
  id: string;
  name: string;
  revision: number;
  task: Task;
  live: string | null;
}
export interface Session {
  proposals?: TestCase[];
  mode: "sandbox" | "local";
  models: ModelInfo[];
  projects: Summary[];
  current: Workspace;
}
export type Action =
  | { type: "design"; id: string; revision: number; zh: boolean }
  | { type: "open"; id: string }
  | { type: "create"; blueprint: Blueprint }
  | { type: "save"; id: string; revision: number; blueprint: Blueprint }
  | { type: "predict"; id: string; input: string; live: boolean }
  | { type: "run"; id: string; revision: number; options: TrialOptions }
  | { type: "pause" | "resume"; id: string; runId: string }
  | { type: "publish"; id: string; runId: string }
  | { type: "switch"; id: string; releaseId: string | null; from: string | null };
export interface Client {
  init(): Promise<Session>;
  act(a: Action): Promise<Session>;
}
export const builtin: ModelInfo = { id: "local", name: "Jetty · sparse retrieval", remote: false };
export const emptyUsage = (): Usage => ({ input: null, cached: null, output: null });
export class UserError extends Error {}
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new UserError(message);
}
export const fold = (s: string) => s.normalize("NFKC").toLowerCase().trim().replace(/\s+/gu, " ");
export const uid = () => crypto.randomUUID();
