# Data notes for the app session (branch data/tier1)

The tier 1 datasets are ingested by one shared pipeline. This file is what the app side needs to
know to show them, and the contract changes the data side would like but did not make.

## What was added

29 datasets. "Placed" is the share of the headline count that landed on a tract (ZIP for the
ZIP-only ones). What each one is, and why a share is low, is in `DATASETS[key].notes` in
packages/catalog.

| Dataset key | Levels | Years | Categories (cube suffix) | Measures | Placed | Manifest |
| --- | --- | --- | --- | --- | --- | --- |
| `dcwp` | tract, nta, zip | 2000–2026 | 13: `home-improvement-contractor`, `tobacco-retail-dealer`, `secondhand-dealer-general`, `electronics-store`, … | licenses | 64.7% | 51 KB |
| `cannabis` | zip | 2022–2026 | 6: `adult-use-retail-dispensary-license`, `adult-use-conditional-retail-dispensary-`, `adult-use-microbusiness-license`, `adult-use-cultivator-license`, … | licenses | 72.9% | 6 KB |
| `nypd` | tract, nta, zip | 2006–2026 | `misdemeanor`, `felony`, `violation` | complaints | 100% | 20 KB |
| `311x` | tract, nta, zip | 2020–2026 | 16: `illegal-parking`, `noise-residential`, `heat-hot-water`, `noise-street-sidewalk`, … | requests | 98.1% | 31 KB |
| `collisions` | tract, nta, zip | 2012–2026 | (none) | crashes, injured, killed, pedestrians_injured, cyclists_injured | 88.8% | 18 KB |
| `restaurants` | tract, nta, zip | 2015–2026 | `critical`, `not-critical`, `not-applicable` | violations | 98.4% | 13 KB |
| `dobviol` | tract, nta, zip | 2000–2026 | 11: `elevator`, `low-pressure-boiler`, `local-law-62-91-boilers`, `fail-to-certify-class-1`, … | violations | 91.6% | 46 KB |
| `dobcomplaints` | tract, nta, zip | 2000–2026 | 13: `illegal-conversion`, `permit-none-building-pa-demo-etc`, `elevator-defective-inoperative`, `building-shaking-vibrating-struct-stabil`, … | complaints | 94.7% | 57 KB |
| `pluto` | tract, nta, zip | snapshot (as of 2026-11-23) | 12: `one-and-two-family`, `multi-family-walk-up`, `mixed-residential-and-commercial`, `vacant-land`, … | lots, units_res, bldg_area | 99.7% | 58 KB |
| `sales` | tract, nta, zip | 2016–2026 | 8: `one-family-dwellings`, `coops-elevator-apartments`, `condos-elevator-apartments`, `two-family-dwellings`, … | sales, median_price | 95.5% | 42 KB |
| `subway` | tract, nta, zip | 2020–2026 | `omny`, `metrocard` | riders | 100% | 9 KB |
| `citibike` | tract, nta, zip | 2025–2026 | `member`, `casual` | trips | 99.9% | 5 KB |
| `rodents` | tract, nta, zip | 2010–2026 | 8: `passed`, `bait-applied`, `failed-for-rat-activity`, `failed-for-other-reason`, … | inspections | 98.6% | 29 KB |
| `bedbugs` | tract, nta, zip | 2018–2026 | (none) | filings, infested_units, units | 100% | 9 KB |
| `litigations` | tract, nta, zip | 2010–2026 | 9: `tenant-action`, `heat-and-hot-water`, `tenant-action-harrassment`, `access-warrant-non-lead`, … | cases | 100% | 31 KB |
| `hpdcomplaints` | tract, nta, zip | 2014–2026 | 13: `heat-hot-water`, `unsanitary-condition`, `paint-plaster`, `plumbing`, … | problems | 100% | 33 KB |
| `shootings` | tract, nta, zip | 2006–2026 | (none) | shootings | 100% | 12 KB |
| `arrests` | tract, nta, zip | 2006–2026 | `misdemeanor`, `felony`, `violation`, `unknown`, `infraction` | arrests | 99.9% | 25 KB |
| `liquor` | zip | snapshot (as of 2026-11-28) | 11: `restaurant`, `grocery-store`, `food-and-beverage-business`, `additional-bar`, … | licenses | 99.0% | 6 KB |
| `ecb` | tract, nta, zip | 2000–2026 | `class-2`, `class-1`, `non-hazardous`, `hazardous`, `class-3`, `unknown` | violations | 93.1% | 30 KB |
| `cofo` | tract, nta, zip | 2012–2026 | `major-alteration-a1`, `new-building` | certificates | 99.5% | 13 KB |
| `storefronts` | tract, nta, zip | 2020–2026 | `occupied`, `vacant`, `unknown` | storefronts | 97.5% | 9 KB |
| `trees` | tract, nta, zip | snapshot (2015 census) | `good`, `fair`, `unknown`, `poor` | trees | 100% | 7 KB |
| `dcwpinsp` | tract, nta, zip | 2023–2026 | 11: `tobacco-retail-dealer`, `electronic-cigarette-dealer`, `grocery-retail-808`, `misc-non-food-retail-817`, … | inspections | 99.9% | 22 KB |
| `childcare` | tract, nta, zip | snapshot (as of 2026-11-27) | `preschool`, `infant-toddler`, `p-s-night-care` | programs | 99.6% | 6 KB |
| `dobfilings` | tract, nta, zip | 2016–2026 | `2-family`, `1-family`, `3-family`, `unknown`, `garage`, `office-bldg`, `other` | filings | 96.5% | 20 KB |
| `dobbispermits` | tract, nta, zip | 1990–2026 | `equipment-work`, `plumbing`, `construction-equipment`, `alteration`, `new-building`, `sign`, `foundation`, `demolition`, `other` | permits | 99.8% | 52 KB |
| `dobbisjobs` | tract, nta, zip | 2000–2026 | 9: `alteration-a2`, `minor-alteration-a3`, `major-alteration-a1`, `new-building`, … | filings | 99.7% | 41 KB |
| `energy` | tract, nta, zip | 2022–2025 | 9: `multifamily-housing`, `office`, `k-12-school`, `hotel`, … | buildings, median_site_eui | 96.2% | 32 KB |

