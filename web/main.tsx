import { render } from "preact";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import {
  Activity,
  Archive,
  BookOpen,
  Braces,
  Check,
  ChevronsUpDown,
  CircleHelp,
  FlaskConical,
  Headset,
  Layers3,
  ListChecks,
  Menu,
  MessagesSquare,
  Plus,
  Rocket,
  Settings2,
  SlidersHorizontal,
  TriangleAlert,
  X,
} from "lucide-preact";
import type { Action, Client, Session } from "../src/core/types.ts";
import { sandbox as practice } from "../src/core/studio.ts";
import { StudioContext, Modal, explainError, GithubLink } from "./ui.tsx";
import type { Page, Panel, T, Globals } from "./ui.tsx";
import { Experiments } from "./experiments.tsx";
import { Cases } from "./cases.tsx";
import { Builder, NewApp } from "./builder.tsx";
import { Releases, Playground, Traces } from "./live.tsx";
import { Models, Guide } from "./setup.tsx";
import "./style.css";
import "./views.css";
import "./mobile.css";

const isLab = document.documentElement.dataset.jetty !== "local";
const initialZh = location.hash === "#zh";
const mount = document.getElementById("root")!;
async function send(path: string, body?: Action): Promise<Session> {
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: { "X-AgentJetty": "studio", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}
const connected: Client = { init: () => send("/api/session"), act: (a) => send("/api/action", a) };
const pages = {
  experiments: Experiments,
  builder: Builder,
  cases: Cases,
  traces: Traces,
  play: Playground,
  models: Models,
  releases: Releases,
};
function Logo() {
  return (
    <div class="logo">
      <svg width="30" height="30" viewBox="0 0 34 34" fill="none" aria-hidden="true">
        <path fill="#BDB4FF" d="M1 26 19 2 16 26Z" />
        <path fill="#8B7CFD" d="M19 26 22 8 33 26Z" />
        <path stroke="#fff" stroke-linecap="round" stroke-width="2.8" d="M5 30H28" />
      </svg>
      AgentJetty
    </div>
  );
}
function App({ client, initial }: { client: Client; initial: Session }) {
  const [session, setSession] = useState(initial),
    [page, setPage] = useState<Page>("experiments");
  const [zh, language] = useState(initialZh),
    [pressed, setPressed] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null),
    [menu, setMenu] = useState(false),
    [picker, setPicker] = useState(false);
  const [toast, setToast] = useState<{ message: string; alert: boolean } | null>(null);
  const epoch = useRef(0),
    editing = useRef(false),
    locked = useRef(false);
  const t: T = (en, cn) => (zh ? cn : en);
  const ws = session.current,
    p = ws.project,
    active = ws.releases.find((r) => r.id === p.live);
  const notify = (message: string, alert = false) => setToast({ message, alert });
  const pending = ws.runs.some((r) => r.status === "queued" || r.status === "running");
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.alert ? 6500 : 3400);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const leaving = (event: BeforeUnloadEvent) => {
      if (editing.current) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", leaving);
    return () => window.removeEventListener("beforeunload", leaving);
  }, []);
  useEffect(() => {
    document.documentElement.lang = zh ? "zh-CN" : "en";
    document.title = p.name + " · AgentJetty";
  }, [zh, p.name]);
  useEffect(() => {
    let disposed = false,
      fetching = false;
    if (!pending && (isLab || page !== "traces")) return;
    const id = setInterval(
      async () => {
        if (disposed || fetching || locked.current) return;
        fetching = true;
        const start = epoch.current;
        try {
          const s = await client.act({ type: "open", id: p.id });
          if (!disposed && start === epoch.current) {
            setSession(s);
            setOffline(false);
          }
        } catch {
          if (!disposed) setOffline(true);
        } finally {
          fetching = false;
        }
      },
      pending ? (isLab ? 160 : 900) : 4200,
    );
    return () => {
      disposed = true;
      clearInterval(id);
    };
  }, [pending, p.id, page]);
  function leave() {
    if (editing.current && !confirm(t("Discard unsaved changes?", "放弃未保存的更改？"))) return false;
    editing.current = false;
    return true;
  }
  function go(next: Page) {
    if (page !== next && !leave()) return;
    setPage(next);
    setMenu(false);
    setPicker(false);
    setPanel(null);
    window.scrollTo(0, 0);
  }
  async function act(a: Action, message?: string) {
    if (locked.current) return;
    locked.current = true;
    setPressed(true);
    const id = ++epoch.current;
    try {
      const s = await client.act(a);
      if (epoch.current === id) {
        setSession(s);
        setOffline(false);
        if (a.type === "save" || s.current.project.id !== p.id) editing.current = false;
        if (message) notify(message);
      }
      return s;
    } catch (error) {
      notify(explainError(error), true);
      return undefined;
    } finally {
      if (epoch.current === id) {
        locked.current = false;
        setPressed(false);
      }
    }
  }
  const open = (content: ComponentChildren, wide = false) => {
    setMenu(false);
    setPicker(false);
    setToast(null);
    setPanel({ content, wide });
  };
  const close = () => setPanel(null);
  const g: Globals = {
    t,
    zh,
    session,
    ws,
    p,
    active,
    busy: pressed,
    open,
    close,
    notify,
    go,
    act,
    dirty: (v) => (editing.current = v),
    sandbox: isLab,
  };
  const tabs = [
    ["experiments", FlaskConical, t("Experiments", "实验室")],
    ["builder", SlidersHorizontal, t("App builder", "应用编排")],
    ["play", MessagesSquare, t("Playground", "调试台")],
    ["cases", ListChecks, t("Test cases", "测试案例")],
    ["traces", Activity, t("Traces", "运行记录")],
    ["releases", Rocket, t("Releases", "版本发布")],
    ["models", Settings2, t("Models & setup", "模型与部署")],
  ] as const;
  const Current = pages[page];
  const Icon = p.pipeline.task === "route" ? Headset : p.pipeline.task === "answer" ? BookOpen : Braces;
  return (
    <StudioContext.Provider value={g}>
      <div class="shell">
        {(menu || picker) && (
          <button
            class="backdrop"
            aria-label={t("Close menu", "关闭菜单")}
            onClick={() => {
              setMenu(false);
              setPicker(false);
            }}
          />
        )}
        <aside class={"sidebar" + (menu ? " reveal" : "")} aria-label={t("App navigation", "应用导航")}>
          <Logo />
          <div class="workspace-picker">
            <button class="workspace" aria-expanded={picker} onClick={() => setPicker(!picker)}>
              <span class="project-icon">
                <Icon />
              </span>
              <span>{p.name}</span>
              <ChevronsUpDown />
            </button>
            {picker && (
              <div class="popover project-options">
                {session.projects.map((project) => (
                  <button
                    key={project.id}
                    onClick={async () => {
                      if (!leave()) return;
                      if (await act({ type: "open", id: project.id })) go("experiments");
                    }}
                  >
                    <span>{project.name}</span>
                    {p.id === project.id && <Check />}
                  </button>
                ))}
                <button
                  onClick={() => {
                    if (leave()) open(<NewApp />);
                  }}
                >
                  <Plus />
                  {t("Create or import", "新建或导入")}
                </button>
              </div>
            )}
          </div>
          <nav>
            {tabs.map(([key, Mark, text], idx) => (
              <div key={key}>
                {idx === 0 && <div class="nav-label">{t("Workspace", "工作空间")}</div>}
                {idx === 4 && <div class="nav-label">{t("Operations", "运行管理")}</div>}
                <button
                  class={"nav-btn" + (page === key ? " selected" : "")}
                  aria-current={page === key ? "page" : undefined}
                  onClick={() => go(key)}
                >
                  <Mark />
                  <span>{text}</span>
                  {key === "cases" && <span class="nav-count">{p.cases.length}</span>}
                  {key === "experiments" && pending && <i class="dot pulse" />}
                  {key === "releases" && active && <i class="dot good" />}
                </button>
              </div>
            ))}
          </nav>
          <div class="spacer" />
          <button
            class="add-app"
            onClick={() => {
              if (leave()) open(<NewApp />);
            }}
          >
            <Plus />
            {t("New app", "新建应用")}
          </button>
          <div class="side-note">
            <Layers3 />
            {isLab ? t("Browser sandbox", "浏览器沙盒") : t("Local workspace", "本地工作区")}
            <small>
              {isLab
                ? t("In memory · Export to keep", "临时数据 · 导出后保存")
                : t("Saved to SQLite", "自动保存至 SQLite")}
            </small>
          </div>
        </aside>
        <div class="canvas">
          <div class="topbar">
            <button
              class="icon menu-button"
              aria-label={t("Menu", "菜单")}
              onClick={() => setMenu(true)}
            >
              <Menu />
            </button>
            <span class="crumb">
              <Archive />
              {p.name}
            </span>
            <span class="slash">/</span>
            <strong>{tabs.find((a) => a[0] === page)?.[2]}</strong>
            <div class="spacer" />
            <button
              class="quiet language"
              onClick={() => {
                language(!zh);
                history.replaceState(null, "", zh ? "#en" : "#zh");
              }}
            >
              {zh ? "EN" : "中文"}
            </button>
            <button
              class="quiet guide"
              aria-label={t("Guide", "使用指南")}
              onClick={() => open(<Guide />)}
            >
              <CircleHelp />
              <span>{t("Guide", "指南")}</span>
            </button>
            <GithubLink />
          </div>
          <main>
            {offline && (
              <div class="inline-error" role="alert">
                {t("Connection lost. Retrying…", "连接中断，正在重试…")}
              </div>
            )}
            <Current key={p.id + page} />
          </main>
        </div>
      </div>
      {panel && <Modal panel={panel} error={toast?.alert ? toast.message : ""} />}
      {toast && !panel && (
        <div
          role={toast.alert ? "alert" : "status"}
          class={"toast" + (toast.alert ? " toast-fail" : "")}
        >
          {toast.alert ? <TriangleAlert /> : <Check />}
          <span>{toast.message}</span>
          <button aria-label={t("Dismiss", "关闭提示")} class="icon" onClick={() => setToast(null)}>
            <X />
          </button>
        </div>
      )}
    </StudioContext.Provider>
  );
}

async function boot() {
  const client = isLab ? await practice(initialZh) : connected;
  render(<App client={client} initial={await client.init()} />, mount);
}
boot().catch((e) => {
  mount.textContent = "AgentJetty · " + explainError(e) + " · Reload to reconnect.";
});
