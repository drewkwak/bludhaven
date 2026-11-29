# 0022. Day-of-month heaping in record dates

Status: accepted (2026-11-29)

## Context

NYPD complaint reports pile up on the 1st of the month: a report without a real occurrence date is filed on the first day of its month. Other sources do the same with the 1st of January, or with the 15th. Monthly and yearly counts aren't affected, but anything by day is. That includes a daily chart, "which day of the month has the most", or a "first of the month" spike that Ask could present as a finding.

## Decision

- The points pull asks each dated source for its last full year's records by day of the month (one grouped query, stored in the pull's meta).
- The quality step (C13) compares each day's count with its calendar share. Days 29, 30 and 31 occur in fewer months, so their expected counts are lower. A day is heaped when it holds at least 1.8 times its share and the excess is far beyond chance (more than 6 standard deviations of a Poisson count). The dataset gets a `heaping` warning and `quality.dates`: the column, the year, the heaped days and the excess as a share of the year's records.
- `heapedDays(quality)` is the reader's helper. A day-level view or answer must leave those days out, or say they hold undated reports. It must never rank or chart them as real days.

## Consequences

Additive (a new check name and an optional field), so there is no schema_version bump. A source whose meta predates the check gets it on its next pull.
