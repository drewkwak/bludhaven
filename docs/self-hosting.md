# Self-hosting

A fork runs on its own Cloudflare account and never touches anyone else's buckets, database or bill.

1. `bun install`
2. Copy `.env.example` to `.env`. For a local-only copy you can stop here: `bun pipeline all && bun run dev`.
3. To deploy: create an R2 bucket and a D1 database in your account, fill the Cloudflare values in
   `.env`, run `bun run setup` (writes the gitignored Wrangler config), run the pipeline once with the
   R2 values set so it publishes to your bucket, then deploy with `bunx wrangler deploy` from `apps/web`.

## Address search (D1)

`bun pipeline index:addresses` builds `.data/work/addresses.sqlite` (the development database) and
`.data/work/d1/` (the same rows as one schema file and 13 day-sized load files of 80,000 rows).
On Cloudflare's free plan, load one file a day so writes stay under 100,000:

```bash
bun scripts/d1-load.ts --remote <your-d1-database-name>
```

It remembers progress and refuses a second run in the same UTC day. Until the load finishes, the app
falls back to NYC GeoSearch for addresses.
