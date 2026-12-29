import type { Trial } from "./types.ts";
import { metric } from "./engine.ts";

export function report(run: Trial) {
  // Omit inputs, model answers, source data, exact user IDs and credentials.
  const position = (caseId: string) => run.cases.findIndex((c) => c.id === caseId) + 1;
  return {
    format: "agentjetty/scorecard-v1",
    status: run.status,
    threshold: run.threshold,
    selected: run.variants.find((v) => v.id === run.selected)?.name ?? null,
    learningCases: run.cases.filter((c) => c.split === "learn").length,
    holdoutCases: run.cases.filter((c) => c.split === "holdout").length,
    variants: run.variants.map((v) => ({
      strategy: v.name,
      learn: metric(v.outcomes, run.cases, "learn"),
      holdout: metric(v.outcomes, run.cases, "holdout"),
      failed: v.outcomes
        .filter((r) => !r.pass)
        .map((r) => ({ position: position(r.caseId), reasons: r.reasons })),
    })),
    gate: run.gate
      ? {
          pass: run.gate.blockers.length === 0,
          blockers: run.gate.blockers,
          fixes: run.gate.fixes.map(position),
          regressions: run.gate.regressions.map(position),
        }
      : null,
  };
}
export function reportMd(run: Trial, zh = false) {
  const data = report(run);
  const lines = [
    "# AgentJetty · " + (zh ? "验收报告" : "Release scorecard"),
    "",
    (data.gate?.pass ? (zh ? "通过" : "Passed") : zh ? "未通过" : "Blocked") +
      " · " +
      run.threshold +
      "% " +
      (zh ? "最低通过率" : "minimum pass rate"),
    "",
    zh
      ? "| 策略 | 学习集 | 验收集 | 关键失败 |"
      : "| Strategy | Learn | Holdout | Critical holdout failures |",
    "| --- | ---: | ---: | ---: |",
  ];
  for (const v of data.variants)
    lines.push(
      "| " +
        v.strategy +
        (data.selected === v.strategy ? " ✓" : "") +
        " | " +
        v.learn.passed +
        "/" +
        v.learn.total +
        " | " +
        (v.holdout.total ? v.holdout.passed + "/" + v.holdout.total : "—") +
        " | " +
        (v.holdout.total ? v.holdout.criticalFailures : "—") +
        " |",
    );
  if (data.gate) {
    lines.push(
      "",
      (zh ? "修复的案例序号" : "Fixed case positions") + " · " + (data.gate.fixes.join(", ") || "—"),
      "",
      (zh ? "退步的案例序号" : "Regressed case positions") +
        " · " +
        (data.gate.regressions.join(", ") || "—"),
      "",
      (zh ? "拦截原因" : "Blockers") + " · " + (data.gate.blockers.join(", ") || "—"),
    );
  }
  lines.push(
    "",
    zh
      ? "验收集仅用于核对选定版本。成绩只代表本次案例。报告已省略输入、回答和知识库文本。"
      : "Only the baseline and selected candidate see the holdout. Results describe this dataset. Inputs, outputs and source text are omitted.",
    "",
  );
  return lines.join("\n");
}
