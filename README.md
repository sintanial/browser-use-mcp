# bu_mcp

**What it is:** a **Streamable HTTP [MCP](https://modelcontextprotocol.io/) server** so AI assistants can drive a **real browser** through [browser-use](https://github.com/browser-use/browser-use). You get long-lived sessions (`session_id`), live debug URL, polling (`session_status`), follow-up instructions (`session_supplement`), and clean shutdown (`session_close`). **Local mode** runs **headless Chromium** inside the container with a persistent profile; **cloud mode** (optional) uses Browser Use Cloud with your profile id.

**Who it is for:** anyone wiring Cursor, Claude Desktop, or custom MCP clients to automation that needs cookies, JS, and multi-step browsing—not just static HTTP fetches.

**Official Docker image:** [`sintanial/bu-mcp`](https://hub.docker.com/r/sintanial/bu-mcp) — `docker pull sintanial/bu-mcp:latest` (see [Docker](#docker) below).

**Agents:** read **`AGENTS.md`** first, then **`TOOLS.md`** for the full tool contract.

---

## Tools

| Tool | Role |
|------|------|
| `session_start` | Start + task → `session_id`, `live_url`. Optional **`bu_profile_id`** (cloud) → Browser Use API key required; without it → local headless Chromium with persistent profile (`~/.bu_mcp/local-profile` or `BU_MCP_LOCAL_USER_DATA_DIR`). Optional **`idle_timeout_seconds`** (default 900): auto-close the browser after the agent stops if no `session_status` / `session_supplement` for that long |
| `session_status` | Poll: status, output, optional steps / screenshot |
| `session_supplement` | Same session + new task text |
| `session_close` | End the session when work is done |

---

## Install

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -U pip
pip install -e .
```

CLI: **`bu-mcp`**. Module: **`python -m bu_mcp`**.

Dev tests: `pip install -e ".[dev]"` then `pytest tests/`.

Manual E2E (local + optional cloud): `python tests/e2e_local_cloud.py --help` (requires keys in env).

---

## Run

Streamable HTTP MCP — default **`http://127.0.0.1:8765/mcp`**.

| Variable | Default | Meaning |
|----------|---------|---------|
| `BU_MCP_HOST` | `127.0.0.1` | Bind (`0.0.0.0` in Docker) |
| `BU_MCP_PORT` | `8765` | Port |
| `BU_MCP_HTTP_PATH` | `/mcp` | Path |
| `BU_MCP_LOG_LEVEL` | `info` | Uvicorn log level |
| `BU_MCP_STATELESS_HTTP` | off | Stateless MCP transport |
| `BU_MCP_JSON_RESPONSE` | off | JSON instead of SSE |
| `BU_MCP_LOCAL_USER_DATA_DIR` | `~/.bu_mcp/local-profile` | Local Chromium profile |
| `BU_MCP_DEFAULT_MAX_STEPS` | `100` | Default step cap (max 500) |

Secrets: **`OPENAI_API_KEY`** / **`ANTHROPIC_API_KEY`** / **`BROWSER_USE_API_KEY`** (cloud), or HTTP headers / `tools/call` `_meta` — see **`TOOLS.md`**.

---

## Docker

**Pull and run** (minimal; set at least one LLM key):

```bash
docker run --shm-size=2g -p 8765:8765 \
  -e OPENAI_API_KEY="$OPENAI_API_KEY" \
  sintanial/bu-mcp:latest
```

MCP endpoint: **`http://127.0.0.1:8765/mcp`**. Use **`--shm-size=2g`** (or more) so Chromium is stable.

**Compose** (build from this repo):

```bash
cp .env.example .env   # optional
docker compose build
docker compose up -d bu-mcp
```

MCP URL from host: **`http://127.0.0.1:8765/mcp`**. Volume **`bu_mcp_profile`** → **`/data/bu-mcp-profile`** (persistent local browser profile).

---

## Documentation (root)

| File | Contents |
|------|----------|
| [`AGENTS.md`](AGENTS.md) | Short rules and flow for coding agents |
| [`TOOLS.md`](TOOLS.md) | Normative MCP tool definitions for this server |
| [`SKILL.md`](SKILL.md) | Optional skill descriptor for AI agents |

### Package layout (`bu_mcp/`)

| Module | Role |
|--------|------|
| `auth_keys.py` | Keys: HTTP / `_meta` / env |
| `instructions.py` | `initialize.instructions`, resource `bu-mcp://authentication` |
| `cloud/` | Browser Use Cloud HTTP |
| `local_profile.py` | Local Chromium profile dir |
| `tool_definitions.py` / `tool_handlers.py` | MCP tools |
| `sessions.py` | Session registry + browser-use agent |
| `llm_factory.py` | LLM for the agent |
| `server.py` | Streamable HTTP app |

---

## OpenClaw plugin

The `openclaw-plugin/` directory contains a native OpenClaw plugin that spawns and manages the bu-mcp process. To use it, add the path to your OpenClaw config:

```json5
{
  plugins: {
    load: { paths: ["/path/to/bu-mcp/openclaw-plugin"] },
    entries: {
      "openclaw-bu-mcp": { enabled: true }
    }
  }
}
```

Or install via CLI:

```bash
openclaw plugins install ./openclaw-plugin
```

---

## Security

No committed secrets. Use `.env` (gitignored) or your orchestrator’s secret store.
