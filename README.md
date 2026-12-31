# AACPC

**Alternative Agent Client Protocol Client** — a local-first ACP client for the browser.

[English](README.md) · [简体中文](README.zh-CN.md) · [Website](https://aacpc.agentxis.com)

[![Website](https://img.shields.io/badge/website-aacpc.agentxis.com-6d5dfc.svg)](https://aacpc.agentxis.com)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![ACP v1](https://img.shields.io/badge/ACP-v1-6f42c1.svg)](https://agentclientprotocol.com/)
[![CI](https://github.com/agentxis/aacpc/actions/workflows/ci.yml/badge.svg)](https://github.com/agentxis/aacpc/actions/workflows/ci.yml)
[![Node](https://img.shields.io/badge/node-%3E%3D22.20-339933.svg)](https://nodejs.org/)

AACPC is a desktop-class web client for the [Agent Client Protocol](https://agentclientprotocol.com/). It starts
ACP agents as local child processes, speaks JSON-RPC over stdio, and streams messages, reasoning, tool calls, plans,
permissions, and elicitation forms into a fast React UI. Your prompts, credentials, and session data stay on your
machine.

Official website: **https://aacpc.agentxis.com**

## Why AACPC

ACP makes agents portable across editors. AACPC gives that protocol a standalone, local-first home:

- **Local by default** — the server binds to `127.0.0.1`, every request needs a startup token, and no data leaves
  your machine unless the agent itself calls an external service.
- **Multi-agent** — keep several ACP agents configured side by side and switch per session.
- **Session continuity** — sessions and events are stored on disk and replayed after a reconnect; agents that
  support `session/load` or `session/resume` can be reopened, and `session/list` can import existing agent sessions.
- **Rich ACP surface** — permissions, elicitation, plans, modes, model/config options, terminals, file reads/writes,
  and process cleanup are handled by the client.
- **Frontend/backend separation** — the browser UI (`@aacpc/web`) and the Fastify server/CLI (`aacpc`) are separate
  packages that communicate over a typed REST/WebSocket protocol (`@aacpc/protocol`).

## Features

- 36 built-in agent presets, including OpenCode, Claude Agent, Codex CLI, Gemini CLI, Qwen Code and DeepSeek Harness.
- Streaming Markdown with typewriter reveal, reasoning traces, tool calls, plans, and terminal output.
- Permission prompts and structured elicitation forms rendered inline in the conversation flow — switching sessions
  is never blocked by a modal dialog, and pending requests survive a page refresh.
- ACP authentication: when an agent requires sign-in, AACPC shows its `authMethods`, relays the agent's sign-in
  URL, and retries session creation after login.
- Import existing sessions from any agent that supports ACP `session/list` and `session/load` or `session/resume`.
- Workspaces: group sessions by directory, favorite, archive, rename, search, and filter.
- Model / reasoning-effort / mode selectors driven by ACP `configOptions`.
- Default agent, default model, and default permission policy configured in Settings.
- Web UI in the six official UN languages — Arabic, Chinese, English, French, Russian and Spanish — with Arabic
  RTL support and a language preference in Settings (`auto` follows the browser).
- Clear session actions: **close**, **archive**, and **delete** have distinct, documented meanings (see
  [docs/sessions.md](docs/sessions.md)).
- Scheduled tasks: send prompts to an existing or new session using `at` / `after` / `every` / `daily` /
  `weekly` / `cron` / `rrule`, with pause, resume, run-now and restart recovery (see
  [docs/schedule.md](docs/schedule.md)).
- Local config, agent env, session history, and logs under `~/.aacpc` (override with `AACPC_HOME`).

## Quick start

### Requirements

- Node.js **>= 22.20** (see `rush.json`) for npm/source installs. The standalone binary bundles its own runtime.
- Rush 5 (only needed when running from source; the repo bootstraps pnpm automatically).

### npm

The recommended way to install AACPC is npm:

```bash
npm i -g aacpc
aacpc
```

Or run it without a global install:

```bash
npx aacpc
```

If your registry/mirror lags behind npm, pin a version or build a tarball:

```bash
npm i -g aacpc@0.1.1
# or
cd packages/aacpc
npm pack
npm i -g ./aacpc-*.tgz
```

### Standalone binary

Prebuilt binaries for Linux, macOS, and Windows are published to
[GitHub Releases](https://github.com/agentxis/aacpc/releases):

```bash
curl -fsSL https://aacpc.agentxis.com/install.sh | sh
aacpc
```

The installer detects your OS/architecture and puts `aacpc` in `~/.local/bin` (override with `AACPC_INSTALL_DIR`).
To install a specific release, set `AACPC_VERSION=0.1.1`. You can also download `aacpc-<os>-<arch>` from the Releases
page manually.

### From source

```bash
git clone https://github.com/agentxis/aacpc.git
cd aacpc
node common/scripts/install-run-rush.js update
node common/scripts/install-run-rush.js build --to aacpc
cd packages/aacpc
npm start
```

The server prints a local URL containing an access token. Open that URL; never expose the port without a token.

## Usage

```bash
aacpc [--port 7317] [--host 127.0.0.1] [--data-dir ~/.aacpc] [--token <token>]
      [--public-url <url>] [--trusted-host <authority>] [--tls-cert <file> --tls-key <file>]
      [--no-open] [--verbose]
aacpc --version
```

| Option | Description |
| --- | --- |
| `--port` | HTTP port (default `7317`; `0` picks a random port) |
| `--host` | Bind address (default `127.0.0.1`) |
| `--data-dir` | Data directory (default `~/.aacpc`) |
| `--token` | Access token (random per start by default) |
| `--public-url` | Advertised HTTP(S) root used in the printed/opened URL; grants no host trust; root path only |
| `--trusted-host` | Browser `Host`/`Origin` authority to accept (`host` or `host:port`; repeatable) |
| `--tls-cert` / `--tls-key` | Serve HTTPS directly with a PEM certificate chain and unencrypted private key (both required) |
| `--no-open` | Do not open the browser automatically |
| `--verbose` | Debug logging |

Data layout:

```text
~/.aacpc/
├── config.json     # language, theme, default cwd/agent/model/permission, UI preferences
├── agents.json     # agent commands, args, env and defaults
├── aacpc.db        # SQLite: sessions, event history, workspaces, kv
├── auth-secret     # signing key for browser session cookies (0600)
├── remote-access.json  # signed-in browser sessions / device list (0600)
└── logs/
```

### Remote access

Opening the printed `/?token=...` URL exchanges the launch token for a 30-day signed `HttpOnly; SameSite=Strict`
session cookie and redirects to `./`; the signing key persists in `auth-secret`, so cookies survive restarts. Pages
require the cookie, `/api/*` accepts either the cookie or the `X-AACPC-Token` header, and `/ws` accepts either the
cookie or `?token=`.

To expose AACPC behind a reverse proxy or direct TLS listener:

```bash
aacpc --host 127.0.0.1 --port 7318 --no-open \
  --public-url https://app.example:8443/ \
  --trusted-host app.example:8443
```

All requests pass a browser trust fence first: `Host` must be loopback, the bound address, or declared by
`--trusted-host`; cross-site requests and non-matching `Origin` headers are rejected with 403. The proxy must preserve
the browser-visible `Host` (including port) and forward WebSocket upgrades. `--public-url` only advertises the address
and does not grant trust, and path prefixes are not supported. See [docs/remote-access.md](docs/remote-access.md) for the
cookie model, nginx example, TLS flags and troubleshooting.

After signing in, the **Remote access** page in the sidebar (or `dsh web`-style remote connection settings)
manages access: copy the tokenized login link, create/regenerate/cancel one-time QR code logins (120s, exchanged on the
anonymous `/login` page), and view signed-in devices with online status and sign-out for other devices. Login links and
QR codes only include credentials when the advertised address is trusted; loopback deployments show the link but hide
QR login, while untrusted hosts show a clean URL only.

Older `sessions.json` / `workspaces.json` data is imported once and kept as a `.bak-<timestamp>` backup.

The first run seeds **OpenCode** as the only default agent. More agents can be added from the **Agent registry** in
the UI; AACPC never installs binaries automatically.

### Language

The AACPC web UI is available in the six official languages of the United Nations: Arabic, Chinese, English,
French, Russian and Spanish. Open **Settings → Appearance** and choose **Language**: `auto` (default, follows the
browser), `ar`, `zh`, `en`, `fr`, `ru` or `es`. The choice is stored in `config.json` and applies without reloading
the page. Arabic switches the interface to right-to-left; unsupported browser languages fall back to English. Text
provided by agents (session titles, tool names, permission option labels, replies) is shown as-is.

### Defaults

Open **Settings → Default agent, model, and permissions** to configure:

- `defaultAgentId` — preselected agent for new sessions.
- `defaultModel` — global default model; used when a new session does not specify one (takes precedence over an
  agent's own `defaultModel`).
- `defaultPermission` — `ask` (default, always prompt), `allow` (auto-select `allow_once`, otherwise another
  `allow_*` option), or `deny` (auto-select `reject_once`/`reject_*`, or cancel if unavailable).

### Session actions: close vs archive vs delete

All three actions only change AACPC's local state; none of them deletes the agent's own conversation history.

| Action | What it does |
| --- | --- |
| **Close** | Releases the ACP session and stops agent work. Local history stays and the session remains in the list; it can be reopened or continued later. |
| **Archive** | Closes the session and hides it from the default list. Local history is preserved; unarchive to restore. |
| **Delete** | Permanently removes the local AACPC session and its event history. The agent-side session is kept and can be imported again later. |

See [docs/sessions.md](docs/sessions.md) for details.

## Architecture

```text
Browser (React 19 + shadcn/ui + TanStack) — packages/web (@aacpc/web)
        │  HTTP / WebSocket (token or session cookie, typed protocol in @aacpc/protocol)
        ▼
AACPC server + CLI — packages/aacpc (aacpc)
        │
        ├── @aacpc/core: ACP connections, registry, sessions, workspaces, permissions
        └── child processes: ACP agents over stdio JSON-RPC
```

| Package | Role |
| --- | --- |
| `packages/core` | `@aacpc/core`: framework-agnostic ACP client, registry, stores, and process management |
| `packages/protocol` | `@aacpc/protocol`: shared REST/WebSocket event and config types (private) |
| `packages/components` | `@aacpc/components`: shadcn/ui (React Aria) components and ACP chat primitives |
| `packages/web` | `@aacpc/web`: browser frontend (Vite/React SPA, private) |
| `packages/aacpc` | `aacpc`: CLI, Fastify API/WS server, and bundled web assets |

The frontend and backend can be developed independently: `@aacpc/web` runs on Vite (port 5271) and proxies `/api`
and `/ws` to the server (default `http://127.0.0.1:7317`, override with `AACPC_API_URL`). `aacpc` embeds the built web
assets for single-command local installs.

## Development

```bash
node common/scripts/install-run-rush.js update
node common/scripts/install-run-rush.js build --to aacpc

cd packages/aacpc
npm run dev        # server + Vite
npm run typecheck
npm test
```

- TypeScript across all packages.
- Server tests live in `packages/aacpc/test`, core ACP unit tests in `packages/core/test`, component tests in
  `packages/components/test`, frontend timeline tests in `packages/web/test`, and browser e2e tests in
  `packages/web/e2e`.
- Run e2e tests with `cd packages/web && npx playwright install chromium && npm run test:e2e` (or `bash scripts/e2e.sh`).
- UI primitives are generated with the shadcn CLI under `packages/components/src/components/ui`; ACP-specific
  compositions live in `packages/components/src/components/acp`.
- The server and browser share types only through `@aacpc/protocol`.

## Releasing

See [RELEASING.md](RELEASING.md) for npm releases and the binary release workflow.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a PR. Please follow the
[Code of Conduct](CODE_OF_CONDUCT.md) and report security issues privately per [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 AACPC contributors
