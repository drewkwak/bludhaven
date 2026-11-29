# Architecture

bludhaven is a static data product with a thin server. A batch pipeline turns public data into
small, content-hashed files; Cloudflare Workers serve those files and render pages; the browser
does the joining and coloring. Nothing on the request path queries a large database.

```
 NYC / NYS Open Data, Census, Citi Bike, OpenStreetMap
        │  pull (Socrata watermarks, monthly zips)
        ▼
 .data/raw ──► .data/warehouse (Parquet, C2) ──► cubes · tiles · profiles · building files · indexes
                                                        │  publish (hashed files, then manifests)
                                                        ▼
                                             R2 bucket: pub/  (+ state/ for the refresh)
                                                        │
          ┌──────────────────────────┬──────────────────┼────────────────────┐
          ▼                          ▼                  ▼                    ▼
   app Worker (apps/web)      tile Worker         share-image Worker     D1 (addresses)
   pages, /pub, API, Ask      (apps/tiles)        (apps/og)              via the API
          │
          ▼
   browser: MapLibre + cubes joined by feature-state, React 19, StyleX
```

## The pipeline (`packages/pipeline`)

Bun scripts with DuckDB doing the heavy lifting, run by `bun pipeline <command>`. Each step reads
the previous step's output under `DATA_DIR` (default `.data`), so any step can be re-run alone.

1. **Pull.** Socrata datasets are pulled by year and kept with a watermark (`:updated_at`), so a
   refresh re-pulls only years with changed rows. Citi Bike's monthly trip archives and the
   OpenStreetMap basemap extract are fetched as files.
2. **Warehouse.** Everything lands as Parquet in one long observation layout (contract C2,
   `packages/schema/src/obs.ts`): dataset, measure, geography, period, value, margin, flags.
3. **Build.**
   - *Cubes* (C3, `cube.ts`): one 16-bit binary array per measure and year, in the order of a
     shared ID list. A cube holds numbers only; shapes live in tiles (ADR 0006).
   - *Tiles*: PMTiles archives of tracts, neighborhoods, ZIPs and boroughs (tippecanoe), plus the
     basemap. A new year of data never rebuilds a tile.
   - *Profiles*: one small JSON file per tract with its whole rent path, for dossiers.
   - *Buildings*: per-block files of every violation, permit, sale, eviction and complaint since
     2010 for the `/b/{BBL}` pages, plus sitemap shards.
   - *Indexes*: addresses (SQLite locally, D1 in production), BIN to BBL, and the Around index.
4. **Publish** (C4, `manifest.ts`, ADR 0007). Data files are written under hashed names first,
   then the dataset's manifest, then a small root `manifest.json` that points at every dataset's
   current manifest. The root is the only file with a short cache lifetime, so an update is one
   atomic flip and a rollback is another. `pub/changelog.json` is rebuilt from every manifest's
   `changes` plus the app releases in `CHANGELOG.md`.

Locally the "bucket" is `.data/bucket`; with the R2 variables set, the same code writes to R2.
The daily refresh (`.github/workflows/refresh.yml`) runs pull and build on a GitHub runner, keeping
its state in the bucket under `state/` because runners keep nothing.

## The Workers (`apps/*`)

- **App** (`apps/web`, TanStack Start). Renders every page on the server, serves `/pub/*` from R2
  with `immutable` caching for hashed files, answers `/api/v1/*` (the Hono app from `apps/api`,
  running in the same Worker so a search is one hop), runs Ask, and serves `/robots.txt`,
  sitemaps and `/changelog.xml`.
- **Tiles** (`apps/tiles`). Reads byte ranges out of PMTiles archives in R2 and caches each tile in
  Workers Cache (ADR 0004). The app forwards `/pub/tiles/*` to it over a service binding, so tiles
  stay same-origin.
- **Share images** (`apps/og`). Draws each page's 1200×630 card with Satori and resvg, cached per
  URL. Optional (`OG_WORKER=off`).
- **D1** holds the address index (FTS5) for search and locate. Until it is loaded the app falls
  back to NYC's GeoSearch.

Every account-specific value (bucket, database id, gateway, origin) comes from the environment
through `bun run setup`, which writes gitignored Wrangler configs (C9, ADR 0010).

## The app (`apps/web`)

- **First view.** The shell, the command line and the landing brief are server-rendered; the map
  (MapLibre) loads after the largest paint. Budgets: LCP 1.2 s, INP 100 ms, CLS 0.01, first-view
  JS + CSS under 140 KB gzipped.
- **State lives in the URL.** The question, the Lens bar chips, the place in focus and the year are
  all search params, so every view is a link and Back always works.
- **Coloring.** The browser fetches the cube for the measure and year in view and sets MapLibre
  feature-state by ID, so moving the timeline recolors without re-sending geometry. Breaks are
  precomputed per measure; only what the question asks about is colored.
- **Styling.** StyleX compiled to static CSS (no runtime injection), with every color, size and
  duration as a token in `packages/ui/src/tokens/` (C6). The token gate fails a raw color or
  duration anywhere else. Motion follows Emil Kowalski's rules: frequent actions are instant.
- **Search.** `lib/parse.ts` reads addresses, places, datasets, years, rankings and comparisons
  with no network. Addresses go to the API (D1); anything the parser can't read goes to Ask.

## Ask (`apps/web/src/ask`)

Ask turns a free-form question into the same typed view the parser produces, never into prose
numbers.

1. A small, cheap model (`decide.ts`) picks a dataset, place and ranking from the catalog's lists.
2. When it is under 60% sure, a larger model (`loop.ts`) uses catalog and place tools and fills a
   form that `compile.ts` checks against the schema.
3. Headlines are templates; numbers are filled into slots in the browser from the data, and
   `checkHeadline` rejects any number outside a slot.
4. A Durable Object (`ledger.ts`) keeps a monthly spend cap with daily, per-session and per-IP
   shares, and caches answers for 24 hours. Calls go through Cloudflare AI Gateway.

Ask is optional: without the AI binding the parser still handles most questions.

## Contracts and gates

The shapes that cross package boundaries are contracts, listed in `CLAUDE.md` (C1–C9) and changed
only by a pull request labeled `contract`. Every pull request runs the gates: lint (oxlint), token
rules, types, tests, palette contrast, a secret scan (plus gitleaks in CI), dependency licences
and a production build.
