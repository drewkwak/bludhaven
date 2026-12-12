#!/usr/bin/env bash
# The origin to measure, for the phone-vitals workflow: $ORIGIN when given, else the first host in
# staging's CUSTOM_DOMAIN, else the address the last good staging deploy printed (read with the job's
# GITHUB_TOKEN, when the environment's variables are not visible to this run). Prints it, or fails.
# With the argument "production", the address the last good production deploy printed.
set -euo pipefail
target=${1:-staging}
if [ "$target" = production ]; then ORIGIN=""; CUSTOM_DOMAIN=""; fi
main=$(echo "${CUSTOM_DOMAIN:-}" | tr ',' ' ' | awk '{print $1}')
url=${ORIGIN:-${main:+https://${main#https://}}}
if [ -z "$url" ] && [ -n "${GH_TOKEN:-}" ]; then
  api() { curl -sfL -H "Authorization: Bearer $GH_TOKEN" "https://api.github.com/repos/$REPO/$1"; }
  wf=$([ "$target" = production ] && echo deploy-production.yml || echo deploy.yml)
  run=$(api "actions/workflows/$wf/runs?status=success&per_page=1" | bun -e 'const d = JSON.parse(await Bun.stdin.text()); console.log(d.workflow_runs?.[0]?.id ?? "");')
  job=$(api "actions/runs/$run/jobs" | bun -e 'const t = new RegExp(process.argv[1]); const d = JSON.parse(await Bun.stdin.text()); console.log(d.jobs?.find((j) => t.test(j.name))?.id ?? "");' "$target")
  log=$(api "actions/jobs/$job/logs" || true)
  host=$(echo "$log" | grep -oE 'domain [a-z0-9.-]+\.[a-z]+' | grep -v 'workers.dev' | head -1 | cut -d' ' -f2 || true)
  url=${host:+https://$host}
  [ -z "$url" ] && url=$(echo "$log" | grep -oE 'https://[a-z0-9.-]+\.workers\.dev' | head -1 || true)
fi
if [ -z "$url" ]; then echo "::error::No origin: pass one, or set CUSTOM_DOMAIN" >&2; exit 1; fi
echo "${url%/}"
