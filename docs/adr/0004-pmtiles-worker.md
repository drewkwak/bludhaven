# 0004. Tiles from a PMTiles Worker behind Workers Cache

Status: Proposed
Date: 2026-11-28

## Context

Spike B measured three serving methods; the cached Worker was cheapest at equal latency.

## Decision

One PMTiles file per geography and vintage on R2, read by byte range, each tile kept in Workers Cache. The manifest gives a URL template.

## Alternatives

Pre-cut tiles (many objects); an uncached Worker.

## Consequences

The dev server uses the same handler over the local bucket.
