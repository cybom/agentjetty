# AgentJetty · AI 应用实验与发布平台

**把一次错答变成测试，让模型尝试改进，再检查以前答对的题有没有答错。**

[**立即体验 →**](https://cybom.github.io/agentjetty/#zh) · [English](README.md) · [模型与接口](docs/connect.md) · [实验原理](docs/engineering.md) · [五款工具与联动示例](https://cybom.github.io/agentjetty/collection/#zh) · [MIT](LICENSE)

一个可以在本机长期运行的 AI 应用工作台。支持工单分流、基于资料的问答、结构化信息提取。可以直接编辑应用、收集错例、对比提示词和检索方案、验收候选版本，再通过本地 API 使用。工作台、实验队列和 SQLite 数据库由同一个 Node.js 进程管理。

[![实验室逐条对照两版预测，显示学习集、验收集、关键错误与发布检查。](docs/workspace.png)](https://cybom.github.io/agentjetty/#zh)

## 为什么 91.7% 仍然不能发布

可以下载[中文工单样例的评测报告](docs/collection/scorecard.json)，在 [DataGlint](https://cybom.github.io/dataglint/#zh) 打开并查看看板，分别核对学习集与留出集。完整步骤和下载入口见[联动示例](https://cybom.github.io/agentjetty/collection/#zh)。

<img src="docs/mobile.png" alt="手机端显示三条修复、一条退步，发布被拦截" width="235" align="right">

在新标签页打开 [中文工单示例](https://cybom.github.io/agentjetty/#zh)。原方案答对 9 条，新方案答对 11 条。点红线可以看到，原本属于售后的退款问题被误分给配送。虽然平均分提高了，发布检查仍会拦截。

想试一次成功的发布，可以打开 [英文工单示例](https://cybom.github.io/agentjetty/)，切换界面语言后点击「发布候选版本 → 确认发布 → 试用发布版」。输入 `My parcel has not left the depot.`，再点「转为测试」保存正确分类，重跑实验。

网页用虚构工单现场执行检索、评分和发布逻辑，只在当前标签页保存状态。关闭前可在「应用编排」导出应用。沙盒不会调用真实外部服务，也不会对外提供 API。这些小样本只用于展示功能。

<br clear="right">

## 三条命令启动

准备 Git 和 **Node.js 24.12+**。内置分类和资料检索无需密钥，仓库含已构建的界面。

```sh
git clone https://github.com/cybom/agentjetty.git
cd agentjetty
node bin/agentjetty.ts serve --zh
```

打开 [本地工作台](http://127.0.0.1:4389/#zh)。`--zh` 在新数据库中初始化中文样例。也可以用 `docker compose up --build` 部署。默认数据目录为 `~/.agentjetty`，容器使用独立数据卷。

## 从错答到新版本

| 页面 | 能完成的工作 |
| --- | --- |
| 应用编排 | 设置分类、提示词、知识库和模型。可导入文本及 Markdown，调节检索段落数和示例数。 |
| 调试台 | 分别测试草稿和已发布版本，查看相似样例、证据段落、检索分值和模型用量。 |
| 测试案例 | 导入 JSONL，检查精确答案、指定短语、JSON 字段和引用编号。模型可提出新边界案例，由人核对后加入学习集。 |
| 实验室 | 对比多种检索设置、示例学习、备选模型和模型改写的指令。逐条保存结果，支持暂停和断点恢复。 |
| 运行记录 | 查看最近的调试与 API 请求，把错误预测直接转为带正确答案的测试。 |
| 版本发布 | 冻结验收过的方案，获取 Python 和 Node.js 调用代码。可停用服务或切回旧版。 |

学习集用来选方案。每条学习案例参与评测时，会从示例索引中排除自身。选好候选后，只比较基准版和候选版在验收集上的表现。**关键验收案例失败、原本通过的案例退步、结果缺失或低于设定通过率，任意一项都能阻止发布。** 修改草稿后需要重新验收。反复观察同一批验收题会削弱独立性，重要场景请换新样本。

## 使用真实语言模型

先运行 [Ollama 兼容服务](https://docs.ollama.com/api/openai-compatibility)，把下面的模型名换成本机已有模型。下面的命令适用于 PowerShell。

```powershell
$env:JETTY_MODEL="qwen2.5:3b"
$env:JETTY_BASE_URL="http://127.0.0.1:11434/v1"
node bin/agentjetty.ts serve --zh
```

在「应用编排」中选择模型。可配置三路兼容 Chat Completions 的模型。内置引擎使用稀疏文本检索和分类，生成问答、改写指令和 JSON 提取需要大模型。远程模型须由操作者明确开启，可能收取费用。[详细参数和接口示例](docs/connect.md)。

实际用 CPU 运行 llama.cpp 与 Qwen2.5-0.5B-Instruct Q4_K_M 验证过。结构化提取的 3 条验收题全部通过，保留原有方案。图书馆问答从 1/3 提升到 2/3，未达到 3/3 目标，系统拦住发布。模型和推理配置不同，结果可能变化。

## 接入自动检查

```sh
node bin/agentjetty.ts check examples/support.json --optimize
node bin/agentjetty.ts check examples/support.zh-CN.json --optimize --json
```

第二条命令会按预期退出并返回 **1**。通过返回 **0**，配置或推理错误返回 **2**。验收报告省略原始问答、模型名称和资料文本。部署后可调用 `/v1/apps/{id}/predict` 和单轮 Chat Completions 兼容接口，附 [Python 客户端](examples/client.py)。

## 隐私和开发

- 单用户本机工具。管理界面没有多人认证，不能直接暴露到公网。SQLite 和导出的应用包含原始资料和对话，请妥善保管。远程模型会接收本次任务所需的数据。
- 依次运行 `npm ci --ignore-scripts`、`npm run check`、`npm run build`、`npm test`、`npm run test:browser`。必要时设置 `BROWSER_PATH` 指向 Chrome 或 Edge。
- 欢迎贡献带有预期结果的虚构回归案例。请勿提交真实客户对话、密钥或本地数据库。

项目立意参考 [Dify](https://github.com/langgenius/dify)、[DSPy](https://github.com/stanfordnlp/dspy)、[Langfuse](https://github.com/langfuse/langfuse) 与 [autoresearch](https://github.com/karpathy/autoresearch)。独立实现，采用 [MIT](LICENSE)。[前端依赖声明](docs/assets.txt)。
