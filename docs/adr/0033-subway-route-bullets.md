# 0033 Subway route bullets

Status: accepted (2026-11-30)

## Context

The Subway panel named lines as plain letters in one accent color, and its live minutes had no
reference point. Andrew asked for each line to look like the station signs: a blue circle with the
C inside.

## Decision

- A new token file, `packages/ui/src/tokens/lines.stylex.ts`, holds one color per line group, the
  letter colors (dark on yellow and L gray, white elsewhere) and two bullet sizes.
- The app draws each bullet itself in CSS: a circle with the letter or number, and a diamond (a
  rotated square) for express runs (6X, 7X, FX). No MTA artwork is copied.
- Every place a line appears on a building page uses the bullet: live arrivals, the station row,
  delays, late night and the home report's subway headlines.
- Live arrivals name the station, give each train's minutes and clock time, and say how long ago the
  feed was read.

## Addendum: the subway map (2026-11-30)

`LINE_HEX` in the same token file gives the line colors as plain values for the map's Subway layer,
since MapLibre can't read CSS variables. A unit test keeps it equal to `lines`.
