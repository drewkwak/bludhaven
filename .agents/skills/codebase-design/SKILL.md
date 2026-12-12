---
name: codebase-design
description: Deep-module design principles for bludhaven — small interfaces, declarative spec tables over copy-pasted panels, and avoiding god-files and shallow wrappers.
---

# Codebase Design (bludhaven)

Use this skill when designing new modules, refactoring large files, or adding views/panels/datasets in `apps/web` or `packages/*`.

## Core principles

1. **Deep modules, small interfaces**
   - A good module hides substantial logic behind a narrow, typed API (1–3 cohesive entry points, plain data in/out).
   - Avoid shallow pass-through wrappers that only forward props or rename one function without hiding complexity or establishing a boundary.
   - Keep pure computation separate from React/DOM/IO shells so logic is trivially testable under `bun test` with zero network or browser mocks.

2. **Declarative spec tables over copy-pasted panels**
   - When multiple topics, cards, metrics, or rankings share layout and behavior, model the differences as a typed spec table (e.g., `apps/web/src/features/place/specs/`) and render through one shared component.
   - Prefer data-driven lookup maps over long `if/else` or `switch` chains — this keeps cyclomatic complexity (`eslint/complexity` ≤ 15) and nesting depth (`eslint/max-depth` ≤ 4) low.
   - Use exhaustive `switch` over discriminated unions (`typescript/switch-exhaustiveness-check` is an error) when variants have genuinely distinct shapes.

3. **Prevent god-files and god-functions**
   - Target ≤ 400 non-blank, non-comment lines per file (`eslint/max-lines`) and ≤ 80 lines per function (`eslint/max-lines-per-function`).
   - Keep parameter lists ≤ 4 (`eslint/max-params`); group related options into a named `Props` or `Options` object.
   - Avoid nested ternaries (`eslint/no-nested-ternary`) and non-null assertions (`!`) — extract a small named helper or narrow with an early return instead.

4. **Cohesive feature folders**
   - Group feature code by domain (`apps/web/src/features/<domain>/`) with a clear split between:
     - pure transforms / formatting / types (`*.ts`)
     - server loaders (`*.server.ts`)
     - thin React view components (`*.tsx`)
   - Co-locate styles with StyleX tokens from `@bludhaven/ui` (`packages/ui/src/tokens/`); never hardcode raw colors, pixel sizes, or durations.

## Refactoring checklist
- Before splitting a large file, identify the natural seams (data fetching, pure derivation, spec tables, interactive view).
- After splitting, check `bun scripts/gates/ratchet.ts` — moving findings to a new file triggers the per-file ratchet unless you also clean up the moved findings or lower the baseline with `--write`.
- Keep tests aligned with behavior, not internal helper names.
