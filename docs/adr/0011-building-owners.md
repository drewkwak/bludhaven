# 0011. Building pages show owners of record, not people

Status: Proposed
Date: 2026-11-28

## Context

Building pages at /b/{BBL} name the owner of record, as JustFix's Who Owns What does, and link the
owner's other lots. The owner comes from PLUTO's `ownername`, which is public, but on one- and
two-family homes it is usually a private person. The project's rule elsewhere is that people are
never entities, and the pipeline never selects person-name columns.

## Decision

`ownername` is the one reviewed exception, pulled only by `buildings:pull` (PLUTO facts). The build
publishes it only when the lot has three or more homes (the size at which the city requires an HPD
registration), or has no homes and is not a one- or two-family lot, or the name reads as an
organization (LLC, Inc., Corp., an agency, a church, a co-op and so on). Words like TRUST and ESTATE
do not count as organizations, since on a small home they usually wrap a person. Everywhere else the
page says the owner is not shown for small homes, and the lot is left out of owner portfolios.

Portfolios join lots whose owner name matches after case and punctuation are dropped. Owners behind
different LLC names are not joined; the page says so.

## Alternatives

- Show every owner (Who Owns What does, from HPD registrations): names private homeowners.
- Show no owners: loses the question people ask first about a rental building.
- HPD registration contacts (head officers, agents): more names of people, so not now.

## Consequences

Owner lookups on small homes need the city's own sites. The rule is in one SQL expression in
packages/pipeline/src/buildings/build.ts and tested there.
