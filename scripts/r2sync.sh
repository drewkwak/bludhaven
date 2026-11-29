#!/usr/bin/env bash
# aws s3 sync against R2, tried up to three times. A sync is idempotent, and R2 now and then
# loses a multipart part ("InvalidPart" on CompleteMultipartUpload), which failed a whole refresh.
set -uo pipefail
for i in 1 2 3; do
  aws s3 sync --only-show-errors --endpoint-url "$R2_ENDPOINT" "$@" && exit 0
  echo "r2sync: attempt $i of 3 failed" >&2
  [ "$i" = 3 ] || sleep $((i * 15))
done
exit 1
