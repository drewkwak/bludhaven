// The page components the dossier routes load lazily, so their code is its own chunk and the map
// workspace's first load carries none of it. Each reads its route's loader data by route id.
import { getRouteApi } from "@tanstack/react-router";
import { BuildingPage } from "./BuildingPage";
import { Missing } from "./Page";
import { PlacePage } from "./PlacePage";
import type { BuildingView, PlaceView } from "./types";
import type { PageSeo } from "../seo/head";

/** `seo` is built on the server with the page data, so the head code stays out of the client bundle. */
export type BuildingResult = { ok: true; v: BuildingView | { missing: "data" | "lot" | "bad" }; seo?: PageSeo } | { ok: false; error: string };
export type PlaceResult = { ok: true; v: PlaceView | { missing: true }; seo?: PageSeo } | { ok: false; error: string };

const b = getRouteApi("/b/$bbl");
export function BuildingRoute() {
  const res = b.useLoaderData() as BuildingResult;
  const { bbl } = b.useParams();
  if (!res.ok) return <Missing title="This building could not be read" body={res.error} />;
  if ("missing" in res.v) {
    if (res.v.missing === "bad") return <Missing title="That is not a tax lot number" body={`A BBL is ten digits: borough, five-digit block, four-digit lot, like 1-00835-0041. "${bbl}" is not one.`} />;
    if (res.v.missing === "data") return <Missing title="Building pages are not built yet" body="This server has no building files. Run bun pipeline buildings:build, then reload." />;
    return <Missing title="No tax lot with this number" body={`Lot ${bbl} is not in the city's tax lot file or in any record we load. It may have been merged or renumbered.`} />;
  }
  return <BuildingPage v={res.v} />;
}

function PlaceResultView({ res, what, id }: { res: PlaceResult; what: string; id: string }) {
  if (!res.ok) return <Missing title={`This ${what} could not be read`} body={res.error} />;
  if ("missing" in res.v) return <Missing title={`No ${what} ${id}`} body={`There is no ${what} with this code on the 2020 boundaries the city's data uses.`} />;
  return <PlacePage v={res.v} />;
}

const t = getRouteApi("/t/$geoid");
const n = getRouteApi("/n/$nta");
const z = getRouteApi("/z/$zip");
export const TractRoute = () => <PlaceResultView res={t.useLoaderData() as PlaceResult} what="census tract" id={t.useParams().geoid} />;
export const NtaRoute = () => <PlaceResultView res={n.useLoaderData() as PlaceResult} what="neighborhood" id={n.useParams().nta} />;
export const ZipRoute = () => <PlaceResultView res={z.useLoaderData() as PlaceResult} what="ZIP code" id={z.useParams().zip} />;
