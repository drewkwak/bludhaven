# 0035: Free help on the map

## Context

People ask where to get help for free: food, a clinic, a warm place, a benefits office, Wi-Fi, a
restroom. The city publishes many of these as separate lists, each with its own fields and hours
text. A layer per list would crowd the map's buttons and the Layers drawer.

## Decision

- One map layer, **Help** (layer key `help`), with the kinds as chips: Food, Health, Shelter,
  Benefits, Wi-Fi, Pets, Legal, Restrooms. Every kind is on by default; the first tap on a kind
  shows it alone, later taps add or remove kinds, and All brings every kind back. The kinds live in
  the link's hash (`#hk=food,wifi`), so a shared link shows the same kinds.
- One published set, `help` (`@bludhaven/schema/help`), of points of one kind each. Each source has
  an adapter in `packages/pipeline/src/sets/help.ts`; a source that returns far fewer places than
  the agency lists is refused, not published.
- Hours are a list of schedules (a place can run a pantry and a kitchen at different hours), each a
  week of intervals plus an optional week-of-month rule per weekday (`1st and 3rd Saturday`).
- Public restrooms keep their own set (ADR 0034) and show as the Restrooms kind. Links with the old
  `restrooms` layer key open Help with Restrooms alone.
- Dot color is the kind; a place closed right now is a ring. LinkNYC kiosks are many, so they draw
  small and stay out of the nearest list.
- Only official lists with locations and reasonably current data. Individual homeless shelters are
  never shown: their addresses are kept private for the people living there. Lists that are years
  old (flu shots 2016, tax prep 2019) or have no usable locations (HIV testing sites) are left out.

## Sources at launch

HRA SNAP centers (tc6u-8rnp), Benefits Access Centers (9d9t-bmk7), Medicaid offices (ibs4-k445);
DHS drop-in centers (bmxf-3rd4); public libraries from the Facilities Database (ji82-xba5); live
LinkNYC kiosks (n6c5-95xh, the daily status feed). Food (Food Help NYC), health, pets, legal and cooling centers follow as
adapters on the same set.

## Added after launch

- Health: NYC Health + Hospitals public hospitals and community health centers from the Facilities
  Database (ji82-xba5, operator NYCHHC). FacDB carries each site twice, from two feeds, so places of
  one source within 150 m merge, keeping the feed with full street addresses. Only a site with an
  acute-care listing is shown as open around the clock, for its emergency room.
- Cooling centers (Shelter): NYC Emergency Management's Cool Options layer. The layer lists every
  site as open all year, but the centers open only when the city declares a heat emergency, so they
  are published only June through September and flagged `activated`, which the map labels "heat
  emergencies only".
- Legal: the five Family Justice Centers (ENDGBV, xggi-kgx9), the city's walk-in centers for
  domestic and gender-based violence. Hours like "M-F - 9 AM - 5 PM" are read as weekday ranges;
  hours text that names days the parser can't read leaves the schedule empty rather than every day.
