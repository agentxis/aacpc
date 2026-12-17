#!/usr/bin/env bash
# Runs the browser end-to-end suite against the built server.
# Requires Playwright Chromium: cd packages/web && npx playwright install chromium
set -euo pipefail

cd "$(dirname "$0")/.."

node common/scripts/install-run-rush.js build --to aacpc
cd packages/web
npm run test:e2e
