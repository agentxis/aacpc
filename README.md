# AACPC

**Alternative Agent Client Protocol Client** — a local-first ACP client for the browser.

[English](README.md) · [简体中文](README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![ACP v1](https://img.shields.io/badge/ACP-v1-6f42c1.svg)](https://agentclientprotocol.com/)
[![CI](https://github.com/agentxis/aacpc/actions/workflows/ci.yml/badge.svg)](https://github.com/agentxis/aacpc/actions/workflows/ci.yml)
[![Node](https://img.shields.io/badge/node-%3E%3D22.20-339933.svg)](https://nodejs.org/)

AACPC is a desktop-class web client for the [Agent Client Protocol](https://agentclientprotocol.com/). It starts
ACP agents as local child processes, speaks JSON-RPC over stdio, and streams messages, reasoning, tool calls, plans,
permissions, terminal output and file operations into a fast React UI. Your prompts, credentials and session data
stay on your machine.

## Why AACPC

ACP makes agents portable across editors. AACPC gives that protocol a standalone, local-first home:

- **Local by default** — the server binds to `127.0.0.1`, every request needs a startup token, and no data leaves
  your machine unless the agent itself calls an external service.
- **Multi-agent** — keep several ACP agents configured side by side and switch per session.
- **Session continuity** — sessions and events are stored on disk and replayed after a reconnect; agents that
  support `session/load` can be reopened.
- **Rich ACP surface** — permissions, elicitation, plans, modes, model/config options, terminals, file reads/writes
  and process cleanup are handled by the client.

## Features

- 36 built-in agent presets, including OpenCode, Claude Agent, Codex CLI, Gemini CLI, Qwen Code and DeepSeek Harness.
- Streaming Markdown with typewriter reveal, reasoning traces, tool calls, plans and terminal output.
- Permission prompts and structured [elicitation](https://agentclientprotocol.com/) forms.
- Workspaces: group sessions by directory, favorite, archive, rename, search and filter.
- Model / reasoning-effort / mode selectors driven by ACP `configOptions`.
- Session close/reopen, archive/unarchive, pin/rename and delete.
- Local config, agent env, session history and logs under `~/.aacpc` (override with `AACPC_HOME`).

## Quick start

### Requirements

- Node.js **>= 22.20** (see `rush.json`)
- Rush 5 (the repo bootstraps pnpm automatically)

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

### Global install

```bash
npm i -g aacpc
aacpc
```

If your registry/mirror lags behind npm, prefer installing a pinned version or build a tarball:

```bash
cd packages/aacpc
npm pack
npm i -g ./aacpc-*.tgz
```

## Usage

```bash
aacpc [--port 7317] [--host 127.0.0.1] [--data-dir ~/.aacpc] [--token <token>] [--no-open] [--verbose]
aacpc --version
```

| Option | Description |
| --- | --- |
| `--port` | HTTP port (default `7317`; `0` picks a random port) |
| `--host` | Bind address (default `127.0.0.1`) |
| `--data-dir` | Data directory (default `~/.aacpc`) |
| `--token` | Access token (random per start by default) |
| `--no-open` | Do not open the browser automatically |
| `--verbose` | Debug logging |

Data layout:

```text
~/.aacpc/
├── config.json     # theme, default cwd, UI preferences
├── agents.json     # agent commands, args, env and defaults
├── sessions.json   # session metadata and event history
├── workspaces.json # registered workspaces
└── logs/
```

The first run seeds **OpenCode** as the only default agent. More agents can be added from the **Agent registry** in
the UI; AACPC never installs binaries automatically.

## Architecture

```text
Browser (React 19 + shadcn/ui + TanStack)
        │  HTTP / WebSocket (token protected)
        ▼
AACPC server (Fastify)
        │
        ├── @aacpc/core: ACP connections, registry, sessions, workspaces, permissions
        └── child processes: ACP agents over stdio JSON-RPC
```

| Package | Role |
| --- | --- |
| `packages/core` | `@aacpc/core`: framework-agnostic ACP client, registry, stores and process management |
| `packages/components` | `@aacpc/components`: shadcn/ui (React Aria) components and ACP chat primitives |
| `packages/aacpc` | `aacpc`: CLI, Fastify API/WS adapter and the web app |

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
- UI primitives are generated with the shadcn CLI under `packages/components/src/components/ui`; ACP-specific
  compositions live in `packages/components/src/components/acp`.
- The server exposes only typed endpoints in `packages/aacpc/src/shared/protocol.ts`.

## Releasing

See [RELEASING.md](RELEASING.md) for the npm/GitHub Actions release process.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a PR. Please follow the
[Code of Conduct](CODE_OF_CONDUCT.md) and report security issues privately per [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 AACPC contributors