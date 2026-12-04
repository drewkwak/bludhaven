// /t/{geoid}: the census tract page, server-rendered (the building page's template for an area).
// The router splits the page into its own chunk: preloaded when the page is served, fetched on
// demand on a client navigation. This file keeps the loader and the head tags.
import { createFileRoute } from "@tanstack/react-router";
import { getPlace } from "../features/dossier/fns";
import { placeHead, type PlaceResult } from "../features/dossier/PlaceRoute";
import { TractRoute } from "../features/dossier/routes";
import { notFoundHeaders } from "../features/seo/status";

export const Route = createFileRoute("/t/$geoid")({
  loader: ({ params }): Promise<PlaceResult> | PlaceResult =>
    /^\d{11}$/.test(params.geoid) ? getPlace({ data: { kind: "tract", id: params.geoid } }) : { ok: true, v: { missing: true } },
  staleTime: 300_000,
  headers: ({ loaderData }) => notFoundHeaders(loaderData),
  head: ({ loaderData, matches, params }) => placeHead(loaderData, "tract", matches, `/t/${params.geoid}`),
  component: TractRoute,
});
