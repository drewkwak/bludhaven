# 0002. StyleX with runtime injection off, tokens as the only source of values

Status: Proposed
Date: 2026-11-28

## Context

The UI plan needs every color, size and duration from a named token, in dev and prod alike.

## Decision

StyleX 0.19 through @stylexjs/unplugin with runtimeInjection false; tokens in packages/ui/src/tokens, palettes in palettes.json; a gate fails raw colors and durations elsewhere.

## Alternatives

CSS modules; Tailwind.

## Consequences

Theme files and palettes are contracts (C6).
