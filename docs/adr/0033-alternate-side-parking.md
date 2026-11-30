# 0033. Alternate side parking

Status: Accepted
Date: 2026-11-30

## Context

People check, often, whether the car they parked is on the right side of the street for street
cleaning. DOT publishes every parking sign it manages (Parking Regulation Locations and Signs,
nfid-uabd): about 195,000 current street cleaning ("broom") signs on about 58,800 block sides
(Nov 2026), each with its block side (street, cross streets, side), its text and a State Plane
position. DOT also publishes a yearly suspension calendar of legal and religious holidays. Emergency
suspensions (snow, storms) are announced the day of, and no machine-readable feed for them was found:
the 311 portal's calendar endpoint fails without a session, and the 311 API needs a key.

## Decision

1. A new set, `asp` (`packages/pipeline/src/sets/asp.ts`, shared types in
   `@bludhaven/schema/asp`): every broom sign's text read into rules (days, start, end), grouped by
   block side and rule, with the signs' positions, as 1 km tiles. Signs the parser can't read and
   block sides with no positioned sign are counted, and the build stops if either share, or the
   totals, leave the ranges in `ASP_EXPECT`.
2. A page, `/park`: the phone's location or an address, the blocks within 150 m with a sketch of
   each, the person picks the side, and the answer says how long the car may stay, with today and
   tomorrow. The time is New York's, read in the browser.
3. Where one side carries different signs on different stretches, the answer counts all of them: a
   car can't be told which stretch it is on, and an early move beats a ticket.
4. Holidays come from DOT's published calendar, kept in `apps/web/src/lib/asp.ts` (2026 and 2027).
   Past its last day the page says holidays aren't known. Emergency suspensions are not shown, and
   the page says so with a link to DOT.
5. Building pages show the nearest curbs' signs, each linking to `/park` on that curb.

## Consequences

- The calendar must be extended each year when DOT publishes the next one (usually in December).
- A sign DOT hasn't recorded, or one moved since, isn't known; the page says the sign on the pole is
  always the rule.
- If a reliable emergency suspension feed appears, it can be passed to `aspVerdict` as `extra` days.
