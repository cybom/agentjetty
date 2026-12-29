import { useState } from "preact/hooks";
import {
  Check,
  ChevronRight,
  Download,
  Edit3,
  FileText,
  Plus,
  Search,
  Trash2,
  Upload,
  Sparkles,
} from "lucide-preact";
import type { TestCase, Matcher } from "../src/core/types.ts";
import { uid } from "../src/core/types.ts";
import { readCases, serializeApp, validateCase, blueprint } from "../src/core/format.ts";
import {
  Blank,
  Field,
  Head,
  Hint,
  Tick,
  Title,
  explainError,
  fileText,
  saveFile,
  useStudio,
} from "./ui.tsx";

export function EditCase({
  existing,
  proposal,
  input = "",
  result = "",
}: {
  existing?: TestCase;
  proposal?: TestCase;
  input?: string;
  result?: string;
}) {
  const { t, p, act, go, busy, close } = useStudio();
  const task = p.pipeline.task;
  const [c, up] = useState<TestCase>(
    proposal ??
      existing ?? {
        id: uid(),
        input,
        expected: task === "route" ? (p.pipeline.labels.find((l) => l.name === result)?.name ?? "") : "",
        matcher: task === "route" ? "exact" : task === "answer" ? "contains" : "json",
        split: "learn",
        critical: false,
        grounded: task === "answer",
        forbidden: [],
      },
  );
  const [error, fail] = useState("");
  const [deletion, ask] = useState(false);
  function set(update: Partial<TestCase>) {
    up({ ...c, ...update });
    fail("");
  }
  async function save(remove = false) {
    try {
      const cases = remove
        ? p.cases.filter((row) => row.id !== c.id)
        : existing
          ? p.cases.map((row) => (row.id === c.id ? validateCase(c) : row))
          : [...p.cases, validateCase(c)];
      const b = blueprint({ ...serializeApp(p), cases });
      if (
        await act(
          { type: "save", id: p.id, revision: p.revision, blueprint: b },
          remove ? t("Case deleted", "已删除案例") : t("Test case saved", "已保存测试案例"),
        )
      ) {
        close();
        if (input) go("cases");
      }
    } catch (e) {
      fail(explainError(e));
    }
  }
  return (
    <>
      <Title>
        {existing ? t("Edit test case", "编辑测试案例") : t("Add test case", "新增测试案例")}
      </Title>
      {result && (
        <div>
          <small>{t("Original prediction", "原始预测")}</small>
          <div class="preview-surface text-wrap">{result}</div>
        </div>
      )}
      <Field title={t("Input", "输入")}>
        <textarea rows={3} value={c.input} onInput={(e) => set({ input: e.currentTarget.value })} />
      </Field>
      {task === "answer" && (
        <Field title={t("Check", "检查方式")}>
          <select value={c.matcher} onChange={(e) => set({ matcher: e.currentTarget.value as Matcher })}>
            <option value="contains">{t("Contains text", "包含文字")}</option>
            <option value="exact">{t("Exact after normalization", "归一化后相同")}</option>
          </select>
        </Field>
      )}
      <Field title={t("Expected answer", "预期答案")}>
        {task === "route" ? (
          <select value={c.expected} onChange={(e) => set({ expected: e.currentTarget.value })}>
            <option value="">{t("Choose the right label", "选择正确标签")}</option>
            {p.pipeline.labels.map((l) => (
              <option key={l.name} value={l.name}>
                {l.name}
              </option>
            ))}
          </select>
        ) : (
          <textarea
            rows={task === "extract" ? 4 : 2}
            placeholder={task === "extract" ? '{"qty":3}' : t("Required phrase", "必须包含的内容")}
            value={c.expected}
            onInput={(e) => set({ expected: e.currentTarget.value })}
          />
        )}
      </Field>
      {proposal ? (
        <Hint>
          {t(
            "Review the proposed answer. Generated variants can only be added to the learning set.",
            "请核实建议的答案。生成的案例只能加入学习集。",
          )}
        </Hint>
      ) : (
        <Field
          title={t("Dataset split", "数据分组")}
          hint={t(
            "Holdout answers are withheld from training examples and the coach. Use genuinely new inputs.",
            "验收答案不提供给学习示例或指令优化模型。请使用新的输入。",
          )}
        >
          <select
            value={c.split}
            onChange={(e) => set({ split: e.currentTarget.value as TestCase["split"] })}
          >
            <option value="learn">{t("Learn · choose a strategy", "学习 · 选择方案")}</option>
            <option value="holdout">{t("Holdout · verify independently", "验收 · 独立检查")}</option>
          </select>
        </Field>
      )}
      <Tick
        title={t("Critical case", "关键案例")}
        sub={t("A critical holdout failure blocks publication.", "验收集中的关键案例失败时禁止发布。")}
        value={c.critical}
        onChange={(critical) => set({ critical })}
      />
      {task === "answer" && (
        <Tick
          title={t("Require cited evidence", "必须有原文引用")}
          sub={t(
            "Check passage IDs and the presence of the expected phrase in a cited passage.",
            "检查引用编号和原文是否含预期文字。",
          )}
          value={c.grounded}
          onChange={(grounded) => set({ grounded })}
        />
      )}
      {task !== "route" && (
        <Field title={t("Forbidden phrases · one per line", "禁用词 · 每行一条")}>
          <textarea
            rows={2}
            value={c.forbidden.join("\n")}
            onChange={(e) =>
              set({ forbidden: e.currentTarget.value.split(/\r?\n/).filter((s) => s.trim()) })
            }
          />
        </Field>
      )}
      {error && (
        <p class="inline-error" role="alert">
          {error}
        </p>
      )}
      <footer>
        {existing && (
          <button class="danger" disabled={busy} onClick={() => (deletion ? save(true) : ask(true))}>
            <Trash2 />
            {deletion ? t("Confirm deletion", "确认删除") : t("Delete", "删除")}
          </button>
        )}
        <div class="spacer" />
        <button onClick={close}>{t("Cancel", "取消")}</button>
        <button class="primary" disabled={busy} onClick={() => save()}>
          <Check />
          {t("Save test", "保存测试")}
        </button>
      </footer>
    </>
  );
}

