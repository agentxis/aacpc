# Changelog

All notable changes to AACPC are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.1] - 2026-12-07

### Fixed

- Use `@fastify/static@^10.1.12` so `npm i -g aacpc` resolves on registries and mirrors that have not picked up
  11.0.0 yet (fixes the `ETARGET` install failure).

### Changed

- CNB and GitHub CI now share `scripts/ci.sh`; CNB also runs typecheck and lint, and covers feature branch pushes.
- CI and the npm release workflow run on Node 26.13, so `npm@latest` (required by trusted publishing) installs cleanly.
- Document the private-CNB / public-GitHub repository model and add `scripts/publish-github.sh` for snapshots.

## [0.1.0] - 2026-12-04

### Added

- Local-first ACP web client with a Fastify server, React UI and token-protected HTTP/WebSocket API.
- `@aacpc/core`: agent connections, 36-agent registry, session/workspace stores, permissions, elicitation,
  terminals and filesystem handlers.
- Streaming chat timeline with Markdown, typewriter reveal, reasoning traces, tool calls, plans and terminal output.
- Workspaces, favorites, archive filters, search, session rename/pin/close/reopen/delete.
- Agent registry, custom agent configuration, model/config selectors, auth and cancellation.
- Bilingual README, contribution guide, security policy and CI.
