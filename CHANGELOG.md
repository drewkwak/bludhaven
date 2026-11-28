# Changelog

What changed in the app, newest first. Data refreshes are listed on the site's /changelog page,
which also shows these entries (`bun pipeline releases` turns this file into pub/releases.json).

Entries are dated in New York time. Each `##` heading is one batch of local commits.

## 2026-11-28 16:30 — The workspace draws real rent

- The landing page is the docked console from the approved prototype: command line, map stage with
  its instrument strip, legend, timeline lane and the city dossier. Level 0 hides the rail.
- The map draws all 2,325 census tracts (2020 boundaries, clipped to the shoreline) colored by rent
  change after inflation, 2006–10 to 2020–24. Changes inside their margin of error are gray with a
  dot texture; top-coded tracts are lined; tracts with no estimate are hatched.
- The city dossier states the real headline: the typical tract rose +18.6% after inflation; 888
  tracts rose a clear 15% or more. "Largest clear rises" and borough rows come from the data.
- Hover shows each tract's value and margin; click opens its dossier with its whole rent path,
  borough, neighborhood and the five tracts with the most similar rent path since 2010.
- The command line understands neighborhoods, boroughs, tract numbers, years and words like
  "change", "rent", "3d" or "nominal", and shows how it read the question as an editable line.
- Flat and Relief (3D) views, compass with [ and ] rotation, scale bar and cursor coordinates.

## 2026-11-28 16:15 — Rent cubes, breaks and profiles

- Tract values on 2020 boundaries for 2000, 2005–09 and every ACS 5-year release from 2006–10 to
  2020–24. Earlier boundaries are moved onto 2020 tracts by housing units and labelled.
- Three dollar bases (2025 dollars by all-items CPI, by rent CPI, and nominal), so the inflation
  toggle is a fetch, not a recalculation.
- Neighborhood (NTA) and ZIP cubes, class breaks for each lens, and one profile file per tract.

## 2026-11-28 16:12 — Boundaries and map tiles

- Shoreline-clipped 2020 census tracts and borough lines from NYC City Planning, NTAs, and ZIPs
  clipped to the shoreline, each built into one PMTiles file and served tile by tile.
- A place index for search and the dossier, and map labels for boroughs and neighborhoods.

## 2026-11-28 16:10 — Rent history in the warehouse

- 448,000 rent observations from 15 sources imported from the rent-map lab into the warehouse
  layout, each with the year its dollars are in and flags for top-coding and missing estimates.
- Publishing writes immutable hashed files first and the manifest last, so a failed publish never
  breaks the live version. Rollback points a dataset back at an earlier version and pauses it.

## 2026-11-28 16:05 — Foundation

- A fresh repository: Bun workspace, MIT licence, contributing and security guides, data source
  licences, and the contracts every part of the app is built against (data schema, cube format,
  manifests, URL state, design tokens and palettes).
