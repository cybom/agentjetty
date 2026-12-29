import test from "node:test";
import assert from "node:assert/strict";
import { designCases, designMessages, suggestionsFrom } from "../src/core/design.ts";
import { newProject } from "../src/core/format.ts";
import { extraction, support, handbook } from "../src/core/samples.ts";
import { lab, response } from "./helpers.mjs";
test("test design does not persist data without review", async () => {
  const { studio, project: p } = await lab();
  const s = await studio.act({ type: "design", id: p.id, revision: p.revision, zh: false });
  assert.ok(s.proposals.length > 1);
  assert.ok(s.proposals.every((c) => c.split === "learn" && c.input.includes("unrelated")));
  assert.deepEqual(s.current.project.cases, p.cases);
});
test("model proposals filter duplicates and unknown labels and exclude all reserved examples", async () => {
  const p = newProject(support());
  p.pipeline.engine = "test";
  p.cases.at(-1).input = "secret holdout";
  assert.ok(!JSON.stringify(designMessages(p, false)).includes("secret holdout"));
  const ideas = await designCases(p, false, async () =>
    response(
      JSON.stringify({
        cases: [
          { input: "Secret holdout", expected: "Returns" },
          { input: "x", expected: "nonsense" },
          { input: "New question", expected: "account", split: "holdout" },
          { input: "NEW QUESTION", expected: "Account" },
        ],
      }),
    ),
  );
  assert.equal(ideas.length, 1);
  assert.equal(ideas[0].expected, "Account");
  assert.equal(ideas[0].split, "learn");
});
test("grounded drafts check for a literal answer in a source", () => {
  const ideas = suggestionsFrom(newProject(handbook()), [
    { input: "Is it late?", expected: "19:00" },
    { input: "Time?", expected: "03:40" },
  ]);
  assert.equal(ideas.length, 1);
  assert.ok(ideas[0].grounded);
});
test("extraction proposals accept typed JSON as expected data", () => {
  const ideas = suggestionsFrom(newProject(extraction("model")), [
    { input: "Send two boxes", expected: { count: 2 } },
  ]);
  assert.deepEqual(JSON.parse(ideas[0].expected), { count: 2 });
  assert.equal(ideas[0].matcher, "json");
});
