---
name: hygiene-and-gates
description: G1-G21 gate commands, oxlint vs ratchet graduation workflow, G15 budgets & MAX_RAISES, Paraglide messages formatting, and G19 search coverage in bludhaven.
---

# Hygiene & Gates (bludhaven)

Use this skill when running CI gates locally, graduating lint rules, adjusting bundle budgets, editing i18n messages, or adding datasets.

## 1. Local Gate Runner (`bun run gates`)
`scripts/gates/run.ts` executes in two parallel phases:
- **Phase 0** (concurrent with `scripts/routes.ts` route/i18n codegen):
  - `G1 format` (`scripts/gates/format.ts` — fix with `bun run fmt`)
  - `G2 tokens` (`scripts/gates/tokens.ts` — no raw colors/px/durations outside `packages/ui/src/tokens/`)
  - `G12 palettes` (`scripts/gates/palettes.ts`)
  - `G13 secrets` (`scripts/gates/secrets.ts`)
  - `G14 licences` (`scripts/gates/licences.ts`)
  - `G16 private` (`scripts/gates/private.ts`)
  - `G17 voice` (`scripts/gates/voice.ts`)
  - `G18 copy` (`scripts/gates/copy.ts`)
  - `G19 search coverage` (`scripts/gates/search-coverage.ts`)
  - `G21 architecture` (`scripts/gates/arch.ts`)
- **Phase 1** (three parallel heavy lanes):
  - `G4 tests` (`bun test`)
  - `G2 lint` (`oxlint --type-aware --deny-warnings apps packages scripts`) → `G20 lint ratchet` (`bun scripts/gates/ratchet.ts`)
  - `G3 types` (`bun scripts/typecheck.ts --skip-routes` — parallel native `tsgo`)

## 2. Linting & Ratchet Graduation Workflow
- **Zero-tolerance rules** live in `.oxlintrc.json` (plugins: `typescript`, `import`, `unicorn`). Every rule here must pass with **0 errors and 0 warnings** across `apps`, `packages`, and `scripts`.
- **Ratcheted rules** live in `scripts/gates/ratchet.oxlintrc.json` with per-file caps in `scripts/gates/ratchet-baseline.json` (compact 1-file-per-line JSON).
- **Commands:**
  - `bun scripts/gates/ratchet.ts` — verify no file/rule exceeds its baseline
  - `bun scripts/gates/ratchet.ts --list` — list every finding sorted by rule
  - `bun scripts/gates/ratchet.ts --write` — lock in reductions (refuses if any rule's repo-wide total increased)
- **Graduating a rule:** once a rule reaches 0 findings across the repo, remove it from `ratchet.oxlintrc.json`, add it as `"error"` in `.oxlintrc.json`, run `bun scripts/gates/ratchet.ts --write`, and verify `oxlint --type-aware --deny-warnings apps packages scripts` passes cleanly.

## 3. Bundle Budgets (`G15`) & `MAX_RAISES = 5`
- Do **not** edit `scripts/gates/budgets.json` directly in feature PRs (avoids merge conflicts).
- Instead, add a small JSON file in `scripts/gates/budget-raises/<slug>.json` with a required `"reason"` and per-route or `lazyChunk` deltas.
- `MAX_RAISES = 5` (enforced by both `scripts/gates/raises.ts` and G21 `scripts/gates/arch.ts`). Once 5 raise files accumulate, fold them into `scripts/gates/budgets.json` and delete the raise files.

## 4. Paraglide Messages (`apps/web/messages/{en,es}.json`)
- Keep `en.json` and `es.json` in **1-line-per-key** JSON format with matching keys so diffs stay minimal and readable.
- Dev/E2E compiles with `outputStructure: "locale-modules"`; production builds compile with `outputStructure: "message-modules"` for per-page tree-shaking.

## 5. Dataset Search Coverage (`G19`)
- Every new dataset added to the catalog must have matching test queries in `apps/web/evals/search/cases.ts` and coverage entries in `apps/web/evals/search/coverage.ts`.
- Verify with `bun scripts/gates/search-coverage.ts`.
