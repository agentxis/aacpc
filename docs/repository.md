# Repository model

AACPC is maintained in a single public repository: [`agentxis/aacpc`](https://github.com/agentxis/aacpc).

- `main` is the only source of truth. Develop on feature branches and open pull requests against `main`.
- CI and releases run on GitHub: `.github/workflows/ci.yml` and `.github/workflows/release.yml`.
- Issues and pull requests are handled directly in the GitHub repository.
- All checks live in `scripts/ci.sh`; GitHub CI calls it.

## Releases

`@aacpc/core`, `@aacpc/components` and `aacpc` are published from the GitHub **Release to npm** workflow
(`workflow_dispatch`), using npm trusted publishing. See `RELEASING.md`. Always release from a reviewed commit
on `main`.
