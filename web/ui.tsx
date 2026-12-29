import { createContext } from "preact";
import type { ComponentChildren } from "preact";
import { useContext, useEffect, useRef, useState } from "preact/hooks";
import { X, Check, Copy, ArrowUpRight, TriangleAlert, Info } from "lucide-preact";
import type {
  Action,
  Project,
  Release,
  Session,
  Workspace,
  Variant,
  GateBlocker,
  Metric,
} from "../src/core/types.ts";

export const github = "https://github.com/cybom/agentjetty";
export type T = (en: string, zh: string) => string;
export type Page = "experiments" | "builder" | "play" | "cases" | "traces" | "releases" | "models";
export type Panel = { content: ComponentChildren; wide: boolean };
export interface Globals {
  t: T;
  zh: boolean;
  session: Session;
  ws: Workspace;
  p: Project;
  active: Release | undefined;
  busy: boolean;
  open: (node: ComponentChildren, wide?: boolean) => void;
  close: () => void;
  notify: (message: string, alert?: boolean) => void;
  go: (page: Page) => void;
  act: (action: Action, message?: string) => Promise<Session | undefined>;
  dirty: (value: boolean) => void;
  sandbox: boolean;
}
export const StudioContext = createContext<Globals>(null!);
export const useStudio = () => useContext(StudioContext);

export function fmt(rate: number) {
  return Number((100 * rate).toFixed(1)) + "%";
}
export function idNum(i: number) {
  return String(i).padStart(2, "0");
}
export function tag(v: Variant["name"], t: T) {
  return {
    baseline: t("Baseline", "基准版"),
    draft: t("Current draft", "当前草稿"),
    examples: t("Few-shot", "示例学习"),
    retrieval: t("Retrieval tuning", "检索调优"),
    rewrite: t("AI rewrite", "AI 改写"),
    challenger: t("Challenger", "对照模型"),
  }[v];
}
export function blocker(b: GateBlocker, t: T) {
  return {
    coverage: t("Insufficient holdout", "验收集样本不足"),
    critical: t("Critical case failed", "关键案例失败"),
    regression: t("Previously passing case failed", "原本通过的案例失败"),
    threshold: t("Below pass target", "未达通过率目标"),
    incomplete: t("Missing outcomes", "缺少验收结果"),
  }[b];
}
export function why(code: string, t: T) {
  return (
    (
      {
        exact: t("Different label or text", "结果与预期不符"),
        contains: t("Missing required text", "缺少要求的文字"),
        fields: t("JSON values differ", "JSON 字段不一致"),
        "invalid-json": t("Invalid JSON", "JSON 无效"),
        forbidden: t("Contains a forbidden term", "含禁用词"),
        citation: t("Missing or unknown citation", "引用编号缺失或未知"),
        evidence: t("Expected text absent from cited evidence", "引用资料中没有预期文字"),
      } as Record<string, string>
    )[code] ?? code
  );
}

export function saveFile(name: string, text: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type: type + ";charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
export async function fileText(file: File, maxBytes = 4_000_000) {
  if (file.size > maxBytes) throw new Error("File too large · 文件超出限制");
  return new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
}
export function explainError(e: unknown) {
  return e instanceof Error ? e.message : "Unexpected error";
}
export function Head({
  title,
  sub,
  actions,
}: {
  title: string;
  sub?: string;
  actions?: ComponentChildren;
}) {
  return (
    <header class="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      <div class="actions">{actions}</div>
    </header>
  );
}
export function Modal({ panel, error }: { panel: Panel; error: string }) {
  const { close, t } = useStudio();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      aria-labelledby="modal-title"
      class={panel.wide ? "wide" : ""}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div class="modal-body">
        <button class="icon quiet right-close" aria-label={t("Close", "关闭")} onClick={close}>
          <X />
        </button>
        {panel.content}
        {error && (
          <p class="inline-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </dialog>
  );
}
export const Title = ({ children }: { children: ComponentChildren }) => (
  <h2 class="modal-title" id="modal-title">
    {children}
  </h2>
);
export function Code({ text }: { text: string }) {
  const { notify, t } = useStudio();
  const [ok, set] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      set(true);
      setTimeout(() => set(false), 1500);
    } catch {
      notify(t("Select the text and copy it manually.", "请选中文字后手动复制。"), true);
    }
  };
  return (
    <div class="code-box">
      <pre>{text}</pre>
      <button aria-label={t("Copy", "复制")} title={t("Copy", "复制")} onClick={copy} class="icon">
        {ok ? <Check /> : <Copy />}
      </button>
    </div>
  );
}
export function Hint({ warn = false, children }: { warn?: boolean; children: ComponentChildren }) {
  return (
    <div class={"hint" + (warn ? " warn" : "")}>
      {warn ? <TriangleAlert /> : <Info />}
      <div>{children}</div>
    </div>
  );
}
export function Field({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ComponentChildren;
}) {
  return (
    <label class="field">
      <span>{title}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Tick({
  title,
  sub,
  value,
  onChange,
  disabled = false,
}: {
  title: string;
  sub?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label class="tick">
      <input
        type="checkbox"
        checked={value}
        disabled={disabled}
        onChange={(e) => onChange(e.currentTarget.checked)}
      />
      <span>
        {title}
        {sub && <small>{sub}</small>}
      </span>
    </label>
  );
}
export function Meter({ value, alt = false }: { value: Metric; alt?: boolean }) {
  return (
    <span class={"meter" + (alt ? " alt" : "")}>
      <span style={{ width: fmt(value.rate) }} />
    </span>
  );
}
export function GithubLink() {
  return (
    <a class="button" href={github} rel="noreferrer" target="_blank">
      GitHub
      <ArrowUpRight />
    </a>
  );
}
export function Blank({
  title,
  detail,
  action,
}: {
  title: string;
  detail?: string;
  action?: ComponentChildren;
}) {
  return (
    <div class="blank">
      <div class="blank-symbol">
        <span />
        <span />
        <span />
      </div>
      <h2>{title}</h2>
      {detail && <p>{detail}</p>}
      {action}
    </div>
  );
}
export function languageDate(ts: number, zh: boolean) {
  return new Intl.DateTimeFormat(zh ? "zh-CN" : "en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(ts);
}
