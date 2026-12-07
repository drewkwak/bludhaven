// Turns the staging app config that `bun run setup` wrote (apps/web/wrangler.local.jsonc) into one
// for a pull request's own preview Worker: bludhaven-web-pr-<n> on workers.dev, with staging's data,
// database, tile and share-image Workers, so a change can be opened in a browser before it merges.
// Its own Worker rather than a preview URL on staging's, since Workers that hold a Durable Object
// (Ask's spend ledger) get no preview URLs. noindex like staging: SITE_ORIGIN and INDEXING stay unset.
//
//   bun scripts/deploy/preview-config.ts 123
import { resolve } from "node:path";
import { nameOf, parseJsonc } from "../setup";

/** The preview Worker's name for a pull request number. */
export const previewName = (base: string, pr: string) => `${base.replace(/-staging$/, "")}-pr-${pr}`;

export function previewConfig(c: Record<string, unknown>, pr: string): Record<string, unknown> {
  if (!/^\d+$/.test(pr)) throw new Error(`preview: not a pull request number: ${pr}`);
  const name = previewName(nameOf(c), pr);
  const { routes: _routes, ...rest } = c;
  const datasets = (c.analytics_engine_datasets as { binding: string; dataset: string }[] | undefined) ?? [];
  // Previews try Ask's analysis recipes (ADR 0039) before staging and production turn them on.
  const preview = (ds: string) => ds.replace(/^bludhaven_web_[a-z0-9]+_/, "bludhaven_web_preview_");
  const base = c.vars as Record<string, string>;
  const vars = {
    ...base, SITE_ORIGIN: "", INDEXING: "", ASK_RECIPES: "on", ASK_PICK: "on",
    ...(base.EVENTS_DATASET ? { EVENTS_DATASET: preview(base.EVENTS_DATASET) } : {}),
  };
  return {
    ...rest,
    name,
    workers_dev: true,
    vars,
    // One shared set of datasets for every preview, so previews never count as staging's visitors.
    analytics_engine_datasets: datasets.map((d) => ({
      ...d,
      dataset: preview(d.dataset),
    })),
    observability: { enabled: false },
  };
}

if (import.meta.main) {
  const pr = process.argv[2] ?? "";
  const path = resolve(import.meta.dir, "../../apps/web/wrangler.local.jsonc");
  const out = previewConfig(parseJsonc(await Bun.file(path).text()), pr);
  await Bun.write(path, JSON.stringify(out, null, 2) + "\n");
  console.log(`preview: wrote the config for ${String(out.name)}`);
}
