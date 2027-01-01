// The place page components the dossier routes load lazily, so their code is its own chunk and the map
// workspace's first load carries none of it. Each reads its route's loader data by route id. The
// building page has its own file (buildingRoute.tsx), so place pages never load its code.
import { getRouteApi } from "@tanstack/react-router";
import { Missing } from "./Page";
import { PlacePage } from "./PlacePage";
import type { PlaceView } from "./types";
import type { PageSeo } from "../seo/head";
import { getLocale, type Locale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

/** `seo` is built on the server with the page data, so the head code stays out of the client bundle. */
export type PlaceResult = { ok: true; v: PlaceView | { missing: true }; seo?: PageSeo } | { ok: false; error: string };

const WHAT: Record<Locale, Record<PlaceView["kind"], string>> = {
  en: { tract: "census tract", nta: "neighborhood", zip: "ZIP code" },
  es: { tract: "sector censal", nta: "barrio", zip: "código postal" },
  "zh-hans": { tract: "人口普查区", nta: "社区", zip: "邮编区" },
  "zh-hant": { tract: "人口普查區", nta: "社區", zip: "郵編區" },
};

function PlaceResultView({ res, kind, id }: { res: PlaceResult; kind: PlaceView["kind"]; id: string }) {
  const what = WHAT[getLocale()][kind];
  if (!res.ok) return <Missing title={m.bld_pl_unread({ what })} body={res.error} />;
  if ("missing" in res.v) return <Missing title={m.bld_pl_none_title({ what, id })} body={m.bld_pl_none_body({ what })} />;
  return <PlacePage v={res.v} />;
}

const t = getRouteApi("/t/$geoid");
const n = getRouteApi("/n/$nta");
const z = getRouteApi("/z/$zip");
export const TractRoute = () => <PlaceResultView res={t.useLoaderData() as PlaceResult} kind="tract" id={t.useParams().geoid} />;
export const NtaRoute = () => <PlaceResultView res={n.useLoaderData() as PlaceResult} kind="nta" id={n.useParams().nta} />;
export const ZipRoute = () => <PlaceResultView res={z.useLoaderData() as PlaceResult} kind="zip" id={z.useParams().zip} />;
