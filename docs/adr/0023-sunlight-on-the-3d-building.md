# 0023. Sunlight on the building 3D view

Status: accepted (2026-11-29)

## Context

People choosing a home ask whether it gets light. A building page already draws the building and its block in 3D from the City's footprints (ADR 0022). The same outlines and roof heights are enough to work out which walls get direct sun, at what time, on any day.

## Decision

- A third stage view, **Sun**, beside Plan and 3D. It shows one day: a time slider (and a play button) moves the sun, walls in direct sun fill with the `sun` tone and shadows fall on a faint ground plate. Under the stage, one lane per floor shows when that floor has sun and for how many hours, and a table gives hours by floor and side of the building. Days offered: Dec 21, Mar 20, Jun 21 and today, in New York time.
- The sun's position is computed from the date, time and the lot's latitude and longitude (a low-precision solar ephemeris, well under a degree). No new data and no new dependency.
- The lot's walls are cut into cells, one per floor and a few metres of wall. A cell is in direct sun when the sun is above the horizon, the wall faces it, and a ray from just outside the wall toward the sun clears every building within about 500 m (the 5 × 5 footprint cells around the lot). Roofs are flat, so the test is exact for prisms: a ray rises as it goes, so the first wall it meets on each building is where it is lowest.
- A cell whose sample point falls inside a neighbor taller than it is a shared wall: never lit, and labelled so.
- Sides are named by the compass direction their walls face. City records do not say which way an apartment faces, so the view shows each side on its own and never guesses a unit's.
- Hours per floor and side are for the sunniest part of that side, every 10 minutes through the day.
- The work runs in the 3D view's worker. The extra footprint cells are fetched only when Sun is opened.
- Colours: `color.sun` (C6) for text and marks, `hologram.dark.sunWall` and `sunGround` for the canvas.

## Limits, said on the page

Trees, awnings, bulkheads, setbacks above the roof height, window recesses and reflected light are not in the data, and the footprints' roof height is a single number per building part. Real direct light is a little less than shown, never more.

## Consequences

Additive: no schema change. One new colour token.
