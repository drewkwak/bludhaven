# 0029. The answer on its own (`simple`)

Status: accepted (2026-11-29)

## Context

The first-timer guide (ADR 0027) asks one question and runs it through the command line. The
answer then opens in the full workspace: the casefile rail, the question chips, the timeline, the
legend and the compare panel all appear at once around the verdict. On a phone the verdict starts
570 to 670 px down an 844 px screen, under a map and a legend (QA-86, QA-92). Karen's design review
asks for the answer first and the analyst's controls behind "Explore the data".

Making every view simple would change every shared link and every open branch's tests at once, so
the simple layout is opt-in.

## Decision

- `simple` (URL `simple=1`) marks a view as the answer on its own. The guide sets it on the
  question it runs, and it stays on follow-ups, which merge into the current view.
- A simple view keeps the command line (to ask again), the map and the answer column, and drops
  the casefile rail, the question chips and the timeline. On a phone the answer comes first.
- "Explore the data" clears `simple` (and sets `explore`), which opens the same view in the full
  workspace. "New question" goes back to the guide.
- It lives in the URL for the same reasons as `explore`: the server draws what the browser shows,
  and a shared answer opens as an answer.

## Consequences

Additive: older URLs read the same, with `simple` false. No schema_version bump.
