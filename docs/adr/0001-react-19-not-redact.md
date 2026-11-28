# 0001. React 19 for the UI runtime

Status: Proposed
Date: 2026-11-28

## Context

Spike A measured Redact 42% smaller but it raised Total Blocking Time on every run, which the gate forbids.

## Decision

Use React 19 with TanStack Start and Router.

## Alternatives

Redact (smaller, but TBT); Preact (ecosystem gaps).

## Consequences

First-view JS has little headroom under 140 KB; the UI plan's cut list is the plan if it runs over.
