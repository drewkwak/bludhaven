# Architecture

bludhaven is a static data product with a thin server. A batch pipeline turns public data into
small, content-hashed files. Cloudflare Workers serve those files and render pages, and the
browser does the joining and coloring. Nothing on the request path queries a large database.

```
 NYC and NYS Open Data, Census, CDC, FEMA, FCC, MTA, Citi Bike, OpenStreetMap, ...
        │  pull (Socrata watermarks, files, keyed APIs)
        ▼
 .data/raw ──► .data/warehouse (Parquet, C2) ──► cubes · tiles · profiles · sets · lot files · indexes
                                                        │  publish (hashed files, then manifests)
                                                        ▼
                                          R2 bucket: pub/  (+ state/ for the refresh)
                                                        │
        ┌───────────────────────┬───────────────────────┼──────────────────────┐
        ▼                       ▼                       ▼                      ▼
 app Worker (apps/web)    tile Worker (apps/tiles)  share images (apps/og)   D1: address index
 pages, /pub, API, Ask    PMTiles + Workers Cache   cards per page           (through the API)
        │
        ▼
 browser: React 19, MapLibre, cubes joined to tiles by feature-state, StyleX CSS

 scheduler Worker (apps/cron) ──► GitHub Actions: daily refresh and release
```

Decisions and their reasons are recorded in [docs/adr/](adr/). This page is the map; the ADRs are
the detail.

## The pipeline (`packages/pipeline`)

Bun scripts with DuckDB doing the heavy work, run as `bun pipeline <step>` (no argument lists the
steps). Each step reads the previous step's output under `DATA_DIR` (default `.data`), so any step
can be re-run alone.

1. **Pull.** Socrata datasets are pulled by year and kept with an `:updated_at` watermark, so a
   refresh re-pulls only the years with changed rows. Other sources (Census files and APIs, GTFS,
   FEMA flood zones, OpenStreetMap through Overpass, Citi Bike archives, the Protomaps basemap) are
   fetched as files. Every upstream URL is overridable in `config.ts`.
2. **Warehouse.** Observations land as Parquet in one long layout (contract C2,
   `packages/schema/src/obs.ts`): dataset, measure, geography, period, value, margin and flags.
3. **Build.**
   - *Cubes* (C3, `cube.ts`): one 16-bit array per measure and period, in the order of a shared ID
     list. Cubes hold numbers and tiles hold shapes (ADR 0006), so a new year never rebuilds a tile.
   - *Tiles*: PMTiles archives of tracts, neighborhoods, ZIPs, boroughs and other areas
     (tippecanoe), plus the basemap extract.
   - *Sets* (`sets/`): smaller published collections such as NYCHA, schools, subway, transit,
     flood zones, facilities and help programs, each with its own build step.
   - *Lots and buildings*: per-block files behind the `/b/{BBL}` pages (records, owners, rent
     stabilization, sun and footprints), and sitemap shards.
   - *Indexes*: addresses (SQLite locally, D1 in production), BIN to BBL, Around and search.
   - *Quality, standouts and findings*: checks on each publish (ADR 0019) and the precomputed
     "worth knowing" facts (ADR 0018).
4. **Publish** (C4, `manifest.ts`, ADR 0007). Data files are written under hashed names first, then
   the dataset's manifest, then a small root `manifest.json` pointing at every dataset's current
   manifest. The root is the only file with a short cache lifetime, so an update is one atomic flip
   and a rollback (`bun pipeline rollback <dataset> <version>`) is another.

Locally the bucket is `.data/bucket`. With the R2 variables set, the same code writes to R2. The
daily refresh (`.github/workflows/refresh.yml`) runs pull and build on a GitHub runner and keeps
its state in the bucket under `state/`, because runners keep nothing.

## The Workers (`apps/*`)

- **App** (`apps/web`, TanStack Start). Renders every page on the server. Serves `/pub/*` from R2,
  with `immutable` caching for hashed files. Answers `/api/v1/*` with the Hono app from `apps/api`,
  in the same Worker so a search is one hop. Runs Ask, and serves `/robots.txt` and the sitemaps.
- **Tiles** (`apps/tiles`). Reads byte ranges out of PMTiles archives in R2 and caches each tile in
  Workers Cache (ADR 0004). The app forwards `/pub/tiles/*` over a service binding, so tiles stay
  same-origin.
- **Share images** (`apps/og`). Draws each page's 1200×630 card with Satori and resvg, cached per
  URL. Optional (`OG_WORKER=off`).
- **Scheduler** (`apps/cron`). Cron Triggers that start the refresh and the daily production
  release in GitHub Actions, because GitHub's own schedule delays and drops runs.
- **D1** holds the address index (SQLite FTS5) for search and locate. Until it is loaded the app
  falls back to NYC GeoSearch.

Every account-specific value (bucket, database id, gateway, origin) comes from the environment
through `bun run setup`, which writes gitignored Wrangler configs (C9, ADR 0010). Staging deploys
on every push to `main`; production is described in [production.md](production.md).

## The app (`apps/web`)

- **Pages.** The map workspace at `/`, and server-rendered pages for each tax lot (`/b/`), tract
  (`/t/`), neighborhood (`/n/`), ZIP (`/z/`), owner network (`/o/`), business (`/biz/`) and
  finding (`/f/`), plus `/catalog`, `/places`, `/compare` and the studies under `/s/`.
- **First view.** The shell, the command line and the landing brief are server-rendered; MapLibre
  loads after the largest paint.
- **State lives in the URL.** The question, the Lens bar chips, the place in focus and the period
  are search params, so every view is a link and Back always works.
- **Coloring.** The browser fetches the cube for the measure and period in view and sets MapLibre
  feature-state by ID, so moving the timeline recolors without re-sending geometry. Breaks are
  precomputed per measure, and the map colors only what the question asks about.
- **Styling.** StyleX compiled to static CSS (no runtime injection). Every color, size and duration
  is a token in `packages/ui/src/tokens/` (C6), and the token gate fails a raw value anywhere else.
- **Languages.** UI strings are message functions compiled by Paraglide into
  `apps/web/src/paraglide` (ADR 0037); search reads questions in other languages too (ADR 0038).

## Search and Ask (`apps/web/src/ask`)

The command line's parser (`lib/parse.ts`) reads addresses, places, datasets, years, rankings and
comparisons without a network call. Addresses go to the API. Questions it can't settle go to Ask
(ADR 0040), which turns them into the same typed view the parser produces, never into numbers
written by a model:

1. A small model (`decide.ts`) picks a dataset, place and ranking from the catalog's lists.
2. When it is under 60% sure, a larger model (`loop.ts`) uses catalog and place tools and fills a
   form that `compile.ts` checks against the schema.
3. Headlines are templates. Numbers are filled into slots in the browser from the data, and any
   number outside a slot is rejected.
4. A Durable Object (`ledger.ts`) keeps the monthly cap and its daily and per-visitor shares
   (ADR 0016), and caches answers under a hash of the code that made them. Model calls go through
   Cloudflare AI Gateway.

## Contracts and gates

The shapes that cross package boundaries are contracts, listed in `CLAUDE.md` and changed only by
a pull request labeled `contract`. Every pull request runs the gates: lint, token rules, types,
tests, palette contrast, a secret scan (plus gitleaks in CI), dependency licences and a production
build. `bun run gates` runs the local ones.
