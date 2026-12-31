# Architecture

```text
Browser (React 19 + shadcn/ui + TanStack) — packages/web (@aacpc/web)
   │ REST + WebSocket (loopback, token/cookie), types in @aacpc/protocol
   ▼
AACPC Node process — packages/aacpc (aacpc CLI)
   ├─ Fastify: static assets / API / WebSocket event bus (thin adapter)
   └─ @aacpc/core
        ├─ AcpConnection: ACP v1 over stdio JSON-RPC
        ├─ AgentManager: agents, sessions, permissions, elicitation, workspaces
        ├─ AgentConfigStore / SessionStore / WorkspaceStore
        ├─ ScheduleService / ScheduleStore: Host 级定时任务
        └─ TerminalManager / filesystem handlers
        │ stdin/stdout NDJSON JSON-RPC
        ▼
ACP agent process (opencode, claude-acp, dsh acp, ...)
```

## Packages

| Package | Role |
| --- | --- |
| `packages/core` | `@aacpc/core`: framework-agnostic ACP client, registry, stores, permissions, terminals |
| `packages/protocol` | `@aacpc/protocol`: server/browser shared config, event and session types (private) |
| `packages/components` | `@aacpc/components`: React UI primitives and ACP chat compositions |
| `packages/web` | `@aacpc/web`: Vite/React SPA frontend (private) |
| `packages/aacpc` | `aacpc`: CLI, Fastify server and bundled web assets; also the standalone binary entrypoint |

## Frontend/backend separation

- `packages/web` owns the browser UI and depends on `@aacpc/components` and `@aacpc/protocol` only.
- `packages/aacpc/src/server` owns REST/WebSocket endpoints and serves the built web assets in production.
- During development the Vite dev server proxies `/api` and `/ws` to the server (`AACPC_API_URL`, default
  `http://127.0.0.1:7317`). Shared contracts live in `@aacpc/protocol`.
- The standalone binary embeds the built web assets in memory; the normal npm server serves `dist/web`.

## Process model

AACPC keeps **one ACP connection per configured agent**. Sessions for the same agent share that connection, so
opening a new chat does not spawn another process. `killAgent` terminates the agent process and marks its sessions
as closed.

- The session `cwd` is passed to ACP `session/new`, so the agent starts in the directory the user chose.
- Cancelling a prompt does not kill the agent.
- Closing a session releases its ACP session; agents that support `session/load` or `session/resume` can reopen it.
- After a server restart, the next prompt reconnects the agent and creates/loads the ACP session. Local history is
  preserved, but agent-side context may be lost.
- Agents that advertise `sessionCapabilities.list` can have their existing sessions listed with `session/list` and
  imported with `session/load` (preferred) or `session/resume`.

## Event flow

- Every server event has a monotonically increasing `seq` and an `at` timestamp.
- Events are persisted in SQLite (`session_event` table) and broadcast to every connected WebSocket client.
- After reconnecting, the browser calls `GET /api/sessions/:id/events?since=<seq>` to replay missing events.
- `GET /api/sessions/:id/events` returns a paged object `{ events, hasMore, oldestSeq, newestSeq }`; the browser loads the latest page first, loads older history with `before`, and caches recent sessions in memory.
- Pending permission and elicitation requests are restored from `GET /api/sessions/:id` after a reload and rendered
  inline in the chat timeline.
- `session/update` payloads are normalized into timeline items in `packages/web/src/lib/timeline.ts`.

## Persistence

```text
~/.aacpc/
├─ aacpc.db          # SQLite (WAL): sessions, events, workspaces, kv, schedule_task
├─ config.json
├─ agents.json
├─ auth-secret       # signing key for browser session cookies (0600)
├─ remote-access.json # signed-in browser sessions / device list (0600)
├─ sessions.json.bak-* / workspaces.json.bak-*   # one-time migration backups
└─ logs/aacpc.log
```

Session/event/workspace data lives in SQLite (`session`, `session_event`, `workspace`, `kv` tables; WAL + `synchronous=NORMAL`). The schema and migrations are defined with Prisma in `packages/core/prisma`; the Prisma Client and the embedded migration SQL are generated at build time, and the runtime applies pending migrations transactionally while baselining databases created by older releases. Existing `sessions.json`, legacy `sessions/` and `workspaces.json` are imported once in a transaction and then renamed to `.bak-<timestamp>`. Config JSON files are still written atomically (temporary file + rename); directories use `0700` and files `0600`. Agent environment variables are
never returned to the browser in plaintext. `config.json` also stores `defaultAgentId`, `defaultModel` and
`defaultPermission` (`ask` / `allow` / `deny`).

## Scheduled tasks

- `ScheduleService` runs in the AACPC server process and dispatches due tasks to sessions via ACP `session/prompt`.
- Tasks live in the `schedule_task` table, independent of sessions, and survive restarts. See [schedule.md](schedule.md).
- Manager restart recovery lazily calls `session/load` or `session/resume` before prompting a session that is not attached to the current ACP connection.
- Scheduled user messages carry `source: "schedule"` and a `scheduleId`, rendered with a badge in the timeline.

## Security

- The server binds to loopback by default. Opening the launch URL exchanges the startup token for a signed 30-day
  `HttpOnly; SameSite=Strict` session cookie; pages require the cookie, REST accepts the cookie or `X-AACPC-Token`,
  and WebSocket accepts the cookie or `?token=`.
- All HTTP and WebSocket requests pass a browser trust fence: the `Host` must be loopback, the bound address, or a
  `--trusted-host` authority; `Origin` must match the request authority; `sec-fetch-site: cross-site` is rejected.
  See [remote-access.md](remote-access.md).
- `--public-url` only advertises the external URL; `--tls-cert`/`--tls-key` can terminate TLS directly.
- Signed-in browser sessions are tracked in `remote-access.json`, so the Remote access page can list devices, show
  WebSocket presence, issue 120-second one-time QR login invitations, and revoke other sessions. One-time codes are
  exchanged on the anonymous `/login` page (fragment `#code=` never reaches server logs) and still pass the trust fence.
- The default permission policy is `ask`. Users may explicitly configure `allow` or `deny` in Settings; auto-approval
  should only be used in trusted local environments. Unanswered requests time out as cancelled.
- `fs` and `terminal` are not a sandbox: an ACP agent can execute local commands. The security boundary is a trusted
  agent plus explicit user approval plus local-only access.

## Reuse

`@aacpc/core` is framework-agnostic. ACP connections, agent lifecycle, sessions, workspaces, permissions,
elicitation, terminals and filesystem handlers live there; downstream clients only need to provide their own
transport and UI. `@aacpc/components` provides the chat primitives for other React ACP panels.
