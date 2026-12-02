# 0039. Ask answers open questions with analysis recipes, not model-written queries

Status: Accepted for staging. `ASK_RECIPES` is on in PR previews and staging; production follows once a held-out set of wordings passes through the search box on staging.
Date: 2026-12-02

## Context

Ask's model only fills an answer form: one dataset, a place, years, and at most one join by census
tract (ADR 0012). It cannot answer questions across datasets at the building level ("do buildings
with heat complaints have more evictions?"), and it cannot say whether a change is real. The lot
warehouse already holds four years of monthly counts for every residential lot, and the place panel
holds monthly counts per neighborhood with homes, so the data is there.

Run the obvious query and it misleads. In Stuyvesant Town the share of rat inspections that found
rats rose from 18% to 29% in a year, but the city did 81% fewer inspections there, so the share
is not comparable. Buildings with an HPD court case logged 12% more complaints the year after;
similar buildings without one logged 21% fewer, so "court cases make it worse" is the wrong reading
of a selection effect. A model writing its own SQL would publish both as findings.

## Decision

Ask gets a small set of **recipes**: typed analyses our code runs, which a model may only pick and
fill. The model never sees or writes the numbers; the page words them from its own templates in
its language.

- `compare_buildings(condition, outcome, scope)`: residential buildings with six homes or more,
  split by the condition over its latest 12 months (none, some, many per home, where "many" starts
  at the median rate among buildings that have it), and the outcome per 100 homes over its latest
  24 months in each group, repeated per borough. Always says the two go together, not that one
  causes the other; flags a pattern that flips in a borough.
- `change(measure, scope)`: the latest 12 months against the 12 before, tested against the city's
  own change (a binomial test on the two years' total, |z| ≥ 2.58 and at least 15% apart). A
  measure with an effort count (rat inspections) is read as a share of that effort, and when the
  effort moved more than half, the answer is "can't tell", never up or down.
- `profile_buildings(condition, scope)`: the same split, plus the top tenth, with each group's
  median year built, average age, share by era and typical size ("how old are the buildings with
  the most heat complaints?"). Needs `lots.bin` v2, which adds the year built.
- `rate(measure, scope, mode)`: per 1,000 homes over the latest 12 months; neighborhoods under 500
  homes are never ranked (ADR 0014).

Each measure ends at its own last full month, so a source that reports late (NYPD by quarter) is
never read as a fall.

The recipes read `askfacts`, a set the pipeline writes after `buildings:build` and `discover`:
`lots.bin` (every lot with three homes or more: borough, neighborhood, homes, era), one file per
building measure with a count per lot for four trailing years, and `areas.json` (neighborhood
counts and homes for measures with no building lane). About 1.7 MB for the lots and 1.4 MB per
measure; a recipe reads the lots and two measures, which the worker keeps for the isolate's life.
No address, owner or name is in these files.

The small model gets an `analyze` tool when `ASK_RECIPES` is `on` and the set is published.
Questions the decision model reads as a join, a change or a ranking then go to the small model,
which picks between a map and an analysis. A rejected call goes back once, as with `answer`.

Where the recipes run, the page knows it (the root loader's Ask flags), and the search box sends a
question asking for a finding (a trend, a link between two things, what buildings with a problem are
like) to Ask before any built-in answer. Those answers show one measure's map or yearly counts,
which is not the comparison asked for. Where the recipes don't run, the box is unchanged.

## Consequences

- The golden list `apps/web/evals/ask/recipes.ts` holds questions in English and Spanish with the
  recipe that answers them; a test checks each is a call the recipes accept, and the live runner
  grades a deployment.
- These questions cost a few small-model turns instead of one decision call.
- A question no recipe fits still answers with the closest map, as today.

## Alternatives

- **The model writes SQL** over a sandboxed view: answers nearly anything, but needs a stronger
  model and returns plausible, unchecked numbers (the two examples above). Kept for offline work.
- **A query service** (DuckDB in a container over the warehouse): exact and flexible, but a new
  service for what three small files answer today. Revisit when recipes need lot-level joins
  beyond what these files hold.
