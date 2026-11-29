# Self-hosting

A copy of bludhaven runs on its own Cloudflare account and never touches anyone else's bucket,
database or bill. Nothing account-specific is in the repository: every value below comes from your
`.env` locally, or from GitHub secrets and variables in Actions.

There are three ways to run it, each building on the last:

1. **Locally, no accounts.** The pipeline writes a local bucket and the dev server serves it.
2. **Deployed by hand** to your Cloudflare account.
3. **Deployed by GitHub Actions** on every push, with a daily data refresh.

## What you need

| | Local | Deployed |
| --- | --- | --- |
| [Bun](https://bun.sh) 1.3+ | yes | yes |
| `tippecanoe` and `duckdb` on PATH (`brew install tippecanoe duckdb`) | to build data | to build data |
| A free [NYC Open Data app token](https://data.cityofnewyork.us/profile/edit/developer_settings) | recommended | recommended |
| A Cloudflare account (Workers Paid for Durable Objects and higher limits) | | yes |
| An R2 bucket, an R2 API token (S3 keys), a D1 database | | yes |
| An AI Gateway, for Ask | | optional |

Disk: a full pipeline run keeps a few GB under `.data/` (raw pulls, the warehouse and the local
bucket). Citi Bike's trip archives are the largest single source, about 1 GB a month of history.

## 1. Locally

```bash
bun install
cp .env.example .env          # optional locally; fill SOCRATA_APP_TOKEN for faster pulls
bun pipeline all
bun run dev                   # http://localhost:5180
```

### The pipeline

`bun pipeline all` runs these steps in order. Each reads the previous step's output under
`DATA_DIR`, so you can run any of them alone with `bun pipeline <step>`:

| Step | What it does |
| --- | --- |
| `rent:import` | Imports the rent history from the rent-map workspace's Parquet export (`RENT_MAP_DIR`) |
| `geo:fetch`, `geo:build` | Boundaries (tracts, neighborhoods, ZIPs, boroughs) and their PMTiles |
| `rent:cubes` | Rent cubes, color breaks and per-tract profiles |
| `events:pull`, `events:cubes` | HPD violations, evictions and 311 by tract |
| `sets:nycha` | NYCHA developments |
| `points:refs`, `points:pull`, `points:cubes` | The point datasets: reference files, yearly pulls, and cubes by tract, neighborhood and ZIP |
| `index:around`, `index:binbbl` | The Around index and the building (BIN) to tax lot (BBL) index |
| `buildings:pull`, `buildings:build` | Per-lot records for `/b/{BBL}` pages and their sitemap shards |
| `releases` | Turns `CHANGELOG.md` into `pub/releases.json` and rebuilds the root manifest |

Also available: `index:addresses` (the address index, see below), `citibike:pull [months]`,
`points:tier2` (regenerates tier 2 sources from an inventory CSV), `root` (rebuild the root
manifest) and `rollback <dataset> <version>`.

**About rent.** The rent history (2000–2024, with margins and boundary crosswalks) is built in a
separate research workspace that is not public yet, and `rent:import` reads its export. Without it,
skip `rent:import` and `rent:cubes`; everything else builds and the app runs with the other
datasets.

**Publishing by accident.** Bun loads `.env` automatically. If your `.env` holds R2 credentials,
a plain `bun pipeline …` publishes to R2. For a local-only run use
`bun --env-file=/dev/null packages/pipeline/src/cli.ts <step>`.

## 2. Deploying by hand

Create, in your Cloudflare account:

- an **R2 bucket** for published files (and the refresh state),
- an **R2 API token** with read and write on that bucket (its S3 access key, secret and endpoint),
- a **D1 database** for the address index,
- optionally an **AI Gateway** for Ask, with a spend limit you are comfortable with.

Fill the Cloudflare values in `.env` (see the reference below), then:

```bash
bun pipeline all                                # with the R2 values set, publishes to your bucket
bun run setup                                   # writes apps/*/wrangler.local.jsonc from .env
(cd apps/tiles && bunx wrangler deploy -c wrangler.local.jsonc)
(cd apps/og && bunx wrangler deploy -c wrangler.local.jsonc)   # or OG_WORKER=off in .env
WRANGLER_CONFIG=wrangler.local.jsonc bun run build
(cd apps/web && bunx wrangler deploy -c dist/server/wrangler.json)
```

There are three Workers: the app (`apps/web`, which also runs the API on D1 and Ask), the tile
Worker (`apps/tiles`, PMTiles on R2 behind Workers Cache) and the share-image Worker (`apps/og`).
The app reaches the other two through service bindings, so tiles stay same-origin at
`/pub/tiles/...` and cards at `/og/...`. Deploy those two first (the app binds to them), and only
when their code changes, because their caches are kept per version.

`WORKER_SUFFIX` names a deployment: `-staging` gives `bludhaven-web-staging`,
`bludhaven-tiles-staging` and `bludhaven-og-staging`, so staging and production can share an
account.

### Address search (D1)

`bun pipeline index:addresses` builds `.data/work/addresses.sqlite` (the development database) and
`.data/work/d1/` (the same rows as one schema file and 13 day-sized load files of 80,000 rows).
On Cloudflare's free plan, load one file a day so writes stay under 100,000:

```bash
bun scripts/d1-load.ts --remote <your-d1-database-name>
```

It remembers progress and refuses a second run in the same UTC day. Until the load finishes, the
app falls back to NYC GeoSearch for addresses.

## 3. Deploying with GitHub Actions

`.github/workflows/deploy.yml` deploys on every push to `main`. In your fork's settings add:

- **Secrets:** `CLOUDFLARE_API_TOKEN` (Workers, R2 and D1 edit on your account) and
  `CLOUDFLARE_ACCOUNT_ID`.
- **Variables:** `R2_BUCKET`, `D1_DATABASE_ID`, `D1_DATABASE_NAME`, `AI_GATEWAY`, and optionally
  `WORKER_SUFFIX` (defaults to `-staging`), `SITE_ORIGIN` and `INDEXING`.

With no `R2_BUCKET` variable the deploy job is skipped, which is what a fresh fork gets, and a
fork's pull requests can never use the upstream repository's token.

### The daily refresh

`.github/workflows/refresh.yml` runs `points:pull` and `points:cubes` every day at 10:40 UTC and
publishes only the datasets whose portal data changed. Runners keep nothing, so the pull state
(each source's `meta.json` watermarks and current-year pulls, the warehouse, and `work/tiles`) lives
under `state/` in the bucket, outside `pub/` so it is never served. Seed it once from a full local
run, for example `aws s3 sync .data/raw s3://<bucket>/state/raw --endpoint-url <R2 endpoint>` (and
the same for `warehouse` and `work/tiles`), then set the repository variable
`REFRESH_ENABLED=true`. It uses the same `CLOUDFLARE_API_TOKEN` (which needs R2 edit; the workflow
derives R2's S3 keys from it) plus a `SOCRATA_APP_TOKEN` secret.

Not in the daily run, on purpose: `points:refs` (quarterly), `citibike:pull` (monthly, about 1 GB)
and `points:tier2` (only when the inventory changes). Run those by hand.

## Search engines

Every page has its own title, description, canonical URL, Open Graph and Twitter card, and
schema.org JSON-LD, built from the page's data on the server. `/robots.txt`, `/sitemap.xml` (an
index) and `/sitemaps/*.xml` are served by the app.

A deployment is indexable only when both `SITE_ORIGIN` (its public origin) and `INDEXING=on` are
set. Without them, which is what staging and forks get, every response carries
`X-Robots-Tag: noindex`, pages say `noindex`, and robots.txt disallows everything. One- and
two-family homes never have an owner name in a title, description, card or JSON-LD (ADR 0011).

## Environment variables

Copy `.env.example` to `.env`. `bun run setup` reads it and writes the Wrangler configs. Never
commit `.env`; it is gitignored and the secrets gate scans for leaks.

| Variable | Used by | Purpose |
| --- | --- | --- |
| `DATA_DIR` | pipeline | Working folder for raw pulls, the warehouse and the local bucket (default `.data`) |
| `RENT_MAP_DIR` | pipeline | Where the rent-map export lives (default `../rent-map`) |
| `PUB_ORIGIN` | app (dev) | Where the server reads published files in development |
| `SOCRATA_APP_TOKEN` | pipeline | NYC/NYS Open Data app token; raises rate limits. Secret |
| `CLOUDFLARE_ACCOUNT_ID` | setup, Wrangler | Your account |
| `R2_BUCKET` | pipeline, setup | The bucket published files go to; also switches setup on |
| `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | pipeline | S3 credentials for R2. All three plus `R2_BUCKET` make the pipeline publish to R2. Secret |
| `D1_DATABASE_ID`, `D1_DATABASE_NAME` | setup, `d1-load.ts` | The address index database |
| `WORKER_SUFFIX` | setup | Names the Workers (`-staging`) |
| `AI_GATEWAY` | app | The AI Gateway id Ask's model calls go through (Cloudflare's `default` gateway when empty) |
| `SITE_ORIGIN` | app | The public origin for canonical URLs, cards and sitemaps (`https://your.domain`) |
| `INDEXING` | app | `on` to allow search engines (needs `SITE_ORIGIN`) |
| `OG_WORKER` | setup | `off` skips the share-image Worker; pages use the default card |
| `CITIBIKE_TRIPDATA_URL` | pipeline | Overrides where Citi Bike trip archives are listed |
| `CORS_ORIGINS`, `D1_DAILY_READ_BUDGET` | | Reserved for the public API's guards; not read yet |

For local development only, `apps/web/.dev.vars` (gitignored) can set `PUB_ORIGIN`, `AI_GATEWAY`
and `ASK_DEBUG=1`.

## Costs

On Workers Paid, a low-traffic copy costs little beyond the plan: R2 storage for a few GB of
published files, Workers requests, and D1 reads for address search. Ask is the only part that
spends per request; it keeps its own monthly cap in a Durable Object, and the AI Gateway's spend
limit is a second stop. The command line's own parser answers most questions with no model at all.
