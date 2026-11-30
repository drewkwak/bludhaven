# 0034. A daily archive of the housing records Open Data overwrites

Status: Accepted
Date: 2026-11-30

## Context

NYC Open Data keeps only the latest version of a row. When HPD closes a violation, the row's
status changes and the open version is gone. The same happens when DOB dismisses a complaint, when
311 marks a request "resolved", or when a building's registration names a new corporate owner.
That history is what a renter would want: a violation closed with no repair on record, the same
complaint reopened each winter, or the owner LLC changed twice in a year. Nobody publishes it.

Nothing about the portal's stamps is uniform. We checked on 2026-11-30:

| Dataset | Rows | How `:updated_at` behaves |
|---|---|---|
| HPD violations (wvxf-dwi5) | 11.5M | Per row, about 20k-130k a day; some batches restamp older rows |
| HPD complaints and problems (ygpa-z7cr) | 16.5M | Per row, 4k-40k a day |
| DOB violations (3h2n-5cm9) | 2.5M | Per row, tens to a few hundred a day |
| ECB violations (6bgk-3dad) | 1.8M | Per row, up to a few thousand a day |
| 311, HPD and DOB only (erm2-nwe9) | 5.3M | Per row, 3k-7k a day, with occasional bulk restamps (478k on Nov 30) |
| ACRIS master, legals (bnx9-e6tj, 8h5j-fqxa) | 17M, 23M | Monthly loads of 25k-38k rows |
| HPD registrations, contacts (tesw-yqqr, feu5-w2e2) | 187k, 745k | Every row restamped on each monthly load |

## Decision

`bun pipeline archive` runs every day as its own job in the refresh workflow, in parallel with the
others. It writes only to the bucket the refresh uses, which is staging. Production gets nothing
until production is approved for it on its own.

**What changed.** Each source uses one of two modes:

- **Cursor sources** (everything except registrations) pull rows whose `:updated_at` is past the
  newest one seen last time. Pages are walked by `:id`.
- **Snapshot sources** (registrations and their corporate owners) pull the whole table, and only
  when the dataset's `rowsUpdatedAt` has moved.

Each record's content is hashed: the md5 of its archived columns, keyed by the record's own id. A
row is kept only when its hash differs from the last version kept. A restamp therefore costs a pull
but no storage. A snapshot also records each record that disappeared, as its key with `_removed`.

**Where.** The day's changes for a source go to `archive/<source>/<year>/<date>.parquet` (zstd),
one file per source per day, and none on a day with no changes. Each row keeps the portal's
`_updated_at`, the day it was seen (`_seen`) and the record key (`_key`). What the job knows between
runs lives in `state/archive/<source>/`: `meta.json` (cursor or rowsUpdatedAt, and the list of files)
and `hashes.parquet` (key and hash of the last version of every record seen). Neither `archive/`
nor `state/` is under `pub/`, so the app never serves them.

**The first run** takes only what can still change: open HPD violations (about 2.9M), open
complaints, active DOB and ECB violations (572k and 283k, about 4 minutes each), open 311 requests,
and ACRIS's last two monthly loads (all 17M documents would take about 6 hours). Registrations are
pulled whole (187k and 114k corporate owners, under a minute). Snapshot sources run first, so a
slow first pull can't hold them up. From then on the archive is a change log. A record closed after the first run
has both its open and closed versions.

**People's names.** Columns are every column the portal lists, minus any whose name can carry a
person: owner, respondent, filer, applicant, grantor or grantee, officer, architect, engineer,
agent, contact, first, last or middle name, phone and email (the `PERSON` rule in
`archive/archive.ts`, tested). This is the rule ADR 0013 uses for owners. The one name kept is a
registration's corporate owner, and only when it reads as an organization (`asOrg`). A person
registered as owner is kept as null.

Two judgment calls stay as they are: DOB's free-text disposition comments are kept although they
could mention a person, and a corporate owner's business address is kept, as ADR 0013 keys on it.

**Not archived.** Rent-stabilized counts come once a year from tax bills, and every year is
already kept (`meta.rentstab` on building pages), so a daily copy adds nothing.

## Cost

Steady state is the day's changed rows: about 50k-200k rows a day across all sources, a few MB of
parquet. That's about 1-2 GB a year in R2, well under a dollar a year. Each day writes about 20
objects. The hash tables are the biggest state (HPD violations: about 3M keys after the first run,
tens of MB) and are rewritten daily. The job's pull is about 10 minutes on a normal day. The first
run is longer: about 60 pages of 50k open HPD violations.

## Consequences

- The app can later show what Open Data drops: when a violation went from open to closed and what
  the record said before, how often a building's corporate owner changed, and 311 requests closed
  without action. Nothing reads the archive yet; the first reader should be a small derived set
  under `pub/`, not the raw archive.
- A source whose columns change breaks nothing: the next day's rows carry the new columns and are
  all kept once (their hash changes). A key column that disappears stops that source with an error.
  The other sources still run.
- If the job is cut off, it repeats the pull the next day. Changes are written before the hashes,
  and the hashes before the cursor, so a stopped run loses nothing and duplicates nothing kept.
