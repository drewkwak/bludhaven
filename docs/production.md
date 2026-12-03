# Production

Staging deploys on every push to main. Production deploys only when someone asks:
**Actions → deploy-production → Run workflow**, or by pushing a `v*` tag. Both run the same steps
(`.github/workflows/deploy-workers.yml`) against a different GitHub environment, so the two never
share a bucket, a Worker or a search-engine switch.

| | Staging | Production |
| --- | --- | --- |
| Workers | `bludhaven-web-staging`, `-tiles-staging`, `-og-staging` | `bludhaven-web`, `bludhaven-tiles`, `bludhaven-og` |
| Bucket | the staging bucket | its own (the first run creates it) |
| Data | published by the pipeline and the daily refresh | copied from staging's `pub/` when you tick **data** |
| Address | workers.dev | `CUSTOM_DOMAIN`, or workers.dev until there is one |
| Indexing | always off | off until `SITE_ORIGIN` and `INDEXING=on` |

Production reuses the staging D1 address database: it is read-only reference data, and a second
copy would only double the load work. Give production its own if you ever write to it.

## First deploy (on workers.dev)

1. **Settings → Environments → New environment → `production`.** Under *Deployment protection
   rules*, add yourself as a required reviewer so every production run waits for a click
   (free on public repositories).
2. In that environment, add the variables. Environment variables override repository ones, and
   the deploy refuses a production bucket with "staging" in its name in case one is forgotten.

   | Variable | Value |
   | --- | --- |
   | `R2_BUCKET` | the production bucket name |
   | `DATA_FROM_BUCKET` | the staging bucket name |
   | `D1_DATABASE_ID`, `D1_DATABASE_NAME` | the same as staging |
   | `AI_GATEWAY` | the same as staging (one spend limit covers both) |

3. Run **deploy-production** with **data** ticked. It creates the bucket if it is missing, copies
   `pub/`, deploys the three Workers and smoke-tests the workers.dev address, including that every
   page still says noindex.

## Custom domain

1. **Get the domain onto Cloudflare.** Buy it in *Domain Registration* (sold at cost), or add a
   domain you own as a site on the Free plan and change its nameservers at your registrar.
2. **Let the deploy token attach it.** Edit the CI API token and add, for that zone:
   *Zone → Workers Routes → Edit* and *Zone → DNS → Edit* (a Custom Domain writes its own DNS record
   and certificate).
3. In the `production` environment set `CUSTOM_DOMAIN` (for example `example.org`, or
   `www.example.org`) and `SITE_ORIGIN` (`https://example.org`, no trailing slash, the same host).
4. Run **deploy-production**. The app Worker is attached as a Custom Domain and its workers.dev
   address is turned off, so there is one public origin. The first certificate can take a few
   minutes; the smoke test waits for it.
5. Optional: list the other spelling after the main one (`CUSTOM_DOMAIN="example.org www.example.org"`).
   It is attached as a Custom Domain too, and the app answers it with a 301 to `SITE_ORIGIN`.
   Staging may use a custom domain the same way; it keeps its workers.dev address and stays noindex.
6. Check: canonical links, `og:url` and `/sitemap.xml` all use `SITE_ORIGIN`; `/robots.txt` still
   disallows everything; responses carry `x-robots-tag: noindex`.

## Shared data and the daily release

Production can serve staging's published data instead of a copy: set `SHARED_DATA=on` and
`R2_BUCKET` to the staging bucket in the `production` environment. The Workers only read `pub/`, so
the daily refresh and every data upload reach production at once, with no copy step. A **data** run
then has nothing to copy and says so.

Code reaches production only when **deploy-production** runs: by hand, when the owner says to
release. Every merge still deploys to staging.

Before the public launch, production can follow main instead: with the repository variable
`PROD_FOLLOWS_MAIN=on`, deploy.yml deploys each green staging build to production right after it
(same commit, same shared data). Unset it to go back to releasing by hand.

An optional daily release exists, off by default. With the repository variable `RELEASE_DAILY=on`,
the scheduler Worker (apps/cron, deployed with staging) starts **deploy-production** on `main` at
15:47 UTC, skips the day while the newest finished staging deploy of `main` is red, and never starts
a second run on a day that already has one. It needs a `production` environment with no required
reviewers. Unset `RELEASE_DAILY` to turn it off again (the next staging deploy updates the scheduler).


## Moving a custom domain from staging to production

A hostname can point at one Worker at a time. To move it:

1. Copy the site's variables to the `production` environment first, so nothing drops out during the
   switch: `SITE_ORIGIN`, `CUSTOM_DOMAIN`, and every page variable set on staging
   (`SITE_VERIFY`, `ASK_SUPPORT_URL`, `TURNSTILE_SITE_KEY`, the sponsor and insurance variables,
   `ASK_MONTH_CAP`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`).
2. Remove `CUSTOM_DOMAIN` and `SITE_ORIGIN` from staging. Staging keeps its workers.dev address and
   stays noindex.
3. Run **deploy-production**. Wrangler re-points the Custom Domains from the staging Worker to the
   production one. If it refuses because the domain belongs to another Worker, remove the domain
   under *Workers & Pages → the staging app Worker → Settings → Domains & Routes* and run again.
4. Check that `https://<domain>/` answers from production: `/robots.txt` and the `x-robots-tag`
   header follow production's `INDEXING`.

## Launch (turn indexing on)

Only after the site is ready to be found:

1. In the `production` environment set `INDEXING=on`, then run **deploy-production**. The smoke
   test now fails if the noindex header is still there.
2. Add the domain in Google Search Console and Bing Webmaster Tools (DNS TXT verification) and
   submit `https://<domain>/sitemap.xml`.
3. Spot-check a building page's share card with a link-preview debugger.

To take it back out of search: unset `INDEXING` and deploy again.

## Keeping production current

The daily refresh publishes to staging. Production gets new data when **deploy-production** runs
with **data** ticked, which copies `pub/` as one step (so it never serves half a refresh). The
refresh's own working set (`state/`) stays with staging.

## Rolling back

`bunx wrangler rollback --name bludhaven-web` (and the same for the tile and share-image Workers)
puts the previous version back at once. Data has no rollback beyond the next copy from staging.
