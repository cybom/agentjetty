# AgentJetty engineering guide

AgentJetty is a single-user studio for **stateless text tasks**. It ships a browser UI, a local HTTP service, an experiment runner, SQLite storage and a small CLI. Credentials and outbound model requests live on the server. There is no code execution tool, shell agent or arbitrary URL input in app blueprints.

## Where the parts live

| Module | Responsibility |
| --- | --- |
| [Format](../src/core/format.ts) | Validate app blueprints and incoming cases. Rebuild typed objects from an allowlist. |
| [Retrieval](../src/core/retrieval.ts) | Rank labels, examples and passage windows in memory. |
| [Engine](../src/core/engine.ts) | Prepare instructions, request a prediction and apply deterministic checks. |
| [Test designer](../src/core/design.ts) | Propose new cases from learning data for human review. |
| [Runner](../src/core/trial.ts) | Select candidates, checkpoint progress and enforce release checks. |
| [Studio](../src/core/studio.ts) | Share actions between the in-memory browser sandbox and SQLite backend. |
| [HTTP](../src/server/http.ts) | Separate the local studio interface and token-authenticated prediction routes. |
| [Storage](../src/server/sqlite.ts) | Append outcomes, recover unfinished work and commit a release transactionally. |

## Selection protocol

1. Save a draft. Its revision, task, source texts, labels, checks and test cases become a snapshot when a run begins. An existing active release supplies the baseline. Without one, the baseline is the draft.
2. With optimization enabled, build alternatives for the count of few-shot examples, retrieval settings, an optional second provider and an optional instruction rewrite. The built-in engine uses text features, so the LLM coach is available only with a connected model.
3. For each **learn** example, remove that input before constructing its demonstration index. The coach receives up to eight learning inputs, outputs and expected answers, with mistakes first. It does not receive holdout records. Learning scores are selection signals. The coach has seen training answers, so its learning score is optimistic.
4. Minimize critical learning failures. Break ties by maximizing correct learning responses. Exact ties use the first candidate in the predefined order. Save this choice **before** checking the holdout. With an existing release, select among the new candidates.
5. Evaluate only the baseline and selected candidate on the holdout. If these are the same candidate, reuse the outcomes. The gate requires a complete result, the configured pass rate, zero critical holdout failures and no previously correct holdout that turned incorrect. No automatic release occurs.
6. A user can publish only while both the draft revision and active release still match. The release contains model settings, labeled learning examples, the instruction and knowledge sources. It excludes holdout records. Activating an earlier snapshot switches the endpoint for the next request.

The format rejects identical inputs across splits after NFKC normalization, case folding and whitespace folding. It also rejects validation inputs that occur in the active release's training pool. This cannot detect paraphrases, manually copied answers or contamination across repeated rounds. Group near-duplicates before splitting. Use fresh external tests before important decisions.

## What the scores mean

- **Routing** returns one label. The built-in route engine combines a BM25-style score for label definitions with a rank-discounted vote from nearby demonstrations. Word mode uses terms and CJK bigrams. Hybrid mode adds character features and a few English suffixes. The numeric weights are retrieval scores. An input with no matches yields `unclassified`.
- **Knowledge answers** retrieve short passages. The built-in engine quotes the best one. A connected LLM gets the selected passages and is asked to cite IDs such as `[S1.2]`. The optional citation check requires valid IDs and the expected phrase in cited evidence. Review semantic support and exceptions separately.
- **Extraction** requires a connected model. Expected JSON objects are matched recursively as subsets, while arrays require the same length and order. Strings and numbers keep their types. Malformed JSON fails.
- **All tasks** support forbidden substrings. Exact and contains checks use normalized text. No arbitrary regular expressions or code from imported cases is executed.
- Reported generation latency includes request-time retrieval and inference. Model usage is recorded only when provided. Blank usage means unknown. Latency and token counts are descriptive and do not choose the winner.

## Checkpoints and privacy

A single server processes one experiment at a time. Each prediction is saved before the next one. On restart, SQLite marks incomplete jobs as paused. Resume explicitly. If a provider succeeded but its result was interrupted before the local transaction committed, that call can recur. Provider errors fail the run instead of being counted as ordinary wrong answers. The model-call cap is a per-experiment upper bound for an uninterrupted run. Retries, interactive tests and test design are separate calls.

The browser sandbox has a memory-only repository. It does not expose a real network endpoint. In local mode SQLite contains inputs, outputs, retrieved passages and examples in plaintext under `JETTY_HOME`. Protect this folder and its backups. The UI lists ten recent runs, forty traces and up to eighty recent releases plus an older active release. Older records remain in SQLite. Stop the server before copying its data directory. Run a single process per directory.

The release freezes the configured model ID and endpoint, not weights behind a mutable model name. Use versioned aliases and stable serving parameters when reproducibility matters.

## Practical limits

- Node.js 24.12 or newer, modern desktop or mobile browsers. The local service is designed for one trusted user. Do not publish the studio on a shared network.
- Up to 180 cases, 32 text sources totaling 280,000 UTF-16 units, 30 labels and 3,500 units of input per request. Start small on a CPU.
- The built-in retriever has no semantic embedding model. Large context bundles may exceed the selected model's context length. Reduce the number of passages or demonstrations, or shorten examples.
- A holdout of twelve fictional tickets is a demonstration. It makes no claim about real-world accuracy.
