import { useState } from "preact/hooks";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  Copy,
  Download,
  FlaskConical,
  History,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  Send,
  SquareTerminal,
  StopCircle,
} from "lucide-preact";
import type { Prediction, Release, Trace } from "../src/core/types.ts";
import { Blank, Code, Head, Hint, Title, fmt, languageDate, saveFile, useStudio } from "./ui.tsx";
import { EditCase } from "./cases.tsx";

export function Evidence({ pred }: { pred: Prediction }) {
  const { t } = useStudio();
  const { usage } = pred;
  return (
    <div class="evidence">
      <div class="tiny-meta">
        <Clock3 />
        {pred.ms} ms{" "}
        {usage.input != null && (
          <span>
            {usage.input} in · {usage.output ?? "?"} out · {usage.cached ?? "?"} cached
          </span>
        )}
      </div>
      {!!pred.ranking.length && (
        <details open>
          <summary>{t("Retrieval scores", "检索分值")}</summary>
          <div class="rank">
            {pred.ranking.slice(0, 6).map((r) => (
              <div key={r.label}>
                <span>{r.label}</span>
                <i>
                  <i style={{ width: fmt(r.score / Math.max(0.001, pred.ranking[0].score)) }} />
                </i>
                <code>{r.score.toFixed(3)}</code>
              </div>
            ))}
          </div>
          <small>
            {t(
              "Relative evidence weights, not confidence scores.",
              "这些数值是相对检索权重，不能当成正确概率。",
            )}
          </small>
        </details>
      )}
      {!!pred.evidence.length && (
        <details open>
          <summary>
            {t("Retrieved passages", "检索段落")} · {pred.evidence.length}
          </summary>
          {pred.evidence.map((e) => (
            <div class="citation" key={e.id}>
              <b>
                [{e.id}] {e.title}
              </b>
              <div>{e.text}</div>
            </div>
          ))}
        </details>
      )}
      {!!pred.examples.length && (
        <details open>
          <summary>
            {t("Matched examples", "匹配的示例")} · {pred.examples.length}
          </summary>
          {pred.examples.map((e) => (
            <div class="citation" key={e.input}>
              <div>{e.input}</div>
              <b>→ {e.expected}</b>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
function AddTest({ trace }: { trace: Trace }) {
  const { t, open, p } = useStudio();
  const current = p.cases.find((c) => c.input.trim().toLowerCase() === trace.input.trim().toLowerCase());
  return (
    <button
      onClick={() =>
        open(<EditCase existing={current} input={trace.input} result={trace.prediction.answer} />)
      }
    >
      <Plus />
      {current ? t("Edit existing case", "编辑已有案例") : t("Turn into test", "转为测试")}
    </button>
  );
}
function Reply({ trace }: { trace: Trace }) {
  const { t, notify } = useStudio();
  return (
    <div class="stack">
      <div class="reply">{trace.prediction.answer}</div>
      <div class="actions">
        <AddTest trace={trace} />
        <button
          class="icon"
          aria-label={t("Copy answer", "复制回答")}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(trace.prediction.answer);
              notify(t("Copied", "已复制"));
            } catch {
              notify(t("Use manual copy.", "请手动复制。"), true);
            }
          }}
        >
          <Copy />
        </button>
      </div>
      <Evidence pred={trace.prediction} />
    </div>
  );
}
export function Playground() {
  const { p, t, ws, act, active, busy, session, go } = useStudio();
  const [live, select] = useState(!!active);
  const [input, type] = useState("");
  const [record, show] = useState<Trace | null>(null);
  const pipeline = live && active ? active.pipeline : p.pipeline;
  const m = session.models.find((x) => x.id === pipeline.engine);
  const latest = record ?? ws.traces.find((x) => (live ? x.releaseId === active?.id : !x.releaseId));
  const send = async () => {
    if (!input.trim() || busy) return;
    const result = await act({ type: "predict", id: p.id, live, input });
    if (result) show(result.current.traces[0]);
  };
  return (
    <>
      <Head
        title={t("Playground", "调试台")}
        sub={t(
          "Try a real request. Save a correction as a reusable test.",
          "发送一次真实请求，把纠错结果保存为可重复的测试。",
        )}
        actions={
          <button onClick={() => go("traces")}>
            <History />
            {t("Request history", "历史记录")}
          </button>
        }
      />
      <div class="columns top">
        <section class="card section stack">
          <div class="flow-heading">
            <h2>{t("Input", "输入")}</h2>
            <div class="tabs">
              <button
                aria-pressed={!live}
                onClick={() => {
                  select(false);
                  show(null);
                }}
              >
                {t("Draft", "草稿")}
              </button>
              <button
                aria-pressed={live}
                disabled={!active}
                onClick={() => {
                  select(true);
                  show(null);
                }}
              >
                {t("Live", "已发布")}
                {active ? " v" + active.sequence : ""}
              </button>
            </div>
          </div>
          <div class="tiny-meta">
            <Activity />
            {m?.name ?? t("Model unavailable", "模型不可用")}
          </div>
          <textarea
            value={input}
            rows={8}
            aria-label={t("Message", "消息")}
            placeholder={t("Enter a new request…", "输入新的请求…")}
            onInput={(e) => type(e.currentTarget.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") send();
            }}
          />
          <div class="actions end">
            <small>{input.length}/3500</small>
            <button
              class="primary"
              disabled={!m || busy || !input.trim() || input.length > 3500}
              onClick={send}
            >
              <Send />
              {busy ? t("Running…", "运行中…") : t("Run prediction", "运行预测")}
            </button>
          </div>
          {m?.remote && (
            <Hint warn>
              {t("This request will be sent to an external provider.", "这次请求将发送至外部模型服务。")}
            </Hint>
          )}
          {!!p.cases.length && (
            <>
              <h3>{t("Try a case", "试用案例")}</h3>
              <div class="suggestions">
                {p.cases
                  .filter((c) => c.split === "holdout")
                  .slice(0, 4)
                  .map((c) => (
                    <button key={c.id} onClick={() => type(c.input)}>
                      <span>{c.input}</span>
                      <ArrowUpRight />
                    </button>
                  ))}
              </div>
            </>
          )}
        </section>
        <section class="card section stack">
          <div class="flow-heading">
            <h2>{t("Latest result", "最近一次结果")}</h2>
            {latest && (
              <span class="badge neutral">
                {latest.releaseId ? t("Release", "发布版") : t("Draft", "草稿")}
              </span>
            )}
          </div>
          {latest ? (
            <>
              <p class="text-wrap">{latest.input}</p>
              <Reply trace={latest} />
            </>
          ) : (
            <Blank
              title={t("Awaiting an input", "等待输入")}
              detail={t(
                "Look inside the predicted answer, nearest examples and retrieved sources.",
                "在这里查看预测答案、相近示例和检索资料。",
              )}
            />
          )}
        </section>
      </div>
      <p class="note">
        <BookOpen />
        {t(
          "Requests are logged with text and evidence in this workspace. Remove private information before sharing your data.",
          "本工作区会记录请求内容与检索证据，分享前请先删除隐私信息。",
        )}
      </p>
    </>
  );
}
function TracePanel({ trace }: { trace: Trace }) {
  const { t, zh } = useStudio();
  return (
    <>
      <Title>{t("Request details", "请求详情")}</Title>
      <small>
        {languageDate(trace.created, zh)} · {trace.id.slice(0, 8)}
      </small>
      <div class="preview-surface text-wrap">{trace.input}</div>
      <Reply trace={trace} />
    </>
  );
}
export function Traces() {
  const { ws, p, t, open, act, go, busy, zh } = useStudio();
  const [query, search] = useState("");
  const rows = ws.traces.filter((r) =>
    (r.input + r.prediction.answer).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <Head
        title={t("Traces", "运行记录")}
        sub={t(
          "Inspect the 40 most recent playground and API requests.",
          "回看最近 40 次调试台和 API 请求。",
        )}
        actions={
          <>
            <button disabled={busy} onClick={() => act({ type: "open", id: p.id })}>
              <RefreshCw />
              {t("Refresh", "刷新")}
            </button>
            <button class="primary" onClick={() => go("play")}>
              {t("Playground", "调试台")}
              <ArrowRight />
            </button>
          </>
        }
      />
      <section class="card section">
        <div class="flow-heading">
          <h2>{t("Request history", "请求历史")}</h2>
          <input
            class="compact"
            placeholder={t("Filter requests", "检索请求")}
            aria-label={t("Filter requests", "检索请求")}
            value={query}
            onInput={(e) => search(e.currentTarget.value)}
          />
        </div>
        <div class="trace-grid colnames">
          <span>{t("Time", "时间")}</span>
          <span>{t("Request", "请求")}</span>
          <span>{t("Output", "回答")}</span>
          <span>{t("Source", "来源")}</span>
          <span>{t("Latency", "耗时")}</span>
          <span />
        </div>
        {rows.map((r) => {
          const version = ws.releases.find((v) => v.id === r.releaseId);
          return (
            <button
              key={r.id}
              class="trace-grid data-row"
              onClick={() => open(<TracePanel trace={r} />)}
            >
              <span>{languageDate(r.created, zh)}</span>
              <span>{r.input}</span>
              <span>{r.prediction.answer}</span>
              <span class="badge neutral">
                {!r.releaseId
                  ? t("Draft", "草稿")
                  : version
                    ? "v" + version.sequence
                    : r.releaseId.slice(0, 7)}
              </span>
              <span>{r.prediction.ms} ms</span>
              <ChevronRight />
            </button>
          );
        })}
        {!rows.length && (
          <Blank
            title={t("No matching requests", "暂时没有匹配的请求")}
            detail={t("Run a prediction to see its trace here.", "运行一次预测即可查看详情。")}
          />
        )}
      </section>
    </>
  );
}
function SwitchRelease({ target }: { target: Release | null }) {
  const { t, p, act, close, busy } = useStudio();
  return (
    <>
      <Title>
        {target
          ? t("Activate version ", "启用版本 ") + target.sequence
          : t("Stop serving this app?", "暂停应用服务？")}
      </Title>
      <p>
        {target
          ? t(
              "New requests will use the frozen model settings, sources and examples from this version. This does not change the draft.",
              "新请求将使用该版本冻结的模型设置、资料与示例。当前草稿保持不变。",
            )
          : t(
              "The endpoint stops accepting new predictions. All saved versions are available for reactivation.",
              "接口将停止接收新的预测请求。已有版本可以重新启用。",
            )}
      </p>
      <footer>
        <button onClick={close}>{t("Cancel", "取消")}</button>
        <button
          class="primary"
          disabled={busy}
          onClick={async () => {
            if (
              await act(
                { type: "switch", id: p.id, from: p.live, releaseId: target?.id ?? null },
                t("Release updated", "发布状态已更新"),
              )
            )
              close();
          }}
        >
          {target ? t("Activate", "启用") : t("Stop serving", "停止服务")}
        </button>
      </footer>
    </>
  );
}
function Version({ r }: { r: Release }) {
  const { t, session } = useStudio();
  return (
    <>
      <Title>
        {t("Release", "发布版本")} v{r.sequence}
      </Title>
      <p>
        {session.models.find((m) => m.id === r.pipeline.engine)?.name ?? r.pipeline.engine} ·{" "}
        {r.pipeline.task} · {r.examples.length} {t("learning examples", "条学习示例")}
      </p>
      <div class="preview-surface text-wrap">{r.pipeline.instruction}</div>
      <p>
        {t("Holdout", "验收结果")} · {r.metric.passed}/{r.metric.total} · {t("Draft", "草稿")}{" "}
        {r.revision}
      </p>
      <Hint warn>
        {t(
          "The recipe includes full source texts, instructions and learning examples. Keep this private.",
          "配方含资料全文、指令和学习示例，请妥善保管。",
        )}
      </Hint>
      <footer>
        <button
          onClick={() =>
            saveFile(
              "release-v" + r.sequence + ".json",
              JSON.stringify(
                { format: "agentjetty/recipe-v1", pipeline: r.pipeline, examples: r.examples },
                null,
                2,
              ),
            )
          }
        >
          <Download />
          {t("Export recipe", "导出配方")}
        </button>
      </footer>
    </>
  );
}
export function Releases() {
  const { t, p, ws, sandbox, active, go, open, zh } = useStudio();
  const [lang, choose] = useState("python");
  const url =
    (sandbox ? "http://127.0.0.1:4389" : location.origin) +
    "/v1/apps/" +
    (sandbox ? "APP_ID" : p.id) +
    "/predict";
  const body = JSON.stringify({ input: p.cases[0]?.input.slice(0, 120) ?? "Hello" });
  const python = `import json, os, urllib.request

req = urllib.request.Request(
    "${url}",
    data=${JSON.stringify(body)}.encode(),
    headers={"Content-Type": "application/json",
             "Authorization": "Bearer " + os.environ["JETTY_TOKEN"]},
)
with urllib.request.urlopen(req, timeout=120) as response:
    print(json.load(response)["answer"])`;
  const js = `const response = await fetch("${url}", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Authorization": "Bearer " + process.env.JETTY_TOKEN
  },
  body: JSON.stringify(${body})
});
if (!response.ok) throw Error("HTTP " + response.status);
console.log((await response.json()).answer);`;
  return (
    <>
      <Head
        title={t("Releases", "版本发布")}
        sub={t(
          "Switch between verified snapshots without touching the draft.",
          "在已验收的版本间切换，当前草稿保持不变。",
        )}
        actions={
          <button onClick={() => go("experiments")}>
            <FlaskConical />
            {t("Experiments", "实验室")}
          </button>
        }
      />
      {!active ? (
        <div class="card">
          <Blank
            title={t("No live version", "当前没有启用的版本")}
            detail={t(
              "Publish a passing candidate from Experiments or activate an earlier version below.",
              "从实验室发布一个通过验收的候选版，或在下方启用已有版本。",
            )}
            action={
              <button class="primary" onClick={() => go("experiments")}>
                <ArrowRight />
                {t("View experiments", "查看实验")}
              </button>
            }
          />
        </div>
      ) : (
        <section class="card section stack">
          <div class="flow-heading">
            <h2>
              <span class="tile">
                <Rocket />
              </span>
              v{active.sequence} · {p.name}{" "}
              <span class="badge green">
                <CircleCheck />
                {sandbox ? t("Sandbox", "沙盒") : t("Live", "已启用")}
              </span>
            </h2>
            <div class="actions">
              <button onClick={() => open(<SwitchRelease target={null} />)}>
                <StopCircle />
                {t("Stop", "停用")}
              </button>
              <button class="primary" onClick={() => go("play")}>
                {t("Try live", "试用发布版")}
                <ArrowRight />
              </button>
            </div>
          </div>
          {sandbox ? (
            <Hint>
              {t(
                "This version runs in the Playground. The example below is for a local installation. Import the app and publish there to get a working endpoint.",
                "该版本可在调试台使用。下方代码供本地安装后参考。导入应用并在本地发布即可获取实际接口。",
              )}
            </Hint>
          ) : (
            <Hint>
              {t(
                "Run node bin/agentjetty.ts token locally. Set the returned secret as JETTY_TOKEN on the client. Keep it out of source control.",
                "在本机运行 node bin/agentjetty.ts token，将返回的密钥设置为客户端环境变量 JETTY_TOKEN，请勿提交到代码仓库。",
              )}
            </Hint>
          )}
          <div class="flow-heading">
            <h3>
              <SquareTerminal />
              {t("Call the API", "调用接口")}
            </h3>
            <div class="tabs">
              <button aria-pressed={lang === "python"} onClick={() => choose("python")}>
                Python
              </button>
              <button aria-pressed={lang === "node"} onClick={() => choose("node")}>
                Node.js
              </button>
            </div>
          </div>
          <Code text={lang === "python" ? python : js} />
        </section>
      )}
      {!!ws.releases.length && (
        <section class="card section">
          <h2>
            <History />
            {t("Release history", "发布历史")}
          </h2>
          {ws.releases.map((r) => (
            <div key={r.id} class="release-row">
              <button class="quiet" onClick={() => open(<Version r={r} />)}>
                v{r.sequence}
                <ArrowUpRight />
              </button>
              <span class="grow">
                {languageDate(r.created, zh)} · {fmt(r.metric.rate)}
              </span>
              {active?.id === r.id ? (
                <span class="badge green">
                  <Check />
                  {t("Active", "当前启用")}
                </span>
              ) : (
                <button onClick={() => open(<SwitchRelease target={r} />)}>
                  <RotateCcw />
                  {t("Activate", "切换至此版")}
                </button>
              )}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
