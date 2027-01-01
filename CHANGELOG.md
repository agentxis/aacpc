# Changelog

All notable changes to AACPC are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.4] - 2027-01-01

### Added

- Remote access mode: exchange the launch token from `GET /?token=...` for a 30-day signed
  `HttpOnly` session cookie, with dual cookie / `X-AACPC-Token` auth for REST and WebSocket,
  Host / Origin / cross-site trust fencing, and new CLI options `--public-url`, `--trusted-host`,
  `--tls-cert`, and `--tls-key`.
- Remote access management page (`/remote-access`) with copyable login links, 120-second
  one-time QR-code sign-in, and device management with online status and sign-out for other
  devices.
- Default session titles now use the first user message (whitespace collapsed, truncated to
  80 characters with `…`); explicit, renamed, imported, and scheduled session titles are kept.
- Session row quick actions in the sidebar: hover/focus pin and archive buttons plus a "More"
  menu for pin/unpin, rename, close/resume, copy session ID, archive/unarchive, and delete.

### Fixed

- The mobile sidebar drawer close button no longer overlaps the connection status badge.

## [0.2.3] - 2026-12-31

### Added

- Session resume support via ACP `session/resume` for agents that do not advertise `session/load`
  (such as DeepSeek Harness / dsh), covering restore, restart recovery and importing existing
  sessions.
- Agent-level ACP authentication flow: `authMethods` are surfaced when an agent requires sign-in,
  sign-in URLs from agent notifications are relayed to the Web UI, the session API returns HTTP
  `401 auth_required`, and session creation is retried after login.

### Changed

- Upgraded `@agentclientprotocol/sdk` to 2.16.1.

### Fixed

- Restoring or reopening a session that already has local events no longer duplicates history:
  `session/load` replay updates are suppressed for those sessions while newly imported sessions
  still receive history.
- Session restore and import errors now include the agent-provided error detail (for example when
  a session is already owned by another process) instead of only a generic `Internal error`.

## [0.2.2] - 2026-12-29

### Fixed

- Keep the session header readable when the ACP agent returns many config options: the title area
  keeps a minimum width, config selects are narrower, and the session actions button stays on the
  config row instead of squeezing or overlapping the title.

### Changed

- Updated the GitHub Actions artifact actions in the standalone binary workflow:
  `actions/upload-artifact` v7 and `actions/download-artifact` v8.

## [0.2.1] - 2026-12-28

### Added

- Added the AACPC WeChat community group QR code to the Simplified Chinese README.

### Changed

- Core persistence migrated from MikroORM to Prisma 7: the SQLite schema and migrations now live under `packages/core/prisma`, stores use Prisma Client via the better-sqlite3 adapter, existing databases are baselined automatically, and the standalone SEA binary keeps embedding the native SQLite module.

## [0.2.0] - 2026-12-25

### Added

- Host-level scheduled tasks in `@aacpc/core`: SQLite-backed `schedule_task` storage, `at` / `after` / `every` / `daily` / `weekly` / `cron` / `rrule` timing, `session` / `new_once` / `new` targets, task-level permission policies, missed-occurrence catch-up and restart recovery.
- `/api/schedules` CRUD + run endpoints, `schedule.changed` WebSocket events, and a Web scheduled-tasks page with timeline badges for scheduled messages.
- Session archive/delete now reject sessions referenced by active scheduled tasks with `schedule_conflict`.

### Fixed

- Restore ACP sessions lazily after a server restart (`session/load`) instead of sending prompts to session ids the new agent process does not know; stale `RUNNING` sessions are reset on startup.
- Mobile navigation now opens a single non-empty sidebar drawer instead of nested overlays.

## [0.1.6] - 2026-12-24

### Added

- Agent replies now include a Copy button that copies the complete raw Markdown source, with a Clipboard API-first
  implementation and an `execCommand("copy")` fallback for non-secure (LAN HTTP) contexts; labels are provided in
  all six supported languages.
- Elicitation forms support MCP multi-select enum schemas (`type: "array"` with `items.anyOf` / `items.oneOf` /
  `items.enum`), rendering a checkbox group and submitting `string[]`; empty arrays are treated as missing.
- The standalone SEA binary embeds the matching better-sqlite3 prebuild and loads it at runtime from the data
  directory.

### Changed

