# Releasing AACPC packages to npm

AACPC publishes three public packages:

| Package | Source | Notes |
| --- | --- | --- |
| `@aacpc/core` | `packages/core` | ACP client core |
| `aacpc` | `packages/aacpc` | CLI + web app; bundles `@aacpc/core` at build time |
| `@aacpc/components` | `packages/components` | React 19 + shadcn/ui components, compiled ESM + CSS |

`@aacpc/web` and `@aacpc/protocol` are private workspace packages that are built into `aacpc`; they are not published to npm.

All three packages are public. The release workflow can publish any subset, or `all`.

## 0. Start from `main`

Development and releases both happen in the GitHub repository. Make sure the changes you are releasing are
merged to `main` and CI is green, then run the workflow on `main`. See `docs/repository.md` for the repository
model.

The release workflow is [`.github/workflows/release.yml`](.github/workflows/release.yml). It is **manual only**
(`workflow_dispatch`) and never runs on a pull request.

## 1. One-time npm setup

1. Log in to [npmjs.com](https://www.npmjs.com/) as an account that can publish `aacpc`.
2. For the `@aacpc` scope (used by `@aacpc/core` and `@aacpc/components`), create the npm organization/scope
   **`aacpc`**, or change the package names to a scope you already own (for example `@agentxis/core` and
   `@agentxis/components`). A scope cannot be published unless the account owns it.
3. Create a **Granular Access Token** with:
   - read/write access to packages
   - access to the `aacpc` package and the `@aacpc` scope
4. In GitHub, open **Settings → Secrets and variables → Actions** and add:

   ```text
   NPM_TOKEN = <the token>
   ```

5. Recommended: create an environment named **`npm`** under **Settings → Environments** and add required
   reviewers. The workflow uses `environment: npm`, so publishing then needs approval.

Never commit the token or put it in `.npmrc`.

## 2. Choose a version

Bump the package(s) you are releasing and update the lockfile:

```bash
cd packages/core
npm version patch --no-git-tag-version
cd ../aacpc
npm version patch --no-git-tag-version
cd ../..
node common/scripts/install-run-rush.js update
```

Commit the version bump. The workflow reads the version from each `package.json`; it does not create commits for you.
When publishing `aacpc` for real (not a dry run), it also creates the matching `aacpc-v<version>` tag if needed and
dispatches the **Build binaries** workflow, so standalone binaries are released with the npm package. Do not push the
tag manually ahead of the release.

After a real publish of `aacpc`, the workflow installs `aacpc@<version>` into a temporary prefix and runs
`aacpc --version` as a smoke test. npm can take several minutes to make a freshly published version installable, so
the smoke test retries for up to 10 minutes before failing.

## 3. Run the workflow

GitHub → **Actions** → **Release to npm** → **Run workflow**:

| Input | Meaning |
| --- | --- |
| `package` | `aacpc`, `core`, `components`, or `all` |
| `tag` | npm dist-tag, usually `latest` |
| `dry_run` | `true` runs `npm publish --dry-run` without uploading |
| `use_token` | `false` uses npm Trusted Publishing (OIDC); `true` uses `NPM_TOKEN` for the first bootstrap publish |

The workflow:

1. checks out the repository
2. installs Node 26.13, Rush and dependencies
3. builds `@aacpc/core`, `@aacpc/components` and `aacpc`
4. runs typecheck, lint and tests
5. publishes the selected package(s) with `--access public --provenance`
6. for a real `aacpc` publish, creates the `aacpc-v<version>` tag if needed and dispatches the **Build binaries**
   workflow

For the first release, run with `dry_run: true`, inspect the tarball, then run again with `dry_run: false`.

For `aacpc`, trusted publishing is already configured: run with `use_token: false` to validate the pending
configuration. For a brand-new scoped package (`@aacpc/core` or `@aacpc/components`), configure `NPM_TOKEN` and run
once with `use_token: true`; after the package exists, configure its Trusted Publisher and use `use_token: false`.

## 4. Trusted publishing (recommended after bootstrap)

npm supports OIDC trusted publishing from GitHub Actions, which avoids storing `NPM_TOKEN`:

1. Publish the first version with the token-based workflow (`use_token: true`) so a new package exists.
2. On npmjs.com, open the package → **Settings → Trusted publishing**.
3. Add a GitHub publisher:
   - Organization/user: `agentxis`
   - Repository: `aacpc`
   - Workflow filename: `release.yml`
   - Environment: `npm`
4. Keep `id-token: write` and use `use_token: false`; the workflow does not set `NODE_AUTH_TOKEN` for OIDC publishes.
5. Use npm CLI **11.5.1+** (`npm install -g npm@latest` in the workflow) and keep `--provenance`.

Trusted publishing is per package, so configure it for `aacpc`, `@aacpc/core`, and `@aacpc/components`.

## 5. Verify

```bash
npm view aacpc version
npm view @aacpc/core version
npm view aacpc dist.tarball
```

Then install in a clean directory:

```bash
npm i -g aacpc
aacpc --version
```

## Manual fallback

If Actions is unavailable:

```bash
npm login
cd packages/core
npm publish --access public --provenance
cd ../aacpc
npm publish --access public --provenance
```

Only publish from a clean, reviewed commit on `main`.

## 6. Binary releases

The **Build binaries** workflow (`.github/workflows/binary.yml`) builds standalone executables with Node's
`--build-sea` support for Linux x64/arm64, macOS arm64/x64 and Windows x64. It runs on `aacpc-v*` tags or manual
dispatch and uploads assets named `aacpc-<os>-<arch>` (`.exe` on Windows) to the GitHub Release.
macOS binaries are ad-hoc signed with `codesign --force --sign -` after `--build-sea`; the workflow verifies
the signature because unsigned arm64 binaries are killed by the kernel on Apple Silicon.

The **Release to npm** workflow dispatches this workflow on the `aacpc-v<version>` tag after publishing `aacpc`.
For manual recovery or backfill, tag the released commit and push the tag:

```bash
git tag -a aacpc-v0.1.2 -m "aacpc 0.1.2 binaries"
git push origin aacpc-v0.1.2
```

The user-facing installer is `scripts/install.sh` (mirrored at `site/install.sh` and served from
https://aacpc.agentxis.com/install.sh). It resolves the latest release or `AACPC_VERSION`, downloads the matching
asset and installs it to `~/.local/bin/aacpc` (or `AACPC_INSTALL_DIR`).
