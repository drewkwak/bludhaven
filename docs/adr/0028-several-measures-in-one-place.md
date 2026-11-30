# 0028. Several measures in one place

Status: accepted (2026-11-29)

## Context

A researcher pulls up a place (Bed-Stuy), looks at bedbugs, then rats, then HPD violations, and
wants all of them on screen together to see whether they show up in the same spots. The grammar
(ADR 0015) had `relate` for exactly two measures, used by joined questions and the bike-lane study.

## Decision

- `relate` takes two to four measures (`OP_MEASURES.relate` = [2, 4]). Extra measures in a link
  fall away, as for every other operation.
- The place is the view's `focus` (a neighborhood split into several NTAs stays one place) or the
  query's one entity. The URL for the Bed-Stuy question is
  `focus=nta:BK0301+BK0302&op=relate&m=bedbugs.infested_units,rodents.failed-for-rat-activity,hpd&norm=per.homes`.
- The app draws it as one small map per measure over the place's tracts (same frame, so they stay
  in step), a line per measure over time indexed to its first full year, and one plain-words card
  per pair of measures.
- A pair is compared tract by tract with Spearman's rank correlation and its 95% interval
  (lib/join.ts). It is called a link only when the interval leaves out zero. When most tracts have
  none of a measure, or it has too few records to rank, the card says there are too few to tell.
  The words never say one measure causes another.

## Consequences

Additive: older two-measure links read the same. No schema_version bump.