function CaseImport() {
  const { t, p, busy, act, close } = useStudio();
  const [raw, set] = useState(""),
    [replace, mode] = useState(false);
  const [error, fail] = useState("");
  const add = async () => {
    try {
      const rows = readCases(raw);
      const b = blueprint({ ...serializeApp(p), cases: replace ? rows : [...p.cases, ...rows] });
      if (
        await act(
          { type: "save", id: p.id, revision: p.revision, blueprint: b },
          t("Dataset imported", "已导入案例"),
        )
      )
        close();
    } catch (e) {
      fail(explainError(e));
    }
  };
  const row = {
    input: t("Example request", "示例问题"),
    expected:
      p.pipeline.task === "route"
        ? p.pipeline.labels[0].name
        : p.pipeline.task === "extract"
          ? '{"qty": 1}'
          : "21",
    matcher: p.pipeline.task === "route" ? "exact" : p.pipeline.task === "extract" ? "json" : "contains",
    split: "learn",
  };
  return (
    <>
      <Title>{t("Import test cases", "导入测试案例")}</Title>
      <p>
        {t(
          "Paste a JSON array or a JSON object per line. Use learn or holdout as the split. Up to 180 cases.",
          "粘贴 JSON 数组，或每行一个对象。分组用 learn 或 holdout。最多 180 条案例。",
        )}
      </p>
      <div class="preview-surface text-wrap mono">{JSON.stringify(row)}</div>
      <input
        aria-label={t("Choose dataset", "选择数据集")}
        type="file"
        accept=".json,.jsonl,.ndjson,.txt"
        onChange={async (e) => {
          try {
            const file = e.currentTarget.files?.[0];
            if (file) set(await fileText(file, 2000000));
          } catch (e) {
            fail(explainError(e));
          }
        }}
      />
      <textarea
        aria-label="JSON / JSONL"
        class="mono"
        rows={6}
        value={raw}
        onInput={(e) => {
          set(e.currentTarget.value);
          fail("");
        }}
      />
      <Tick title={t("Replace current cases", "替换现有案例")} value={replace} onChange={mode} />
      {replace && (
        <Hint warn>
          {t(
            "This replaces all test cases in the current draft. Published releases are unchanged.",
            "这将替换草稿中的所有案例，已发布的版本不受影响。",
          )}
        </Hint>
      )}
      {error && (
        <p class="inline-error" role="alert">
          {error}
        </p>
      )}
      <footer>
        <button class="primary" disabled={busy || !raw.trim()} onClick={add}>
          <Upload />
          {replace ? t("Replace dataset", "替换数据集") : t("Append cases", "追加案例")}
        </button>
      </footer>
    </>
  );
}

