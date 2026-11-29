# Licences of what we ship

bludhaven's own code is MIT ([LICENSE](../LICENSE)). This page covers everything else that ends up
in a deployment: npm packages, fonts and the basemap. Data terms are in
[data-sources.md](data-sources.md).

Last reviewed: 2026-11-28.

## npm packages

The G14 gate (`bun scripts/gates/licences.ts`, part of `bun run gates` and CI) walks `bun.lock`
from every workspace's runtime dependencies and fails if a shipped package's licence is not on the
allowlist (MIT, ISC, BSD, Apache-2.0, MPL-2.0, 0BSD, Unlicense, CC0, BlueOak, OFL, CC-BY-4.0,
Python-2.0). Dev-only tools (Wrangler, Vite, TypeScript and what they pull in) never reach the
built app, so they are listed but don't fail it.

At the last review, 264 packages were installed and the runtime graph resolved to these licences,
with none outside the allowlist:

| Licence | Packages | Notes |
| --- | --- | --- |
| MIT | 110 | React, TanStack, MapLibre GL, Hono, Effect, StyleX and most of the rest |
| ISC | 25 | d3-scale, d3-shape and their d3 dependencies, MapLibre's small helpers |
| Apache-2.0 | 7 | web-vitals, `@internationalized/*`, `@swc/helpers` |
| MPL-2.0 | 5 | satori and `@resvg/resvg-wasm` (share images, `apps/og`); lightningcss (build only) |
| BSD-3-Clause / BSD-2-Clause | 7 | pmtiles, `@mapbox/vector-tile`, pbf, tiny-sdf |
| Others | 5 | tslib (0BSD), isbot (Unlicense), `@maplibre/mlt` (MIT or Apache-2.0), argparse (Python-2.0), caniuse-lite (CC-BY-4.0, build data) |

What these ask of us:

- **MPL-2.0** is file-level copyleft. We use satori and resvg unmodified, so nothing changes for
  bludhaven's code. A fork that modifies those packages' files must publish those files' changes.
- **Apache-2.0** asks that a NOTICE file be kept when one exists. None of ours ship one.
- **caniuse-lite (CC-BY-4.0)** is browser-support data read at build time; it is not served.
- **sharp's libvips (LGPL-3.0)** arrives with Miniflare for local Workers development only and is
  never deployed.

## Fonts

| Font | Where | Licence |
| --- | --- | --- |
| Inter (subset) | `apps/web/public/fonts/` | SIL Open Font License 1.1, text in `LICENSE-Inter.txt` beside it |
| Inter 400 and 600 | `apps/og/fonts/` | SIL Open Font License 1.1, text in `LICENSE-Inter.txt` beside it |

The OFL allows subsetting and bundling. The licence text has to travel with the font files, which
is why each folder carries a copy.

## Basemap

The basemap PMTiles file is an extract of the [Protomaps](https://protomaps.com) daily build of
OpenStreetMap data. The data is © OpenStreetMap contributors under the
[Open Database Licence](https://opendatacommons.org/licenses/odbl/1-0/):

- The map shows "© OpenStreetMap", linked to openstreetmap.org/copyright, whenever the basemap is
  drawn.
- The extract in the bucket is itself a database under ODbL, not MIT. Anyone may download it from
  a deployment, under the same licence.

## Checking again

```bash
bun scripts/gates/licences.ts    # lists anything outside the allowlist; fails if it ships
```

Adding a runtime dependency needs the maintainer's go-ahead (see `CLAUDE.md`), and its licence
must pass this gate.
