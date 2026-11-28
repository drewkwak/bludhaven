# 0006. Cubes hold numbers, tiles hold shapes

Status: Proposed
Date: 2026-11-28

## Context

A new year of rent must never rebuild a tile, and new boundaries never rebuild a cube (C3).

## Decision

16-bit binary cubes in the order of a shared ID list, joined in the browser through MapLibre feature-state.

## Alternatives

Values baked into tiles.

## Consequences

Year changes recolor in well under 50 ms; no geometry is re-sent.
