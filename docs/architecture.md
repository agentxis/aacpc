# Architecture

```text
Browser (React 19 + shadcn/ui + TanStack)
   │ REST + WebSocket (127.0.0.1, token)
   ▼
AACPC Node process
   ├─ Fastify: static assets / API / WebSocket event bus (thin adapter)
   └─ @aacpc/core
        ├─ AcpConnection: ACP v1 over stdio JSON-RPC
        ├─ AgentManager: agents, sessions, permissions, elicitation, workspaces
        ├─ AgentConfigStore / SessionStore / WorkspaceStore
        └─ TerminalManager / filesystem handlers
        │ stdin/stdout NDJSON JSON-RPC
        ▼
ACP agent process (opencode, claude-acp, dsh acp, ...)
```

## Process model

AACPC keeps **one ACP connection per configured agent**. Sessions for the same agent share that connection, so
opening a new chat does not spawn another process. `killAgent` terminates the agent process and marks its sessions
as closed.

- The session `cwd` is passed to ACP `session/new`, so the agent starts in the directory the user chose.
- Cancelling a prompt does not kill the agent.
- Closing a session releases its ACP session; agents that support `session/load` can reopen it.
- After a server restart, the next prompt reconnects the agent and creates/loads the ACP session. Local history is
  preserved, but agent-side context may be lost.

## Event flow

- Every server event has a monotonically increasing `seq` and an `at` timestamp.
- Events are persisted in `sessions.json` and broadcast to every connected WebSocket client.
- After reconnecting, the browser calls `GET /api/sessions/:id/events?since=<seq>` to replay missing events.
- `session/update` payloads are normalized into timeline items in `packages/aacpc/web/lib/timeline.ts`.

## Persistence

```text
~/.aacpc/
├─ config.json
├─ agents.json
├─ sessions.json
├─ workspaces.json
└─ logs/aacpc.log
```

Writes are atomic (temporary file + rename); directories use `0700` and files `0600`. Agent environment variables are
never returned to the browser in plaintext.

## Security

- The server binds to loopback by default; REST and WebSocket require the startup token.
- WebSocket upgrades validate the `Origin` header.
- Permissions are never auto-approved; unanswered requests time out as cancelled.
- `fs` and `terminal` are not a sandbox: an ACP agent can execute local commands. The security boundary is a trusted
  agent plus explicit user approval plus local-only access.

## Reuse

`@aacpc/core` is framework-agnostic. ACP connections, agent lifecycle, sessions, workspaces, permissions,
elicitation, terminals and filesystem handlers live there; downstream clients only need to provide their own
transport and UI.
