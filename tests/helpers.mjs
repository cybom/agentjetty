import { builtin, emptyUsage } from "../src/core/types.ts";
import { Studio, MemoryRepository, offlineOnly, seed } from "../src/core/studio.ts";
import { support } from "../src/core/samples.ts";
import { newProject } from "../src/core/format.ts";
import { startTrial, execute } from "../src/core/trial.ts";

export const optimized = { optimize: true, coach: false, challenger: "" };
export const plain = { ...optimized, optimize: false };
export const response = (text) => ({ text, usage: emptyUsage() });
export const fake = { id: "testing", name: "Model for unit tests", remote: false };
export async function lab(settings = {}, repo = new MemoryRepository()) {
  const studio = new Studio(repo, offlineOnly, [builtin], "local", settings);
  await seed(studio);
  const { project, runs } = (await studio.init()).current;
  return { studio, project, run: runs[0] };
}
export async function evaluate(blueprint = support(), settings = optimized) {
  const p = newProject(blueprint);
  const run = startTrial(p, null, settings);
  await execute(run, offlineOnly, () => {});
  return { p, run };
}