All of them are published to the local bucket (`.data/bucket/pub`, shared with the main checkout
through `DATA_DIR=../bludhaven/.data`), so they are in the root manifest now and show up in the
catalog and Sources lists without a rebuild.

## How to rebuild

```
bun pipeline points:refs            # PLUTO lot centroids and BIN -> BBL, once a quarter
bun pipeline points:pull [keys…]    # watermark-gated; --force re-pulls every year
bun pipeline citibike:pull 2026     # Citi Bike months from that year on (not in `all`, ~0.5 GB a month)
bun pipeline points:cubes [keys…]   # placement, obs, cubes, manifests
```

`bun pipeline all` now runs points:refs, points:pull and points:cubes after sets:nycha.

## Pipeline shape (spike C's watermark pattern, at aggregate grain)

- Gate: the portal's `rowsUpdatedAt`. Unchanged since the last pull means no requests at all.
- Changed: ask which years have rows with `:updated_at` past the stored watermark and re-pull only
  those years (and the current one). Snapshot-replace sources restamp every row, so they re-pull.
- Each year is one CSV under `.data/raw/points/<id>/<year>.csv`, already grouped by Socrata by
  location x category x month, kept as it arrived with a `.sha256`. `meta.json` holds the watermark.
- Placement: distinct coordinates are joined point-in-polygon to the same tract, NTA and ZIP shapes
  the tiles are cut from (`work/tiles/*.geojsons`). Lot-keyed rows (DOB violations, rolling sales)
  go through PLUTO lot centroids; BIN-keyed rows (DOB complaints) through building footprints first.
- Person-name columns are never selected (a test checks every query). Only counts leave Socrata.

## What the app needs to know

1. **Cube names.** For dataset `d` at level `L`: `d.L.2020` is the headline measure over every
   category, with per-year slices (same as hpd and dob). Everything else is series-only:
   `d.L.2020.<category>`, `d.L.2020.<measure>` and `d.L.2020.<measure>.<category>`. The cube
   entry's `measure` field is `<measure>` or `<measure>.<category>`.
2. **Categories** are in `headline.categories` (`{ key, label, total }`, largest first, "other"
   last), with city lanes per category in `headline.cityByCategory[key]` (aligned to
   `headline.city.years`). Every measure's city lane is in `headline.measures[m]`.
3. **Breaks.** `breaks[level].amount.<unit>` is for the headline cube, as before. Breaks for every
   other cube are in `headline.cubeBreaks[cubeName]`.
4. **Monthly.** Cubes are yearly (C3 has one u16 year per slice). The month grain is in the C2
   warehouse (`warehouse/obs/dataset=<d>/`, periods `YYYY` and `YYYY-MM`) and the city's monthly
   lane is in `headline.cityMonthly` (`periods`, `values`). 311 by type is yearly only.
5. **Snapshots.** PLUTO is one release, not a history: `headline.snapshot` is true,
   `partialYear` is null, and the period label is "as of <date>".
