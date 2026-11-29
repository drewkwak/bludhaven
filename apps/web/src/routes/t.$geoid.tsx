// /t/{geoid}: the census tract page, server-rendered (the building page's template for an area). The page
// itself is a lazy chunk; this file keeps only the loader and the head tags.
import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { getPlace } from "../features/dossier/fns";
import { placeHead, type PlaceResult } from "../features/dossier/PlaceRoute";

export const Route = createFileRoute("/t/$geoid")({
  loader: ({ params }): Promise<PlaceResult> | PlaceResult =>
    /^\d{11}$/.test(params.geoid) ? getPlace({ data: { kind: "tract", id: params.geoid } }) : { ok: true, v: { missing: true } },
  staleTime: 300_000,
  head: ({ loaderData, matches, params }) => placeHead(loaderData, "census tract", matches, `/t/${params.geoid}`),
  component: lazyRouteComponent(() => import("../features/dossier/routes"), "TractRoute"),
});
