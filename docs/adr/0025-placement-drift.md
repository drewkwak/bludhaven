# 0025. Records without a location, by year

Status: accepted (2026-11-29)

## Context

A point record without a usable location (no coordinates, ZIP or lot) lands in no area and on no map. That share isn't constant. NYPD's crash file left 7.8% of 2024 crashes without coordinates and 0.8% of 2025's. Counted by place, 2025 looks 0.8% up on 2024, but the file holds 6% fewer crashes. The borough field drifted the same way (28.5% blank in 2024, 8.3% in 2025). An audit of every point source found the same kind of shift of more than 5 points in forestry work orders, serious injury response tracking, forestry planting spaces, workplace safety and others. Any trend, change or "rising fastest" by place across such a year measures the geocoding, not the events.

## Decision

- The points pull asks each dated source for its records by year, with how many have no usable location in the columns the source places by. That's one grouped query, stored in the pull's meta.
- The quality step (C13) writes `quality.placement` with the columns, the unplaced share by full year, and the years where the share moved more than `PLACEMENT_SHIFT` (5 points) from the year before. Each shift is a `placement` warning naming the year.
- `placementShift(quality, from, to)` is the reader's helper. A comparison by place that crosses a shift must say so, or compare citywide totals from the source instead.
- Pipelines that place by a text field (a borough name) assign that field from the location where they can (the intersections set does since this ADR).

## Consequences

Additive (a new check name and an optional field), so there is no schema_version bump. A source whose meta predates the check gets it on its next pull.
