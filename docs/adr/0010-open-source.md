# 0010. MIT code, no deployment values in the repo

Status: Proposed
Date: 2026-11-28

## Context

The repository is public (C9).

## Decision

MIT licence; every account id, bucket, database and domain is an environment variable; gates scan for secrets and licences.

## Alternatives

AGPL-3.0.

## Consequences

Forks bring their own accounts; a sample mode runs with none.
