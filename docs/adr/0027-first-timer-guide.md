# 0027. The first-timer guide and `explore`

Status: accepted (2026-11-29)

## Context

In usability testing (round 4), a first-time visitor met 35 controls on desktop and 24 on a phone before doing
anything, and the first thing she could read was about Census top-coding. The design review asks
for a home that starts with her goal and hides the analyst's workspace until she asks for it.

## Decision

- A view with no question, place, step or extra layer (the city view) opens on the guide: one
  question to fill in ("Is ___ a good building to rent in?"), a choice of goals, and a quiet map.
- `explore` (URL `explore=1`) opens the full workspace on that same view. "Explore the data" sets
  it; any question, place or step leaves the guide on its own, so `explore` matters only there.
- It lives in the URL, not in browser storage, so the server draws the same first view the
  browser shows (no hydration mismatch) and a link to the workspace stays a link to the workspace.

## Consequences

Additive: older URLs read the same, with `explore` false. No schema_version bump.
