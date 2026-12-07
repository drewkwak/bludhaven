# 0041. Searches stack into a chain over one level of areas

Status: Proposed
Date: 2026-12-07

## Context

People use the map to look for things that go together: "ZIP codes with 40 or more bar licenses,
then which of those have a lot of noise complaints". Today a new search replaces the last one,
except in three narrower forms:

- stacked searches (lib/stack) add up to three measures, but only inside one neighborhood;
- the where step (ADR 0012) joins one second dataset by top or bottom fifth, any or none;
- relate (ADR 0028) lines up two to four measures for one place.

None of them can keep a threshold ("40 or more"), compare with the city rate, run citywide, or take
a third step. Each also reads measures as raw counts, which mostly says that bigger places have more
of everything.

The obvious literal version also misleads. In the Nov 30 build, 22 of 211 ZIP codes have 40 or more
active bar licenses, and every one of them had over 1,200 noise complaints in 2025, so "keep those
with noise complaints" keeps all 22. Per 10,000 residents, the 22 log 1.4 times the noise
complaints of other ZIPs (1,101 against 787), and across all ZIPs the two show a moderate rank
correlation (0.31). Inside Manhattan (0.08) and the Bronx (−0.13), the link is gone. And had the
correlation been read over the 22 ZIPs alone, the first step would have narrowed the range of bar
counts enough to hide most of it.

## Decision

A **chain** is a level of areas (tract, NTA or ZIP), a scope (the city, a borough, or the areas
inside a neighborhood), and one to four **steps**. A step is a measure, how it is counted, and
which areas it keeps (C14, `packages/schema/src/chain.ts`):

| Field | Values |
|---|---|
| measure | `dataset[.category]`, as in C11 |
| norm | `d` (the measure's catalog denominator), `raw`, `res` (per 10,000 residents), `homes` (per 1,000 homes), `km2` |
| keep | `show`; `ge`, `le` (a threshold in the step's unit); `top`, `bottom` (n, ranked over every area of the level); `above`, `below` (the city rate, or median for medians); `any`, `none` (on the raw count) |

URL: `?grain=zip&chain=liquor.food-and-beverage-business:raw:ge:40~noise311:d:above&sort=1`.
Default fields are left off: `noise311` alone is a `show` step at its default count.

- **Keep rules mark, they never drop.** The set is the areas that pass every step: the list and the
  headline count show it, and the map shades it. Ranks, the city rate and any link between two
  measures are always read over every area of the level in the scope, with the set highlighted.
- **The level** is the finest one every step is published at, neighborhoods first. A ZIP-only
  source (liquor, cannabis, EMS) moves the chain to ZIPs and the answer says so. Values are never
  moved between ZIPs and NTAs, which do not nest. Counts with a lot (HPD, DOB, evictions) are
  recounted by ZIP in the pipeline from their lots, not crosswalked from tracts.
- **Default counts** come from the measure's catalog facts, set by dataset family in the pipeline
  (311 and crime per resident, housing per home, licenses raw) with listed exceptions.
- **Small bases** are left out of rates: ZIPs under 2,000 residents, tracts and NTAs under 500.
- **A keep rule that keeps every area** (or none) is changed by the app to `above` the city rate,
  with one line saying so.
- **Links** between two steps are a Spearman rank correlation over the level with an approximate
  95% interval, said in words: no clear link (the interval crosses zero, or |ρ| under 0.20), weak
  (to 0.40), moderate (to 0.65), strong. Fewer than 15 areas: "too few to tell". The answer names
  the boroughs where the link holds and where it doesn't. The number is shown on hover only.
- **One search box.** A search naming a measure and no place, while a chain is on screen, adds a
  step; Ask may emit a chain, which the compiler checks like a Query (the measure exists at the
  level, the count has its denominator, the value is a number).
- **Building-level questions** stay with Ask's recipes (ADR 0039): about 850,000 lots don't fit the
  browser's budget.

The chain supersedes stacked searches inside one place (a chain with an NTA scope) and the where
step (a keep rule). Old links with `steps` or `op=relate` keep opening as before.

## Consequences

- The pipeline publishes an area frame per level (residents, homes, land area, borough, name) and
  the family-level measure facts. Rates need both before the app can ship chains.
- A chain loads one small cube per step (1 to 8 KB at NTA and ZIP, about 80 KB at tracts) and
  computes in the browser.
- Searches with conditions ("40+", "above average", "per person") join the golden search lists in
  English and Spanish.

## Alternatives

- **DuckDB in the browser over Parquet:** free-form, but the engine is about 8 MB gzipped against a
  271 KB first view, for arithmetic over at most 2,325 rows.
- **A query Worker on D1, or DuckDB in a container:** a round trip per chip change and a running
  cost, for nothing the published files can't answer at area level.
- **Filters that drop areas before a link is read:** simpler, but they narrow the range of the
  filtered measure and understate or invent links.
- **A two-color (bivariate) map for two measures:** hard to read on a phone, and it can't show a
  threshold. The two-measure chart is a scatter over every area with the set highlighted.
