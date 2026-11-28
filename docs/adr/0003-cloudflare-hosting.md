# 0003. Cloudflare Workers, R2 and D1

Status: Proposed
Date: 2026-11-28

## Context

Cost and egress: published files are static and large; R2 egress is free.

## Decision

Host the app on Workers, published files on R2, address search on D1.

## Alternatives

Vercel plus S3; Neon for search (dropped Nov 28).

## Consequences

No database account; D1 write limits shape the first address load.
