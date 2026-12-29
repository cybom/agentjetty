import { test } from "node:test";
import assert from "node:assert/strict";
import { blueprint, readCases, validateCase, serializeApp, newProject } from "../src/core/format.ts";
import { support, handbook, extraction } from "../src/core/samples.ts";
import { prepareRecipe, terms, SparseIndex } from "../src/core/retrieval.ts";
import { grade, messagesFor } from "../src/core/engine.ts";
import {
  recipeOf,
  execute,
  findWinner,
  startTrial,
  callBudget,
  gateFor,
  publish,
  progress,
  coachMessages,
} from "../src/core/trial.ts";
import { report, reportMd } from "../src/core/report.ts";
import { optimized, plain, evaluate, response } from "./helpers.mjs";

test("portable blueprint round-trips without internal IDs or runtime state", () => {
  const p = newProject(support());
  p.live = "fake-id";
  const data = serializeApp(p);
  assert.ok(!("live" in data) && !("id" in data));
  assert.deepEqual(blueprint(data), support());
});
test("reject normalized duplicates across splits, even with fullwidth characters", () => {
  const p = handbook();
  p.cases[0].input = "Ｘ  Hello ";
  p.cases[4].input = "x hello";
  assert.throws(() => blueprint(p), /Duplicate input/);
});
test("reject label collisions, missing routing targets and incompatible engines", () => {
  const p = support();
  p.pipeline.labels[0].name = p.pipeline.labels[1].name.toLowerCase();
  assert.throws(() => blueprint(p), /Duplicate/);
  const q = support();
  q.cases[0].expected = "unknown";
  assert.throws(() => blueprint(q), /exact/);
  assert.throws(() => extraction("local"), /language model/);
  assert.throws(() => blueprint(extraction("gone"), ["local"]), /available/);
});
test("line errors never paste user input or keys into parser messages", () => {
  const text = '{"input":"x","expected":"a"}\n\nSECRET_INVALID';
  assert.throws(
    () => readCases(text),
    (e) => /line 2/.test(e.message) && !e.message.includes("SECRET"),
  );
  const v = readCases('[{"input":"hi","expected":"yes"}]')[0];
  assert.equal(v.split, "learn");
  assert.equal(v.matcher, "exact");
  assert.equal(v.grounded, false);
});
test("bounds apply before selecting a model", () => {
  for (const value of [0, 1.2, 101, NaN, Infinity])
    assert.throws(() => blueprint({ ...support(), threshold: value }));
  assert.throws(() => validateCase({ input: "x".repeat(3501), expected: "y" }), /Input/);
  assert.throws(() => validateCase({ input: "x", expected: "{}", matcher: "json" }), /nonempty/);
  const b = handbook();
  b.pipeline.sources[0].text = "";
  assert.throws(() => blueprint(b), /Source/);
});
test("CJK bigrams, character features, and stable rank ties", () => {
  assert.ok(terms("图书馆", "word").has("图书"));
  assert.ok(terms("charges", "hybrid").has("charge"));
  const index = new SparseIndex(["rose", "rose", "fall"], (x) => x, "word");
  assert.deepEqual(
    index.rank("rose", 2).map((r) => r.item),
    ["rose", "rose"],
  );
  assert.equal(index.rank("unknown", 3).length, 0);
});
test("leave-one-out removes the query before indexing evidence examples", () => {
  const b = support();
  b.pipeline.shots = 5;
  const r = recipeOf(newProject(b));
  const input = r.examples[0].input;
  const ordinary = prepareRecipe(r)(input);
  assert.equal(ordinary.examples[0].input, input);
  const held = prepareRecipe(r)(input, true);
  assert.ok(!held.examples.some((e) => e.input === input));
  const ref = prepareRecipe({ ...r, examples: r.examples.slice(1) })(input);
  assert.deepEqual(held, ref);
});
test("neither prompts nor the coach include held-out answers or hidden inputs", () => {
  const b = extraction("fake");
  b.cases.at(-1).input = "UNSEEN_QUESTION";
  b.cases.at(-1).expected = '{"qty":"UNSEEN_TARGET"}';
  const r = recipeOf(newProject(b)),
    context = prepareRecipe(r)("Order one stool");
  const msgs = messagesFor(r, "Order one stool", context);
  const coach = coachMessages({ ...r, outcomes: [] }, b.cases);
  assert.ok(!JSON.stringify([msgs, coach, r]).includes("UNSEEN_"));
  assert.equal(msgs.at(-1).role, "user");
});
test("JSON checks enforce nested types and exact array order but allow extra object keys", () => {
  const test = validateCase({ matcher: "json", expected: '{"items":[{"n":1},2]}', input: "x" });
  const ok = (answer) => grade(test, { answer }).pass;
  assert.ok(ok('{"items":[{"n":1,"price":4},2],"id":99}'));
  for (const v of ['{"items":[{"n":"1"},2]}', '{"items":[2,{"n":1}]}', '{"items":[]}', "bad"])
    assert.ok(!ok(v));
  const proto = validateCase({ matcher: "json", expected: '{"constructor":"y"}', input: "q" });
  assert.ok(!grade(proto, { answer: "{}" }).pass);
});
test("grounding gate requires a known cited passage containing the expected text", () => {
  const t = validateCase({
    matcher: "contains",
    input: "Why?",
    expected: "19:00",
    grounded: true,
    forbidden: ["probably"],
  });
  const evidence = [
    { id: "S1.1", text: "Open until 19:00." },
    { id: "S2.1", text: "15:00." },
  ];
  assert.ok(grade(t, { answer: "19:00 [S1.1]", evidence }).pass);
  for (const answer of ["19:00", "19:00 [S2.1]", "19:00 [S1.1] [S9.1]", "Probably 19:00 [S1.1]"])
    assert.ok(!grade(t, { answer, evidence }).pass);
});
test("sample release and regression are computed rather than prefilled", async () => {
  const en = await evaluate(),
    zh = await evaluate(support(true));
  assert.equal(en.run.gate.baseline.passed, 5);
  assert.equal(en.run.gate.candidate.passed, 12);
  assert.deepEqual(en.run.gate.blockers, []);
  assert.ok(zh.run.gate.candidate.passed > zh.run.gate.baseline.passed);
  assert.deepEqual(zh.run.gate.blockers, ["regression"]);
  assert.throws(() => publish(zh.p, zh.run, 1), /checks/);
  assert.equal(callBudget(en.run), 0);
});
test("only two strategies may see holdout and a label change there cannot change selection", async () => {
  const { run } = await evaluate();
  const picked = findWinner(run);
  const seen = run.variants.filter((v) => v.outcomes.some((o) => o.split === "holdout"));
  assert.equal(seen.length, 2);
  for (const o of picked.outcomes) if (o.split === "holdout") o.pass = false;
  assert.equal(findWinner(run).id, picked.id);
  const gate = gateFor(run);
  assert.ok(gate.blockers.includes("critical") && gate.blockers.includes("threshold"));
  assert.equal(progress(run).fraction, 1);
});
test("reject stale drafts, incomplete outcomes and a mismatched active version", async () => {
  const { p, run } = await evaluate();
  assert.throws(() => publish({ ...p, revision: p.revision + 1 }, run, 1), /changed/);
  assert.throws(() => publish({ ...p, live: "another" }, run, 1), /changed/);
  run.variants[0].outcomes.pop();
  assert.throws(() => publish(p, run, 1), /checks/);
});
test("a live example cannot be recycled as fresh validation", async () => {
  const { p, run } = await evaluate();
  const r = publish(p, run, 1);
  p.live = r.id;
  p.cases[0].split = "holdout";
  assert.throws(() => startTrial(p, r, optimized), /already learned/);
});
test("model coach gets one call, resume does not evaluate a completed case twice", async () => {
  const p = newProject(extraction("model"));
  const run = startTrial(p, null, { ...optimized, coach: true });
  const budget = callBudget(run);
  const abort = new AbortController();
  let calls = 0,
    coach = 0;
  const generate = async (_id, msgs) => {
    calls++;
    if (msgs[0].content.startsWith("You improve")) {
      coach++;
      return response("Extract exact product and quantity.");
    }
    return response("{}");
  };
  await execute(
    run,
    generate,
    (t) => {
      if (t.variants.find((v) => v.name === "rewrite")?.outcomes.length === 1) abort.abort();
    },
    abort.signal,
  );
  assert.equal(run.status, "paused");
  const partially = calls;
  await execute(run, generate, () => {});
  assert.equal(run.status, "complete");
  assert.equal(coach, 1);
  assert.ok(calls > partially && calls <= budget);
  assert.equal(calls, progress(run).count + 1);
});
test("non-optimized single candidate uses the holdout once", async () => {
  const { run } = await evaluate(handbook(), plain);
  assert.equal(run.variants.length, 1);
  assert.equal(run.variants[0].outcomes.length, run.cases.length);
  assert.equal(run.gate.candidate.rate, 1);
  assert.equal(run.gate.fixes.length, 0);
});
test("reports omit raw app and request data even for user-chosen case IDs", async () => {
  const b = handbook();
  b.cases[0].id = "UNTRUSTED";
  b.cases[0].input = "UNTRUSTED request";
  const { run } = await evaluate(b);
  const text = JSON.stringify(report(run)) + reportMd(run, true);
  for (const s of ["UNTRUSTED", "Visitor guide", "library book", run.projectId])
    assert.ok(!text.includes(s));
});
