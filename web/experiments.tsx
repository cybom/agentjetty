import { useState } from "preact/hooks";
import {
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  Check,
  CircleCheck,
  CircleX,
  Download,
  FlaskConical,
  Info,
  Pause,
  Play,
  Plus,
  Rocket,
  Search,
  Sparkles,
  X,
} from "lucide-preact";
import type { Trial, TestCase, Variant, Outcome } from "../src/core/types.ts";
import { metric } from "../src/core/engine.ts";
import { progress, callBudget, startTrial } from "../src/core/trial.ts";
import { report, reportMd } from "../src/core/report.ts";
import {
  Blank,
  Field,
  Head,
  Hint,
  Meter,
  Tick,
  Title,
  blocker,
  explainError,
  fmt,
  idNum,
  languageDate,
  saveFile,
  tag,
  useStudio,
  why,
} from "./ui.tsx";
import { Evidence } from "./live.tsx";

export function NewExperiment() {
  const { t, act, p, session, active, go, busy } = useStudio();
  const [optimize, opt] = useState(true),
    [coach, setCoach] = useState(false),
    [challenger, setOther] = useState("");
  const options = { optimize, coach: optimize && coach, challenger: optimize ? challenger : "" };
  const model = session.models.find((m) => m.id === p.pipeline.engine);
  const choices = session.models.filter(
    (m) =>
      m.id !== model?.id &&
      (m.id !== "local" ||
        p.pipeline.task === "route" ||
        (p.pipeline.task === "answer" && p.pipeline.sources.length && p.pipeline.passages)),
  );
  let estimate = 0,
    message = "",
    remote = false;
  try {
    const run = startTrial(p, active ?? null, options);
    estimate = callBudget(run);
    remote = run.variants.some((v) => session.models.find((m) => m.id === v.pipeline.engine)?.remote);
  } catch (error) {
    message = explainError(error);
  }
  const start = async () => {
    if (await act({ type: "run", id: p.id, revision: p.revision, options })) go("experiments");
  };
  const learn = p.cases.filter((c) => c.split === "learn").length;
  return (
    <>
      <Title>{t("New experiment", "新建实验")}</Title>
      <p>
        {p.name} · {model?.name} · {t("Draft", "草稿")} {p.revision}
      </p>
      <div class="key-values">
        <div>
          <small>{t("Learn", "学习集")}</small>
          <strong>{learn}</strong>
        </div>
        <div>
          <small>{t("Holdout", "验收集")}</small>
          <strong>{p.cases.length - learn}</strong>
        </div>
        <div>
          <small>{t("Pass target", "最低通过率")}</small>
          <strong>{p.threshold}%</strong>
        </div>
      </div>
      <Tick
        title={t("Optimize on learning cases", "基于学习集优化")}
        sub={t(
          "Compare retrieval and demonstration settings. Score each example without using it as its own reference.",
          "比较检索和示例设置。每条学习案例打分时排除自身。",
        )}
        value={optimize}
        onChange={opt}
      />
      {optimize && (
        <Tick
          title={t("Let the model rewrite instructions", "允许模型改写指令")}
          disabled={model?.id === "local"}
          value={coach}
          onChange={setCoach}
          sub={
            model?.id === "local"
              ? t("Connect a language model to use the coach.", "连接大模型后可使用指令优化。")
              : t(
                  "Sends learning errors and expected answers to the draft model. Holdout labels stay separate.",
                  "将学习集的错误和预期结果提供给草稿模型。不会使用验收集标签。",
                )
          }
        />
      )}
      {optimize && choices.length > 0 && (
        <Field title={t("Additional challenger", "增加对照模型")}>
          <select value={challenger} onChange={(e) => setOther(e.currentTarget.value)}>
            <option value="">{t("None", "无")}</option>
            {choices.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {message ? (
        <Hint warn>{message}</Hint>
      ) : (
        <Hint warn={remote}>
          {estimate
            ? t(
                "Up to " +
                  estimate +
                  " model calls. Inputs, selected examples and retrieved passages are sent to their configured model.",
                "最多调用模型 " + estimate + " 次。输入、选中示例和检索资料会发送至对应的模型。",
              )
            : t(
                "This run uses only the built-in engine. No API calls.",
                "本次实验只使用内置引擎，不请求模型 API。",
              )}
          {remote &&
            t(
              " An external model is selected. Provider charges may apply.",
              " 已选择外部服务，可能产生费用。",
            )}
        </Hint>
      )}
      <footer>
        <button onClick={() => go("cases")}>{t("View test cases", "查看测试案例")}</button>
        <button class="primary" disabled={busy || !!message} onClick={start}>
          <Play />
          {t("Start run", "开始实验")}
        </button>
      </footer>
    </>
  );
}
function SaveReport({ run }: { run: Trial }) {
  const { t, zh, close } = useStudio();
  return (
    <>
      <Title>{t("Export scorecard", "导出验收报告")}</Title>
      <p>
        {t(
          "Includes scores, check failures and case positions. Omits raw inputs, answers, model names and sources.",
          "包含成绩、失败原因和案例序号。省略输入、回答、模型名称和知识库原文。",
        )}
      </p>
      <footer>
        <button
          onClick={() => {
            saveFile("jetty-scorecard.json", JSON.stringify(report(run), null, 2));
            close();
          }}
        >
          <Download />
          JSON
        </button>
        <button
          class="primary"
          onClick={() => {
            saveFile("jetty-scorecard.md", reportMd(run, zh), "text/markdown");
            close();
          }}
        >
          <Download />
          Markdown
        </button>
      </footer>
    </>
  );
}
function Publish({ run }: { run: Trial }) {
  const { t, ws, p, act, busy, go, sandbox, active } = useStudio();
  const winner = run.variants.find((v) => v.id === run.selected)!;
  return (
    <>
      <Title>
        {t("Publish version", "发布版本")} {(ws.releases[0]?.sequence ?? 0) + 1}
      </Title>
      <p>
        {tag(winner.name, t)} · {fmt(run.gate!.candidate.rate)} {t("holdout pass rate", "验收通过率")}
      </p>
      <div class="preview-surface text-wrap">{winner.pipeline.instruction}</div>
      <Hint>
        {sandbox
          ? t(
              "This release works in the sandbox Playground until you reload. A local installation also exposes a private HTTP endpoint.",
              "本次发布只在当前页面的调试台生效，刷新后清空。本地安装还会提供私有 HTTP 接口。",
            )
          : t(
              "The private endpoint will use this model configuration, knowledge and learning examples. No holdout answers are deployed.",
              "私有接口将使用本版的模型设置、知识和学习示例。不会部署验收集答案。",
            )}
      </Hint>
      {active && (
        <p>
          {t("The current release remains available for rollback.", "当前发布版本会保留，可随时回滚。")}
        </p>
      )}
      <footer>
        <button
          class="primary"
          disabled={busy}
          onClick={async () => {
            if (
              await act(
                { type: "publish", id: p.id, runId: run.id },
                t("Release published", "版本已发布"),
              )
            )
              go("releases");
          }}
        >
          <Rocket />
          {t("Publish now", "确认发布")}
        </button>
      </footer>
    </>
  );
}

/** Each link is a paired outcome. Upper and lower lanes represent passes and failures. */
function Flow({ run }: { run: Trial }) {
  const { t, open } = useStudio();
  const gate = run.gate!;
  const total = gate.baseline.total;
  const base = run.variants[0];
  const winner = run.variants.find((v) => v.id === run.selected)!;
  const group = [
    {
      n: gate.baseline.passed - gate.regressions.length,
      color: "#6855e8",
      caption: t("Stayed correct", "保持正确"),
    },
    { n: gate.regressions.length, color: "#d34b39", caption: t("Regressed", "退步") },
    { n: gate.fixes.length, color: "#07957a", caption: t("Fixed", "修复") },
    {
      n: total - gate.candidate.passed - gate.regressions.length,
      color: "#8894a9",
      caption: t("Still failing", "仍未通过"),
    },
  ];
  const links = run.cases
    .filter((c) => c.split === "holdout")
    .map((c) => {
      const a = base.outcomes.find((o) => o.caseId === c.id)!;
      const b = winner.outcomes.find((o) => o.caseId === c.id)!;
      return { a, b, c, bucket: a.pass ? (b.pass ? 0 : 1) : b.pass ? 2 : 3 };
    })
    .sort((a, b) => a.bucket - b.bucket);
  function positions(after: boolean) {
    const map = new Map<string, number>();
    for (const pass of [true, false]) {
      const rows = links.filter((link) => (after ? link.b : link.a).pass === pass);
      for (const [i, row] of rows.entries()) {
        const pitch = Math.min(8, 46 / Math.max(1, rows.length - 1));
        map.set(row.c.id, (pass ? 27 : 101) + (i - (rows.length - 1) / 2) * pitch);
      }
    }
    return map;
  }
  const start = positions(false),
    end = positions(true);
  const weight = Math.min(
    3.2,
    32 /
      Math.max(
        gate.baseline.passed,
        total - gate.baseline.passed,
        gate.candidate.passed,
        total - gate.candidate.passed,
      ),
  );
  const delta = (gate.candidate.rate - gate.baseline.rate) * 100;
  return (
    <div class="flow">
      <div class="flow-heading">
        <h2>{t("Holdout performance", "验收集表现")}</h2>
        <span class="badge neutral">
          {total} {t("cases", "条案例")}
        </span>
      </div>
      <div class="flow-figures">
        <div>
          <small>{t("Baseline", "基准版")}</small>
          <strong>{fmt(gate.baseline.rate)}</strong>
        </div>
        <div class={"delta " + (delta < 0 ? "bad-text" : "")}>
          {delta > 0 ? <ArrowUpRight /> : delta < 0 ? <ArrowDownRight /> : <ArrowRight />}
          {delta > 0 ? "+" : ""}
          {Number(delta.toFixed(1))} {t("pp", "个百分点")}
        </div>
        <div>
          <small>{t("Selected candidate", "入选方案")}</small>
          <strong>{fmt(gate.candidate.rate)}</strong>
        </div>
      </div>
      <div class="flux-wrap">
        <div class="lane">
          <span>
            <Check />
            {gate.baseline.passed}
          </span>
          <span>
            <X />
            {total - gate.baseline.passed}
          </span>
        </div>
        <svg
          class="flux"
          viewBox="0 0 520 128"
          preserveAspectRatio="none"
          role="group"
          aria-label={t("Paired case results", "案例结果对照")}
        >
          <path d="M0 64H520" stroke="#e1e4eb" stroke-dasharray="5 6" />
          {links.map(({ a, b, c, bucket }, i) => {
            const y1 = start.get(c.id)!,
              y2 = end.get(c.id)!;
            const d = `M5 ${y1} C230 ${y1} 290 ${y2} 515 ${y2}`;
            const color = group[bucket].color;
            const compare = () => open(<Compare c={c} a={a} b={b} />, true);
            return (
              <g
                class="link-wire"
                key={c.id}
                stroke={color}
                role="button"
                tabindex={0}
                aria-label={t("Compare case ", "对比案例 ") + (i + 1) + " · " + group[bucket].caption}
                onClick={compare}
                onKeyDown={(e) => {
                  if (["Enter", " "].includes(e.key)) {
                    e.preventDefault();
                    compare();
                  }
                }}
              >
                <title>{c.input + " · " + group[bucket].caption}</title>
                <path d={d} stroke-width={Math.max(4, weight * 1.8)} fill="none" stroke="transparent" />
                <path class="wire" d={d} stroke-width={weight} fill="none" />
                <circle cx={5} cy={y1} r={weight * 0.76} fill={color} />
                <circle cx={515} cy={y2} r={weight * 0.76} fill={color} />
              </g>
            );
          })}
        </svg>
        <div class="lane">
          <span>
            <Check />
            {gate.candidate.passed}
          </span>
          <span>
            <X />
            {total - gate.candidate.passed}
          </span>
        </div>
      </div>
      <div class="legend">
        {group
          .filter((x) => x.n || x === group[1])
          .map((x) => (
            <span key={x.caption}>
              <i style={{ background: x.color }} />
              {x.caption} <b>{x.n}</b>
            </span>
          ))}
      </div>
    </div>
  );
}
function GateCard({ run }: { run: Trial }) {
  const { p, t, open, ws, go } = useStudio();
  const gate = run.gate!;
  const shipped = ws.releases.find((r) => r.runId === run.id);
  const stale = p.live !== run.against || run.revision !== p.revision;
  const ready = !gate.blockers.length && !stale;
  const checks = [
    {
      name: t("Minimum pass rate", "最低通过率"),
      ok: !gate.blockers.includes("threshold"),
      value: run.threshold + "%",
    },
    {
      name: t("Critical failures", "关键案例失败"),
      ok: gate.candidate.criticalFailures === 0,
      value: gate.candidate.criticalFailures,
    },
    { name: t("Regressions", "退步案例"), ok: !gate.regressions.length, value: gate.regressions.length },
  ];
  return (
    <div class="gate">
      <div class="flow-heading">
        <h2>{t("Release checks", "发布检查")}</h2>
        <span class={"badge " + (shipped || ready ? "green" : stale ? "neutral" : "red")}>
          {shipped
            ? "v" + shipped.sequence
            : stale
              ? t("Outdated", "旧版本")
              : ready
                ? t("Passed", "通过")
                : t("Blocked", "未通过")}
        </span>
      </div>
      <div class="gate-rows">
        {checks.map((c) => (
          <div key={c.name}>
            {c.ok ? <CircleCheck class="good-text" /> : <CircleX class="bad-text" />}
            <span>{c.name}</span>
            <b>{c.value}</b>
          </div>
        ))}
      </div>
      {shipped ? (
        <button onClick={() => go("releases")}>
          <Rocket />
          {t("View release", "查看版本")}
          <ArrowRight />
        </button>
      ) : ready ? (
        <button class="primary" onClick={() => open(<Publish run={run} />)}>
          <Rocket />
          {t("Publish candidate", "发布候选版本")}
        </button>
      ) : stale ? (
        <button onClick={() => open(<NewExperiment />)}>
          {t("Test current draft", "测试当前草稿")}
          <ArrowRight />
        </button>
      ) : (
        <button
          onClick={() => {
            document.getElementById("holdout-cases")?.scrollIntoView({ block: "start" });
          }}
        >
          {t("Inspect failures", "查看失败案例")}
          <ArrowRight />
        </button>
      )}
    </div>
  );
}
function Strategy({ v, run }: { v: Variant; run: Trial }) {
  const { t, session } = useStudio();
  const p = v.pipeline;
  const m = metric(v.outcomes, run.cases, "learn");
  const check = metric(v.outcomes, run.cases, "holdout");
  return (
    <>
      <Title>{tag(v.name, t)}</Title>
      <p>
        {session.models.find((x) => x.id === p.engine)?.name ?? t("Unavailable model", "模型不可用")} ·{" "}
        {p.features} · {p.shots} {t("examples", "条示例")} · {p.passages} {t("passages", "个段落")}
      </p>
      <div class="key-values">
        <div>
          <small>{t("Learn", "学习集")}</small>
          <strong>
            {m.passed}/{m.total}
          </strong>
        </div>
        <div>
          <small>{t("Holdout", "验收集")}</small>
          <strong>{check.total ? check.passed + "/" + check.total : "—"}</strong>
        </div>
        <div>
          <small>{t("Mean generation", "平均生成时间")}</small>
          <strong>{m.meanMs.toFixed(1)} ms</strong>
        </div>
      </div>
      <h3>{t("Instructions", "指令")}</h3>
      <div class="preview-surface text-wrap">{p.instruction}</div>
      <p>
        {t("Measured learning tokens", "已测得的学习集 token")} · {m.measured ? m.tokens : "—"} (
        {m.measured}/{m.total})
      </p>
      {p.engine === "local" && (
        <Hint>
          {t(
            "This engine uses label definitions, passages and examples. Natural-language instructions apply only to a language model.",
            "内置引擎依据标签定义、段落与示例做判断。自然语言指令仅供大模型使用。",
          )}
        </Hint>
      )}
    </>
  );
}
function Leaderboard({ run }: { run: Trial }) {
  const { t, open } = useStudio();
  return (
    <section class="card section leaderboard">
      <div class="flow-heading">
        <h2>{t("Strategy comparison", "方案对比")}</h2>
        <span class="meta-note">{t("Selected on learning cases only", "选型只使用学习集")}</span>
      </div>
      <div class="strategy-grid colnames">
        <span>{t("Strategy", "方案")}</span>
        <span>{t("Learn", "学习")}</span>
        <span>{t("Holdout", "验收")}</span>
        <span>{t("Critical misses", "关键失败")}</span>
        <span>{t("Mean latency", "平均耗时")}</span>
        <span />
      </div>
      {run.variants.map((v) => {
        const a = metric(v.outcomes, run.cases, "learn"),
          b = metric(v.outcomes, run.cases, "holdout");
        const picked = run.selected === v.id;
        return (
          <button
            key={v.id}
            class={"strategy-grid data-row" + (picked ? " winner" : "")}
            onClick={() => open(<Strategy v={v} run={run} />)}
          >
            <span class="strategy-name">
              {tag(v.name, t)}{" "}
              {picked && (
                <span class="badge purple">
                  <Sparkles />
                  {t("Selected", "入选")}
                </span>
              )}
            </span>
            <span class="gauge">
              <Meter value={a} alt={!picked} />
              {a.passed}/{a.total}
            </span>
            <span>{b.total ? b.passed + "/" + b.total : "—"}</span>
            <span>{b.total ? b.criticalFailures : "—"}</span>
            <span>{a.total ? a.meanMs.toFixed(1) + " ms" : "—"}</span>
            <ArrowUpRight />
          </button>
        );
      })}
    </section>
  );
}
function Compare({ c, a, b }: { c: TestCase; a: Outcome; b: Outcome }) {
  const { t } = useStudio();
  return (
    <>
      <Title>{t("Compare predictions", "对比预测")}</Title>
      <div class="preview-surface text-wrap">{c.input}</div>
      <p class="text-wrap">
        {t("Expected", "预期")} · <strong>{c.expected}</strong>
        {c.critical ? " · " + t("Critical", "关键") : ""}
      </p>
      <div class="columns compare">
        {[a, b].map((o, i) => (
          <div key={i} class="stack">
            <h3>
              {i ? t("Candidate", "候选版") : t("Baseline", "基准版")}
              <span class={"badge " + (o.pass ? "green" : "red")}>
                {o.pass ? t("Pass", "通过") : t("Fail", "失败")}
              </span>
            </h3>
            <strong class="reply">{o.prediction.answer}</strong>
            {o.reasons.length > 0 && (
              <p class="bad-text">{o.reasons.map((k) => why(k, t)).join(", ")}</p>
            )}
            <Evidence pred={o.prediction} />
          </div>
        ))}
      </div>
    </>
  );
}
function Results({ run }: { run: Trial }) {
  const { open, t } = useStudio();
  const [filter, set] = useState("all"),
    [query, search] = useState("");
  const base = run.variants[0],
    winner = run.variants.find((v) => v.id === run.selected)!;
  const all = run.cases
    .filter((c) => c.split === "holdout")
    .map((c) => {
      const a = base.outcomes.find((r) => r.caseId === c.id)!,
        b = winner.outcomes.find((r) => r.caseId === c.id)!;
      return { c, a, b, state: a.pass ? (b.pass ? "kept" : "regressed") : b.pass ? "fixed" : "failed" };
    });
  const opts = [
    ["all", t("All", "全部")],
    ["fixed", t("Fixed", "修复")],
    ["regressed", t("Regressed", "退步")],
    ["failed", t("Still failing", "仍未通过")],
  ];
  const rows = all.filter(
    (r) =>
      (filter === "all" || r.state === filter) && r.c.input.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <section id="holdout-cases" class="card section results">
      <div class="flow-heading">
        <h2>{t("Holdout cases", "验收案例")}</h2>
        <div class="actions">
          <label class="search">
            <Search />
            <input
              aria-label={t("Search holdout", "搜索验收案例")}
              placeholder={t("Search", "搜索")}
              value={query}
              onInput={(e) => search(e.currentTarget.value)}
            />
          </label>
          <select
            value={filter}
            aria-label={t("Filter outcomes", "筛选结果")}
            onChange={(e) => set(e.currentTarget.value)}
          >
            {opts.map(([v, n]) => (
              <option key={v} value={v}>
                {n} ({v === "all" ? all.length : all.filter((r) => r.state === v).length})
              </option>
            ))}
          </select>
        </div>
      </div>
      <div class="case-grid colnames">
        <span>{t("Input", "输入")}</span>
        <span>{t("Baseline", "基准版")}</span>
        <span>{t("Candidate", "候选版")}</span>
        <span>{t("Result", "结果")}</span>
        <span />
      </div>
      {rows.map(({ c, a, b, state }) => (
        <button
          key={c.id}
          class="case-grid data-row"
          onClick={() => open(<Compare c={c} a={a} b={b} />, true)}
        >
          <span>{c.input}</span>
          {[a, b].map((o, i) => (
            <span key={i} class="answer-mini">
              {o.pass ? <Check class="good-text" /> : <X class="bad-text" />}
              <span>{o.prediction.answer}</span>
            </span>
          ))}
          <span class={"badge " + (state === "fixed" ? "green" : state === "kept" ? "neutral" : "red")}>
            {opts.find((k) => k[0] === state)?.[1] ?? t("Kept", "保持正确")}
          </span>
          <ArrowUpRight />
        </button>
      ))}
      {!rows.length && <p class="empty-line">{t("No matching cases.", "没有匹配的案例。")}</p>}
    </section>
  );
}
export function Experiments() {
  const { ws, t, p, open, zh, act, busy, go } = useStudio();
  const [picked, pick] = useState("");
  const run = ws.runs.find((r) => r.id === picked) ?? ws.runs[0];
  const active = ws.runs.some((r) => ["queued", "running"].includes(r.status));
  const begin = () => {
    pick("");
    open(<NewExperiment />);
  };
  const header = (
    <Head
      title={t("Experiments", "实验室")}
      sub={t("Compare strategies before shipping a new version.", "对比候选方案，确认改进后再发布。")}
      actions={
        <>
          {run?.gate && (
            <button onClick={() => open(<SaveReport run={run} />)}>
              <Download />
              {t("Scorecard", "验收报告")}
            </button>
          )}
          <button class="primary" onClick={begin} disabled={active}>
            <Plus />
            {t("New experiment", "新建实验")}
          </button>
        </>
      }
    />
  );
  if (!run)
    return (
      <>
        {header}
        <div class="card">
          <Blank
            title={t("Ready for a first run?", "开始第一次实验")}
            detail={t(
              "Prepare at least two learning cases and two holdout cases.",
              "至少准备两条学习案例和两条验收案例。",
            )}
            action={
              <button onClick={() => go("cases")}>
                {t("Edit test cases", "编辑测试案例")}
                <ArrowRight />
              </button>
            }
          />
        </div>
      </>
    );
  const info = progress(run);
  const running = ["queued", "running"].includes(run.status);
  const winner = run.variants.find((v) => v.id === run.selected);
  return (
    <>
      {header}
      <div class="run-bar">
        <span class="run-caption">
          <FlaskConical />{" "}
          <select
            aria-label={t("Experiment history", "实验历史")}
            value={picked}
            onChange={(e) => pick(e.currentTarget.value)}
          >
            {ws.runs.map((r, i) => (
              <option key={r.id} value={i === 0 ? "" : r.id}>
                {t("Run", "实验")} {idNum(ws.runs.length - i)} · {languageDate(r.created, zh)}
              </option>
            ))}
          </select>
        </span>
        <i class="sep" />
        <span>
          {t("Draft", "草稿")} {run.revision}
        </span>
        <i class="sep" />
        <span>
          {run.cases.filter((c) => c.split === "learn").length} {t("learn", "学习")} ·{" "}
          {run.cases.filter((c) => c.split === "holdout").length} {t("holdout", "验收")}
        </span>
        <span class="spacer" />
        <span class="status">
          {run.status === "complete" ? (
            <>
              <CircleCheck />
              {t("Complete", "已完成")}
            </>
          ) : running ? (
            t("In progress", "进行中")
          ) : (
            t("Stopped", "已停止")
          )}
        </span>
      </div>
      {run.gate && winner ? (
        <div class="hero-grid card">
          <Flow run={run} />
          <GateCard run={run} />
        </div>
      ) : (
        <section class="card section stack">
          <div class="flow-heading">
            <h2>
              {
                {
                  learn: t("Evaluating learning cases", "评估学习案例"),
                  rewrite: t("Writing new instructions", "改写指令"),
                  holdout: t("Checking the holdout", "独立验收"),
                  complete: t("Done", "已完成"),
                }[run.stage]
              }
            </h2>
            <button
              disabled={busy}
              onClick={() => act({ type: running ? "pause" : "resume", id: p.id, runId: run.id })}
            >
              {running ? (
                <>
                  <Pause />
                  {t("Pause", "暂停")}
                </>
              ) : (
                <>
                  <Play />
                  {t("Resume", "继续")}
                </>
              )}
            </button>
          </div>
          <progress max="1" value={info.fraction} aria-label={t("Experiment progress", "实验进度")} />
          <p>
            {info.count} {t("predictions saved", "条预测已保存")} · {t("up to", "预计最多")} {info.total}
          </p>
          {run.error && <Hint warn>{run.error}</Hint>}
        </section>
      )}
      <Leaderboard run={run} />
      {run.gate && winner && (
        <>
          {!!run.gate.blockers.length && (
            <Hint warn>
              {run.gate.blockers.map((b) => blocker(b, t)).join(" · ")}.{" "}
              {t(
                "Add new learning examples or revise the app before testing again.",
                "可加入新的学习示例或调整应用后重新实验。",
              )}
            </Hint>
          )}
          <Results key={run.id} run={run} />
        </>
      )}
      <p class="note">
        <Info />
        {t(
          "A holdout can lose its value after repeated tuning. Refresh it with new examples before a consequential release.",
          "反复调优会削弱验收集的独立性。用于重要任务前，请补充全新的独立案例。",
        )}
      </p>
    </>
  );
}
