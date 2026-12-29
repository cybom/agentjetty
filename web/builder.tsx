import { useState } from "preact/hooks";
import { BookOpen, Braces, Check, Download, Headset, Plus, Save, Trash2, Upload } from "lucide-preact";
import { blueprint, parseJSON, serializeApp } from "../src/core/format.ts";
import { extraction, handbook, support } from "../src/core/samples.ts";
import { fold } from "../src/core/types.ts";
import type { Blueprint, Pipeline } from "../src/core/types.ts";
import { Field, Head, Hint, Title, explainError, fileText, saveFile, useStudio } from "./ui.tsx";

export function NewApp() {
  const { t, session, act, go, zh, busy, sandbox } = useStudio();
  const [kind, choose] = useState("route"),
    [name, setName] = useState("");
  const [code, set] = useState(""),
    [err, fail] = useState(""),
    [cn, locale] = useState(zh);
  const model = session.models.find((m) => m.id !== "local");
  const presets = [
    [
      "route",
      Headset,
      t("Support routing", "工单分流"),
      t("Four labels and 32 example requests.", "4 个分类标签和 32 条示例请求。"),
    ],
    [
      "answer",
      BookOpen,
      t("Knowledge assistant", "知识库助手"),
      t("Source retrieval with citation checks.", "检索原文并核对引用编号。"),
    ],
    [
      "extract",
      Braces,
      t("Structured extraction", "结构化提取"),
      model
        ? t("Extract a JSON order from text.", "从文字中提取 JSON 订单。")
        : t("Connect a language model first.", "请先在本地接入大模型。"),
    ],
    [
      "blank",
      Plus,
      t("Blank classifier", "空白分类器"),
      t("Start with your own labels and cases.", "从自己的分类和案例开始。"),
    ],
    [
      "import",
      Upload,
      t("Import app", "导入应用"),
      t("Open an AgentJetty JSON blueprint.", "打开 AgentJetty 应用 JSON。"),
    ],
  ] as const;
  const submit = async () => {
    try {
      let b: Blueprint;
      if (kind === "import") b = blueprint(parseJSON(code));
      else if (kind === "answer") b = handbook(cn);
      else if (kind === "extract" && model) b = extraction(model.id, cn);
      else {
        b = support(cn);
        if (kind === "blank") {
          b.name = t("New classifier", "新分类器");
          b.cases = [];
          b.pipeline.labels = cn
            ? [
                { name: "问题", description: "询问如何完成任务" },
                { name: "反馈", description: "提出体验建议" },
              ]
            : [
                { name: "Question", description: "Help with a task" },
                { name: "Feedback", description: "A product suggestion" },
              ];
          b.pipeline.instruction = t("Choose the most relevant label.", "选择最相关的标签。");
        }
      }
      if (name.trim()) b.name = name.trim();
      if (await act({ type: "create", blueprint: b }, t("App created", "应用创建完成"))) go("builder");
    } catch (e) {
      fail(explainError(e));
    }
  };
  return (
    <>
      <Title>{t("New app", "新建应用")}</Title>
      <div class="presets">
        {presets.map(([key, Icon, title, sub]) => (
          <button
            key={key}
            disabled={key === "extract" && !model}
            aria-pressed={kind === key}
            onClick={() => {
              choose(key);
              fail("");
            }}
          >
            <Icon />
            <span>
              <b>{title}</b>
              <small>{sub}</small>
            </span>
            {kind === key && <Check />}
          </button>
        ))}
      </div>
      {kind === "import" ? (
        <>
          <Field title={t("Choose an app file", "选择应用文件")}>
            <input
              type="file"
              accept=".json"
              onChange={async (e) => {
                try {
                  const f = e.currentTarget.files?.[0];
                  if (f) set(await fileText(f));
                } catch (e) {
                  fail(explainError(e));
                }
              }}
            />
          </Field>
          <Hint>
            {t(
              "An app never sets your provider or credentials. Model IDs must match the installation.",
              "导入应用不会修改模型地址或密钥。模型编号须与本机配置相符。",
            )}
          </Hint>
        </>
      ) : (
        <div class="columns">
          <Field title={t("Name", "名称")}>
            <input
              value={name}
              placeholder={t("Use template name", "使用模板名称")}
              maxLength={65}
              onInput={(e) => setName(e.currentTarget.value)}
            />
          </Field>
          <Field title={t("Template language", "模板语言")}>
            <select value={cn ? "zh" : "en"} onChange={(e) => locale(e.currentTarget.value === "zh")}>
              <option value="en">English</option>
              <option value="zh">简体中文</option>
            </select>
          </Field>
        </div>
      )}
      {sandbox && (
        <small>
          {t(
            "Sandbox apps last until you reload. Export an app to keep it.",
            "沙盒应用只在当前页面有效。请导出应用以保存。",
          )}
        </small>
      )}
      {err && (
        <p class="inline-error" role="alert">
          {err}
        </p>
      )}
      <footer>
        <button class="primary" onClick={submit} disabled={busy || (kind === "import" && !code)}>
          <Plus />
          {t("Create app", "创建应用")}
        </button>
      </footer>
    </>
  );
}

