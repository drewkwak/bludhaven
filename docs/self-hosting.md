# Self-hosting

A fork runs on its own Cloudflare account and never touches anyone else's buckets, database or bill.

1. `bun install`
2. Copy `.env.example` to `.env`. For a local-only copy you can stop here: `bun pipeline all && bun run dev`.
3. To deploy: create an R2 bucket and a D1 database in your account, fill the Cloudflare values in
   `.env`, run `bun run setup` (writes the gitignored Wrangler config), run the pipeline once with the
   R2 values set so it publishes to your bucket, then deploy with `bunx wrangler deploy` from `apps/web`.
