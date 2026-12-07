#!/usr/bin/env bash
# Copies a build's hashed files (apps/web/dist/client/assets) to the bucket's app/assets, where the
# app Worker answers an old tab's code-split chunks after a deploy (server.ts oldAsset). Sends only
# names the bucket doesn't have yet: a name is its content's hash, so a name already there is the
# same file. Copying every file on every deploy and preview was most of the bucket's writes
# (about 300 files a build, a few hundred builds a day).
#
# The names sent so far are kept in one object, app/assets.index, read first and merged after. A
# missing or stale index (two deploys at once) only means some files are sent again; a name is
# added only after its upload succeeded.
#
#   R2_BUCKET=… R2_ENDPOINT=https://<account>.r2.cloudflarestorage.com scripts/deploy/assets.sh <dir>
set -euo pipefail
src=${1:?usage: assets.sh <assets dir>}
: "${R2_BUCKET:?}" "${R2_ENDPOINT:?}"
dest="s3://$R2_BUCKET/app/assets"
index="s3://$R2_BUCKET/app/assets.index"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
s3() { aws s3 "$@" --only-show-errors --endpoint-url "$R2_ENDPOINT"; }

s3 cp "$index" "$tmp/index" 2>/dev/null || : >"$tmp/index"
sort -u "$tmp/index" -o "$tmp/index"
(cd "$src" && find . -maxdepth 1 -type f -printf '%f\n') | sort -u >"$tmp/here"
comm -23 "$tmp/here" "$tmp/index" >"$tmp/new"
echo "assets: $(wc -l <"$tmp/here") files in this build, $(wc -l <"$tmp/new") not in the bucket yet"
if [ -s "$tmp/new" ]; then
  mkdir "$tmp/up"
  while IFS= read -r f; do cp "$src/$f" "$tmp/up/$f"; done <"$tmp/new"
  s3 cp --recursive "$tmp/up" "$dest"
fi
# Merge with the index as it stands now: another deploy may have added names meanwhile.
s3 cp "$index" "$tmp/now" 2>/dev/null || : >"$tmp/now"
sort -u "$tmp/now" "$tmp/here" >"$tmp/merged"
sort -u "$tmp/now" -o "$tmp/now"
cmp -s "$tmp/merged" "$tmp/now" || s3 cp "$tmp/merged" "$index"
