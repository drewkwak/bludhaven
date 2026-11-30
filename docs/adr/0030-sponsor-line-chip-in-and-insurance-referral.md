# 0030. One sponsor line, Chip in, and a renters-insurance referral, with no tracking

Status: Accepted
Date: 2026-11-30

## Context

The site costs money to run (Workers, R2, D1, the models behind Ask) and is not marketed yet. The
owner wants it to pay for itself without becoming an ad site: no Google AdSense, no tracking, and
never an advertiser who is on the other side of a renter's lease. The first view of `/` is at its
JS budget, and the privacy page promises no third-party trackers.

## Decision

1. **Three things, each off until configured (C9).** With none set, a deploy looks exactly as before.
   - A **sponsor line** at the foot of the sidebar: one labeled line of text and a link. Either a
     direct sponsor's own words (`SPONSOR_TEXT`, `SPONSOR_URL`, sold by hand, say to a local
     business) or one line from EthicalAds (`ETHICALADS_PUBLISHER`, optional `ETHICALADS_AD_TYPE`,
     and the Worker secret `ETHICALADS_TOKEN` for its authenticated server-to-server call). A
     direct sponsor wins when both are set.
   - **Chip in**, beside it, to the payment link Ask's pool already uses (`ASK_SUPPORT_URL`).
   - A **renters-insurance referral** on building pages, under the home report and labeled
     Sponsored (FTC disclosure), with a line saying we earn a fee (`INSURANCE_NAME`,
     `INSURANCE_URL`). Its sentence follows what the report found: after a fire hazard it leads
     with fire; in a flood zone it says plainly that renters insurance does not cover floods, so
     the offer never sells the wrong policy for the risk shown above it.
2. **The visitor's browser never talks to the ad network.** `GET /api/v1/sponsor` asks the network
   from the Worker with the site's own keywords, sends neither the visitor's IP address nor their
   browser, keeps only the plain-text copy and the click link (never the network's HTML, script or
   image), and fetches the view URL itself after answering. No cookie is set. The page's CSP is
   unchanged (`img-src 'self'`, `connect-src 'self'`).
3. **Never landlords, brokers or property managers**, and nothing that sells a renter's data. For a
   direct sponsor that is the owner's rule when selling; for the network it is the publisher's
   advertiser block list.
4. **Visits by neighborhood** for pitching local sponsors: a building or place page sends one
   product event `area` with its NTA (`nta:BK0302`), never the tract or the building. The server
   refuses anything finer and stores it without the daily session hash, so it is a bare count that
   joins to nothing. The private report lists the neighborhoods by visits.
5. **Flat first views.** The sponsor foot and the insurance line are their own lazy chunks, loaded
   only when switched on. The config rides in the root loader's one server call.

## Alternatives

- Google AdSense or Carbon's script: third-party scripts, cookies and images in the page, against
  the privacy page and the CSP.
- EthicalAds' browser client: no cookies, but the visitor's browser would load its script and image
  and send it their IP address.
- Cloudflare Web Analytics for neighborhood counts: it sees URLs, so it would count buildings.

## Consequences

The privacy page says how the site is paid for and links each ad's disclosure (`/privacy#ads`).
Impressions are counted when the line is served, not when it scrolls into view. The insurance
partner and the network account are the owner's to set up; until then nothing shows.
