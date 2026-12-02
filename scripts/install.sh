#!/usr/bin/env bash
# bun install --frozen-lockfile, tried up to three times with a five-minute limit each. An install
# normally takes seconds; after a registry hiccup one can hang until the job's own limit (20 minutes
# or more) and fail a run that never got to its tests.
set -uo pipefail
for i in 1 2 3; do
  timeout 300 bun install --frozen-lockfile && exit 0
  echo "install: attempt $i of 3 failed or timed out" >&2
  [ "$i" = 3 ] || sleep $((i * 10))
done
exit 1
