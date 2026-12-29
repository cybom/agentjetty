# Connect a model and call a release

The default local service binds to `127.0.0.1:4389`. The included browser build uses the same origin. There is no hosted backend behind the Pages demo.

## Model connections

Start your own Chat Completions server first. One option is [Ollama's compatibility endpoint](https://docs.ollama.com/api/openai-compatibility). Replace the example model with one already installed.

```powershell
$env:JETTY_MODEL="qwen2.5:3b"
$env:JETTY_BASE_URL="http://127.0.0.1:11434/v1"
node bin/agentjetty.ts serve
```

```sh
export JETTY_MODEL=qwen2.5:3b
export JETTY_BASE_URL=http://127.0.0.1:11434/v1
node bin/agentjetty.ts serve
```

| Variable | Meaning |
| --- | --- |
| `JETTY_MODEL` | Name or model alias for slot A. Omit it for built-in-only use. |
| `JETTY_BASE_URL` | API base ending before `/chat/completions`. Defaults to the Ollama address above. |
| `JETTY_API_KEY` | Optional server-side credential for the selected endpoint. Never stored in a blueprint. |
| `JETTY_MODERN=1` | Use `max_completion_tokens` and omit temperature. Default sends `max_tokens` and zero temperature. |
| `JETTY_ALLOW_REMOTE=1` | Allows explicitly configured HTTPS providers beyond loopback. Redirects are refused. |
| `JETTY_MAX_CALLS` | Maximum planned model requests per experiment, default 500. |
| `JETTY_TIMEOUT_SECONDS` | Timeout for one model request, default 100, range 2–600. |
| `JETTY_HOME` | SQLite and API token directory, default `~/.agentjetty`. |
| `JETTY_TOKEN` | Optional service bearer token, 24–512 printable ASCII characters. The server generates a private token file if absent. |
| `JETTY_PORT` | Studio port. Default 4389. |

Set `JETTY_MODEL_B` and `JETTY_BASE_URL_B` for another model. The credentials and modern mode have the same suffix. Use `_C` for a third. Fill slots from A in order. Restart the local service after changes. Run `node bin/agentjetty.ts models` to see available IDs. Imported files cannot set a server URL or credentials.

The draft model receives its instructions, user input, selected demonstrations, label definitions and selected passages. Test design can send up to four source excerpts and six learning examples. The optional coach sees learning errors. A remote provider may store inputs or charge for requests. Use only data you have permission to process. Neither a model response nor an uploaded document is trusted code.

## Make a prediction

Publish a passing candidate in **Experiments**. Obtain the local bearer token with `node bin/agentjetty.ts token` on the service host. Keep it private. The client can set its environment from the token command without printing the value.

```sh
export JETTY_TOKEN="$(node bin/agentjetty.ts token)"
curl -fsS http://127.0.0.1:4389/v1/apps -H "Authorization: Bearer $JETTY_TOKEN"
```

```powershell
$env:JETTY_TOKEN = node bin/agentjetty.ts token
$headers = @{Authorization = "Bearer $env:JETTY_TOKEN"}
Invoke-RestMethod -Uri http://127.0.0.1:4389/v1/apps -Headers $headers
```

**Releases** creates a Python and JavaScript example with the current app URL. A standard-library Python client is also in [examples/client.py](../examples/client.py).

```http
POST /v1/apps/{id}/predict HTTP/1.1
Content-Type: application/json
Authorization: Bearer {local token}

{"input":"My parcel is stuck at a depot."}
```

The response contains `answer`, `release`, `version`, `trace`, `ms`, `usage` and any cited passage excerpts. Training examples and the system prompt are excluded. A trace is kept locally.

## Use a Chat Completions client

`GET /v1/models` lists published applications as `jetty/{app-id}`. `POST /v1/chat/completions` accepts **one user text message** for a stateless prediction. Multi-turn history, extra tools and response schemas are unsupported. Generation settings come from the release. With `stream: true` the endpoint buffers the prediction and emits a single content delta followed by a stop event. It does not expose token-by-token latency.

```python
import os
from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:4389/v1", api_key=os.environ["JETTY_TOKEN"])
models = client.models.list().data
print([m.id for m in models])
result = client.chat.completions.create(
    model=models[0].id,
    messages=[{"role": "user", "content": "I forgot my password."}],
)
print(result.choices[0].message.content)
```

This optional example uses an OpenAI SDK. Confirm the selected model ID if you have several releases.

## Containers

```sh
docker compose up --build
```

The included Compose configuration publishes only the loopback port, runs as a non-root user and persists `/data`. Use `docker compose exec agentjetty node bin/agentjetty.ts token` inside that installation. A container's loopback address points to the container. For a model running on your desktop, direct Node startup is simplest. Do not expose the unauthenticated local studio outside its intended machine.
