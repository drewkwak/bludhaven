# 0015. Every view is entities × measures × an operation

Status: Proposed
Date: 2026-11-29

## Context

Each new kind of question has so far needed its own code. Examples are rent near NYCHA, joins, a
trend, places side by side, building pages and owner networks. Each one got a URL parameter, a
compile branch, an answer layout and often a panel. The catalog has over 400 datasets and keeps
growing. The goal is for the system to answer questions nobody wrote code for, and wants every answer
to be a link that anyone can open.

The parts already exist, but separately:
- C7's `ViewSearch` mixes what is asked (layers, focus, sel, rank, steps) with how it is shown
  (camera, lens, classes).
- Manifests know each cube's unit, level and years, but not what a measure means: whether higher
  is worse, what to divide it by, or where its records are.
- Answer layouts (`lib/answer.ts`) are picked from scattered search fields.

## Decision

A question is a **Query**: one or more **entities**, one or more **measures**, one **operation**,
and a **time** and a **normalization**. A Query is typed (C11, `packages/schema/src/query.ts`),
lives in the URL, and is the only thing Ask produces. Every panel, answer layout and page is a
renderer of some Query shape. A dataset added to the catalog with its measure metadata works in
every operation, with no UI code.

### Entities

An entity is `kind:id`:
- **Areas:** `lot:<BBL>`, `tract:<GEOID>`, `nta:<code>`, `zip:<ZIP>`, `borough:<FIPS>`, `city`.
- **Groups:** `network:<id>`, an owner network (ADR 0013); `set:nycha`, a named set.
- **Records:** `rec:<dataset>:<id>`, one row of a dataset with its own identity, such as a
  restaurant. Records reach the grain ladder through their lot.

Area kinds form a **grain ladder**, finest first: lot, tract, then nta or zip, then borough, then
city. Two rungs are siblings: ZIP codes and NTAs do not nest, and are joined to tracts by center,
as in ADR 0012. A network's lots and a set's tracts make it an area too.

### Measures

A measure is `dataset[.category]`, for example `evictions`, `311x.noise` or `rent`. Every measure
gets its metadata (`MeasureMeta`) from its manifest, so the app never special-cases a dataset id:

| Field | Values | Used for |
|---|---|---|
| `unit` | count, usd, pct, rate, years, binary | Formatting, and which operations make sense |
| `agg` | sum, median, mean, any | How finer areas roll up to a coarser one |
| `grains` | the levels it is published at, lot to city | Grain resolution |
| `polarity` | worse, better, neutral (when higher) | Wording ("more", "worse"); never a red or green flag on its own |
| `denominator` | homes, residents, lots, km2, none | Per-unit normalization, once the exposure table exists |
| `uncertainty` | moe, poisson, none | How a gap or change is judged clear (ADR 0009) |
| `records` | a pointer to row-level data (lot lanes, a records file), or none | Drilling down |
| `bias` | one sentence | The "what this does not show" line |

**Defaults:**
- **From the pipeline:** `unit`, `agg`, `grains`, `uncertainty` and `records` come from facts it
  already has. A count is a Poisson sum, and a rent median is ACS with a margin.
- **From the catalog:** `polarity`, `denominator` and `bias` default to neutral, none and empty.
  Hand-written overrides live in the catalog as data, one line per dataset.

### Resolution

A measure is resolved for an entity at the **finest grain at or above the entity that the measure
is published at**. For example, evictions for a lot come from the lot's records when lot lanes
exist, or else from its tract. Every resolved value carries:
- the value;
- the grain it was actually read at, plus `via` (for example "this lot's tract"), so the UI says
  honestly what it shows;
- `n`, the number of areas it summarizes;
- its margin, when there is one.

A value is never borrowed from a sibling grain, and a coarser value is never presented as the
entity's own.

### Operations

