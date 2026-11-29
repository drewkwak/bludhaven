# Handoff: the app thread, 2026-11-28 (evening, New York time)

## Current state

Everything below is committed on local `main` (7a2c2f2 at handoff). origin/main was last pushed by
hand at 09ada63; the commits after it still need pushing (`git push origin main`).

- **Data in the app:** rent (ACS tract/NTA/ZIP, 2000–2024), about 30 tier-1 event datasets via
  `DATASET_INDEX` + `loadDatasetDetails`, NYCHA set, address index (local SQLite; D1 fully loaded).
- **Ask** (`apps/web/src/ask/`, POST `/api/v1/ask`): the local parser answers first (no server).
  Otherwise Clef-flash (`decide.ts`, about $0.00007 a question) picks from the catalog's lists;
  when it is under 60% sure, Muse Ember (`loop.ts`, about $0.0008) uses tools and fills a form that
  `compile.ts` checks. Deep analysis (`deepLoop`, `deep: true`) returns a report of 2–5 checked
  views. Headlines are templates; numbers are filled in the browser (`lib/ask.ts`), and
  `checkHeadline` rejects any number outside a slot. `AskLedger` (Durable Object) keeps a $15/month
  cap with day, session and IP shares, plus a 24 h answer cache. The AI Gateway "bludhaven" also has a
  $15/month limit and $10 of Unified Billing credits (needed for Muse Ember).
- **Interaction model v4 (approved):** Lens bar chips (`features/search/LensBar.tsx`), Around
  right-click menu (`features/around/`, built from `bun pipeline index:around`), Casefile with
  Case/Saved/Data tabs and Present (`features/casefile/`, `lib/casefile.ts`), Brief cards
  (`features/brief/`), Compare by shift-click (`features/place/Compare.tsx`), Overview/Breakdown tabs
  (`features/place/Breakdown.tsx`), timeline brush (`features/timeline/Lanes.tsx`), Ask steps and
  deep reports (`features/ask/`).

## Gotchas

- **Dev server:** `PORT=5181 npx vite dev` from `apps/web` (log in the session scratchpad). Port 5180
  is an old spike server; don't kill servers you didn't start. Changes to `wrangler.jsonc` or
  `packages/map` need a restart or a full reload.
- **Pipeline:** `~/code/bludhaven/.env` holds R2 credentials, and Bun loads it, so a plain
  `bun pipeline …` publishes to R2. Run local builds as
  `bun --env-file=/dev/null packages/pipeline/src/cli.ts <cmd>`. Never print or edit `.env`.
- **Local secrets:** `apps/web/.dev.vars` (gitignored) sets `PUB_ORIGIN=http://localhost:5181`,
  `AI_GATEWAY=bludhaven` and `ASK_DEBUG=1`. `apps/api/wrangler.local.jsonc` holds the D1 id. Never
  put account ids, bucket names, database ids or domains in committed code.
- **Workers AI in dev:** `wrangler.jsonc` binds AI with `remote: true`, so dev questions cost real
  (tiny) money. Bump `LOGIC` in `ask/handler.ts` when decision or compile logic changes, or cached
  answers from the old logic come back.
- **json-render:** decided against shipping its client Renderer for now (about 100 KB gzipped with
  Zod). The answer is a fixed set of our own views (chips, report sections) driven by typed specs.
  The spec shapes are compatible if a catalog-only json-render registry is wanted later.
- **Vite:** every new client import must be in `OPTIMIZE` in `apps/web/vite.config.ts` (a test
  checks), or a mid-session re-optimize crashes React with a duplicate copy.
- **StyleX:** import tokens straight from `*.stylex.ts` files; raw colors and durations fail the
  token gate (add a token in `packages/ui/src/tokens/` instead).
- **Changelog:** every batch adds a `CHANGELOG.md` entry dated with `TZ=America/New_York date`, then
  run the `releases` pipeline command (with `--env-file=/dev/null`). Run `bun run gates` before
  every commit.
- **Ownership:** a cloud thread is building `/b/{BBL}` building and place pages; others take the
  170-question eval and the Cloudflare deploy. The data thread owns ingestion on `data/tier1`.

## In flight

Nothing is half-done. Untested edges worth a look:
- Escape during Present also clears the focused place.
- Casefile step labels can lag when place names load late.
- The Around menu counts the latest full year while the tract dossier shows rent's year.

## Next

1. Push `main`, and push after every feature from now on (Andrew approved).
2. Make main the default branch, disable the `spike-c` workflow, turn on secret scanning, delete
   `spike/b-tiles` and `spike/c-pipeline` (approved). Leave the `claude/project-thread-*` branches.
3. Compare for neighborhoods by name ("Astoria vs Long Island City" currently focuses only one).
4. Around for NTAs and ZIPs (the index is tract-only), and nearest-NYCHA distance in the menu.
5. Weekly digest for followed Brief cards; MCP App later (design doc, build step 6).
