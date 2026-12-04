// /b/{BBL}: the building page, server-rendered from one block file (C4 buildings).
// The router splits the page into its own chunk: preloaded when the page is served, fetched on
// demand on a client navigation. This file keeps the loader and the head tags.
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { parseBbl } from "@bludhaven/schema/building";
import { listedElsewhere, loadBuilding } from "../features/dossier/data.server";
import type { BuildingResult } from "../features/dossier/buildingRoute";
import { seoHead, siteOf } from "../features/seo/head";
import { buildingSeo } from "../features/seo/pages";
import { currentSite } from "../features/seo/site.server";
import { BuildingRoute } from "../features/dossier/buildingRoute";
import { m } from "../paraglide/messages.js";
import { notFoundHeaders } from "../features/seo/status";

const getBuilding = createServerFn({ method: "GET" })
  .validator((d: { bbl: string; a?: string; preview?: string }) => d)
  .handler(async ({ data: { bbl, a, preview } }): Promise<BuildingResult> => {
    // The address asked for, when the city lists it as another lot on the block, opens that lot (QA-198).
    const to = a ? await listedElsewhere(bbl, a) : undefined;
    if (to) throw redirect({ to: "/b/$bbl", params: { bbl: to }, search: { a }, hash: "home-report" });
    try {
      const v = await loadBuilding(bbl, { preview });
      return { ok: true, v, ...("missing" in v ? {} : { seo: buildingSeo(currentSite(), v) }) };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  });

export const Route = createFileRoute("/b/$bbl")({
  // `a`: the address the person searched, shown as the title when the lot is listed under another (lib/asked).
  // `simple`: opened from the first-timer guide, the answer on its own (ADR 0029): sunlight first (QA-116).
  // `preview`: shows parts held back from the live page, for checking on staging (utilityWords.ts).
  validateSearch: (raw: Record<string, unknown>): { a?: string; simple?: 1; preview?: string } => {
    const a = typeof raw.a === "string" ? raw.a.replace(/[^A-Za-z0-9 .,'-]/g, "").slice(0, 60) : "";
    const simple = raw.simple === 1 || raw.simple === "1";
    const preview = typeof raw.preview === "string" && /^[a-z]{1,20}$/.test(raw.preview) ? raw.preview : "";
    return { ...(a ? { a } : {}), ...(simple ? { simple: 1 as const } : {}), ...(preview ? { preview } : {}) };
  },
  loaderDeps: ({ search }) => ({ a: search.a, preview: search.preview }),
  loader: ({ params, deps }): Promise<BuildingResult> | BuildingResult => {
    const bbl = parseBbl(params.bbl);
    // One URL per lot: 1-00835-0041 and 1/835/41 redirect to /b/1008350041.
    if (bbl && bbl !== params.bbl) throw redirect({ to: "/b/$bbl", params: { bbl }, statusCode: 301 });
    return bbl ? getBuilding({ data: { bbl, a: deps.a, ...(deps.preview ? { preview: deps.preview } : {}) } }) : { ok: true, v: { missing: "bad" } };
  },
  staleTime: 300_000,
  headers: ({ loaderData }) => notFoundHeaders(loaderData),
  head: ({ loaderData, matches, params }) => {
    const site = siteOf(matches);
    if (loaderData?.ok && loaderData.seo) {
      // The tab says the address the person searched, as the page's name does (QA-165), when the lot is listed under another.
      const seo = loaderData.seo;
      // Kept import-free: this file is in every page's bundle. validateSearch already cleaned `a`.
      const ask = (matches.find((m) => m.routeId === "/b/$bbl")?.search as { a?: string } | undefined)?.a?.trim();
      const [name, ...rest] = seo.title.split(", ");
      const key = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
      // Only an address of this lot names the page: its house number must be one the lot is listed
      // under, so a link can't put any words it likes in the title and the link preview.
      const v = loaderData.v as { lot?: { a: string | null; aka?: string[] } };
      const numberOf = (x: string | null | undefined) => /^\s*(\d+[A-Z]?(?:-\d+)?)\s/i.exec(x ?? "")?.[1]?.toUpperCase();
      const lotNumbers = new Set([v.lot?.a, ...(v.lot?.aka ?? [])].map(numberOf).filter(Boolean));
      const shown = ask && lotNumbers.has(numberOf(ask)) ? ask.replace(/\b([a-z])/g, (c) => c.toUpperCase()) : undefined;
      return seoHead(site, shown && rest.length && key(ask!) !== key(name!) ? { ...seo, title: `${shown}, ${rest.join(", ")}` } : seo);
    }
    return seoHead(site, { title: m.app_seo_no_lot(), description: m.app_seo_no_lot_desc(), path: `/b/${params.bbl}`, noindex: true });
  },
  component: BuildingRoute,
});
