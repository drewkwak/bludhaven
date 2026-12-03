# 0034. Public restrooms

Status: Accepted
Date: 2026-11-30

## Context

Finding a restroom that is open right now is a common, practical need. The city publishes one list
of public restrooms (Public Restrooms, NYC Open Data i7jb-7jku): about 1,100 restrooms in parks
(NYC Parks and its concessions), public libraries (NYPL, BPL, QPL), plazas, privately owned public
spaces and some transit hubs, with status, seasonality, accessibility, changing tables and posted
hours. NYC Parks restrooms and a few MTA station restrooms (Grand Central, Penn Station, Fulton
Street) are already in it; the MTA publishes no fuller list, so no second source is used. Hours are free text in about 170 forms: day-by-day library tables, "8am-4pm, Open later
seasonally" for most parks, ranges with "dusk", month-by-month schedules and notes.

## Decision

1. A new set, `restrooms` (`packages/pipeline/src/sets/restrooms.ts`, shared types and the hours
   reader in `@bludhaven/schema/restrooms`): one file of rows, each with its hours read into a week
   where the text allows it and the posted text kept either way. Restrooms not yet built ("Future")
   are left out; ones the list marks closed stay, marked. Refreshed Mondays.
2. The hours reader refuses what a week can't hold (months, seasons, cleaning breaks, "by permit")
   rather than guess. "Open now" is computed in the browser on New York's clock and is one of: open
   (until when), closed (opens when), or can't tell, with the reason: hours not readable, seasonal in
   winter, past the posted park hours in the months they run later, or listed closed.
3. A map layer, `restrooms`, drawn over whatever the map shows, like the subway: a dot per restroom
   colored open now, can't tell, closed now, or a hollow ring for listed closed. A "Restrooms" button
   on the map, a row under Layers and a search box question ("bathroom near Union Square") turn it
   on. A tapped dot opens a card: state, today's hours, access, changing table, note, directions.
4. Building pages get one line: the nearest restroom the list calls open, the walk, and whether it
   is open now, linked to the layer at that restroom.

## Consequences

- The list is only as current as the city's updates; the key shows its date and says when it is
  more than four months old. Posted hours can be wrong; the card says "hours as posted".
- Restrooms inside businesses and most subway stations are not on the list and are not shown.
