# AGENTS.md

Read `CLAUDE.md` first — it is the canonical repository guide for workspace layout, commands, contracts, and CI gates.

## Quick orientation
- **Verify changes:** `bun run gates` (runs Phase 0 static gates G1–G21 in parallel with route/i18n generation, then Phase 1 tests, oxlint + ratchet, and parallel `tsgo` typecheck).
- **Focused checks:** `bun run typecheck`, `bun run lint`, `bun test`, `bun scripts/gates/arch.ts`, `bun scripts/gates/ratchet.ts`.
- **Hard rules:** never import `apps/*` from `packages/*`; never add cross-package relative imports; never edit generated files (`*.gen.*`, `src/paraglide/*`, `tokens/data.stylex.ts`); never commit secrets or root screenshots.

## Project-local skills
Load the relevant skill under `.agents/skills/` before making structural or gate changes:
- `.agents/skills/codebase-design/SKILL.md` — deep modules, small interfaces, declarative spec tables, avoiding god-files
- `.agents/skills/architecture-boundaries/SKILL.md` — workspace DAG, feature seams, G21 `arch.ts`, G15 lazy-chunk budgets, `viewcode`/`askcode` hash contracts
- `.agents/skills/hygiene-and-gates/SKILL.md` — G1–G21 gates, `.oxlintrc.json` vs `ratchet.oxlintrc.json`, `budgets.json` & `MAX_RAISES`, message files, G19 search coverage
