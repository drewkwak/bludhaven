# 0025. Planned buildings in the 3D and Sun views

Status: accepted (2026-11-29)

## Context

The Sun view (ADR 0023) answers "does this home get light" from the buildings that stand today. People also ask what the tower going up next door will do to it. The Department of Buildings publishes every new-building filing with the height and stories in its plans, and the tax lot it sits on.

## Decision

- A new set, `planned`, published by `bun pipeline sets:planned`. Its manifest has `files.tiles`, a folder of 2 km tiles (8 × 8 footprint cells). The tile format is `packages/schema/src/planned.ts`.
- A planned building is a new-building job (DOB NOW `w9ak-ipjd`, initial filing; BIS `ic3t-wcy2`, document 01) whose plans are approved or whose building is permitted, and that has no certificate of occupancy (`pkdm-hqz6`), no letter of completion and no sign-off. Approved jobs with no permit for five years, and permitted jobs from more than eight years ago, are left out as likely stalled or built.
- Its outline is its tax lot (`i38t-6if2`), its height the filing's proposed height. A filing whose height is under 12 m, or not between 2.4 and 5.5 m per story, is left out as a typing error. A job whose lot already has a footprint at least 80 % of the proposed height is taken as built and left out.
- The building page's server reads the tiles within 500 m of the lot and sends the planned buildings that could reach it: within six times their height. The page's own lot is left out.
- In 3D and Sun the planned building is a dashed, see-through box at its permitted height, filling its lot. In Sun a "With planned building" switch adds it to the shadow test. Wall cells that lose sun to it, the ground it would shade, and the hours in each floor's lane are hatched in the sun's tone, and each lane reads "4 h → 2 h".
- So a first-time visitor finds both without toggling, the building page answers in words under its summary: the top and ground floors' direct sun on Dec 21, worked out in the 3D view's worker once the page is idle, and the nearest planned building with the sun it would take from the floor it takes most from. Questions about sunlight, or about a new building going up near an address, open the page at `#sunlight`, which starts the Sun view on Dec 21.
- The page says it plainly: the box fills the lot, so it is the most sun the building could take; plans change; some approved and permitted buildings are never built.
- Colours and the dash and hatch sizes are `hologram.dark.plan*`, `sunLost`, `planDash`, `hatchGap`, `hatchWidth` and `sunLostFill` (C6).

## Consequences

Additive: no schema_version bump. The set is small (a few thousand buildings citywide). Buildings outside New York City, and alterations that add floors to an existing building, are not shown.
