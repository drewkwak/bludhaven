# 0009. Margins and gaps are always drawn

Status: Proposed
Date: 2026-11-28

## Context

Many tract changes are smaller than their margins.

## Decision

A change counts as clear only when larger than the square root of the summed squared 90% margins; others are drawn neutral with a dot texture; gaps are hatched; top-codes are lined.

## Alternatives

Hiding margins.

## Consequences

Fewer dramatic colors on the map, more trust.
