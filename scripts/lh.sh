#!/usr/bin/env bash
# Usage: scripts/lh.sh <label> <url> [runs]  -> lh/<label>-<n>.json (Lighthouse mobile defaults: Moto G Power, slow 4G, 4x CPU)
set -euo pipefail
label=$1; url=$2; runs=${3:-3}
mkdir -p lh
for i in $(seq 1 "$runs"); do
  CHROME_PATH=${CHROME_PATH:-/opt/pw-browsers/chromium} \
  npx lighthouse "$url" --quiet --only-categories=performance \
    --chrome-flags="--headless=new --no-sandbox" \
    --output=json --output-path="lh/$label-$i.json"
done
