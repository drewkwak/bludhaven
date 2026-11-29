# 0012. Ask joins two datasets on the area, as a where step

Status: Proposed
Date: 2026-11-29

## Context

Ask v1 draws one dataset (plus rent around NYCHA). The eval's join questions ("evictions where rent
rose the most", "noise complaints near smoke shops", "liquor licenses vs noise complaints in
Williamsburg") scored about 53 to 67 percent, mostly by naming one of the two datasets or refusing.
Every count dataset and rent already publish a value per 2020 census tract (and per NTA), keyed by
the same id lists, so the browser can join any two of them without a new service.

## Decision

A join is one more kind of step in C7's `steps`: `{ kind: "where", dataset, cmp, x? }`, serialized
`w.<dataset>.<cmp>[.<x>]`. The primary dataset stays where it is (`layers` and `cat`); the step
names the second one, which picks the areas:

- `top` / `bottom`: areas in the second dataset's top or bottom fifth (among areas with a value,
  inside the focus if there is one).
- `any` / `none`: areas with at least one, or with none, of the second dataset ("near smoke shops"
  is "in a tract with a smoke shop").
- `vs`: every area; the answer compares the two measures (a rank correlation).

`x` is the second dataset's category key, or rent's lens (`amount`, `change`). One join per
question; NYCHA steps stay separate. The join runs at the primary's level; a tract-only second
dataset is summed to NTAs when the primary is drawn by NTA, and ZIP-only datasets join only ZIPs.

Numbers stay in the browser: four new headline slots (`inValue`, `outValue`, `ratio`, `corr`) are
filled from the two frames. The compiler rejects a join it cannot draw (same dataset and category
twice, levels that cannot meet, unknown category), so a model can never ask for one.

"Near" means "in the same tract", not a distance buffer. The answer says so in its assumptions.
Building-level joins ("violations in buildings with evictions") are answered at the tract and say
that too; a lot-level join waits for building cubes.

## Alternatives

- A server-side SQL executor (the Ask plan's DuckDB container): exact radius and lot joins, but a
  new service and cost for what tract joins already answer.
- A second colored layer (bivariate map): hard to read, and it does not answer "where X, how much Y".
- Refusing joins as `no_data`: honest but leaves a third of real questions unanswered.