- Session and event persistence moved from full-file `sessions.json` rewrites to SQLite (MikroORM +
  better-sqlite3, WAL): append-only transactional events, paged event API (`since` / `before` / `limit`),
  gzip/br compression, lightweight session lists, and one-time idempotent migration of `sessions.json`, legacy
  `sessions/` and `workspaces.json` with `.bak-<timestamp>` backups. The events API response changed from an
  array to a paged object, and core persistence methods are now async.
- Web chat caches the 10 most recent sessions, loads only the latest event page first, loads older history while
  scrolling up, fills reconnect gaps with `since`, normalizes events in O(n), and mounts collapsed trace/tool
  content lazily.
- Session headers now prefer `configOptions` over the legacy `modes` selector so agents exposing both no longer
  show two mode pickers.

### Fixed

- Code block copy and download actions are now clickable over LAN HTTP (emit the missing `pointer-events-auto`),
  use the clipboard fallback, delay Blob URL revocation, show inline feedback and localize their labels.

## [0.1.5] - 2026-12-23

### Changed

- Web app and website now use the compact interlocked AACPC ligature logo, rendered with the current text color so it adapts to light and dark themes. The site and web favicons use the geometric "A" glyph from the new mark.

## [0.1.4] - 2026-12-22

### Fixed

- Sync `configOptions` from the `session/set_config_option` response so options returned by the agent (such as
  `reasoning_effort` and `context_window`) appear immediately after switching models or creating a session with a
  specified model, without waiting for a later `config_option_update` notification.

## [0.1.3] - 2026-12-21

### Added

- Web UI localization for the six official UN languages (Arabic, Chinese, English, French, Russian and Spanish),
  including Arabic RTL support, a `language` preference (`auto` + six locales) in Settings persisted in `config.json`,
  and `I18nProvider` / `useI18n` exports from `@aacpc/components` for shared ACP components.
- GitHub Pages deployment workflow for `site/`, keeping the custom domain `aacpc.agentxis.com`.

## [0.1.2] - 2026-12-18

### Added

- Bilingual official website (`site/`) with a zh/en language switch driven by `?lang=`, localStorage, and browser language.
- Official website at [aacpc.agentxis.com](https://aacpc.agentxis.com) (`site/`), linked from GitHub and npm package metadata.
- npm install instructions (`npm i -g aacpc` / `npx aacpc`) and a standalone binary install path (`install.sh` +
  GitHub Releases built with Node SEA).
- Separate frontend package `@aacpc/web` and shared protocol package `@aacpc/protocol`; `aacpc` still bundles web assets.
- Default agent, default model and default permission policy (`ask` / `allow` / `deny`) in Settings.
- Import existing agent sessions via ACP `session/list` and `session/load`.
- Inline Elicitation cards rendered in the chat timeline; pending permissions/elicitations survive reloads.
- ACP connection, AgentManager, component, server integration and Playwright e2e tests, including an agent-tool workflow.
- Documentation for session close/archive/delete semantics (`docs/sessions.md`) and agent-tool workflows (`docs/workflows.md`).

### Fixed

- Permission and Elicitation selection no longer uses a blocking full-screen modal dialog; Elicitation supports ACP
  `oneOf` enum options and required-field validation.
- Removed the unexplained “ACP” label from chat bubbles and the composer.
- Fixed dialog sizing/scrolling so long dialogs stay inside the viewport.
- Fixed agent PATCH wiping `args`/`env` when only some fields were submitted.

## [0.1.1] - 2026-12-07

### Fixed

- Use `@fastify/static@^10.1.12` so `npm i -g aacpc` resolves on registries and mirrors that have not picked up
  11.0.0 yet (fixes the `ETARGET` install failure).

### Changed

- CI and the npm release workflow run on Node 26.13, so `npm@latest` (required by trusted publishing) installs cleanly.

## [0.1.0] - 2026-12-04

### Added

- Local-first ACP web client with a Fastify server, React UI and token-protected HTTP/WebSocket API.
- `@aacpc/core`: agent connections, 36-agent registry, session/workspace stores, permissions, elicitation,
  terminals and filesystem handlers.
- Streaming chat timeline with Markdown, typewriter reveal, reasoning traces, tool calls, plans and terminal output.
- Workspaces, favorites, archive filters, search, session rename/pin/close/reopen/delete.
- Agent registry, custom agent configuration, model/config selectors, auth and cancellation.
- Bilingual README, contribution guide, security policy and CI.
