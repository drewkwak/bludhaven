// /compare?e=lot:1008350041,lot:3012340005&m=@home: entities side by side on a preset's measures.
// The first use of the query grammar's "compare" operation (C11). Server-rendered from published
// files; the page component is its own chunk. Compare pages are noindex: every pair is a page.
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { seoHead, siteOf } from "../features/seo/head";
import { parseEntities, serializeEntities, type EntityRef } from "../features/compare/grammar";
import { PRESETS } from "@bludhaven/catalog";
import { bblOfBin, loadCompare } from "../features/compare/data.server";
import { CompareRoute, type CompareResult } from "../features/compare/routes";

const getCompare = createServerFn({ method: "GET" })
  .validator((d: { e: EntityRef[]; m: string }) => d)
  .handler(async ({ data }): Promise<CompareResult> => {
    try {
      const preset = PRESETS[data.m] ?? PRESETS.home!;
      return { ok: true, v: await loadCompare(data.e, preset) };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  });

/** An address picked in search carries a BIN; its lot comes from the binbbl index. */
export const lotOfBin = createServerFn({ method: "GET" })
  .validator((bin: string) => bin)
  .handler(async ({ data }) => bblOfBin(data).catch(() => null));

interface Search { e: string; m: string }

export const Route = createFileRoute("/compare")({
  validateSearch: (raw: Record<string, unknown>): Search => ({
    e: serializeEntities(parseEntities(raw.e)),
    m: typeof raw.m === "string" && PRESETS[raw.m.replace(/^@/, "")] ? raw.m.replace(/^@/, "") : "home",
  }),
  loaderDeps: ({ search }) => ({ e: search.e, m: search.m }),
  loader: ({ deps }): Promise<CompareResult> | CompareResult => {
    const e = parseEntities(deps.e);
    return e.length ? getCompare({ data: { e, m: deps.m } }) : { ok: true, v: null };
  },
  staleTime: 300_000,
  head: ({ matches, loaderData }) => {
    const names = loaderData?.ok && loaderData.v ? loaderData.v.entities.map((x) => x.title) : [];
    return seoHead(siteOf(matches), {
      title: names.length > 1 ? `${names.join(" vs ")}` : "Compare homes",
      description: "Two New York City homes side by side: building records, the landlord, evictions, crime, crashes, noise, rats and rent, from the city's open data.",
      path: "/compare",
      noindex: true,
    });
  },
  component: CompareRoute,
});
