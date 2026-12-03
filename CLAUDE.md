# bludhaven

## What this is
An operations workspace for New York City's public data. A command line understands plain
questions, the map is the stage, and a dossier pulls every dataset about a place into one view.
Rent ships first. The plans (build waves, architecture, UI plan, Ask plan) are the source of truth.

## Commands
- `bun install` — once
- `bun pipeline all` — build the local data (needs `../rent-map`, tippecanoe and duckdb on PATH)
- `bun run dev` — the app on http://localhost:5180 (serves `.data/bucket/pub` at `/pub`)
- `bun test` · `bun run lint` · `bun run typecheck` · `bun fmt` · `bun run gates`

## Contracts
C1 layout (this file) · C2 `packages/schema/src/obs.ts` · C3 `packages/schema/src/cube.ts` ·
C4 `packages/schema/src/manifest.ts` · C5 `packages/schema/src/api.ts` · C6 `packages/ui/src/tokens/`
and `packages/ui/palettes.json` · C7 `packages/schema/src/search.ts` · C8 `docs/adr/` · C9 `.env.example` · C10 `packages/schema/src/finding.ts`.

## Ownership
Each folder has one owning task per wave (docs/briefs). Do not edit outside your brief's Owns.

## Definition of done
Gates green, tests for new code, searches for every new dataset (its lines in
`apps/web/evals/search/cases.ts` and `coverage.ts`, enforced by G19), no files outside scope, no new dependencies unless allowed,
a PR description with Scope globs, the brief's checks ticked, and a How to check line.

## Changing a contract
A PR labeled `contract` that touches only packages/schema, the tokens or docs/adr. A breaking change
bumps schema_version.

## Don'ts
No new dependencies without asking. No edits to generated files (`*.gen.ts`, `tokens/data.stylex.ts`).
No network in tests. No secrets, account IDs, bucket names, database IDs or domains in code.
No raw colors, pixel sizes or durations outside `packages/ui/src/tokens/`.
