# End-to-end and visual tests

Playwright drives the production build (`E2E=1 vite build`, served by `vite preview` on workerd)
against a fixture bucket, with a fake model service bound as `AI`. A run needs no Cloudflare
account, no secrets and no network.

```sh
bun run e2e                                  # build, then run every test
E2E_SKIP_BUILD=1 bun run e2e                 # reuse dist/ from an earlier E2E=1 build
bun run e2e --ui                             # Playwright's UI mode
```

## What is tested

| File | Covers |
| --- | --- |
| `map.e2e.ts` | The landing map (rent change by tract), legend, city dossier, URL state |
| `ask.e2e.ts` | Parser-only questions, model questions over the full catalog, the Ask API, refusals |
| `places.e2e.ts` | `/b/{BBL}`, `/t/`, `/n/`, `/z/` pages, server-rendered HTML, missing lots, address search to building page |
| `bar.e2e.ts` | Each of the 50 usefulness questions typed into the ⌘K bar and sent with Enter: it opens an answer, or asks which building or neighborhood, never a related citywide map or Ask's nearest-data list |
| `catalog.e2e.ts` | `/catalog` |
| `a11y.e2e.ts` | axe (WCAG 2.2 AA + best practice) on every page and the main workspace states, a keyboard walk that checks each stop shows focus, the skip link, map-only shortcuts, and the nonce CSP with Trusted Types |
| `layout.e2e.ts` | At 1280, 1440 and 1512 px, with and without a selection: Flat/3D stays in the map footer, nothing in the footer or top bar overlaps or is cut off, the side panel fits; screenshots of the footer |
| `searching.e2e.ts` | A sent search shuts the lists under the box: none shows over "Searching…" or the answer, even one still loading when Enter was pressed; the next keystroke opens them again |
| `benefits-scroll.e2e.ts` | The benefits checkup's program list scrolls on a laptop (wheel) and on a phone (Results tab) |
| `then-drag.e2e.ts` | The Then view's divider follows a finger (sideways drag, tap, vertical swipe left to the scroll) and a mouse |

Pages are compared with screenshots in `__screenshots__/`. They are taken in CI's image
(`mcr.microsoft.com/playwright:v1.63.0-noble`), so a screenshot taken on a Mac will not match.

## The fixture

`fixture/pub.tar.gz` (about 4 MB) is cut from real published data by `fixture/build.ts`:

- **Every dataset manifest (431).** Ask builds its catalog from them, so tests see the real catalog
  size. Ask once broke at 423 datasets while unit tests with a small catalog passed.
- Geo, NYCHA and boundary tiles whole; cubes, profiles and basemap tiles only as a recorded run used them.
- An **invented** `buildings` dataset (three lots on block 3-01852, owner "Fixture Holdings LLC"),
  so building pages render without the building pipeline. Its counts are made up.
- A one-row address index for the search box.

When a test starts reading files the fixture lacks (a 404 in the server log), record and rebuild:

```sh
rm -f /tmp/e2e-paths.txt
E2E_DATA_DIR=.data E2E_RECORD=/tmp/e2e-paths.txt bun run e2e
bun apps/web/e2e/fixture/build.ts --from .data/bucket/pub --paths /tmp/e2e-paths.txt
```

## The fake model service

`fake-ai/worker.ts` answers `env.AI.run()` over RPC from the words of the question. It also rejects
what the real models reject: more than 255 options in a Clef-flash choice, and a forced
`tool_choice` for Muse Ember. Add a rule there whenever a real model limit bites.

## Updating screenshots

After a change that is meant to look different, run the **e2e-snapshots** workflow on your branch
(Actions tab, "Run workflow"), or put `[update-snapshots]` in a commit message. It re-takes the screenshots in CI's image and commits the changed
ones; review them in the PR's diff. CI keeps the report and the image diffs of a failed run as the
`playwright-report` artifact.

## Known bugs

A test for a bug that is known but not fixed yet is marked `test.fail`, so it passes while the bug
is there and fails, as a reminder to remove the mark, once it is fixed. None today.

## Shards

CI runs the suite in five shards of about equal run time (`scripts/ci/e2e-shards.ts`), using the
seconds each test took in `durations.json`. A new test counts as the median until the file is
refreshed. When the shards drift apart, run the suite with a JSON report and record it:

```sh
CI=1 PLAYWRIGHT_JSON_OUTPUT_NAME=/tmp/e2e.json bunx playwright test -c apps/web --reporter=json
bun scripts/ci/e2e-shards.ts --record /tmp/e2e.json
```
