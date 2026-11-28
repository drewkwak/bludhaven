# Data notes for the app session (branch data/tier1)

The tier 1 datasets are ingested by one shared pipeline. This file is what the app side needs to
know to show them, and the contract changes the data side would like but did not make.

## What was added

| Dataset key | What | Levels | Years | Categories (cube suffix) | Measures |
| --- | --- | --- | --- | --- | --- |
STATUS_TABLE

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

SKIPPED_LIST
