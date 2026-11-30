# 0019. The mark follows from the measure

Status: Proposed
Date: 2026-11-29

## Context

Every measure is drawn the same way today: its areas (tracts, NTAs or ZIP codes) colored by
class. That is right for some measures and quietly wrong for others.

- **Events with a location** (311 calls, crimes, violations) are counted into areas of very
  different sizes. A big tract in eastern Queens looks busy because it is big; a small Manhattan
  tract with a hot block looks average. The rings overlay helps, but it still sits at tract centers.
- **Survey estimates** (ACS rent) have margins. Change already says when it is within the margin
  (ADR 0009), but a level is drawn at full strength whether its margin is ±3% or ±40%.
- **A join of two measures** (ADR 0012) lights one measure where the other is high. "Where are
  both high" needs the reader to compare two pictures in their head.

The question was whether there are better ways to show the data than a tract map. We prototyped hex
bins, 3D hex columns, a kernel density surface, value-by-alpha, a two-variable color and small
multiples on real data (311 noise, ACS rent, evictions). The ones that earned their place are the
ones a rule can pick from what the measure is. ADR 0015 already says a renderer is picked by the
Query's shape and units and never by dataset; this extends that to the map's mark.

## Decision

`encodingOf` (C13, `packages/schema/src/encoding.ts`) picks the mark from the measure. It reads
only MeasureMeta-style facts (unit, uncertainty), whether the dataset publishes hex bins, whether
the view shows change, and whether a second measure is joined. The map, legend, poster and Ask
call it, so they agree.

| The measure | Mark | Why |
|---|---|---|
| A count of events with hex bins, as a level | **hex**: equal 250 m hexagons, count ramp | Equal cells remove the area-size bias; the pattern follows streets, not census lines |
| A level with a margin (`uncertainty: moe`) | **fade**: the class color mixed toward neutral by the estimate's CV, in four steps | Certainty reads in the same glance as the value, with no second map |
| Two measures over the same places | **bivariate**: a 3×3 two-variable color by thirds | "Where are both high" becomes one color, the pale corner |
| Anything else, and change of any kind | **areas**: classes, as today | Change has its own clear/within-margin test; a count's change in small cells is noise |

- **Areas is always allowed.** The URL's `enc` key (C7) holds a hand-picked mark. A mark the
  measure can't take is ignored, so a shared link never breaks.
- **Fade steps** use the coefficient of variation, standard error over value, with the standard
  error being the 90% margin over 1.645. Under 12% is reliable (Census guidance), then 20% and
  30%. The class color keeps 100%, 62%, 34% and 12% of itself, and the rest is the neutral color.
  It fades toward neutral rather than toward the land, so a faint low value can't pass for a
  confident one.
- **Hex bins** are pointy-top hexagons in Web Mercator metres, named by their axial (q, r), sized
  by their width on the ground at NYC's latitude. The grid is pure math (`hex.ts`), so the pipeline
  and the browser agree on every cell without H3 or a projection library. The point pipeline
  writes `hex.250` (every year, 250 m) and, for each category it keeps, `hex.250.<cat>` into the
  manifest's `files`. Each is a `HexFile`: an origin cell, cell offsets, and one count per cell per
  year.
- **3D** stays the existing toggle. In hex mode it raises each cell by its count (capped at the
  98th percentile), the same relief rule areas follow. We tried 3D as the default. It is the most
  striking picture, but occlusion hides half the city, so it stays a choice.

## What we did not pick

- **Kernel density (heatmap).** It reads fast but has no count you can point at, its bandwidth
  decides the picture, and on the dark basemap it blooms into the glow the design rules forbid.
- **Dots per event.** The point data arrives already grouped on a roughly 50 m grid, so dots
  draw that grid, not the city. Hexes at 250 m are honest about the grain.
- **Small multiples and cartograms** are not map marks; they belong to `trend` and `rank`
  renderers. Small multiples are noted for a later `trend` over a count with hex bins.
- **deck.gl and H3** would each add a dependency for what MapLibre and 60 lines of math already do.

## Consequences

- A new point dataset gets hex bins with no code. A new survey measure fades once its cube carries
  margins. Neither needs a renderer of its own.
- `enc` joins C7 as a presentation key. Old links parse the same, so `schema_version` doesn't
  change.
- The poster must draw the fade the way the live map does; it reads `fadeOf` and `FADE_MIX`.
- Hex files add about 100 KB gzip per dataset per category on R2, fetched only when that view
  opens.
