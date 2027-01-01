# 0018. Worth knowing: every place measured on everything, each night

Status: Proposed
Date: 2026-11-29
Amended: 2026-12-21 (a short list of measures instead of every published count)

## Context

People ask about what they already know to ask about. Two homes compared on rent, crime and
schools can hide that one sits in the tract with its borough's highest rate of something nobody
thought to check. Writing a rule per measure ("check bedbugs when comparing homes") does not
scale to hundreds of datasets and would encode our guesses, not the data. The grammar (ADR 0015)
needs a layer that surfaces the unasked, for any entity, in any view, at no per-question cost.

## Decision

`bun pipeline standouts` runs after the cubes each night and writes one small file per tract,
neighborhood (NTA) and ZIP (C12, `packages/schema/src/standout.ts`), published as the `standouts`
dataset. The browser reads the file for the places on screen; no model is involved.

1. **A short list, every place.** The measures in `packages/pipeline/src/standouts/measures.ts`: a
   few dozen counts a resident would want to know and can act on, each a record of what happened
   rather than of how an agency files it. Each is read at each level it is published at, for the
   latest full year and the year before. Rates are per 1,000
   homes (ACS housing units, else PLUTO residential units). Places with under 500 homes (parks,
   airports, cemeteries; 50 for tracts) are left out: they top every per-home rank.
2. **Peers.** A place is judged against its borough: the pooled borough rate, its rank among the
   borough's places, and a robust z of its log rate against the borough's median and MAD. The
   city percentile is kept for wording. Building type and size peers join when lots get standouts.
3. **Reliable, not just extreme.** At least 20 records; a one-sided Poisson test of the count
   against the borough rate (the conditional binomial `discover/stats.ts` uses), with
   Benjamini–Hochberg across every test at the level and q < 0.01; a rate at least twice (or at
   most half) the borough's; z ≥ 2.5 this year and z ≥ 1.5 the year before when there is one, so a
   one-off sweep of one building does not pass (the cross-sectional analogue of ADR 0014's two
   halves).
4. **Relevance.** score = extremeness (z, capped at 6) × relevance. Being on the list is what makes
   a measure relevant; its entry also gives its polarity (more is worse, better or neutral). Relevance
   is cut only for a dataset whose latest year is over two years old and for a snapshot of one year. Low-side
   standouts are kept only where more is better (too few trees, not too few complaints). A
   neutral measure can stand out but ranks below a measure people would call a problem.
5. **Learned weight.** Each shown standout logs a view and a click with its measure (ADR 0017,
   no place or person). A nightly job turns click-through by measure into a multiplier on
   relevance, shrunk toward 1 until a measure has a few hundred views, so what people find worth
   opening rises and what they skip sinks. Until there are views, the multiplier is 1.
6. **What a view shows.** After the asked-for content, at most three standouts that clear
   `STANDOUT_BAR`, strongest first, one per dataset, worded by template from the numbers ("the
   highest rate of X among Brooklyn's 52 neighborhoods, 3.1 times the borough's"), each linking
   to the map of that measure with the place selected. Published discovery findings at the place
   (ADR 0014) ride along as trend breaks; findings waiting for review never leave the server.
   Nothing clears the bar, nothing shows.

## Amendment, 2026-12-21

The first version scanned every published count and each of its categories, and left relevance to
catalog metadata. In use it put boiler-inspection paperwork states, locker reservations and
trade-licence counts in front of people deciding where to live: extreme and reliable, but nothing
they could use. The unasked still surfaces, for any place; what may be said is now chosen by hand.

## Alternatives

- Every published count, ranked by metadata: the first version, for the reason above.

- Rules per measure and view: easy to start and never complete. The list says only what is worth
  saying; whether a place stands out on it is still the test in 3.
- A model that reads every profile and writes what is surprising: costly per view, and it adds
  numbers and causes.
- Show the extremes without a reliability test: most would be small-count noise or a single
  building's sweep.

## Consequences

- A new dataset does not join Worth knowing on its own: adding a measure is one line in the list,
  with its polarity.
- Counts are records, not conditions: more inspections can mean more attention, not more rats.
  Each standout keeps the dataset's caveat beside it.
- The tests are cheap (seconds a night); the files are a few hundred bytes each.
