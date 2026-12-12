#!/usr/bin/env bash
# Decides which ci.yml jobs a run needs, and writes gates=true|false and e2e=true|false to
# $GITHUB_OUTPUT (or prints them when it is unset).
#
# Pull request: checkout-free diff via GitHub's PR files API. The gates always run; the e2e suite
# runs when the PR changes a file the browser loads. Content (Markdown; a story's page, its static
# files under public/s/ and its stories.json entry) never counts.
#
# Push to main, in order:
#   1. The commit's tree is byte-for-byte the head of a PR from this repository whose CI passed with
#      the e2e shards run (waiting for that run when the PR merged before it finished): that exact
#      code was tested, so nothing runs again.
#   2. The previous main commit's CI passed and no app file changed since it: the gates run, e2e
#      does not.
#   3. Otherwise everything runs. Two PRs that each passed can still break each other once both are
#      merged; main's run is the one that sees them together.
#
# Env: EVENT, SHA, BEFORE (push), PR (pull request), BASE_REF (pull request fallback), REPO, GH_TOKEN.
set -euo pipefail

# Files the browser loads, or that decide how the suite runs.
APP='^(apps/(web|api|tiles)/|packages/(ui|schema|catalog|map|charts)/|package\.json$|bun\.lock$|bunfig\.toml$|\.github/workflows/ci\.yml$|\.github/actions/setup/|scripts/ci/|scripts/routes\.ts$)'
# Files that never change what the e2e suite sees, even inside the app's folders.
# A story is its page, its static files and its entry in stories.json; the e2e build shows one fixed
# story on the home page and /stories (features/stories/list.ts), so publishing one moves no screenshot.
CONTENT='(\.md$|^apps/web/public/s/|^apps/web/src/features/stories/([^/]+\.html|stories\.json)$)'

app_files() { grep -vE "$CONTENT" | grep -E "$APP" || true; }

decide() {
  if [ -n "${GITHUB_OUTPUT:-}" ]; then printf 'gates=%s\ne2e=%s\n' "$1" "$2" >> "$GITHUB_OUTPUT"; else printf 'gates=%s\ne2e=%s\n' "$1" "$2"; fi
  echo "::notice::gates=$1 e2e=$2: $3"
  exit 0
}

if [ "$EVENT" = pull_request ]; then
  if [ -n "${PR:-}" ] && [ -n "${REPO:-}" ]; then
    changed=$(gh api --paginate "repos/$REPO/pulls/$PR/files?per_page=100" --jq '.[].filename')
  else
    changed=$(git diff --name-only "origin/$BASE_REF...HEAD")
  fi
  app=$(printf '%s\n' "$changed" | app_files)
  [ -n "$app" ] && { echo "$app"; decide true true "app files changed"; }
  decide true false "no app files changed; Playwright skipped"
fi

[ "$EVENT" = push ] || decide true true "event $EVENT runs everything"

tree=$(gh api "repos/$REPO/git/commits/$SHA" --jq .tree.sha 2>/dev/null || git rev-parse "$SHA^{tree}" 2>/dev/null || true)

# 1. The same tree already passed on a PR.
if [ -n "$tree" ]; then
  for head in $(gh api "repos/$REPO/commits/$SHA/pulls" --jq ".[] | select(.head.repo.full_name == \"$REPO\") | .head.sha" 2>/dev/null || true); do
    head_tree=$(gh api "repos/$REPO/git/commits/$head" --jq .tree.sha 2>/dev/null || true)
    [ "$head_tree" = "$tree" ] || { echo "PR head $head has another tree; main differs from what its PR tested"; continue; }
    # A PR merged while its last run was still going: wait for that run rather than start over
    # (WAIT_MIN, 20 minutes by default; it is usually part way through already).
    deadline=$(( $(date +%s) + ${WAIT_MIN:-20} * 60 ))
    while :; do
      latest=$(gh api "repos/$REPO/actions/workflows/ci.yml/runs?head_sha=$head&event=pull_request&per_page=1" --jq '.workflow_runs[0] | "\(.id) \(.status) \(.conclusion)"' 2>/dev/null || true)
      case "$latest" in
        *" completed "*|"" ) break ;;
      esac
      [ "$(date +%s)" -lt "$deadline" ] || break
      echo "waiting for the PR's run: $latest"; sleep 20
    done
    run=$(gh api "repos/$REPO/actions/workflows/ci.yml/runs?head_sha=$head&event=pull_request&status=success&per_page=1" --jq '.workflow_runs[0].id // empty' 2>/dev/null || true)
    [ -n "$run" ] || { echo "PR head $head has no passing CI run"; continue; }
    shards=$(gh api "repos/$REPO/actions/runs/$run/jobs?per_page=100" --jq '[.jobs[] | select(.name | startswith("e2e shard")) | select(.conclusion == "success")] | length')
    [ "$shards" -gt 0 ] || { echo "PR run $run skipped e2e"; continue; }
    decide false false "tree $tree passed on PR head $head (run $run); nothing to run again"
  done
fi

# 2. Nothing the browser loads changed since a green main commit.
if [ -n "${BEFORE:-}" ] && [ "$BEFORE" != 0000000000000000000000000000000000000000 ]; then
  compare_json=$(gh api "repos/$REPO/compare/$BEFORE...$SHA" 2>/dev/null || true)
  count=$(printf '%s' "$compare_json" | jq -r '.files | length // 999' 2>/dev/null || echo 999)
  # GitHub's compare API caps files at 300; fall back to full run if truncated or unavailable.
  if [ "$count" -lt 300 ]; then
    app=$(printf '%s' "$compare_json" | jq -r '.files[].filename' | app_files)
    if [ -z "$app" ]; then
      before=$(gh api "repos/$REPO/actions/workflows/ci.yml/runs?head_sha=$BEFORE&event=push&per_page=1" --jq '.workflow_runs[0] | "\(.status) \(.conclusion)"' 2>/dev/null || true)
      [ "$before" = "completed success" ] && decide true false "no app files changed since $BEFORE, whose CI passed"
      echo "CI on $BEFORE is '${before:-missing}'; running everything"
    else
      echo "$app"
    fi
  fi
fi

decide true true "running everything"
