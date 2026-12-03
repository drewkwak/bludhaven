// /compare?e=lot:1008350041,lot:3012340005&m=@home: entities side by side on a preset's measures.
// The first use of the query grammar's "compare" operation (C11). Server-rendered from published
// files; the page component is its own chunk. Compare pages are noindex: every pair is a page.
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { seoHead, siteOf } from "../features/seo/head";
import { parseEntities } from "../features/compare/grammar";
import { PRESETS } from "@bludhaven/catalog";
import { bblOfBin, loadCompare } from "../features/compare/data.server";
import { CompareRoute, type CompareResult } from "../features/compare/routes";
import { m } from "../paraglide/messages.js";
import { intlLocale } from "../lib/i18n";

const getCompare = createServerFn({ method: "GET" })
  .validator((d: { e: string; m: string; n?: string; flood?: boolean }) => d)
  .handler(async ({ data }): Promise<CompareResult> => {
    try {
      const e = parseEntities(data.e);
      if (!e.length) return { ok: true, v: null };
      const preset = PRESETS[data.m] ?? PRESETS.home!;
      return { ok: true, v: await loadCompare(e, preset, data.n?.split("|"), { flood: !!data.flood }) };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  });

/** An address picked in search carries a BIN; its lot comes from the binbbl index. */
export const lotOfBin = createServerFn({ method: "GET" })
  .validator((bin: string) => bin)
  .handler(async ({ data }) => bblOfBin(data).catch(() => null));

/** `at` opens the page led by one part of it: "schools", "flood", "noise" or "safety" for that question from Ask. */
/** `n`: the addresses asked for, one per entity in `e`, "|" between (lib/asked). */
interface Search { e: string; m: string; n?: string; at?: "schools" | "flood" | "noise" | "safety" }

export const Route = createFileRoute("/compare")({
  validateSearch: (raw: Record<string, unknown>): Search => ({
    // Entities are parsed on the server too, so the grammar stays out of the first view's bundle.
    e: typeof raw.e === "string" ? raw.e.replace(/[^A-Za-z0-9:,]/g, "").slice(0, 200) : "",
    // The preset is checked on the server: the catalog stays out of the first view's bundle.
    m: typeof raw.m === "string" && /^@?[a-z0-9-]{1,32}$/.test(raw.m) ? raw.m.replace(/^@/, "") : "home",
    ...(typeof raw.n === "string" && raw.n ? { n: raw.n.replace(/[^A-Za-z0-9 .'|-]/g, "").slice(0, 260) } : {}),
    ...(raw.at === "schools" || raw.at === "flood" || raw.at === "noise" || raw.at === "safety" ? { at: raw.at } : {}),
  }),
  // A page led by its flood maps draws them on its map.
  loaderDeps: ({ search }) => ({ e: search.e, m: search.m, ...(search.n ? { n: search.n } : {}), ...(search.at === "flood" ? { flood: true } : {}) }),
  loader: ({ deps }): Promise<CompareResult> | CompareResult => (deps.e ? getCompare({ data: deps }) : { ok: true, v: null }),
  staleTime: 300_000,
  head: ({ matches, loaderData }) => {
    const es = loaderData?.ok && loaderData.v ? loaderData.v.entities : [];
    const names = es.map((x) => x.title);
    const lots = es.filter((x) => x.ref.kind === "lot").map((x) => x.ref.id);
    // The link carries the homes, so a shared comparison opens on the same homes; its card shows them.
    const e = es.map((x) => `${x.ref.kind}:${x.ref.id}`).join(",");
    return seoHead(siteOf(matches), {
      title: names.length > 1 ? `${names.join(" vs ")}` : m.app_seo_compare(),
      description: names.length > 1
        ? m.app_seo_compare_these({ homes: new Intl.ListFormat(intlLocale(), { type: "conjunction" }).format(names) })
        : m.app_seo_compare_desc(),
      path: e ? `/compare?e=${encodeURIComponent(e)}` : "/compare",
      ...(lots.length >= 2 && lots.length === es.length ? { image: `/og/c/${lots.join("-")}.png`, imageAlt: m.app_seo_compare_alt({ homes: new Intl.ListFormat(intlLocale(), { type: "conjunction" }).format(names) }) } : {}),
      noindex: true,
    });
  },
  component: CompareRoute,
});
