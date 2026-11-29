# 0021. Median household income in the ACS set

Status: accepted (2026-11-29)

## Context

Ask's "which neighborhoods are gentrifying?" needs income and its change. The ACS set (C5, `packages/schema/src/sets.ts`) carried only counts, which sum from tracts to NTAs. A median does not sum, and the Bureau caps it: B19013 publishes 250,001 for "$250,000 or more", and B19001's top bracket is "$200,000 or more".

## Decision

- `ACS_FIELD_NAMES` gains `households` (B19001_001) and `median_household_income` (B19013_001), appended so existing readers keep their indexes.
- Tracts, ZIPs and boroughs carry the published median and margin. NTAs and the city carry a median linearly interpolated within the B19001 bracket holding the middle household, from summed bracket counts. Their margin is null.
- `AcsSet.income` records how each level was made: `derived` levels, `topcoded_at` (250,001) for published medians, and `derived_top` (200,000) for interpolated medians that fall in the open top bracket. Each means "this or more", never an exact value. The dataset's quality block (C13) marks the measure `topcoded` with the share of tracts at the cap.
- `AcsSet.income.earlier` is an earlier 5-year vintage that shares no years with the current one, for change. It is put on 2020 tracts by land-area share of each 2010 tract's bracket counts, interpolated, and moved into the current set's dollars by the CPI-U ratio. Every level there is derived. Comparing two 5-year medians says how a place's households changed, not that the same households earn more.

## Consequences

Additive, so there is no schema_version bump. Readers that rank by income must treat capped values as ties at the top and never as exact values.
