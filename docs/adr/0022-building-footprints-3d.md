# 0022. Building footprints and the 3D view on building pages

Status: accepted (2026-11-29)

## Context

A building page should be able to lift its building out of the street map as a 3D model, with the block around it and the floors that have open violations marked. That needs every building's outline and height, cut so a page reads only what surrounds one lot.

NYC publishes Building Footprints (`5zhs-2jue`): about 1.08 million outlines with roof height, ground elevation, BIN, and the tax lot (`base_bbl`, plus `mappluto_bbl` for condominiums). It is free to use under the City's Open Data terms. The City's 3D Building Model (CityGML, 2014) has roof shapes, but it is gigabytes, a decade old and has no lot key, so it is not used. Overture's building theme repackages OpenStreetMap, whose New York buildings were imported from the same footprints; it is ODbL, so it is not used either.

## Decision

- A new set, `footprints`, published by `bun pipeline sets:footprints`. Its manifest has `files.cells`, a folder of cells. The cell format is `packages/schema/src/footprints.ts` (C4 file, shared by the pipeline and the web app).
- Coordinates are metres on a flat local frame (degrees times metres per degree at latitude 40.7), stored in decimetres, delta-encoded per ring. Cells are 250 m squares. A building is written once, in the cell holding its first vertex. A page reads the 3 × 3 cells around its lot, which always covers at least 250 m in every direction.
- Each building carries the PLUTO BBL (`mappluto_bbl`, else `base_bbl`), so the page finds its own building by lot, not by distance. Skybridges and cantilevered parts (they do not stand on the ground) are left out.
- Heights are the City's roof heights, so every roof is flat. Ground elevation is kept so a block on a hill sits on its slope.
- The renderer is ours, about 10 KB: extruded outlines drawn on a 2D canvas in painter's order, hidden-line, in a Web Worker on an OffscreenCanvas where the browser has one. It loads after the page is idle or on intent, never before the street map paints, so it costs nothing on Largest Contentful Paint and keeps the main thread free.
- Floors are lit only where HPD recorded a story on an open violation. Violations without one are counted beside the model, never placed.
- Colours are `packages/ui/src/tokens/hologram.ts` (C6), not palettes.json, so they ship only in the view's lazy chunk and not in every page that reads the palettes. The rise is `MOTION_MS.rise`; the slow turn is `TURN_MS`. Reduced motion shows the model still.

## Consequences

Additive: no schema_version bump. The set is about 30 MB across roughly 9,000 cells. A lot with no footprint (vacant land) keeps the flat street map.
