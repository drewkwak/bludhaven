# 0031. Dots where things happened

Status: Accepted
Date: 2026-11-30

## Context

ADR 0019 draws located events as counts: per tract, or in 250 m hexagons. For big sets (311,
NYPD complaints) that is right; one dot per call would be an unreadable smear. For small sets it
hides the one thing people want. Asked "smoke shops in Bed-Stuy", the map colored 17 of 44
tracts blue, and Andrew asked: "why show it as a heatmap? I'd rather see locations or dots."
There are 333 tobacco retail licenses in the whole city. Each one fits on the map, at the
corner where it is.

## Decision

1. A new mark, `dots` (C13 `Encoding`): one dot per place where the measure happened, sized by
   how many happened there in the chosen years.
2. The points pipeline writes `dots` (headline) and `dots.<cat>` (each kept category) beside the
   hex files, for the latest years whose places add up to at most `DOTS_MAX` (20,000)
   (`packDots`; the file's `periods` lists the years kept, and none is written when even the
   latest year doesn't fit). An older year takes the hexagons (amended Nov 30, QA-213). Coordinates are kept to 1e-5 degrees (about a metre), the same as the source.
3. `encodingsFor` puts `dots` first when the file exists and the measure is a count with no
   change and no join: dots, then hex, then areas. `enc=hex` or `enc=areas` still picks the
   others by hand.
4. Bigger sets publish no dots file and keep their hexagons. Change and two-measure joins stay on
   areas for the reasons in 0019.

## Consequences

- Small located sets (licenses, sites, facilities, permits by kind) show where they are without
  a click. Counts per tract stay in the dossier and Ask.
- A dots file is at most about 20,000 × 4 numbers, roughly 150 KB gzipped at worst, and is
  loaded only with its measure.
- The change is additive: an old manifest has no `dots` file, so it draws as before.
