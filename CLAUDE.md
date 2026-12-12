# bludhaven

## What this is
An operations workspace for New York City's public data. A command bar answers plain questions, the map is the stage, and a place or building dossier pulls every dataset about a location into one view.

## Workspace layout & DAG
```
apps/
  web        TanStack Start + React 19 + StyleX + Paraglide (Cloudflare Worker)
  api        Hono API Worker (D1 address index + search)
  tiles      PMTiles range-request Worker (R2)
  og         OpenGraph card Worker
  cron       Scheduled Worker

packages/
  schema     Data contracts: obs, cube, manifest, api, search, finding, lotsun (leaf)
  catalog    Dataset metadata, English/Spanish names, tier-2 details (depends on schema)
  ui         StyleX design tokens, palettes, shared primitives (depends on schema)
  charts     Pure SVG/D3 chart components (depends on schema, ui)
  map        MapLibre/PMTiles map engine & layers (depends on schema, ui)
  pipeline   DuckDB + tippecanoe offline data pipeline (depends on schema, catalog)
```
**DAG rule (enforced by G21 `scripts/gates/arch.ts`):** `packages/*` must never import `apps/*`, and no new relative imports may cross a workspace package boundary. Import across packages via `@bludhaven/*` workspace exports.

## Commands
- `bun install` — install dependencies once
- `bun run dev` — start web app on `http://localhost:5180` (serves `.data/bucket/pub` at `/pub`)
- `bun run gates` — run all local gates (`scripts/gates/run.ts`): Phase 0 (routes/i18n + fast static gates G1, G2 tokens, G12–G14, G16–G19, G21 in parallel) → Phase 1 (G4 tests | G2 lint → G20 ratchet | G3 parallel `tsgo` typecheck)
- `bun run typecheck` — parallel native `tsgo` across every workspace `tsconfig.json` (`scripts/typecheck.ts`; pass `--skip-routes` when routes/i18n are already fresh)
- `bun run lint` — `oxlint --type-aware --deny-warnings apps packages scripts` + StyleX token check
- `bun test` — Bun test suite (zero network calls)
- `bun run fmt` — format check/write (`scripts/gates/format.ts --write`)
- `bun run pipeline all` — build local data (requires `tippecanoe` and `duckdb` on `PATH`)

## Contracts
- `packages/schema/src/obs.ts` (C2) · `cube.ts` (C3) · `manifest.ts` (C4) · `api.ts` (C5) · `search.ts` (C7) · `finding.ts` (C10)
- `packages/ui/src/tokens/` & `packages/ui/palettes.json` (C6)
- `docs/adr/` (C8 — unique 4-digit ADR numbers, enforced by G21)
- `.env.example` (C9)

Changing a contract touches only `packages/schema`, `packages/ui/src/tokens`, or `docs/adr`; breaking schema changes bump `schema_version`.

## Design & code rules
- **Deep modules over shallow wrappers:** keep module interfaces small and hide complexity inside. Prefer declarative spec tables over copy-pasted panels or parallel switch chains.
- **No god-files or god-functions:** keep files ≤400 LOC and functions ≤80 LOC; respect the lint ratchet (`scripts/gates/ratchet.ts`).
- **i18n (Paraglide):** `apps/web/vite.config.ts` uses `locale-modules` in dev/E2E (fast, low workerd memory) and `message-modules` in production builds (per-page tree-shaking). Keep `apps/web/messages/{en,es}.json` in 1-line-per-key format and never import compiled `src/paraglide/*` from `vite.config.ts` or its transitive dev-config deps.
- **Cache-busting hashes:** edits to files listed in `apps/web/src/features/dossier/viewcode.ts` (`VIEW_SOURCES`) or `apps/web/src/ask/askcode.ts` (`ASK_SOURCES`) automatically rotate `__PLACE_VIEW_CODE__` / `__ASK_CODE__`. Add any new file that affects precomputed place views or Ask answers to the corresponding list.
- **Zero-regression CI discipline:** every PR must pass `bun run gates` locally, add unit tests for new logic, and register every new dataset in `apps/web/evals/search/cases.ts` and `coverage.ts` (enforced by G19).

## Don'ts
- No new dependencies without asking; keep `OPTIMIZE` in `apps/web/vite.config.ts` in sync with client bare imports.
- No edits to generated files (`*.gen.ts`, `*.gen.json`, `tokens/data.stylex.ts`, `src/paraglide/*`).
- No network in tests; no secrets, account IDs, bucket names, database IDs, or private domains in code (G13, G16).
- No raw colors, pixel sizes, or durations outside `packages/ui/src/tokens/` (G2 tokens).
- No stray screenshots (`*.png`, `*.jpg`, `*.webp`) at the repo root (G21).

## Project skills
See `.agents/skills/` for focused playbooks:
- `.agents/skills/codebase-design/SKILL.md` — deep modules, declarative specs, avoiding god-files
- `.agents/skills/architecture-boundaries/SKILL.md` — package DAG, feature seams, G21, G15 lazy chunks, hash contracts
- `.agents/skills/hygiene-and-gates/SKILL.md` — G1–G21 workflow, lint ratchet graduation, budgets, i18n messages, search coverage
