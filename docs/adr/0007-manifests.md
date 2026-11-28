# 0007. Per-dataset manifests and a small root

Status: Proposed
Date: 2026-11-28

## Context

Datasets refresh on different schedules and must roll back alone (C4).

## Decision

Hashed immutable files; a dataset manifest written only after its files; a root and a changelog rebuilt from every manifest; rollback pauses the dataset.

## Alternatives

One global manifest.

## Consequences

Every manifest is kept forever, so /changelog can always be rebuilt.
