# Contributing

Thanks for helping. The short version:

1. `bun install`, then `bun pipeline all` and `bun run dev`.
2. Read `docs/architecture.md` for how the pieces fit, and `CLAUDE.md` for the contracts, the ownership rule and the definition of done. It is written
   for AI agents and works just as well for people.
3. Every pull request must pass the gates (`bun run gates` runs the local ones). Design is reviewed on
   the preview link; correctness is the gates' job.
4. Comments, test names and docs say why in product terms ("tabs stay on one row at laptop
   widths"), not who asked or when. Who asked belongs in the PR description; the G17 voice gate
   fails on personal names in the source.

## Proposing a dataset

Open an issue with the "New dataset" template: the source, its licence, how often it updates, and the
geography it is published at.

## Code of conduct

See `CODE_OF_CONDUCT.md`.
