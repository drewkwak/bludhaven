# 0017. Building files carry the report card: pests, open violations, sale prices, stabilized units

Status: Proposed
Date: 2026-11-29

## Context

Ask's common questions about one building ("does it have bedbugs", "are the violations fixed",
"what did it sell for", "is it rent-stabilized") need data the building files did not have. Block
files hold monthly counts per lane; these new facts are a count with a second number (infested
units, a price), a status that changes after the fact (open or closed), and a yearly count from
tax bills.

## Decision

- Two new lanes in the Pests group: `bedbug` (HPD bedbug filings, wz6d-d3jb, one per building a
  year, counted in the month filed) and `rodent` (DOHMH rodent inspections, p937-wjvj, initial and
  compliance only, categorized by result).
- Measures sit beside a lane's count, packed the same way, under `<lane>.<measure>`:
  `bedbug.units` (units reported infested), `sales.usd` (recorded prices, dollars; a multi-lot sale
  repeats its whole price on each lot), and `hpdviol.open` (violations issued that month that are
  still open, with `:A`, `:B`, `:C`). Open counts are a snapshot: their pull rewrites every year
  each time, and the page says as of when.
- `Lot.rs` holds rent-stabilized units by tax bill year, packed `[year, units, ...]`: 2007 to 2017
  from taxbills.nyc (John Krauss, CC BY-SA 4.0), 2018 on from JustFix's nyc-doffer scrape of DOF
  statements. Only the BBL and unit-count columns are read; the owner names in those files are
  never selected.
- Additive: BUILDINGS_FORMAT stays 1, and readers that ignore the new keys keep working.

## Alternatives

- A list of individual sales per lot: exact, but a second shape for one lane; the monthly sum is
  exact for nearly every lot (one sale a month) and the caption covers the rest.
- Open status as a category of `hpdviol`: would force re-pulling 11 million rows each time; the
  open set is about 3 million and is pulled on its own.
- DHCR building lists for stabilization: say whether a building is registered, not how many units.

## Consequences

Published building files include CC BY-SA 4.0 data (the 2007 to 2017 stabilized counts), so that
part of the output is shared alike; docs/data-sources.md lists it. Ask reads the same keys for its
building report card.
