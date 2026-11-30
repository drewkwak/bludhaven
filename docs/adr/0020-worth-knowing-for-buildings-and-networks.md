# 0020. Worth knowing for buildings, and owner networks against buildings like theirs

Status: Proposed
Date: 2026-11-29

## Context

ADR 0018 measures every place on every count, against its borough. Places are only one kind of
entity. A building is what people rent, and a landlord is who they rent from. A building with ten
times the bedbug filings of buildings like it, or a landlord whose buildings get four times the
serious violations of buildings like theirs, is exactly what nobody thinks to ask about. Comparing a
building with its borough would mostly find big buildings; comparing a landlord's raw counts would
mostly find big landlords.

## Decision

1. **Lots get standouts.** Each night `bun pipeline standouts` also scans every lot with at least
   six homes (`STANDOUT_MIN_HOMES`; smaller homes are someone's house, ADR 0011) on each building
   lane that counts a problem: HPD violations (and class C), HPD complaints, housing court cases,
   bedbug filings, failed rodent inspections, DOB and ECB violations, DOB complaints, evictions
   and 311 requests. Sales, permits and filings are paperwork, not conditions, and are left out.
2. **Peers are buildings like it.** Same borough, same size band (6–19, 20–49, 50–99, 100+
   homes) and same era (before 1940, 1940–1979, 1980 on, or unknown). The scan, its tests and its
   bar are ADR 0018's, run with the peer group where a place uses its borough: at least 20
   records, rate at least twice the peers', robust z ≥ 2.5 this year and ≥ 1.5 the year before,
   Benjamini–Hochberg q < 0.01 across every lot test. Files are one per tax block, beside the
   building files (C12 `StandoutBlock`).
3. **Networks are a finding kind, not a standout.** For each owner network (ADR 0013) with at
   least five lots and 100 homes, each lane's records on its lots are compared with what buildings
   like each of its lots would have: the sum over its lots of the peer rate times the lot's homes.
   A network finding needs a ratio of at least 2 with q < 0.05 across every network test, the same
   direction at 1.5 times or more the year before (the held-out year), at least three of its lots
   above their own expected count, and a ratio of at least 1.5 with its worst lot left out, so one
   building cannot make a landlord look bad.
4. **Always reviewed.** A network finding names a landlord, so it is never published by
   `FINDINGS_AUTOPUBLISH`; only `findings:approve` publishes one. The sentence names the level
   ("buildings in the network around X"), and the caveat says what records do not show.

## Alternatives

- Peers by borough only: ranks building size, not conditions.
- Peers matched on more traits (building class, stabilized share): sharper, but groups get small
  and noisy at the lot level; the four size bands and three eras keep groups in the hundreds.
- A network outlier as a standout on the network page: it would publish a claim about a named
  landlord without a person reading it first.

## Consequences

- Building pages can say what stands out about a building, with the same template and bar as
  places. A lot under six homes never gets a standout file entry.
- Network findings sit in review until a maintainer approves them; the review list states the evidence
  (observed, expected, the lots above expected, the ratio without the worst lot).
- Records are not conditions: more violations can mean more inspections. Every standout and
  finding carries its lane's caveat.
