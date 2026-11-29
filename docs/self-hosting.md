# Self-hosting

A fork runs on its own Cloudflare account and never touches anyone else's buckets, database or bill.

1. `bun install`
2. Copy `.env.example` to `.env`. For a local-only copy you can stop here: `bun pipeline all && bun run dev`.
3. To deploy: create an R2 bucket and a D1 database in your account, fill the Cloudflare values in
   `.env`, run `bun run setup` (writes the gitignored Wrangler config), run the pipeline once with the
   R2 values set so it publishes to your bucket, then deploy (below).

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

## Daily refresh

`.github/workflows/refresh.yml` runs `points:pull` and `points:cubes` every day and publishes only
the datasets whose portal data changed. Runners keep nothing, so the pull state (each source's
`meta.json` watermarks and current-year pulls, the warehouse, and `work/tiles`) lives under
`state/` in the bucket. Seed it once from a full local run, for example
`aws s3 sync .data/raw s3://<bucket>/state/raw` (and the same for `warehouse` and `work/tiles`),
then set the variable `REFRESH_ENABLED=true`.

## Address search (D1)

`bun pipeline index:addresses` builds `.data/work/addresses.sqlite` (the development database) and
`.data/work/d1/` (the same rows as one schema file and 13 day-sized load files of 80,000 rows).
On Cloudflare's free plan, load one file a day so writes stay under 100,000:

```bash
bun scripts/d1-load.ts --remote <your-d1-database-name>
```

It remembers progress and refuses a second run in the same UTC day. Until the load finishes, the app
falls back to NYC GeoSearch for addresses.
