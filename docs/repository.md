# Repository model

AACPC has two git remotes with different jobs. They are not interchangeable.

| Remote | Role | Who writes |
| --- | --- | --- |
| `origin` — private CNB repository | Source of truth: development, commits, CNB CI | Maintainers |
| `github` — `github.com/agentxis/aacpc` | Public snapshot: docs, issues, pull requests, GitHub Actions, npm releases | Release tooling only |

## Source of truth

Development happens in the private CNB repository. Public GitHub `main` is a **content snapshot**: a single commit
whose tree matches a committed CNB ref. The two histories are unrelated on purpose — never merge or rebase them.

## Publishing a snapshot

```bash
git fetch origin
scripts/publish-github.sh main
```

The script appends one snapshot commit on top of the previous public `main` (so the push is fast-forward), pushes it,
and tags it `snapshot-YYYYMMDD-HHMMSS`. It refuses to publish trees containing `.env`, private keys or certificates.
Run `DRY_RUN=1 scripts/publish-github.sh` to inspect the result without pushing.

Publish a snapshot before every npm release so the package, the public source and the internal source all point at
the same code.

## CI split

| Pipeline | Purpose | Runs on |
| --- | --- | --- |
| CNB `.cnb.yml` | Merge gate | every branch push |
| GitHub `ci.yml` | Public build gate | `main` push, pull requests, manual dispatch |

Both pipelines call `scripts/ci.sh`. Add checks there, never to one pipeline only.

## Contributions from GitHub

Issues and pull requests are welcome. Because the public repository is a snapshot, maintainers import accepted pull
requests as patches into the private repository:

```bash
gh pr diff <number> | git am -3
```

The change then appears in the next snapshot. See `CONTRIBUTING.md`.

## Releases

`@aacpc/core`, `@aacpc/components` and `aacpc` are published from the GitHub **Release to npm** workflow
(`workflow_dispatch`), using npm trusted publishing. See `RELEASING.md`. Always release from a snapshot commit,
never from an unpublished branch.
