# 0026. Verdict tones: every number says worse, typical or better

Status: accepted (2026-11-29)

## Context

First-time visitors in usability testing (round 4) can't tell whether "34 complaints" is bad. The app
already computes comparisons (per-home rates against the borough, rails against every place), but
shows bare counts. The design review asks for an answer that opens with a plain verdict and a
high / normal / low marker on each number.

## Decision

- Three tones in the color tokens (C6): `worse`, `typical` and `better`, each with a faint `*Tint`
  for a pill background. `worse` matches `danger`; the tones mean "against a typical place", not
  "error", so they get their own names.
- Tone is chosen by meaning, not direction: more complaints is `worse`, more rent-stabilized homes
  can be `better`. The words beside the pill always say which way ("3× typical", "about normal").
- Color is never the only signal: every pill carries its words.

## Consequences

Additive tokens, no schema_version bump.
