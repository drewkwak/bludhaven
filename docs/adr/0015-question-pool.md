# 0015. Ask draws from one shared question pool that visitors top up

Status: Proposed
Date: 2026-11-29

## Context

Ask's model calls cost real money (about $0.0003 for a typical answer: Clef-flash, then Muse Ember
when needed, through AI Gateway). Until now a monthly dollar cap in the AskLedger Durable Object,
mirrored by the AI Gateway spend limit, kept the bill fixed, and each answer showed what it cost.
Showing a fraction of a cent on every answer reads as noise, and a silent monthly cap gives
visitors no way to keep Ask running when it is popular.

## Decision

1. **No per-answer cost on screen.** "How we got this" keeps the models, the steps and the time.
   `how.cost` stays in the C5 answer (the ledger and evals use it); the UI no longer shows it.
2. **One global pool of questions**, kept in the existing AskLedger Durable Object (one instance,
   so every count is exact and atomic). It starts at 10,000 (`ASK_POOL_START` overrides). Left is
   always credits minus draws, computed from two tables, never a second counter to keep in step:
   - `credits`: the starting grant, then one row per paid Stripe Checkout Session (the session id
     is the key, so a retried webhook never credits twice).
   - `spend.units`: a question holds one unit while the models run and settles to
     `max(1, ceil(cost / $0.0005))`. An answer with no model cost draws nothing.
   Cached answers, follow-ups opened in the browser, the map, building pages and typed searches
   never touch the pool and keep working when it is empty.
3. **What a contribution buys is shown before paying.** A pool question is budgeted at $0.0005
   (above the typical $0.0003, so multi-turn answers don't overdraw). Of each contribution, Stripe's
   card fee (2.9% + $0.30) comes off first, then 25% is kept to run the site, and the rest buys
   questions: $5 is $0.45 fee, $1.14 site, $3.41, or 6,820 questions. The "all out" note shows that
   split.
4. **Honest wording.** Because part of every payment is kept, this is a contribution that supports
   the site, not a charitable donation. The UI says "Chip in" and states plainly that it isn't
   tax-deductible.
5. **Payments are a Stripe Payment Link plus a signed webhook.** No Stripe API key is on the Worker:
   the link is made in Stripe's dashboard ("customer chooses what to pay", USD) and its URL is a
   public var (`ASK_SUPPORT_URL`). `POST /api/v1/ask/pool/stripe` checks the `Stripe-Signature`
   HMAC with `STRIPE_WEBHOOK_SECRET` (WebCrypto, five-minute tolerance, constant-time compare) and
   credits `checkout.session.completed` or `checkout.session.async_payment_succeeded` when the
   session is paid in USD. Refunds are handled by hand for now.
6. **Abuse limits.** The existing caps stay: a session at most 20 model questions a day, an IP (an
   IPv6 /64) at most 40, and no day may spend more than its even share of the month's cap. After
   three model questions in a day from one IP or session, the server answers 403 with problem type
   `urn:bludhaven:ask:challenge` and the Turnstile site key; the browser loads Turnstile then (never
   on the first view), and a passing token clears the session for a day. Without
   `TURNSTILE_SECRET` the check is off (local work and forks).
7. **The AI Gateway spend limit stays the backstop.** The ledger's month cap (`ASK_MONTH_CAP`,
   default $15) mirrors it. The pool decides who may ask; the month cap keeps one month from
   spending the whole pool at once. When contributions grow, raise the gateway limit and
   `ASK_MONTH_CAP` together. The Worker holds no Cloudflare API token, so it does not change the
   gateway limit itself.

## Consequences

- `/api/v1/ask/status` (already public, already in the deploy smoke test) adds `pool`, `start`,
  `contributed`, `support`, `terms` and an `example` split. The browser reads it after an answer.
- The browser shows one hairline meter under an answer ("Shared pool · 8,412 questions left ·
  Chip in"), and the "all out" note in its place when the pool is empty.
- Staging and production are separate Workers with separate ledgers, so each has its own pool.
- Secrets come from GitHub secrets and go up with the Worker version (`wrangler deploy
  --secrets-file`); nothing is committed.
