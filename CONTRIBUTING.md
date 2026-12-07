# Contributing to AACPC

Thanks for taking the time to contribute! AACPC is a local-first ACP client, and contributions of all sizes are
welcome: bug reports, docs, translations, UI polish, protocol coverage and tests.

Please read and follow our [Code of Conduct](CODE_OF_CONDUCT.md). For security issues, **do not open a public issue**;
follow [SECURITY.md](SECURITY.md) instead.

## Ways to contribute

- Report a reproducible bug with the bug report template.
- Request or discuss a feature with the feature request template.
- Improve documentation or the Chinese/English README.
- Add tests for ACP edge cases.
- Add or fix an agent preset in `packages/aacpc/src/shared/agents.ts`.

## Development setup

Requirements:

- Node.js **>= 22.20**
- Rush 5 (the repo bootstraps pnpm through `install-run-rush.js`)
- Git

```bash
git clone https://github.com/agentxis/aacpc.git
cd aacpc
node common/scripts/install-run-rush.js update
node common/scripts/install-run-rush.js build --to aacpc
```

Run the app:

```bash
cd packages/aacpc
npm run dev
```

Useful checks:

```bash
cd packages/aacpc
npm run typecheck
npm run lint
npm test
```

## Project layout

| Path | Purpose |
| --- | --- |
| `packages/core` | Framework-agnostic ACP client, registry, stores and process management |
| `packages/components` | shadcn/ui (React Aria) components and ACP chat primitives |
| `packages/aacpc` | CLI, Fastify API/WebSocket adapter and the React web app |

Keep protocol and agent-lifecycle logic in `packages/core`; keep UI-only components in `packages/components`; keep
the HTTP/WS wiring in `packages/aacpc/src/server`.

## Coding guidelines

- TypeScript everywhere; avoid `any` unless there is a documented reason.
- Keep the server browser-facing contract in `packages/aacpc/src/shared/protocol.ts`.
- UI primitives under `packages/components/src/components/ui` are generated with the shadcn CLI. Put AACPC-specific
  compositions in `packages/components/src/components/acp`.
- Use the existing theme tokens; do not hard-code colors.
- Add or update tests when changing timeline normalization, session stores or protocol handling.
- Prefer small, focused pull requests. One problem per PR is easier to review.

Formatting is handled by Prettier (packages) and oxlint:

```bash
cd packages/aacpc
npm run format
npm run lint
```

## Commit and pull request process

1. Fork the repository and create a topic branch from `main`.
2. Make the change and run the checks above.
3. Keep the PR description focused: what changed, why, how it was tested.
4. Link related issues with `Fixes #123` or `Refs #123`.
5. A maintainer will review. Please be responsive to review comments.

Because the public repository is a content snapshot, maintainers import accepted pull requests as patches into the
internal repository. Your commits may be rebased or squashed, and the change appears in the next public snapshot.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) where practical, for example:

```text
feat(web): add workspace tree view
fix(core): keep agent ids on migration
docs: clarify session store layout
```

By submitting a contribution you agree that it is licensed under the [MIT License](LICENSE).

## Translations

Documentation is available in English (`README.md`) and Simplified Chinese (`README.zh-CN.md`). When changing
user-visible behavior, update both when possible. Code identifiers and protocol names stay in English.
