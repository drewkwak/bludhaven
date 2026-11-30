# Spike B: how tiles reach the browser (throwaway)

Nov 28, 2026. Branch `spike/b-tiles` (cut from spike A's `claude/project-thread-wy2oyx`). Never merged. CI run with these numbers: [run 5](https://github.com/drewkwak/bludhaven/actions/runs/46180627088), build `f16d403b17`.

**Recommendation: method 3, the PMTiles Worker behind Workers Cache.** All three methods pass every gate that the serving method controls, and they perform the same on a cold fetch. Method 3 is the cheapest once traffic goes past the free tier: about $15 a month at 1M map sessions, against about $35 for the other two. It is also the only method with a real cache (p75 15 ms on a hit), and each publish is 2 files instead of 6,257. The 60 fps panning gate could not be judged on CI. It runs on software WebGL, every method scores the same, and it needs a run on a real device (see below).

## What was built

- **Tiles:** NYC 2020 census block groups (TIGER, five counties, water-only groups dropped): 6,587 features, z8 to 14. MapPLUTO tax lots: 856,677 lots, z14 to 16. One vector layer, `geo`, with only `geo_id` (GEOID or BBL) and `name` (block group label or address). Built by tippecanoe 2.79.0 (felt) in a pinned image (`tiles/Dockerfile`, Ubuntu 24.04 + GDAL 3.8.4) inside GitHub Actions, because the cloud session can't reach census.gov or nyc.gov.
- **MapPLUTO source:** DCP's ArcGIS feature service `MAPPLUTO` (856,677 lots, paged with ogr2ogr). DCP's BYTES pages render their download links with JavaScript, the Open Data entry `f888-ni5f` is only a link to those pages, and the BYTES zip URLs could not be guessed. `scripts/find_pluto.py` tries all three in order. Wave 2 should pin a source; the feature service works but takes about 6 minutes to page through.
- **Storage:** R2 `<staging bucket>`, under `spike-b/<build>/`: `bg.pmtiles`, `lots.pmtiles`, and `cut/<layer>/{z}/{x}/{y}.mvt`. Everything is gzipped once at build time and served as stored.
- **Upload:** through a small Worker with an R2 binding (`bludhaven-spike-b-upload`, guarded by a per-run random secret), because the R2 S3 keys aren't set up yet. PMTiles go up as multipart uploads; 6,257 pre-cut tiles go up in batches of 45 in about 10 s. So the missing S3 keys did not block this spike.
- **Serving:** one Worker source (`tiles/worker.ts`), deployed three ways:
  1. `bludhaven-spike-b-pmtiles`: reads the tile out of the PMTiles archive with an R2 range read. The header and directories stay in isolate memory.
  2. `bludhaven-spike-b-precut`: one R2 `get` per tile.
  3. `bludhaven-spike-b-cached`: method 1 with Workers Cache on (`"cache": {"enabled": true}`, `Cache-Control: public, max-age=86400`). Workers Cache is Cloudflare's newer read-through cache in front of the Worker. It works on workers.dev, collapses concurrent misses, and is tiered. The old Cache API does none of that and does nothing on workers.dev.
- **Map lab:** `/map?method=…&layer=bg|lots` on the spike A app (React 19), deployed as `bludhaven-spike-b-app`. MapLibre GL 6.18 loads one URL template, `https://bludhaven-spike-b-<method>.<account>.workers.dev/<layer>/{z}/{x}/{y}.mvt`, with `promoteId: "geo_id"`. Tapping a polygon sets feature state, which shows promoteId working. MapLibre (and its worker script) prefetch while the browser is idle, then the "Show map" tap mounts the map.

## Tile sizes (gzipped, as sent)

| layer        | features | PMTiles file | pre-cut files | largest tile              | mean    | p95   | largest unzipped |
| ------------ | -------- | ------------ | ------------- | ------------------------- | ------- | ----- | ---------------- |
| block groups | 6,587    | 2.3 MB       | 482           | **184 KB** (z8)           | 4.8 KB  | 13 KB | 613 KB           |
| tax lots     | 856,677  | 76.6 MB      | 5,775         | **212 KB** (z14, Midtown) | 13.6 KB | 50 KB | 632 KB           |

By zoom, lots average 68 KB at z14 (max 212), 22 KB at z15 and 7 KB at z16. Block groups average 23 KB at z11 and 11 KB at z12. Largest tile ≤ 500 KB: **pass** for both layers. The 200 KB average target is far from binding. The method doesn't change sizes, because all three serve the same bytes.

## Numbers per method

Latency comes from the GitHub runner (Azure US East to Cloudflare) on a freshly deployed build: 204 sampled tiles, 6 in flight, request start to last byte. The browser runs used Playwright Chromium, a Moto G-sized phone viewport, 4x CPU and DevTools network presets (slow 4G: 562 ms per request, 1.47 Mbps; fast 4G: 165 ms, 8.1 Mbps). Each result is the median of 3 runs, and the three methods were tested back to back.

|                                         | 1. PMTiles Worker              | 2. Pre-cut on R2 | 3. PMTiles + Workers Cache | Gate                      |
| --------------------------------------- | ------------------------------ | ---------------- | -------------------------- | ------------------------- |
| Tile fetch p75, first request           | 105 ms                         | 109 ms           | 136 ms (miss)              | ≤ 400 ms on a miss ✅ all |
| Tile fetch p75, repeat                  | 56 ms (no cache, warm isolate) | 54 ms (no cache) | **15 ms (204/204 HIT)**    | ≤ 100 ms from cache ✅    |
| Tile fetch p95 / max, first             | 237 / 404 ms                   | 167 / 396 ms     | 211 / 363 ms               |                           |
| Tap to usable, slow 4G, block groups    | 2.16 s                         | 2.15 s           | 2.16 s                     | ≤ 3.5 s ✅                |
| Tap to usable, slow 4G, lots            | 1.55 s                         | 1.55 s           | 1.55 s                     | ≤ 3.5 s ✅                |
| Tap to usable, fast 4G, block groups    | 0.82 s                         | 0.81 s           | 0.83 s                     | ≤ 1.5 s ✅                |
| Tap to usable, fast 4G, lots            | 0.63 s                         | 0.63 s           | 0.63 s                     | ≤ 1.5 s ✅                |
| Panning fps, 4x CPU, blocks / lots      | 14 / 23                        | 14 / 23          | 14 / 23                    | 60 ❓ not measurable here |
| Panning fps, no throttle, blocks / lots | 19 / 33                        | 19 / 33          | 19 / 33                    |                           |
| Files per publish                       | 2                              | 6,257            | 2                          |                           |
| Est. monthly cost at 1M map sessions    | $35                            | $34              | **$15**                    |                           |

"Usable" means the tap-to-first-MapLibre-`idle` event: every visible tile is fetched, decoded and drawn. The first view loads 2 block group tiles (170 KB) or 4 lot tiles (86 KB).

### What the numbers say

- **The method barely matters on a cold fetch.** All three are within about 30 ms at p75. Reading through PMTiles directories costs nothing noticeable once the isolate has them in memory. The tap-to-usable times are dominated by network latency and the tile bytes, not by the server.
- **Workers Cache is the only real cache.** Hits are 15 ms at p75. A miss is about 30 ms slower than method 1, because of the cache lookup and write. The cache is per Worker version, so every deploy starts cold. Turn on `cross_version_cache` or keep tile Workers out of app deploys.
- **MapLibre has to be prefetched.** Without the idle prefetch, a tap on slow 4G took **5.0 s** (fails 3.5 s), because MapLibre is 289 KB gz plus a 143 KB gz worker script. With the prefetch it took 2.16 s. Wave 3's map viewer should keep the idle prefetch, and its bundle budget needs to account for MapLibre.
- **The fps gate is unverified.** GitHub runners have no GPU, so Chromium draws with SwiftShader, which is software WebGL. Even unthrottled it manages 19 fps on z11 block groups and 33 on lots, and the three methods are identical. That is a rendering cost, not a serving cost, so it doesn't change the pick. The 60 fps check needs a real phone or a laptop with a GPU: `node scripts/map_bench.cjs https://bludhaven-spike-b-app.<account>.workers.dev out.json` against headed Chrome. Block group fills at z11 are the heavier case. If they miss on hardware, one fix is to raise the block group minzoom or simplify harder at z8 to 11.

## Cost estimate

From `scripts/tile_cost.py`, using Cloudflare list prices (Nov 2026):

- Workers Paid includes 10M requests, then $0.30 per million, plus 30M CPU-ms, then $0.02 per million ms.
- R2 includes 10M Class B reads, then $0.36 per million, plus 1M Class A writes, then $4.50 per million, plus 10 GB of storage, then $0.015 per GB-month. Egress is free.

Assumptions: 60 tile requests per map session, 1.5 CPU-ms per tile request, and a 90% hit ratio for Workers Cache. The tiles get the whole free allowance, and the $5 base is left out because the app pays it anyway.

| map sessions / month | tile requests | 1. PMTiles Worker | 2. Pre-cut | 3. PMTiles + Workers Cache |
| -------------------- | ------------- | ----------------- | ---------- | -------------------------- |
| 10,000               | 0.6M          | $0                | $0         | $0                         |
| 100,000              | 6M            | $0                | $0         | $0                         |
| 1,000,000            | 60M           | $35               | $34        | $15                        |
| 5,000,000            | 300M          | $205              | $200       | $95                        |

- Every method costs the same per-request Workers fee, and Workers Cache bills hits as requests too. Method 3 saves the R2 read and CPU on 90% of requests.
- Storage is about 0.16 GB per build for either layout, which stays inside the free 10 GB.
- Pre-cut writes 6,257 objects per publish. That is free at one publish a month, and it is still under the free allowance with daily publishes (190k a month). It also needs a delete pass for old builds and has no atomic swap. PMTiles is 2 files plus a manifest flip.
- Not tested: an R2 bucket on a custom domain with CDN caching. It would skip the Worker request fee entirely and could be cheaper above about 1M sessions. It needs a zone on the account, and it can only serve pre-cut files.

## Pass criteria

| Gate                                                      | Result                                                                                                  |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Largest tile ≤ 500 KB (target average 200 KB)             | ✅ 212 KB max, 13.6 KB mean (lots)                                                                      |
| p75 ≤ 100 ms from cache, ≤ 400 ms on a miss               | ✅ method 3: 15 ms hit, 136 ms miss. Methods 1 and 2 have no cache, and their misses are 105 and 109 ms |
| Usable ≤ 3.5 s after a tap on slow 4G, ≤ 1.5 s on fast 4G | ✅ 2.16 s and 0.83 s worst case (needs the MapLibre idle prefetch)                                      |
| 60 fps panning at 4x CPU                                  | ❓ not measurable on GPU-less CI; same for all methods; needs a device run                              |
| Sizes and monthly cost per method                         | ✅ above                                                                                                |

## Deployed (all named `bludhaven-spike-b-*`, nothing else touched)

- Tiles: `https://bludhaven-spike-b-{pmtiles,precut,cached}.<account>.workers.dev/{bg,lots}/{z}/{x}/{y}.mvt`
- Map lab: https://bludhaven-spike-b-app.<account>.workers.dev/map?method=cached&layer=lots
- Uploader: `bludhaven-spike-b-upload` (needs a secret that rotates every run; delete it when the spike is closed)
- R2: `<staging bucket>/spike-b/e216162ca2/` (an early build with a wrong 17k-lot extract) and `spike-b/f16d403b17/` (the measured build). Both are throwaway.

## Notes for wave 2 (tiles + basemap)

- tippecanoe flags that worked: block groups `-Z8 -z14 --detect-shared-borders --no-tiny-polygon-reduction`. Lots `-Z14 -z16 --detect-shared-borders --no-tiny-polygon-reduction --maximum-tile-bytes=480000 --coalesce-densest-as-needed` (the largest lot tile came out at 212 KB, well under the cap). Building both takes about 6 minutes on a standard runner, plus about 6 minutes to page MapPLUTO from ArcGIS.
- Serve the gzipped bytes as stored: `new Response(bytes, { encodeBody: "manual", headers: { "content-encoding": "gzip" } })`.
- Put a build id in the R2 path (`spike-b/<build>/…`), so a new build never mixes with cached tiles from the old one.
- In Vite, MapLibre 6 needs `setWorkerUrl()` pointing at `maplibre-gl/dist/maplibre-gl-worker.mjs?url`. It also needs `/assets/*` served `immutable` (`public/_headers` here) so the prefetched worker script isn't revalidated on tap.

## Reproduce

```
docker build -t spikeb-tiles tiles            # pinned tippecanoe 2.79.0 + GDAL
python3 scripts/find_pluto.py work/raw        # plus TIGER tl_2020_36_bg.zip in work/raw
docker run --rm -v $PWD/work:/work -v $PWD/tiles/build.sh:/build.sh spikeb-tiles bash /build.sh
python3 scripts/tile_stats.py work/out
UPLOAD_URL=… UPLOAD_TOKEN=… node scripts/upload_tiles.mjs work/out <build>
node scripts/tile_latency.mjs work/out/sample.json lat.json pmtiles=https://… precut=https://… cached=https://…
node scripts/map_bench.cjs https://bludhaven-spike-b-app.<account>.workers.dev bench.json 3
python3 scripts/tile_cost.py work/out/stats.json 60 1
```

`.github/workflows/spike-b.yml` does all of this on every push to `spike/b-tiles`.
