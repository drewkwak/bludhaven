# bludhaven

An operations workspace for New York City's public data. Type a plain question ("rent in
Bushwick since 2010", "felonies in bushwick", "Astoria vs Long Island City") and the map answers
it. Every tract, neighborhood, ZIP code and tax lot has a dossier that pulls every
dataset about that place into one view.

Rent comes first: median gross rent by census tract from 2000 to 2020–24, adjusted for inflation,
with every margin of error and boundary change shown instead of hidden. Around it sit dozens of
city, state and federal datasets on the map (housing code violations, evictions, 311, building permits,
sales, NYPD complaints, collisions, subway ridership and more) and hundreds more in the catalog,
each pulled from its source and refreshed as the source updates.

It is also meant as a study piece: a small first view, server-rendered pages, a map that loads
after the largest paint, and data files that are content-hashed and cached forever.

## What's in it

- **The command line** reads addresses, places, datasets, years and comparisons without a server.
  Questions go to Ask, where models can only choose among the app's views and fill typed slots,
  so every number on screen comes from the data.
- **The map** is the stage. Values travel as small binary cubes and are joined to vector tiles in
  the browser, so changing the year recolors the city without re-sending a shape.
- **Dossiers and pages.** Every tax lot has a page at `/b/{BBL}`; tracts, neighborhoods and ZIP
  codes have `/t/`, `/n/` and `/z/` pages on the same template, and owner networks, businesses
  and findings have their own.
- **The Casefile** records each step of an investigation so it can be replayed, saved or presented.

## Run it locally

You need [Bun](https://bun.sh) 1.3 or later. The data pipeline also needs `tippecanoe` and
`duckdb` on your PATH (`brew install tippecanoe duckdb`).

```bash
bun install
bun pipeline all      # pulls NYC Open Data and builds .data/ (see the note on rent below)
bun run dev           # http://localhost:5180
```

No accounts are needed to run locally. The rent history is imported from a separate research
workspace (`RENT_MAP_DIR`, default `../rent-map`) that is not public yet; without it, run the other
pipeline steps on their own (listed in [docs/self-hosting.md](docs/self-hosting.md#running-the-pipeline)).

Before a pull request: `bun run gates` (lint, token rules, types, tests, palettes, secrets and
licences). See [CONTRIBUTING.md](CONTRIBUTING.md).

## Documentation

| | |
| --- | --- |
| [docs/architecture.md](docs/architecture.md) | How the pieces fit: pipeline, published files, Workers, the app, Ask |
| [docs/self-hosting.md](docs/self-hosting.md) | Running your own copy on Cloudflare, every environment variable, the daily refresh |
| [docs/data-sources.md](docs/data-sources.md) | Every dataset, where it comes from and its terms |
| [docs/licences.md](docs/licences.md) | Licences of the code's dependencies, fonts and basemap |
| [docs/adr/](docs/adr/) | Decision records |
| [docs/production.md](docs/production.md) | Staging and production deploys, custom domains, indexing |
| [CHANGELOG.md](CHANGELOG.md) | App releases |
| [DATA-NOTES.md](DATA-NOTES.md) | Quirks of individual datasets |

## Repository layout

```
apps/web        the app and its server (TanStack Start on a Cloudflare Worker)
apps/api        the public API (Hono on D1): address search, locate, lot lookups
apps/tiles      the tile Worker: PMTiles from R2 behind Workers Cache
apps/og         the share-image Worker: each page's Open Graph card
apps/cron       the scheduler Worker: starts the daily refresh and release
packages/schema contracts shared by the pipeline and the app (Effect Schema)
packages/pipeline  pulls, warehouse, cubes, tiles and publishing (Bun + DuckDB)
packages/catalog   the dataset catalog: names, sources, cadence, licences
packages/map    MapLibre wrapper; packages/charts  small SVG charts; packages/ui  tokens and components
```

## Licence

Code: [MIT](LICENSE). The data keeps its sources' terms; see
[docs/data-sources.md](docs/data-sources.md). The basemap is © OpenStreetMap contributors (ODbL).
