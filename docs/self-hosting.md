# Self-hosting

A fork runs on its own Cloudflare account and never touches anyone else's buckets, database or bill.

1. `bun install`
2. Copy `.env.example` to `.env`. For a local-only copy you can stop here: `bun pipeline all && bun run dev`.
3. To deploy: create an R2 bucket and a D1 database in your account, fill the Cloudflare values in
   `.env`, run `bun run setup` (writes the gitignored Wrangler config), run the pipeline once with the
   R2 values set so it publishes to your bucket, then deploy (below).

## What you need

| | Local | Deployed |
| --- | --- | --- |
| [Bun](https://bun.sh) 1.3 or later | yes | yes |
| `tippecanoe` and `duckdb` on PATH (`brew install tippecanoe duckdb`) | to build data | to build data |
| A free [NYC Open Data app token](https://data.cityofnewyork.us/profile/edit/developer_settings) (`SOCRATA_APP_TOKEN`) | recommended | recommended |
| A Cloudflare account on Workers Paid (Durable Objects, higher limits) | | yes |
| An R2 bucket, R2 S3 credentials and a D1 database | | yes |
| An AI Gateway, for Ask | | optional |

A full pipeline run keeps a few GB under `.data/` (raw pulls, the warehouse and the local bucket).
Citi Bike's trip archives are the largest single source.

### Running the pipeline

`bun pipeline` with no argument lists every step; `bun pipeline all` runs the core ones in order.
Each step reads the previous step's output under `DATA_DIR`, so any step can be re-run alone.

- **Rent.** `rent:import` reads the Parquet export of a separate research workspace
  (`RENT_MAP_DIR`, default `../rent-map`) that is not public yet. Without it, skip `rent:import`
  and `rent:cubes`; the other datasets build and the app runs without the rent layer.
- **Local only.** Bun loads `.env` automatically, so if it holds R2 credentials a plain
  `bun pipeline <step>` publishes to R2. For a local-only run use
  `bun --env-file=/dev/null packages/pipeline/src/cli.ts <step>`.
- **Optional keys.** `CENSUS_API_KEY` and the FCC broadband credentials are read by single sets
  only; each set says what it skips without them.

## Deploying

Three Workers: the app (`apps/web`, which also runs the API on D1 and Ask), the tile Worker
(`apps/tiles`, PMTiles on R2 behind Workers Cache) and the share-image Worker (`apps/og`, which
draws each page's Open Graph card). The app reaches the other two through service bindings, so
tiles stay same-origin at `/pub/tiles/...` and cards at `/og/...`. Deploy those two first (the app
binds to them), and only when their code changes, because their caches are kept per version.

```bash
bun run setup                                   # writes apps/*/wrangler.local.jsonc from .env
(cd apps/tiles && bunx wrangler deploy -c wrangler.local.jsonc)
(cd apps/og && bunx wrangler deploy -c wrangler.local.jsonc)   # or OG_WORKER=off in .env
WRANGLER_CONFIG=wrangler.local.jsonc bun run build
(cd apps/web && bunx wrangler deploy -c dist/server/wrangler.json)
```

In GitHub Actions, `.github/workflows/deploy.yml` deploys staging on every push to main, and
`.github/workflows/deploy-production.yml` deploys production by hand or on a `v*` tag; both run
`deploy-workers.yml`. Set the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, and the
variables `R2_BUCKET`, `D1_DATABASE_ID`, `D1_DATABASE_NAME` and `AI_GATEWAY` (`WORKER_SUFFIX`
defaults to `-staging`). With no `R2_BUCKET` variable both are skipped, which is what a fork gets.
Production, custom domains and the indexing switch are in [production.md](production.md).

## Search engines

Every page has its own title, description, canonical URL, Open Graph and Twitter card, and
schema.org JSON-LD, built from the page's data on the server. `/robots.txt`, `/sitemap.xml` (an
index) and `/sitemaps/*.xml` are served by the app: static pages, every tract, neighborhood and
ZIP from the place index, and building pages from shard lists `bun pipeline buildings:build` writes
(45,000 lots to a file). `/places` lists every neighborhood and ZIP for readers and crawlers.

A deployment is indexable only when both `SITE_ORIGIN` (its public origin) and `INDEXING=on` are
set. Without them, which is what staging and forks get, every response carries
`X-Robots-Tag: noindex`, pages say `noindex`, and robots.txt disallows everything. One- and
two-family homes never have an owner name in a title, description, card or JSON-LD (ADR 0011).

An indexed deployment is open to Google, Bing, DuckDuckGo and link previews. Ranking tools, AI
crawlers and scripts posing as browsers are asked to stay out in robots.txt and get a 403 if they
come anyway, because drawing pages for them was most of the hosting cost. The lists are in
`apps/web/src/features/seo/crawl.ts` and `crawlers.server.ts`.

## Daily refresh

`.github/workflows/refresh.yml` pulls what changed on the portals and publishes only the datasets
whose data changed. It is started by the scheduler Worker (`apps/cron`, a Cloudflare Cron Trigger)
rather than GitHub's own schedule, which delays and drops runs at busy times; the workflow file
lists each job and the steps left out on purpose. Runners keep nothing, so the pull state (each
source's `meta.json` watermarks and current-year pulls, the warehouse, and `work/tiles`) lives under
`state/` in the bucket, outside `pub/`, so it is never served. Seed it once from a full local run,
for example `aws s3 sync .data/raw s3://<bucket>/state/raw --endpoint-url <R2 endpoint>` (and the
same for `warehouse` and `work/tiles`), then set the variable `REFRESH_ENABLED=true`.

The run ends with `bun pipeline freshness`, which compares each set people rely on with the city's own
update time (the list and the allowed days are in `packages/pipeline/src/quality/freshness.ts`). It
fails the run when a set has fallen behind and writes `pub/freshness.json`; with mail and
`ALERT_EMAIL` set, the site emails its owner from that file, once a day at most.

## Cost alert

With mail, `ALERT_EMAIL` and `ANALYTICS_READ_TOKEN` set, the site reads its last 24 hours of Cloudflare
use every hour and emails its owner, once a day at most, when a month at that pace would cost more
than `COST_ALERT` (`apps/web/src/features/alerts/cost.ts`, with the list prices it uses). Writes count as the
week's daily average, since the refresh's vary. Stored data is left out.

## Address search (D1)

`bun pipeline index:addresses` builds `.data/work/addresses.sqlite` (the development database) and
`.data/work/d1/` (the same rows as one schema file and 13 day-sized load files of 80,000 rows).
On Cloudflare's free plan, load one file a day so writes stay under 100,000:

```bash
bun scripts/d1-load.ts --remote <your-d1-database-name>
```

It remembers progress and refuses a second run in the same UTC day. Until the load finishes, the app
falls back to NYC GeoSearch for addresses.

## Environment variables

`.env.example` is the reference: copy it to `.env` and fill in what you need. Every value is
optional for a local copy. `bun run setup` reads `.env` (or the CI environment) and writes the
gitignored Wrangler configs. Values marked *secret* belong in `.env` locally, in GitHub secrets in
Actions, or in Worker secrets (`wrangler secret put`), never in a committed file.

| Group | Variables | Purpose |
| --- | --- | --- |
| Local data | `DATA_DIR`, `RENT_MAP_DIR`, `PUB_ORIGIN` | Where the pipeline works, where the rent export lives, where the dev server reads published files |
| Source access | `SOCRATA_APP_TOKEN` (secret), `CENSUS_API_KEY` (secret), `FCC_BDC_USERNAME`, `FCC_BDC_TOKEN` (secret) | Rate limits and keyed APIs for the pipeline |
| Cloudflare | `CLOUDFLARE_ACCOUNT_ID`, `R2_BUCKET`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (secret), `D1_DATABASE_ID`, `D1_DATABASE_NAME` | The bucket the pipeline publishes to and the Workers read, and the address database. All four R2 values together make the pipeline publish to R2 |
| Deployment | `WORKER_SUFFIX`, `CUSTOM_DOMAIN`, `OG_WORKER` | Worker names (`-staging`), the production hostname, and whether to bind the share-image Worker |
| Ask | `AI_GATEWAY`, `ASK_MONTH_CAP`, `TURNSTILE_SITE_KEY`, `ASK_SUPPORT_URL` | The gateway model calls go through, the monthly cap, the bot check and the support link (ADR 0016). Worker secrets: `TURNSTILE_SECRET`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_SECRET_KEY` (the /donate page), `OWNER_KEY`, `QA_KEY` |
| Funding | `SPONSOR_TEXT`, `SPONSOR_URL`, `ETHICALADS_PUBLISHER`, `ETHICALADS_AD_TYPE`, `INSURANCE_NAME`, `INSURANCE_URL` | Each is off until set (ADR 0030). Worker secret: `ETHICALADS_TOKEN` |
| Operations | `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` | The private question report at `/ops/questions`, behind Cloudflare Access (ADR 0017). Worker secret: `ANALYTICS_SALT` |
| Search engines | `SITE_ORIGIN`, `INDEXING`, `SITE_VERIFY` | Canonical origin, the indexing switch, and ownership meta tags |
| API guards | `CORS_ORIGINS`, `D1_DAILY_READ_BUDGET` | Reserved for the public API's limits; no code reads them yet |

The pipeline also accepts overrides for each upstream URL (`SOCRATA_DOMAIN`, `GTFS_SUBWAY`,
`OVERPASS_API`, `EHDP_DATA` and others in `packages/pipeline/src/config.ts`), for mirrors or tests.

## Costs

On Workers Paid, a low-traffic copy costs little beyond the plan: R2 storage for a few GB of
published files, Workers requests, and D1 reads for address search. Ask is the only part that
spends per question. It keeps its own monthly cap in a Durable Object, and the AI Gateway's spend
limit is a second stop. The command line's own parser answers most questions without a model.
