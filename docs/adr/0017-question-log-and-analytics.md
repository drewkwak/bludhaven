# 0017. Every question is logged, redacted, in first-party Analytics Engine

Status: Proposed
Date: 2026-11-29

## Context

Ask and the command line are where people tell us what they want from the city's data. Most
questions probably repeat (the template research expects a small set to cover most of them), but
we can't know which, or which ones fail, without keeping them. The site is open source and
privacy-respecting: no third-party trackers, nothing added to the first view, no accounts. A
question can hold an address, a phone number or a person's name, so keeping questions has to be
designed, not bolted on.

## Decision

1. **Two Workers Analytics Engine datasets, written by the app Worker** (the same store real-user
   vitals already use, so no new service, bill or vendor). The column layout is contract C12,
   `packages/schema/src/analytics.ts`:
   - the **question log** (binding `QUESTIONS`): one row per question, whether Ask answered it or
     the browser did (the local parser, a compare, a stacked question, an address). Outcome,
     route, refusal or failure reason, matched template, grammar call, place, models, latency,
     cost and pool units, how it was started, and a random `qid` the answer carries back;
   - **product events** (binding `EVENTS`): page views by route shape and device, follow-up and
     drill-down clicks on an answer (joined to the question by `qid`), building pages opened,
     "How we got this" opened, deep analyses started.
   Core Web Vitals stay in `VITALS` (features/perf), read by the same report.
2. **Redaction happens on the server before anything is written** (`features/analytics/redact.ts`,
   one implementation for both paths): email addresses, phone numbers, URLs, apartment and unit
   numbers, and long digit runs become `[email]`, `[phone]`, `[url]`, `[unit]`, `[number]`; a
   person's name after a cue ("my landlord", "named", "Mr.") or a common first name followed by a
   capitalized word becomes `[name]`; a house number and street becomes `[address]`. Places are
   kept only as the answer's place at tract grain or coarser (tract, NTA, ZIP, borough), never a
   lot or a point; an address search keeps only its tract. Ask already refuses questions about a
   specific person.
3. **No cookies and no IDs for analytics.** Page views carry no identifier. The one id is a hash
   of Ask's existing session cookie (`bh_s`, HttpOnly, a day long) with the UTC date and an
   optional secret salt (`ANALYTICS_SALT`), so it groups one visitor's questions within a day and
   cannot follow anyone across days. No IP address, user agent or referrer is stored.
4. **Retention.** Analytics Engine keeps rows for three months and then drops them; we don't
   export raw rows anywhere. The report keeps aggregates and redacted question text only, and
   each run overwrites the last one.
5. **The report is private.** A daily GitHub Actions job (`questions.yml`) reads the datasets
   through the SQL API, clusters unanswered and refused questions with Workers AI embeddings
   (`@cf/baai/bge-small-en-v1.5`, a fraction of a cent a run; word overlap when embeddings are
   unavailable; no large model), and writes `ops/questions/latest.json` and `latest.md` to the
   bucket, outside `pub/`, so the app never serves them publicly. Because the repository is
   public, the job's logs and summary carry counts only, never question text. `/ops/questions`
   renders the latest report only for a request with a valid Cloudflare Access token
   (`ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`); without both it is a 404. `bun scripts/analytics/report.ts`
   prints the same report locally.
6. **Nothing on the first view.** The events module loads after the page is idle, in the same
   way as web-vitals, and sends one `sendBeacon` when the page is hidden.
7. **A short privacy note at `/privacy`**, linked from the command line, says what is kept, for how
   long, and what is not.

## Consequences

- Analytics Engine's free allowance on Workers Paid (10 million points a month) covers far more
  traffic than we have; a question is one point and a page view one.
- A new column is appended to C12, never inserted, because Analytics Engine columns are positional.
- The template thread fills `template` when its set lands; until then the report measures
  coverage by grammar call and outcome.
- Forks without the bindings drop rows silently, like vitals.
