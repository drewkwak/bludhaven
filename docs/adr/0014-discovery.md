# 0014. Discovery publishes only patterns that repeat on data they were not found in

Status: Superseded (2026-12-06): the nightly scan, its findings pages and the `findings` dataset were removed. The monthly place panel it built is now `bun pipeline sets:panel`.
Date: 2026-11-29

## Context

With hundreds of datasets and thousands of places, a nightly scan runs tens of thousands of tests.
Chance alone then produces hundreds of striking patterns. Publishing those would cost the project
its credibility, which ADR 0009 exists to protect. Raw counts also mislead: most of them track
where people live, and a change in how an agency keeps records looks like a surge.

## Decision

`bun pipeline discover` scans the monthly observations the point datasets already write (C2) and
publishes a findings file (C10, `packages/schema/src/finding.ts`) as the `findings` dataset.

1. **Shares, not counts.** A place is compared with its own earlier share of the city's total for
   the same measure. A citywide rise, a season or a record-keeping change moves every place
   together and so cancels out.
2. **Two halves.** Months are split by alternating month. A pattern is searched for on one half
   and tested, with its date and direction fixed, on the other.
3. **False-discovery control.** Each kind of finding is a family. Discovery p-values in a family
   pass Benjamini–Hochberg at q = 0.05, and the confirming half must then give p < 0.05 in the
   same direction with at least half the effect (in log terms).
4. **Overdispersion.** Tests divide by a dispersion factor estimated per measure, so bursty
   records (one building, one sweep) do not pass as signal.
5. **Effect floor.** A rate ratio of at least 1.5 (or at most 1/1.5) and at least 20 records.
6. **Data changes.** A citywide jump inside one month, or many places shifting in the same month,
   is labelled a data change, and place findings starting that month are held. So are records
   that move between places: a fall in one neighborhood beside a rise in another of the same
   borough within two months (a geocoder or a booking location changed). Ratios past 10 times
   either way are coverage, not patterns.
7. **Scope.** Twenty-one Tier 1 datasets of things that happen in places; shifts in the last
   36 months only; places with fewer than 500 homes (airports, parks, cemeteries) left out; sales
   given nine months to settle. The first scan of all 213 monthly datasets returned 3,247
   findings, most of them paperwork moving between offices.
8. **Templates.** Sentences and caveats come from templates fed by the finding's numbers. They say
   "ran 2.1 times its usual share", never "because" or "caused".
9. **Review.** Findings that pass go to `review` until a person approves them
   (`bun pipeline findings:approve`). After the first batch, `FINDINGS_AUTOPUBLISH=1` lets passing
   findings publish on their own. A published finding that stops holding is retired with the
   reason, not deleted.

The scan is deterministic: rerunning it on the same data gives the same findings, so new
hypotheses only arrive when a dataset adds months. When pair scans (leading indicators) add many
more families, the per-run Benjamini–Hochberg step moves to an online method (batch LORD) that
spends one error budget across runs.

## Alternatives

- Correlate everything with everything and rank by size: fast to build, mostly noise.
- Use a model to write the sentences: cheaper to extend, but it adds numbers and causes.
- Hold every finding for review forever: safe, but it stalls a nightly product.

## Consequences

Fewer, duller findings than a raw scan would give, each one traceable to the data version and test
that produced it. The panel and the tests live in `packages/pipeline/src/discover/`; the
null-data and planted-signal checks are tests in `packages/pipeline/test/discover.test.ts`.
