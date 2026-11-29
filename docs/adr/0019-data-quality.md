# 0019. Data quality: checked on every refresh, carried as metadata

Status: Proposed
Date: 2026-11-29

## Context

"Top 10 tracts by highest rent" returned ten Brooklyn tracts tied at the ACS cap of $3,500+,
cut by GEOID. That one was a cap, but the same shape of error hides in many sources: one bedbug
filing claims 415,000 dwelling units every year since 2023 (95% of the city's "infested units"
sit in one Queens tract); rolling-sales medians reach $2.2 billion because a multi-lot sale lists
the whole price on every lot; county-level health tables land on five tracts, one per borough;
DOB NOW's rollout makes 2019 permits seventeen times 2018's. A rank, a map class or a "rose the
most" answer built on any of these is wrong, and nothing in the cubes says so.

Fixing each source by hand does not scale to 430 datasets and would miss tomorrow's refresh.

## Decision

1. **A step, not an audit.** `bun pipeline quality` runs after the cubes in `all` and in the
   daily refresh. It reads every published dataset manifest, its cubes and the observation
   warehouse, and checks each measure at each level (C13, `packages/schema/src/quality.ts`):
   caps (a mass of areas at the maximum or minimum), sentinels, survey margins (CV over 30%),
   pileups (one place holding an implausible share of the city), one-off spikes, coarse geography
   (records on a handful of places), reporting breaks (the citywide total jumping or collapsing
   between full years), gaps, staleness against the claimed cadence, boundary vintages,
   duplicates and scale.
2. **Two carriers, read generically.**
   - Per area: two new cube flag bits (C3). `unreliable` (16) marks an estimate too uncertain
     or a base too small to rank; `held` (32) marks a pileup or burst. Both stay on the map and in
     the dossier; neither is ever ranked. `rankable(flags)` is the one test every rank uses.
     Top-coded areas stay rankable, as ties at the cap (PR #99), and show their "+".
   - Per dataset: the manifest's optional `quality` (C4): per measure `topcoded`, `bottomcoded`,
     `sentinels`, `min_denominator`, `reliability`, `breaks`, `rank_levels`, `held`; and a list of
     issues with a severity (info, warn, hold) and a plain sentence. `breaksBetween`,
     `rankableAt` and `caveats` are the helpers Ask, trends and maps read.
3. **Idempotent and quiet.** The step republishes a dataset only when what it found changed, as a
   `correction`, and those versions stay out of the public changelog. It also writes
   `pub/quality.json`, every dataset's issues in one file, for the report and the ops page.
4. **Fix at the source when the cause is known.** A check that finds a bad record also leads to a
   source fix in the pull (a `where` that drops impossible values), so the next pull is clean and
   the flag is the backstop, not the fix.

## Consequences

- Ranks, the standouts scan and Ask's answers inherit the checks without knowing any dataset.
- A trend across a reporting break says so instead of claiming a 17× rise.
- The thresholds are judgment calls, written once in the step with the reason beside each; a
  false hold costs one area its rank, never its value.
- C13 is additive: older manifests without `quality` and cubes without the new bits read as before.
