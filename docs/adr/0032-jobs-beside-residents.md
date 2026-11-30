# 0032. Jobs beside residents

Status: Accepted
Date: 2026-11-30

## Context

Rates of crime and complaints are given per 1,000 residents (ADR 0015). Where far more people work in a place than live there, that rate describes the crowd, not the risk to someone who lives there. A Midtown tract with a few thousand residents showed "159 felony complaints per 1,000 residents" (QA-201), and Midtown's neighborhood safety verdict is driven by the commuters and visitors in its offices, shops and stations. The 500-resident floor (`MIN_DENOMINATOR`) and the 10,000-resident ZIP floor (QA-91) catch empty places, but not a full residential tract inside a business district.

The ACS publishes workers by workplace only down to counties. The Census Bureau's LEHD Origin-Destination Employment Statistics (LODES) count jobs by census block, every year, keyless.

## Decision

1. The acs set gains an optional `jobs` block (`AcsJobs`): all jobs (WAC, segment S000, JT00, column C000) summed per 2020 tract (the block GEOID's first 11 digits), per NTA (through the tracts' NTAs, as the ACS rows are) and per ZCTA (through LODES' own block crosswalk), plus the city's total.
2. Reading LODES is best-effort, like the earlier income vintage. If it fails, the set publishes without `jobs`, and readers treat a missing block as "unknown", never as zero jobs.
3. Readers may compare jobs with residents to tell a place where many more people work than live. The rule and the words for it live in the web app, not in the set.

## Consequences

- This is an additive, optional field, so it does not change `schema_version`.
- LODES lags about two years, which is fine for a ratio that moves slowly.
- Jobs are counted where the employer reports them. A few headquarters-reported jobs land in the wrong block, which matters little for a business-district test.