6. **Medians.** `sales.L.2020.median_price*` cubes are dollars ÷ scale; an area with no sales that
   year is 65535 with the `noEstimate` flag (counts are 0 instead).
7. **311 by type** is a new dataset key, `311x`, so the existing `311` ZIP layer is untouched. It
   has tracts and NTAs too, which the plain `311` dataset never had.
8. **Placed share.** `headline.matchedShare` is the share of the headline measure that landed on a
   tract (ZIP for cannabis). Low values are explained in each catalog entry's `notes`.
9. Catalog entries (`DATASETS`) now carry `domain` and `notes`; `CATALOG[].live` is counted from them.

## Contract changes I did not make

- **C7 `LAYERS`**: new layer ids are needed before `LAYER_INFO` can list these (it is keyed by
  `LayerId`). Suggested: `dcwp`, `cannabis`, `nypd`, `311x`, `collisions`, `restaurants`,
  `dobviol`, `dobcomplaints`, `pluto`, `sales`, `subway`, `citibike`, all `overlay: true` except
  `sales` median price and `pluto`, which read better as colored layers. A category picker would
  choose between `d.L.2020` and `d.L.2020.<category>`.
- **C2 category**: categories ride in the measure name (`complaints.felony`). A `category` column
  in `Obs` would be cleaner; `OBS_KEY` would then include it.
- **C3 months**: a monthly cube would need a period index wider than one u16 year, or a
  `month` byte per period. Until then, monthly maps would read the warehouse through the API.
- **Boot size**: the server loads every dataset manifest into the first page. The new manifests
  are 20-60 KB each (category cubes x levels x years of paths). If that matters, boot could load
  only rent and geo, and fetch the rest on demand.

## Skipped or partial

No host was blocked: NYC Open Data, data.ny.gov and the Citi Bike trip bucket all answered.

Tier 1 entries not built as their own dataset, and why:

- Already live before this branch: HPD violations, evictions, affordable housing, DOB NOW permits,
  311 by ZIP, 2020 tracts.
- ACRIS master, legals, parties, references: `sales` uses DOF's sales files, which are the cleaned
  version of the same deeds; parties are names.
- Building footprints: used as the BIN -> BBL lookup (`points:refs`), not a map dataset.
- Parks properties: shapes, better as a named set like NYCHA (a `sets/parks.ts`). Not done yet.
- Property valuation and assessment (11.7M rows): next; it is a lot-level history like PLUTO.
- NYC population by NTA: 2010 NTAs, needs the NTA crosswalk.
- Air quality and health: UHF and community district geographies, not ours.
- Open parking and camera violations, NYPD hate crimes: precinct and county only.
- MTA daily ridership: citywide totals only; could be a lane.
- For-hire vehicles, City Record, active corporations, citywide payroll: no place in the city
  (or only a filing address), and payroll is names.
- Citi Bike starts in January 2025 (`citibike:pull 2013` would backfill, ~8 GB a year to download).
- Bedbug filings report infested units as owners file them; 2024's total looks high and was not
  checked against HPD's own summary.

## Tier 2 (generated)

`bun pipeline points:tier2 [inventory.csv]` reads the inventory's tier 2 rows and each dataset's
column list, and writes three generated files: pipeline configs
(`packages/pipeline/src/sources/points/tier2.points.gen.json`), the client catalog index
(`packages/catalog/src/tier2.index.gen.json`) and the lazily loaded details
(`packages/catalog/src/tier2.details.gen.json`). Fix a dataset by changing the generator's rules
or by moving it into the hand-written tier 1 list, not by editing the generated files.

- 396 of 423 got a config; 27 were skipped (already a dataset, polygons only, or no place at all),
  listed with reasons in `.data/work/tier2-skipped.json`.
- Every tier 2 dataset has one measure, `records` (rows counted), and at most six categories.
- Placement order: latitude/longitude columns, a point or location column, BBL, borough/block/lot,
  BIN, ZIP. State datasets are placed too; only their NYC share lands on the map, so a low
  `matchedShare` on a statewide file is expected.
- Known gaps handed to the quality pass: a few sources publish rounded coordinates (landmarks:
  whole degrees), `2019-2020-school-locations` fails to parse, LinkNYC kiosk status times out on
  the portal, `parks-zones` has no rows in range, and category labels are the raw values.
- `bun pipeline sync:r2` copies the local bucket to R2 (root manifest last); `sync:r2 state` seeds
  the refresh job's `state/` (raw pulls with watermarks, lookups, placement shapes).
