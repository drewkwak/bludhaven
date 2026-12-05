# 0024. Businesses by name

Status: accepted (2026-11-29)

## Context

People search for a place they know by its name, not its address: "greenberg's bagel". The city's
records name businesses in several datasets, each keyed by the agency's own id. DOHMH inspects
restaurants (CAMIS), and DCWP licenses, inspects and takes complaints about other businesses (one
Business Unique ID across its three tables). Until now ⌘K found addresses, places and questions only.

## Decision

- A new set, `businesses` (`packages/schema/src/businesses.ts`), built by `bun pipeline sets:businesses`
  from DOHMH inspection results (43nn-pn8j) and DCWP's issued licenses (w7w3-xahh), inspections
  (jzhd-m6uv) and consumer complaints (nre2-6m2s).
- **Search reads one small file.** Names are split into words (apostrophes dropped, so "Greenberg's"
  equals "GREENBERGS"); a business is listed in one names file per first two letters of its words.
  The browser reads the file for the query's longest word (cached, immutable) and matches every word
  as a prefix, so partial names work. No server code, no database, nothing in the first view's bundle.
- **A page per business**, `/biz/{id}`, server-rendered from one of 512 detail files (FNV-1a of the id):
  health grade and every inspection in DOHMH's window with its violations, or DCWP licenses,
  inspections and complaints, and a link to the building page by BBL.
- **The same business in two agencies** (a restaurant that also holds a DCWP license) is linked when
  both records sit on the same lot and their names share most of their words.
- **Businesses on a building page** (Dec 2026). A `lots` folder, one file per tax block, lists each
  lot's businesses: every restaurant DOHMH lists (new ones not yet inspected too), with its inspections
  cut to the critical codes, so the page shows the posted grade and the count of serious findings
  with the same rules as `/biz`; and DCWP businesses while a license is active, unless the same
  business is the restaurant already listed. Matched by the records' BBL; a condo unit's lot folds
  into its building's billing lot, and a record with only a BIN is placed through the BIN lookup.
- **No people.** DCWP's individual licenses are never read. A DCWP business is kept only when it
  trades under a DBA name or its legal name carries a company word, because a sole proprietor's
  legal name is a person's name. Phone numbers are not kept.

## Consequences

Additive: a new dataset and route, no change to existing shapes. The daily refresh rebuilds the set.
