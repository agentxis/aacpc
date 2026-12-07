#!/usr/bin/env bash
# Single source of truth for AACPC checks. Both CNB (.cnb.yml) and GitHub
# (.github/workflows/ci.yml) call this script so the pipelines cannot drift.
set -euo pipefail

cd "$(dirname "$0")/.."

node common/scripts/install-run-rush.js install
node common/scripts/install-run-rush.js build --to aacpc

expected="$(node -p "require('./packages/aacpc/package.json').version")"
actual="$(sed -n 's/.*AACPC_VERSION = "\(.*\)".*/\1/p' packages/aacpc/src/shared/version.ts)"
if [ "$expected" != "$actual" ]; then
  echo "AACPC_VERSION ($actual) does not match package.json ($expected)" >&2
  exit 1
fi

cd packages/aacpc
npm run typecheck
npm run lint
npm test
