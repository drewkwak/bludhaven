---
name: architecture-boundaries
description: Workspace DAG, feature seams, G21 arch.ts guardrails, G15 lazy-chunk bundle discipline, and viewcode/askcode cache-hash contracts in bludhaven.
---

# Architecture Boundaries (bludhaven)

Use this skill when adding imports across packages, splitting chunks/routes, or editing place-view or Ask code.

## 1. Workspace DAG (G21 `scripts/gates/arch.ts`)
```
packages/schema   (leaf — zero workspace deps)
packages/catalog  -> schema
packages/ui       -> schema
packages/charts   -> schema, ui
packages/map      -> schema, ui
packages/pipeline -> schema, catalog
apps/*            -> packages/*
```
Enforced rules (run `bun scripts/gates/arch.ts`):
- **`packages/*` never imports `apps/*`** (neither `@bludhaven/<app>` nor relative paths). Only 3 documented legacy edges in `packages/pipeline` are allowlisted; zero new edges are permitted.
- **No new relative cross-package imports:** files in `apps/*` or `packages/*` must never traverse out of their own workspace package via `../..`. Export from the target package's `package.json` and import via `@bludhaven/<pkg>`.
- **ADR uniqueness:** every new ADR in `docs/adr/NNNN-slug.md` must use a unique 4-digit number (only the 7 historical 2-file collisions are allowlisted).
- **Repo root hygiene:** never leave `*.png`, `*.jpg`, or `*.webp` screenshots at the repo root.

## 2. G15 Bundle & Lazy-Chunk Discipline
- Route budgets live in `scripts/gates/budgets.json` (KB gzip per route's first view, plus `lazyChunk` cap of 310 KB).
- Keep heavy visualizers (MapLibre, 3D hologram/sunlight, large charts) behind dynamic `import()` so initial route chunks stay small and `staticImports()` (`scripts/gates/imports.ts`) does not pull them into the entry graph.
- When adding a new bare client dependency, add it to `OPTIMIZE` in `apps/web/vite.config.ts` (verified by `apps/web/test/ui-misc.test.ts`). Never leave unused packages in `OPTIMIZE`.
- Never import compiled `src/paraglide/*` from `vite.config.ts` or any module `vite.config.ts` imports at startup (verified by `dev-config-deps` test).

## 3. Cache-Busting Hash Contracts (`viewcode` & `askcode`)
Both hashes are baked into the build via Vite `define` in `apps/web/vite.config.ts`:
- **`__PLACE_VIEW_CODE__`** (`apps/web/src/features/dossier/viewcode.ts`): SHA-256 of `VIEW_SOURCES`. Precomputed place pages built by `bun pipeline placeviews` are served only when the pipeline hash matches the deployed web hash.
- **`__ASK_CODE__`** (`apps/web/src/ask/askcode.ts`): SHA-256 of `ASK_SOURCES`. Cached Ask answers in Durable Objects are keyed by this hash so logic changes retire stale answers automatically.

**Rule:** whenever you add or rename a file that changes precomputed place-view output or Ask answer generation, update `VIEW_SOURCES` or `ASK_SOURCES` in the same PR. Keep both files plain Node (no Vite/app imports) because `vite.config.ts` and `packages/pipeline` load them directly.
