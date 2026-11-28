# 0008. Inflation is applied once, in the pipeline

Status: Proposed
Date: 2026-11-28

## Context

Mixed sources carry dollars of different years.

## Decision

Every observation records its dollar_year; cubes are published in real-all, real-rent and nominal bases with CPI-U New York, base year the latest full year.

## Alternatives

Adjusting in the browser.

## Consequences

The inflation toggle is a fetch, not a recalculation.
