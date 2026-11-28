# Spike A: framework and runtime (throwaway)

Nov 28, 2026. Branch `claude/project-thread-wy2oyx` (stands in for `spike/a-runtime`). Never merged.

**Recommendation: keep React 19. Use Inter.** Redact is 42% smaller and passed every page test, but it adds Total Blocking Time on every run, which the gate does not allow. React meets every budget on the deployed Workers. It misses the 1.8 s LCP target on the local build (1.96 s), so the first view has no room to spare.

## What was built

One TanStack Start app (Start 1.169, Router 1.170, Vite 8, StyleX 0.19 with `runtimeInjection: false`), built twice. `RUNTIME=redact` adds `@tanstack/redact@0.3.1`'s Vite plugin (preset `full`), which swaps `react` and `react-dom` for Redact. Everything else is the same. Both builds target Cloudflare Workers through `@cloudflare/vite-plugin`, and `/` is pre-rendered at build time.

The home page has a heading, a pre-rendered map poster (the LCP element), a 7-step legend, and a year timeline (prev, slider, next). The year is a typed `?year=` URL param.

The posters use real 2010 NYC census tract geometry with **synthetic** values, as AVIF (q55): 720 px is 7 to 39 KB and 1440 px is 15 to 97 KB. Poster sizes are realistic, but the data is not.

Deployed by `.github/workflows/spike-a.yml` using the repo's Cloudflare secrets:

- https://bludhaven-spike-a-react.<account>.workers.dev
- https://bludhaven-spike-a-redact.<account>.workers.dev

## Numbers

Lighthouse 13.6, mobile defaults (Moto G Power, slow 4G, 4x CPU, simulated throttling). Each figure is the median of the runs shown.

|                                                               | React 19                           | Redact 0.3.1                       | Gate                                      |
| ------------------------------------------------------------- | ---------------------------------- | ---------------------------------- | ----------------------------------------- |
| First-view JS gz (entry + route)                              | 112.0 KB                           | 64.7 KB                            |                                           |
| First-view CSS gz                                             | 0.9 KB                             | 0.9 KB                             |                                           |
| **JS + CSS gz**                                               | **113.0 KB** ✅                    | **65.6 KB** (−42%)                 | React ≤ 125 KB; Redact needs ≥ 30% cut ✅ |
| LCP, live Worker (3 runs)                                     | **1.68 s** ✅ (1.20 / 1.68 / 1.69) | **1.48 s** ✅ (1.56 / 1.44 / 1.48) | ≤ 1.8 s                                   |
| LCP, local `wrangler dev` (5 runs)                            | 1.96 s ❌ (1.85 to 1.97)           | 1.74 s ✅ (1.73 to 1.75)           | ≤ 1.8 s                                   |
| CLS (all runs)                                                | 0 ✅                               | 0 ✅                               | ≤ 0.01                                    |
| TBT, live (3 runs)                                            | 0 ms                               | 10 ms                              | Redact must not raise it ❌               |
| TBT, local (5 runs)                                           | 0 ms (one run 15)                  | 12 ms (6.5 to 13.5, every run)     |                                           |
| Long-task time, local (5 runs)                                | 0, 80, 222, 0, 0 ms                | 74, 127, 136, 204, 115 ms          |                                           |
| FCP                                                           | 0.76 to 0.79 s                     | 0.77 to 0.79 s                     |                                           |
| Year step to painted poster, live (median / max of 6, 4x CPU) | 12.8 / 34.7 ms ✅                  | 14.5 / 33.9 ms ✅                  | ≤ 100 ms                                  |
| Page tests, Chromium + Firefox + WebKit                       | 10/10 pass ✅                      | 10/10 pass ✅                      | Redact must pass all 3 ✅                 |

Measured the same way on both builds: total page weight was 210 KB for React and 163 KB for Redact. The poster was 38 KB at 720w.

### Notes on the numbers

