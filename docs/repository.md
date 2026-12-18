# Repository model

AACPC is maintained in a single public repository: [`agentxis/aacpc`](https://github.com/agentxis/aacpc).

- `main` is the only source of truth. Develop on feature branches and open pull requests against `main`.
- CI and releases run on GitHub: `.github/workflows/ci.yml`, `.github/workflows/release.yml`,
  `.github/workflows/binary.yml` and `.github/workflows/pages.yml`.
- Issues and pull requests are handled directly in the GitHub repository.
- All checks live in `scripts/ci.sh`; GitHub CI calls it. The Playwright e2e suite runs via `scripts/e2e.sh` in CI.
- Official website: https://aacpc.agentxis.com (source in `site/`, deployed to GitHub Pages by
  `.github/workflows/pages.yml`).

## Packages

| Package | Published | Purpose |
| --- | --- | --- |
| `packages/core` (`@aacpc/core`) | yes | ACP client core |
| `packages/components` (`@aacpc/components`) | yes | React UI components |
| `packages/aacpc` (`aacpc`) | yes | CLI, Fastify server and bundled web assets |
| `packages/protocol` (`@aacpc/protocol`) | private | shared server/browser protocol types |
| `packages/web` (`@aacpc/web`) | private | browser frontend built into `aacpc` |

## Releases

`@aacpc/core`, `@aacpc/components` and `aacpc` are published from the GitHub **Release to npm** workflow
(`workflow_dispatch`), using npm trusted publishing. See `RELEASING.md`. Always release from a reviewed commit
on `main`.

Standalone binaries are built by the **Build binaries** workflow on `aacpc-v*` tags (or manual dispatch) and attached
to the GitHub Release. See `RELEASING.md`.
