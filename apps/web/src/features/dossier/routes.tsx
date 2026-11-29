// The place page components the dossier routes load lazily, so their code is its own chunk and the map
// workspace's first load carries none of it. Each reads its route's loader data by route id. The
// building page has its own file (buildingRoute.tsx), so place pages never load its code.
import { getRouteApi } from "@tanstack/react-router";
import { Missing } from "./Page";
import { PlacePage } from "./PlacePage";
import type { PlaceView } from "./types";
import type { PageSeo } from "../seo/head";

/** `seo` is built on the server with the page data, so the head code stays out of the client bundle. */
export type PlaceResult =
  | { ok: true; v: PlaceView | { missing: true }; seo?: PageSeo }
  | { ok: false; error: string };

function PlaceResultView({
  res,
  what,
  id,
}: {
  res: PlaceResult;
  what: string;
  id: string;
}) {
  if (!res.ok)
    return (
      <Missing title={`This ${what} could not be read`} body={res.error} />
    );
  if ("missing" in res.v)
    return (
      <Missing
        title={`No ${what} ${id}`}
        body={`There is no ${what} with this code on the 2020 boundaries the city's data uses.`}
      />
    );
  return <PlacePage v={res.v} />;
}

const t = getRouteApi("/t/$geoid");
const n = getRouteApi("/n/$nta");
const z = getRouteApi("/z/$zip");
export const TractRoute = () => (
  <PlaceResultView
    res={t.useLoaderData() as PlaceResult}
    what="census tract"
    id={t.useParams().geoid}
  />
);
export const NtaRoute = () => (
  <PlaceResultView
    res={n.useLoaderData() as PlaceResult}
    what="neighborhood"
    id={n.useParams().nta}
  />
);
export const ZipRoute = () => (
  <PlaceResultView
    res={z.useLoaderData() as PlaceResult}
    what="ZIP code"
    id={z.useParams().zip}
  />
);