- **The LCP gap is bandwidth.** The poster downloads at the same time as the JS bundle on slow 4G, so 47 KB less JS gives about 200 ms better LCP. Ways to get React under 1.8 s locally, none tried yet: a poster at q45 (28 KB instead of 38 KB, about 50 ms) or starting hydration after the poster loads.
- **Redact's TBT cost is small but shows up every time.** Redact renders synchronously, so hydration runs as one long task (74 to 204 ms of long-task time locally). React 19 splits that work into short chunks. The cost is likely to grow on the real map page.
- **Redact preset `nano` (55.2 KB) breaks the app.** It stubs out `context`, which TanStack Router needs, so the year buttons stop working. Only `full` is usable.
- **Year change** paints from cache because the page loads the neighbouring years when idle, and loads ±2 years when the pointer enters the slider. A jump to a year that isn't cached waits for its poster (about 38 KB). The old poster stays up until the new one is ready, so nothing shifts.

## Other pass criteria

- **bun lint / bun fmt / bun check:** all three run clean locally and in CI. `bun run lint` runs oxlint with `--deny-warnings`. `bun fmt` is Bun's built-in formatter, so there is no `fmt` script, because a script named `fmt` would shadow the built-in. `bun check` is Bun's built-in type checker (TS 7). Caveat: `bun check` needs `src/routeTree.gen.ts`, which is gitignored, so CI runs it after `vite build`. Wave 1 should add `tsr generate` (or a dev or build step) before `check`.
- **StyleX dev and prod parity:** `scripts/style_parity.cjs` compares 16 computed properties on all 33 elements in `vite dev` and the production build, and found **0 differences**. Dev loads StyleX from `/virtual:stylex.css` as a stylesheet, and no `<style>` tags are injected. The prod JS has no injection runtime. `defineVars` tokens and pseudo-classes work in both. Setup: `@stylexjs/unplugin` `stylex.vite({ runtimeInjection: false, useCSSLayers: true, devMode: "full" })`, plus a `<link href="/virtual:stylex.css">` in the root route, used only in dev. The plugin appends StyleX CSS into the app's one CSS file, which is 0.9 KB gz.
- **Cloudflare:** both Workers start in 7 to 8 ms. Hashed `/assets/*` files are served with `max-age=0, must-revalidate` by default. Wave 1 needs a `_headers` file with `immutable` for `/assets/*` and the posters.

## Inter

| Variant                                                | woff2               |
| ------------------------------------------------------ | ------------------- |
| Fontsource Inter variable, latin, full wght 100 to 900 | 48.3 KB             |
| ASCII plus about 20 UI symbols, full wght axis         | 25.9 KB (just over) |
| **Same subset, wght pinned to 400 to 600 (used here)** | **17.8 KB** ✅      |
| Two static weights, 400 and 600                        | 23.8 KB             |

The subset fits in 25 KB, with room to spare, if it is ASCII plus UI symbols (– — ' " • … − → ↑ ↓ ± × °) with the weight axis pinned to 400 to 600. Kept features: kern, tnum, liga, calt. It loads with `font-display: swap` and a metric-adjusted Arial fallback, and CLS stays 0. Characters outside the subset (accented place names, for example) fall back to system fonts. If those come up often, add Latin-1 at about +4 KB. Reproduce with `scripts/subset_inter.sh`.

## Reproduce

```
bun install
bun run build:all            # dist/ (React) and dist-redact/
bash scripts/serve.sh        # wrangler dev: React :4173, Redact :4174
bash scripts/lh.sh react http://127.0.0.1:4173/ 3 && python3 scripts/lh_summary.py react
node scripts/year_paint.cjs http://127.0.0.1:4173/ react
bunx playwright test         # 3 browsers x 2 runtimes
python3 scripts/make_posters.py tracts.geojson public/posters
```

CI does all of this, deploys both Workers, and runs Lighthouse against them on every push to this branch.
