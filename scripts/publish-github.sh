#!/usr/bin/env bash
# Publish a content snapshot of a committed ref to the public GitHub mirror.
#
# Usage: scripts/publish-github.sh [ref] [remote]
#   ref     committed ref to snapshot (default: main)
#   remote  git remote for the public repository (default: github)
#
# The snapshot keeps its own linear history: each run adds one commit on top of
# the previous public main, so the push is fast-forward and no force push is
# needed. Set DRY_RUN=1 to print the result without pushing.
set -euo pipefail

REF="${1:-main}"
REMOTE="${2:-github}"
BRANCH="main"

cd "$(git rev-parse --show-toplevel)"

git remote get-url "$REMOTE" >/dev/null
git rev-parse --verify "$REF^{commit}" >/dev/null

echo "==> Fetching $REMOTE/$BRANCH"
git fetch --quiet "$REMOTE" "$BRANCH" || true
PARENT="$(git rev-parse --verify --quiet "$REMOTE/$BRANCH" || true)"

FORBIDDEN="$(git ls-tree -r --name-only "$REF" | grep -E '(^|/)(\.env(\..*)?|id_rsa|.*\.(pem|key))$' || true)"
if [ -n "$FORBIDDEN" ]; then
  echo "Refusing to publish: forbidden files in tree:" >&2
  echo "$FORBIDDEN" >&2
  exit 1
fi

NAME="$(git config user.name || true)"
EMAIL="$(git config user.email || true)"
NAME="${NAME:-AACPC release bot}"
EMAIL="${EMAIL:-release@aacpc.dev}"

TREE="$(git rev-parse "$REF^{tree}")"
MESSAGE="release: snapshot of $REF@$(git rev-parse --short "$REF")"
if [ -n "$PARENT" ]; then
  COMMIT="$(git -c user.name="$NAME" -c user.email="$EMAIL" commit-tree "$TREE" -p "$PARENT" -m "$MESSAGE")"
else
  COMMIT="$(git -c user.name="$NAME" -c user.email="$EMAIL" commit-tree "$TREE" -m "$MESSAGE")"
fi
TAG="snapshot-$(date -u +%Y%m%d-%H%M%S)"

if [ "${DRY_RUN:-0}" = "1" ]; then
  echo "DRY_RUN: would push $COMMIT to $REMOTE/$BRANCH and tag $TAG"
  exit 0
fi

git push "$REMOTE" "$COMMIT:refs/heads/$BRANCH"
git tag -f "$TAG" "$COMMIT"
git push "$REMOTE" "refs/tags/$TAG"

if [ -n "$PARENT" ]; then
  echo "==> Changes since $PARENT:"
  git diff --stat "$PARENT" "$COMMIT"
fi
echo "Published $TAG ($COMMIT) to $REMOTE/$BRANCH"