function ExportApp({ data }: { data: Blueprint }) {
  const { t, close } = useStudio();
  return (
    <>
      <Title>{t("Export app", "导出应用")}</Title>
      <Hint warn>
        {t(
          "This file contains all instructions, sources, learning and holdout cases. It excludes keys, request history and releases. Store it privately.",
          "文件包含全部指令、资料、学习集和验收集。不含密钥、请求历史或发布版本。请注意保密。",
        )}
      </Hint>
      <footer>
        <button
          class="primary"
          onClick={() => {
            saveFile("app.jetty.json", JSON.stringify(serializeApp(data), null, 2) + "\n");
            close();
          }}
        >
          <Download />
          {t("Download blueprint", "下载应用配置")}
        </button>
      </footer>
    </>
  );
}

export function Builder() {
  const { p, t, session, act, dirty, busy, go, open, notify } = useStudio();
  const [draft, update] = useState<Blueprint>(() => structuredClone(serializeApp(p)));
  const [changed, mark] = useState(false);
  const flow = draft.pipeline;
  const model = session.models.find((x) => x.id === flow.engine);
  const change = (patch: Partial<Blueprint>) => {
    update({ ...draft, ...patch });
    dirty(true);
    mark(true);
  };
  const config = (patch: Partial<Pipeline>) => change({ pipeline: { ...flow, ...patch } });
  const label = (i: number, key: "name" | "description", value: string) => {
    const before = flow.labels[i].name;
    const labels = flow.labels.map((l, j) => (i === j ? { ...l, [key]: value } : l));
    const cases =
      key === "name"
        ? draft.cases.map((c) => (fold(c.expected) === fold(before) ? { ...c, expected: value } : c))
        : draft.cases;
    change({ pipeline: { ...flow, labels }, cases });
  };
  const source = (index: number, key: "title" | "text", value: string) =>
    config({ sources: flow.sources.map((s, j) => (index === j ? { ...s, [key]: value } : s)) });
  const commit = async () => {
    const result = await act(
      { type: "save", id: p.id, revision: p.revision, blueprint: draft },
      t("Draft saved", "草稿已保存"),
    );
    if (result) {
      dirty(false);
      mark(false);
      update(serializeApp(result.current.project));
    }
  };
  const loadSources = async (files: FileList | null) => {
    if (!files?.length) return;
    try {
      const chosen = Array.from(files);
      if (chosen.length + flow.sources.length > 32 || chosen.reduce((n, f) => n + f.size, 0) > 1200000)
        throw Error(t("Choose fewer or smaller source files.", "请减少资料数量或文件大小。"));
      const added = await Promise.all(
        chosen.map(async (f) => ({ title: f.name, text: await fileText(f, 1200000) })),
      );
      config({ sources: [...flow.sources, ...added] });
    } catch (e) {
      notify(explainError(e), true);
    }
  };
  const steps = [
    t("Input", "输入"),
    flow.sources.length ? t("Retrieve", "检索") : t("Examples", "示例"),
    model?.id === "local" ? t("Local engine", "内置引擎") : t("Language model", "大模型"),
    t("Output", "输出"),
  ];
  return (
    <>
      <Head
        title={t("App builder", "应用编排")}
        sub={
          t("Draft ", "草稿 ") + p.revision + (changed ? t(" · Unsaved changes", " · 更改未保存") : "")
        }
        actions={
          <>
            <button disabled={changed} onClick={() => open(<ExportApp data={draft} />)}>
              <Download />
              {t("Export app", "导出应用")}
            </button>
            <button class="primary" onClick={commit} disabled={busy || !changed}>
              <Save />
              {t("Save draft", "保存草稿")}
            </button>
          </>
        }
      />
      <div class="pipeline card">
        {steps.map((s, i) => (
          <div key={s}>
            <span>{i + 1}</span>
            {s}
          </div>
        ))}
      </div>
      <div class="builder-grid">
        <div class="stack">
          <section class="card section stack">
            <h2>{t("Task and instructions", "任务与指令")}</h2>
            <Field title={t("App name", "应用名称")}>
              <input
                maxLength={65}
                value={draft.name}
                onInput={(e) => change({ name: e.currentTarget.value })}
              />
            </Field>
            <Field
              title={t("System instructions", "系统指令")}
              hint={t(
                "These instructions are sent only when a language model is selected.",
                "仅当选择语言模型时，系统才会发送这些指令。",
              )}
            >
              <textarea
                rows={5}
                value={flow.instruction}
                onInput={(e) => config({ instruction: e.currentTarget.value })}
              />
            </Field>
            {flow.task === "route" && (
              <>
                <h3>{t("Routing labels", "分类标签")}</h3>
                {flow.labels.map((l, i) => {
                  const used = draft.cases.some((c) => fold(c.expected) === fold(l.name));
                  return (
                    <div key={i} class="label-row">
                      <input
                        aria-label={t("Label ", "标签 ") + (i + 1)}
                        value={l.name}
                        maxLength={64}
                        onInput={(e) => label(i, "name", e.currentTarget.value)}
                      />
                      <textarea
                        aria-label={t("Definition ", "定义 ") + (i + 1)}
                        rows={2}
                        value={l.description}
                        onInput={(e) => label(i, "description", e.currentTarget.value)}
                      />
                      <button
                        class="icon quiet"
                        aria-label={t("Delete label ", "删除标签 ") + (i + 1)}
                        disabled={used || flow.labels.length <= 2}
                        title={
                          used
                            ? t("Remove its test cases first.", "请先移除使用该标签的测试。")
                            : t("Delete label", "删除标签")
                        }
                        onClick={() => config({ labels: flow.labels.filter((_, j) => j !== i) })}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  );
                })}
                <button
                  class="compact"
                  onClick={() => config({ labels: [...flow.labels, { name: "", description: "" }] })}
                >
                  <Plus />
                  {t("Add label", "添加标签")}
                </button>
              </>
            )}
          </section>
          <section class="card section stack">
            <div class="flow-heading">
              <h2>
                <BookOpen />
                {t("Knowledge", "知识库")} <span class="badge neutral">{flow.sources.length}</span>
              </h2>
              <button onClick={() => config({ sources: [...flow.sources, { title: "", text: "" }] })}>
                <Plus />
                {t("Add text", "添加文本")}
              </button>
            </div>
            <Field
              title={t("Import text or Markdown", "导入文本或 Markdown")}
              hint={t(
                "32 documents, 280,000 characters total. Only selected passages are sent to a connected model.",
                "最多 32 份资料，共 28 万字符。只有选中的段落会发送给所接入的模型。",
              )}
            >
              <input
                type="file"
                accept=".txt,.md,.markdown"
                multiple
                onChange={(e) => {
                  void loadSources(e.currentTarget.files);
                  e.currentTarget.value = "";
                }}
              />
            </Field>
            {flow.sources.map((s, i) => (
              <div key={i} class="source-block stack">
                <div class="actions">
                  <input
                    aria-label={t("Title ", "资料标题 ") + (i + 1)}
                    value={s.title}
                    placeholder={t("Source title", "资料标题")}
                    onInput={(e) => source(i, "title", e.currentTarget.value)}
                  />
                  <button
                    class="icon"
                    aria-label={t("Remove source ", "移除资料 ") + (i + 1)}
                    onClick={() => config({ sources: flow.sources.filter((_, j) => j !== i) })}
                  >
                    <Trash2 />
                  </button>
                </div>
                <textarea
                  aria-label={t("Content ", "资料内容 ") + (i + 1)}
                  rows={5}
                  value={s.text}
                  onInput={(e) => source(i, "text", e.currentTarget.value)}
                />
              </div>
            ))}
          </section>
        </div>
        <aside class="card section stack">
          <h2>{t("Runtime", "运行设置")}</h2>
          <Field title={t("Model", "模型")}>
            <select value={flow.engine} onChange={(e) => config({ engine: e.currentTarget.value })}>
              {session.models.map((m) => (
                <option key={m.id} value={m.id} disabled={m.id === "local" && flow.task === "extract"}>
                  {m.name}
                </option>
              ))}
              {!model && <option value={flow.engine}>{t("Model unavailable", "模型不可用")}</option>}
            </select>
          </Field>
          {model?.id === "local" ? (
            <Hint>
              {t(
                "The local engine matches label descriptions or returns source text. Connect an LLM to generate answers.",
                "内置引擎匹配标签描述或返回原文。接入大模型后可以生成回答。",
              )}
            </Hint>
          ) : model?.remote ? (
            <Hint warn>
              {t(
                "This provider receives request data outside this machine.",
                "请求数据将发送至远程服务。",
              )}
            </Hint>
          ) : null}
          <button class="quiet compact" onClick={() => go("models")}>
            {t("Model setup", "模型配置指南")}
          </button>
          <Field title={t("Matching features", "匹配特征")}>
            <select
              value={flow.features}
              onChange={(e) => config({ features: e.currentTarget.value as Pipeline["features"] })}
            >
              <option value="word">{t("Word and CJK bigrams", "单词与中文双字")}</option>
              <option value="hybrid">
                {t("Hybrid · add character features", "混合 · 增加字符特征")}
              </option>
            </select>
          </Field>
          <div class="columns">
            <Field title={t("Examples", "匹配示例数")}>
              <input
                type="number"
                min={0}
                max={5}
                value={flow.shots}
                onInput={(e) => config({ shots: Number(e.currentTarget.value) })}
              />
            </Field>
            <Field title={t("Passages", "检索段落数")}>
              <input
                type="number"
                min={0}
                max={6}
                value={flow.passages}
                onInput={(e) => config({ passages: Number(e.currentTarget.value) })}
              />
            </Field>
          </div>
          {model?.id !== "local" && (
            <Field title={t("Output token limit", "输出 token 上限")}>
              <input
                type="number"
                min={16}
                max={2048}
                value={flow.maxTokens}
                onInput={(e) => config({ maxTokens: Number(e.currentTarget.value) })}
              />
            </Field>
          )}
          <Field
            title={t("Minimum pass rate (%)", "最低通过率 (%)")}
            hint={t(
              "Critical failures or regressions always block publication.",
              "关键验收案例失败或出现退步时，仍会阻止发布。",
            )}
          >
            <input
              type="number"
              min={1}
              max={100}
              value={draft.threshold}
              onInput={(e) => change({ threshold: Number(e.currentTarget.value) })}
            />
          </Field>
          <button class="primary" onClick={changed ? commit : () => go("play")} disabled={busy}>
            {changed ? t("Save changes", "保存更改") : t("Open playground", "进入调试台")}
          </button>
        </aside>
      </div>
    </>
  );
}