| op | Entities | Measures | Draws | Today's layout or page |
|---|---|---|---|---|
| `profile` | 1 | 1..n | Each measure's value, with where it stands among its grain | figure, the dossier, building and place pages |
| `compare` | 2..4 | 1..n | One column per entity, the gap judged by `uncertainty` | compare (#33), CompareDossier, "Compare two homes" |
| `trend` | 1..4 | 1 | The series per entity, with a level shift only when it clears the noise | trend and delta (#33) |
| `rank` | a scope | 1 to 4 | The top or bottom entities at a grain inside the scope; over several measures, by the mean of each measure's percentile, each shown beside it | podium, table |
| `relate` | a scope | 2 | Where B is top, bottom, any or none, how A differs; or A vs B by rank | split, scatter (ADR 0012) |
| `records` | 1 | 1 | The rows behind a number, where `records` exists | "The buildings behind a count" |
| `map` | a scope | 1 (+1 overlay) | The map colored by the measure | the default view |

A **scope** is the area set an operation runs over: an entity used as a container, at a grain. For
example, `rank` runs over the tracts of `borough:36047`.

### Profile: everything about one place

"Tell me everything about this tract" is `profile` with `m=@all`, which expands to every measure
that resolves for the entity. "This" means the current selection. The answer is ordered by how
much each measure stands out, with no per-dataset code:

1. **Standouts.** Each measure's value is placed among every entity of the same grain as a
   percentile, using the same time and normalization. A measure counts as a standout when it sits
   in the top or bottom 5% and its gap from the typical place is clear by its `uncertainty`
   (the margin for `moe`, counting noise for `poisson`). Standouts are ordered by how far out
   they are, and a value read `via` a coarser grain never leads.
2. **Findings** (C10) whose places include the entity.
3. **Landlord networks** (ADR 0013) with lots in the entity.
4. **Records:** for measures with `records`, the rows behind the largest counts. Owners are
   named only as ADR 0011 allows.
5. **The rest**, grouped by catalog domain, each line with its value and percentile.

Polarity only changes the wording ("more violations than 97% of tracts"). Neutral measures are
ranked like any other, but are never called better or worse.

### Time and normalization

- **Time** is the latest full year, a year, a span `from..to`, or the series.
- **Normalization** is one of:
  - `raw`;
  - `per` a denominator;
  - `typical`, the ratio to the median entity of the same grain and the same time.

  `typical` works now.
  - `per homes` works today for lots, tracts and ZIP codes: their home counts are in the buildings
    places files.
  - Compile refuses any other `per` until the exposure table (Discovery Plan, pillar 1) ships
    that denominator.

### Presets

A **preset** is a saved list of measure ids with group labels, kept as data in the catalog. `@all` is
the built-in preset of every measure that resolves for the entity. One
example is `home`: violations, complaints, evictions, rent, permits, sales, 311 heat, and so on. A
preset adds no code. `m=@home` expands to its measures.

### URL

The Query rides in the existing C7 search, so links already in circulation still open:
- `op`, `e` (entities) and `m` (measures) are new keys;
- `t` and `norm` are new keys for time and normalization.

`parseSearch` reads them into `ViewSearch.query` with `parseQuery`, and `serializeSearch` writes
them back, so a profile or compare link survives every navigation like any other key.

Old keys map onto the Query by one function (`queryOf(ViewSearch)`):
- `layers[0]` and `cat` give `m`;
- `focus` gives the scope;
- `sel` gives `e` with `op=compare` when there are 2 or more entities;
- `rank` gives `op=rank`;
- a `where` step gives `op=relate`;
- `from` gives `op=trend` for counts.

New links write the new keys. Presentation (camera, lens, classes, relief) stays in its own keys.
`/compare?e=lot:1008350041,lot:3012340005&m=@home` is the workspace with `op=compare`.

### Ask

The AskSpec becomes a Query with place phrases in place of ids. Compile resolves the phrases and
checks:
- every measure exists;
- every entity's grain can reach every measure;
- the operation's arity fits;
- units are compatible (no `relate` of a binary with a usd measure);
- a `per` has its denominator.

The headline is a template per operation with slots, as today. The decision model reads the
question into op, measures and places. That is a choice among fixed options, so it stays cheap,
and Muse Ember fills in only what it could not. Nothing outside the Query reaches the screen.

### Worth knowing

Every view (profile, compare, rank, the building page and Ask's answers) ends with a layer the
Query did not ask for: up to three standouts (C12, ADR 0018) for the places on screen. A standout
is a measure where the place is both extreme and reliably so against its borough, scored for how
much it matters to someone who lives there. It shows even when it cuts against the headline ("A
beats B on everything you asked, but A's tract has the borough's highest rate of X"), links to the
records, and is absent when nothing clears the bar. It is computed each night for every place and
every published count, so no view, question or measure needs a rule of its own.

### Rendering

A renderer is picked by `(op, entity count, measure count, unit)` and nothing else. All numbers are
computed in the browser from cubes, lanes and records, as today.

## Consequences

- New datasets join every operation once their manifest carries `MeasureMeta`. Polarity and
  denominator are one line of catalog data.
- **Migration, one renderer per PR:**
  1. `lib/answer.ts` layouts become renderers keyed by Query shape.
  2. `layoutOf` becomes `shapeOf(query)`.
  3. Ask's compile branches collapse into one Query check.
- Building pages, place pages, the dossier and Compare two homes become `profile` and `compare`
  over different entity kinds. Their existing routes stay as aliases.
- Lot-level measures depend on lot lanes and records. Until those exist for a dataset, its lot
  values resolve at the tract and say so.
- C7 gains keys, and `schema_version` doesn't change, since old URLs parse the same way.

## Alternatives

- **One more feature at a time:** what we did so far. It works, but each question costs a PR.
- **A SQL endpoint the model writes queries for:** answers anything, but the model would then
  write the numbers' logic. That is unverifiable and costly, and it breaks the rule that numbers
  come from our own code.
- **A free-form chart spec (Vega-Lite) from the model:** flexible, but it is not checked against
  what the data can honestly show (grain, margins, denominators).
