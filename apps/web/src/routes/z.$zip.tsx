// /z/{zip}: the ZIP code page, server-rendered (the building page's template for an area). The page
// itself is a lazy chunk; this file keeps only the loader and the head tags.
import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { getPlace } from "../features/dossier/fns";
import { placeHead, type PlaceResult } from "../features/dossier/PlaceRoute";

export const Route = createFileRoute("/z/$zip")({
  loader: ({ params }): Promise<PlaceResult> | PlaceResult =>
    /^\d{5}$/.test(params.zip) ? getPlace({ data: { kind: "zip", id: params.zip } }) : { ok: true, v: { missing: true } },
  staleTime: 300_000,
  head: ({ loaderData, matches, params }) => placeHead(loaderData, "ZIP code", matches, `/z/${params.zip}`),
  component: lazyRouteComponent(() => import("../features/dossier/routes"), "ZipRoute"),
});
