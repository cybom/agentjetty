import { ArrowUpRight, Cpu, Globe, Layers3, Server } from "lucide-preact";
import { Code, github, Head, Hint, Title, useStudio } from "./ui.tsx";

export function Guide() {
  const { t, go, close, sandbox } = useStudio();
  const steps = [
    [
      t("Inspect an actual mistake", "先找出一次误判"),
      t(
        "Select a holdout row to compare the baseline and candidate. Open the matched examples and evidence to see why a prediction changed.",
        "点击验收案例，查看新旧结果、匹配示例和引用资料，判断为什么预测发生了变化。",
      ),
    ],
    [
      t("Correct it once", "把纠错变成测试"),
      t(
        "Send a new input in Playground. Use Add test on its trace. Save a correction to learn from or reserve a fresh example for evaluation.",
        "在调试台输入一条新问题。从运行记录创建测试，保存预期答案，选择用于学习或独立验收。",
      ),
    ],
    [
      t("Run an experiment", "比较多个方案"),
      t(
        "Compare nearest examples, alternative retrieval settings, an optional second model and model-written instructions. Only learning scores choose a candidate.",
        "比较示例、检索策略、备选模型与模型改写的指令。选候选版本只使用学习集成绩。",
      ),
    ],
    [
      t("Ship a release you can undo", "发布并保留回滚能力"),
      t(
        "Check that no previously passing holdout regressed. Publish a frozen snapshot, call its API locally, and switch back to a previous version in Releases.",
        "核对验收集，确保已通过的案例没有退步。发布冻结版本，调用本地接口，还可以切回上一版。",
      ),
    ],
  ];
  return (
    <>
      <Title>{t("From a mistake to a release", "从一次误判到一次发布")}</Title>
      <div class="steps">
        {steps.map(([title, text], i) => (
          <div key={title}>
            <span>{i + 1}</span>
            <div>
              <strong>{title}</strong>
              <p>{text}</p>
            </div>
          </div>
        ))}
      </div>
      <Hint>
        {sandbox
          ? t(
              "All sample data is fictional. This tab runs real retrieval and scoring in memory. The sandbox cannot call an external model or host a server.",
              "示例数据为虚构内容，检索和评分在当前页实际执行。沙盒只能临时保存，不会调用外部模型或提供服务器。",
            )
          : t(
              "This workspace stores prompts, test data and traces locally. Connected models receive the relevant inputs. Inspect what you send.",
              "工作区在本地保存指令、测试和运行记录。请留意所连接的模型会接收哪些资料。",
            )}
      </Hint>
      <footer>
        <button onClick={() => go("models")}>{t("Set up locally", "本地部署")}</button>
        <button class="primary" onClick={close}>
          {t("Got it", "知道了")}
        </button>
      </footer>
    </>
  );
}
export function Models() {
  const { t, session, sandbox, zh } = useStudio();
  const cmd =
    "git clone " + github + ".git\ncd agentjetty\nnode bin/agentjetty.ts serve" + (zh ? " --zh" : "");
  return (
    <>
      <Head
        title={t("Models & setup", "模型与部署")}
        sub={t(
          "Keep a private workspace and connect up to three Chat Completions models.",
          "使用持久化本地工作区，最多连接三个兼容 Chat Completions 的模型。",
        )}
      />
      <div class="card section">
        <h2>{t("Available engines", "可用引擎")}</h2>
        {session.models.map((m) => (
          <div key={m.id} class="model-row">
            <span class="tile">{m.id === "local" ? <Layers3 /> : m.remote ? <Globe /> : <Cpu />}</span>
            <div class="grow">
              <strong>{m.name}</strong>
              <p>
                {m.id === "local"
                  ? t(
                      "Built-in text classifier and passage retrieval. Uses labels, sources and examples. It does not generate text or follow instructions.",
                      "内置文本分类与原文检索引擎。使用标签、资料和示例，不生成新文本或执行指令。",
                    )
                  : m.remote
                    ? t(
                        "External endpoint. Inputs leave this machine.",
                        "外部服务，输入内容会离开本机。",
                      )
                    : t(
                        "Loopback endpoint. Availability is checked on first inference.",
                        "本机推理地址，首次预测时检查可用性。",
                      )}
              </p>
            </div>
            <span class="chip">{m.remote ? t("Remote", "远程") : t("Local", "本机")}</span>
          </div>
        ))}
      </div>
      <div class="setup-grid">
        <section class="card section stack">
          <h2>
            <Server />
            {t("Start the studio", "启动工作台")}
          </h2>
          <p>
            {t(
              "Install Node.js 24.12+ and Git. The production build is included. The default address is http://127.0.0.1:4389/.",
              "准备 Node.js 24.12+ 和 Git。仓库含编译好的前端，启动后访问 http://127.0.0.1:4389/。",
            )}
          </p>
          <Code text={cmd} />
          <p>
            {sandbox
              ? t(
                  "Save the app from App builder, then import it in your local workspace. Sandbox runs and traces stay here.",
                  "在应用编排页导出应用，然后导入本地工作区。沙盒运行记录不会迁移。",
                )
              : t(
                  "Projects, releases, experiments and conversations are stored under JETTY_HOME or ~/.agentjetty.",
                  "所有项目、版本、实验和记录保存在 JETTY_HOME 或 ~/.agentjetty。",
                )}
          </p>
          <a target="_blank" rel="noreferrer" href={github + "#readme"}>
            {t("Deployment guide", "部署说明")}
            <ArrowUpRight />
          </a>
        </section>
        <section class="card section stack">
          <h2>
            <Cpu />
            {t("Use your own model", "接入自己的模型")}
          </h2>
          <p>
            {t(
              "With a local Ollama server and an installed model, replace the example name and restart. Use _B or _C for a second or third endpoint.",
              "先运行 Ollama，将示例名称替换为已安装的模型名，再启动工作台。第二、第三路模型变量后缀为 _B、_C。",
            )}
          </p>
          <small>PowerShell</small>
          <Code
            text={
              '$env:JETTY_MODEL="qwen2.5:3b"\n$env:JETTY_BASE_URL="http://127.0.0.1:11434/v1"\nnode bin/agentjetty.ts'
            }
          />
          <small>macOS · Linux</small>
          <Code text={"JETTY_MODEL=qwen2.5:3b node bin/agentjetty.ts"} />
          <Hint>
            {t(
              "Keep API keys in server environment variables. Remote endpoints require HTTPS and explicit opt-in. Do not expose the studio to the public internet.",
              "密钥仅通过服务器环境变量设置。远程服务需要 HTTPS 并主动开启。请只在本机访问工作台。",
            )}
          </Hint>
        </section>
      </div>
    </>
  );
}
