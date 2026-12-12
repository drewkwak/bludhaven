#!/usr/bin/env bash
# changed.sh <worker-name> <path>...: prints true when the Worker must be deployed, false when the
# version it runs was built from a commit whose <path>s match HEAD's.
#
# Every deploy from CI stamps its version with the commit (wrangler deploy --message "$DEPLOY_SHA", the commit checked out),
# so this works the same for staging (one commit after another) and production (any jump between
# releases). Anything it cannot read (a new Worker, a hand deploy, an unknown commit) means deploy.
set -uo pipefail
name=$1; shift
v=$(bunx wrangler deployments list --name "$name" --json 2>/dev/null | jq -r 'last.versions | max_by(.percentage).version_id // empty' 2>/dev/null)
[ -n "$v" ] || { echo true; exit 0; }
sha=$(bunx wrangler versions view "$v" --name "$name" --json 2>/dev/null | jq -r '.annotations["workers/message"] // empty' 2>/dev/null)
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo true; exit 0; }
if ! git cat-file -e "$sha^{commit}" 2>/dev/null; then
  git fetch --unshallow --quiet 2>/dev/null || true
fi
git cat-file -e "$sha^{commit}" 2>/dev/null || { echo true; exit 0; }
git diff --quiet "$sha" HEAD -- "$@" && echo false || echo true
