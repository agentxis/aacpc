#!/usr/bin/env bash
# Single source of truth for AACPC checks. GitHub CI (.github/workflows/ci.yml)
# calls this script; the Playwright suite runs via scripts/e2e.sh.
set -euo pipefail

cd "$(dirname "$0")/.."

node common/scripts/install-run-rush.js install
node common/scripts/install-run-rush.js build --to aacpc

expected="$(node -p "require('./packages/aacpc/package.json').version")"
actual="$(sed -n 's/.*AACPC_VERSION = \"\(.*\)\".*/\1/p' packages/aacpc/src/shared/version.ts)"
if [ "$expected" != "$actual" ]; then
  echo "AACPC_VERSION ($actual) does not match package.json ($expected)" >&2
  exit 1
fi

(cd packages/core && npm test)
(cd packages/components && npm test)
(cd packages/web && npm test)
(cd packages/aacpc && npm run typecheck && npm run lint && npm test)
(cd packages/components && npm run typecheck && npm run lint)
(cd packages/web && npm run typecheck)
(cd packages/core && npm run typecheck)
(cd packages/protocol && npm run typecheck)
