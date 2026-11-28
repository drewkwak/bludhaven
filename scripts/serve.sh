#!/usr/bin/env bash
# Serve both production builds with workerd (wrangler dev): React on :4173, Redact on :4174.
pkill -f "wrangler dev" || true
npx wrangler dev -c dist/server/wrangler.json --port 4173 --ip 127.0.0.1 --inspector-port 9329 > /tmp/wr-react.log 2>&1 &
npx wrangler dev -c dist-redact/server/wrangler.json --port 4174 --ip 127.0.0.1 --inspector-port 9330 > /tmp/wr-redact.log 2>&1 &
for p in 4173 4174; do for _ in $(seq 1 30); do curl -sf -o /dev/null http://127.0.0.1:$p/ && break; sleep 1; done; done
