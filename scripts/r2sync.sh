#!/usr/bin/env bash
# aws s3 sync against R2, tried up to five times. A sync is idempotent, and R2 now and then loses a
# multipart part ("InvalidPart" on CompleteMultipartUpload) or throttles ("SlowDown") when many
# parts upload at once; both failed whole refreshes. Fewer, larger parts in flight avoid most of
# it, and each retry only sends what is still missing.
set -uo pipefail
if [ -z "${AWS_CONFIG_FILE:-}" ]; then
  AWS_CONFIG_FILE="$(mktemp)"
  export AWS_CONFIG_FILE
  trap 'rm -f "$AWS_CONFIG_FILE"' EXIT
  printf '[default]\ns3 =\n  max_concurrent_requests = 4\n  multipart_threshold = 64MB\n  multipart_chunksize = 64MB\n' >"$AWS_CONFIG_FILE"
fi
for i in 1 2 3 4 5; do
  aws s3 sync --only-show-errors --endpoint-url "$R2_ENDPOINT" "$@" && exit 0
  echo "r2sync: attempt $i of 5 failed" >&2
  [ "$i" = 5 ] || sleep $((i * 20))
done
exit 1
