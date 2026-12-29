# AgentJetty

**Turn a bad AI answer into a test. Let the model try a fix. Ship it only if the old answers still work.**

[**Try the studio →**](https://cybom.github.io/agentjetty/) · [简体中文](README.zh-CN.md) · [Run a model](docs/connect.md) · [How experiments work](docs/engineering.md) · [Five AI tools & two walkthroughs](https://cybom.github.io/agentjetty/collection/#en) · [MIT](LICENSE)

AgentJetty is a self-hosted studio for AI classification, knowledge assistants and JSON extraction. Build a small AI app, inspect its mistakes, compare prompts and retrieval strategies, then publish a checked version behind a local API. A single Node.js process serves the UI, experiment queue and SQLite database.

[![AgentJetty showing seven corrected cases, five preserved answers, paired predictions and the release gate.](docs/workspace.png)](https://cybom.github.io/agentjetty/)

## A higher average can hide a regression

Open the [Chinese ticket queue](https://cybom.github.io/agentjetty/#zh) in a fresh tab. The selected strategy answers **11 of 12** tickets correctly, up from **9 of 12**. One refund question now goes to the delivery team. Select the red line to compare both predictions. The release is blocked.

The [English dataset](https://cybom.github.io/agentjetty/) passes. Click **Publish candidate → Publish now → Try live**. Enter `My parcel has not left the depot.` Use **Turn into test** to save the correct team and run the experiment again.

Both examples use fictional tickets. The sandbox runs the same local retriever, evaluator and release logic as the server. It has no network model, durable storage or public inference endpoint. Export your app before closing the tab. These fixtures demonstrate workflow behavior and are not performance benchmarks.

## Start in three commands

Install Git and **Node.js 24.12+**. No production package install or API key is needed for the included classifier and passage search.

```sh
git clone https://github.com/cybom/agentjetty.git
cd agentjetty
node bin/agentjetty.ts serve
```

Open [127.0.0.1:4389](http://127.0.0.1:4389). For a new workspace with Chinese fixtures, use `serve --zh`. For Docker, use `docker compose up --build`. Local state lives in `~/.agentjetty` or the Compose data volume.

## From a first attempt to a release

| Workspace | What you can do |
| --- | --- |
| App builder | Define routing labels, answer questions from documents, or extract structured fields. Import UTF-8 Markdown and text. |
| Playground | Send a real input to the draft or active release. Inspect matched examples, passage IDs, retrieval scores and usage. |
| Test cases | Import JSONL, choose exact, phrase or nested JSON checks, require cited evidence and mark critical cases. Review model-designed edge cases before saving. |
| Experiments | Try different demonstrations, retrieval features, a challenger model or an instruction rewrite. Pause and resume after a checkpoint. |
| Traces | Open a recent API response and turn a correction into a labeled example. |
| Releases | Publish a snapshot, call it from Python or JavaScript, stop serving or reactivate an older version. |

**Two separate decisions.** Learning cases select a candidate. Only the baseline and that candidate get scored on the holdout. A failed critical holdout, a regression, incomplete results or a missed target blocks publication. A human still chooses whether to release. Editing the draft invalidates older checks. Read the [selection rules and limitations](docs/engineering.md).

## Connect an LLM

Start an [Ollama-compatible server](https://docs.ollama.com/api/openai-compatibility) with a model you already have, then replace the example name.

```sh
JETTY_MODEL=qwen2.5:3b node bin/agentjetty.ts serve
```

On Windows PowerShell, use `$env:JETTY_MODEL="qwen2.5:3b"` before the start command. Choose the model in **App builder**. Up to three endpoints can be configured, including llama.cpp, Ollama and compatible HTTPS providers. Remote calls require explicit operator opt-in. [Connection guide and API examples →](docs/connect.md)

The built-in engine is a sparse text classifier and extractive search engine. Connect a language model for generative answers, instruction rewriting and structured extraction. The local release API offers `/v1/apps/{id}/predict` and a single-message subset of Chat Completions. It does not execute tools.

## Test an app in CI

```sh
node bin/agentjetty.ts check examples/support.json --optimize
node bin/agentjetty.ts check examples/support.zh-CN.json --optimize --json
```

Open [the example scorecard](docs/collection/scorecard.json) in [DataGlint](https://cybom.github.io/dataglint/#en) to compare learning and holdout results on separate charts. The [interactive collection](https://cybom.github.io/agentjetty/collection/#en) includes both the download and a walkthrough.

The second command intentionally exits **1**. A passing gate returns **0** and a configuration or inference error returns **2**. The scorecard omits raw requests and answers. Run `node bin/agentjetty.ts --help` for model and coach options. Connect a client with [examples/client.py](examples/client.py).

### Real model smoke test

A local CPU run using Qwen2.5-0.5B-Instruct Q4_K_M through llama.cpp exercised retrieval, inference and a generated instruction. All three extraction holdouts passed with the original strategy. On the tiny library example the selected strategy improved from one correct answer to two out of three, below the required three. The release stayed blocked. Different server settings and model versions can change these results.

## Contribute

```sh
npm ci --ignore-scripts
npm run check
npm run build
npm test
npm run test:browser
```

Set `BROWSER_PATH` to Chrome or Edge if needed. Commit rebuilt `docs` assets with UI changes. Tests run without paid APIs. A useful contribution is a small **fictional** regression fixture with an expected outcome and a short explanation. Never include credentials, customer conversations, private documents or a local database.

Designed for one trusted operator on localhost. The studio itself has no multi-user authentication. Protect the SQLite directory and app exports. Keep holdouts fresh and inspect generated tests before relying on them.

The design draws on [Dify](https://github.com/langgenius/dify) for app building, [DSPy](https://github.com/stanfordnlp/dspy) for optimization, [Langfuse](https://github.com/langfuse/langfuse) for trace-driven improvement and [autoresearch](https://github.com/karpathy/autoresearch) for measured iterations. Independent implementation under [MIT](LICENSE). [Bundled UI licenses](docs/assets.txt).