function Design() {
  const { p, t, zh, busy, act, open, session } = useStudio();
  const [ideas, show] = useState<TestCase[] | null>(null);
  const local = p.pipeline.engine === "local";
  const remote = session.models.find((m) => m.id === p.pipeline.engine)?.remote;
  return (
    <>
      <Title>{t("Test designer", "测试设计")}</Title>
      <p>
        {local
          ? t(
              "Create contrast cases by adding an irrelevant category or a polite preface to a learning example. Check whether the intended answer still holds.",
              "在学习案例中加入无关类别或礼貌前缀。检查干扰内容是否改变了模型对问题的判断。",
            )
          : t(
              "Ask the selected model for edge cases using instructions, label definitions, up to four source excerpts and six learning examples. One model request.",
              "让所选模型根据指令、标签定义、最多四份资料片段和六条学习样例提出边界案例。调用一次模型。",
            )}
      </p>
      {remote && (
        <Hint warn>
          {t("Selected data will be sent to a remote provider.", "上述内容将发送到外部服务。")}
        </Hint>
      )}
      {ideas && (
        <div class="presets">
          {ideas.map((c) => (
            <button key={c.id} onClick={() => open(<EditCase proposal={c} />)}>
              <span class="text-wrap">
                {c.input}
                <small>→ {c.expected}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
      {ideas && !ideas.length && (
        <Hint>
          {t(
            "No new variations found. Add more learning cases first.",
            "未找到新的变体，请先补充学习案例。",
          )}
        </Hint>
      )}
      {ideas && (
        <p>
          {t(
            "Select one to check and edit it. Nothing is saved automatically.",
            "点选一条来核对并修改。不会自动写入数据集。",
          )}
        </p>
      )}
      <footer>
        <button
          class="primary"
          disabled={busy}
          onClick={async () => {
            const s = await act({ type: "design", id: p.id, revision: p.revision, zh });
            if (s?.proposals) show(s.proposals);
          }}
        >
          <Sparkles />
          {busy ? t("Designing…", "生成中…") : t("Suggest cases", "生成建议")}
        </button>
      </footer>
    </>
  );
}
export function Cases() {
  const { t, p, open } = useStudio();
  const [filter, set] = useState("all"),
    [query, search] = useState("");
  const count = p.cases.filter((c) => c.split === "learn").length;
  const visible = p.cases.filter(
    (c) =>
      (filter === "all" || filter === c.split || (filter === "critical" && c.critical)) &&
      (c.input + " " + c.expected).toLowerCase().includes(query.toLowerCase()),
  );
  const download = () =>
    saveFile(
      "test-cases.jsonl",
      p.cases.map((c) => JSON.stringify(c)).join("\n") + "\n",
      "application/x-ndjson",
    );
  const filters = [
    ["all", t("All", "全部"), p.cases.length],
    ["learn", t("Learn", "学习集"), count],
    ["holdout", t("Holdout", "验收集"), p.cases.length - count],
    ["critical", t("Critical", "关键"), p.cases.filter((c) => c.critical).length],
  ];
  return (
    <>
      <Head
        title={t("Test cases", "测试案例")}
        sub={t(
          "Separate examples for learning from the cases that decide a release.",
          "将学习示例和决定是否发布的案例分开管理。",
        )}
        actions={
          <>
            <button onClick={() => open(<Design />)}>
              <Sparkles />
              {t("Design tests", "设计测试")}
            </button>
            <button
              onClick={download}
              disabled={!p.cases.length}
              title={t("Includes inputs and expected answers", "含输入和预期答案")}
            >
              <Download />
              JSONL
            </button>
            <button onClick={() => open(<CaseImport />)}>
              <Upload />
              {t("Import", "导入")}
            </button>
            <button class="primary" onClick={() => open(<EditCase />)}>
              <Plus />
              {t("Add case", "新增案例")}
            </button>
          </>
        }
      />
      <section class="card section">
        <div class="flow-heading">
          <div class="tabs">
            {filters.map(([v, n, c]) => (
              <button key={v} aria-pressed={filter === v} onClick={() => set(String(v))}>
                {n} <span>{c}</span>
              </button>
            ))}
          </div>
          <label class="search">
            <Search />
            <input
              type="search"
              aria-label={t("Search cases", "搜索案例")}
              value={query}
              placeholder={t("Search cases", "搜索案例")}
              onInput={(e) => search(e.currentTarget.value)}
            />
          </label>
        </div>
        <div class="dataset-grid colnames">
          <span>{t("Input", "输入")}</span>
          <span>{t("Expected", "预期")}</span>
          <span>{t("Split", "分组")}</span>
          <span>{t("Rule", "规则")}</span>
          <span />
        </div>
        {visible.map((c) => (
          <button
            key={c.id}
            class="dataset-grid data-row"
            onClick={() => open(<EditCase existing={c} />)}
          >
            <span>
              {c.critical && (
                <span class="flag" title={t("Critical", "关键")}>
                  ◆{" "}
                </span>
              )}
              {c.input}
            </span>
            <span>{c.expected}</span>
            <span class={"badge " + (c.split === "learn" ? "neutral" : "purple")}>
              {c.split === "learn" ? t("Learn", "学习") : t("Holdout", "验收")}
            </span>
            <span>
              {c.matcher}
              {c.grounded && " + ref"}
            </span>
            <ChevronRight />
          </button>
        ))}
        {!visible.length && (
          <Blank
            title={t("No matching cases", "没有匹配的案例")}
            action={
              <button onClick={() => open(<EditCase />)}>
                <FileText />
                {t("Write a case", "编写案例")}
              </button>
            }
          />
        )}
      </section>
      <p class="note">
        <Edit3 />
        {t(
          "Click a row to edit it. Dataset edits create a new draft revision and invalidate older release checks.",
          "点击行进行编辑。修改数据会生成新草稿，需重新验收才能发布。",
        )}
      </p>
    </>
  );
}
