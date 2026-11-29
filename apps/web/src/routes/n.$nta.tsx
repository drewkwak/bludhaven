// /n/{nta}: the neighborhood page, server-rendered (the building page's template for an area). The page
// itself is a lazy chunk; this file keeps only the loader and the head tags.
import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { getPlace } from "../features/dossier/fns";
import { placeHead, type PlaceResult } from "../features/dossier/PlaceRoute";

export const Route = createFileRoute("/n/$nta")({
  loader: ({ params }): Promise<PlaceResult> | PlaceResult =>
    /^[A-Z]{2}\d{2,4}$/.test(params.nta) ? getPlace({ data: { kind: "nta", id: params.nta } }) : { ok: true, v: { missing: true } },
  staleTime: 300_000,
  head: ({ loaderData, matches, params }) => placeHead(loaderData, "neighborhood", matches, `/n/${params.nta}`),
  component: lazyRouteComponent(() => import("../features/dossier/routes"), "NtaRoute"),
});
