// /n/{nta}: the neighborhood page, server-rendered (the building page's template for an area).
// The router splits the page into its own chunk: preloaded when the page is served, fetched on
// demand on a client navigation. This file keeps the loader and the head tags.
import { createFileRoute } from "@tanstack/react-router";
import { getPlace } from "../features/dossier/fns";
import { placeHead, type PlaceResult } from "../features/dossier/PlaceRoute";
import { NtaRoute } from "../features/dossier/routes";
import { notFoundHeaders } from "../features/seo/status";

export const Route = createFileRoute("/n/$nta")({
  loader: ({ params }): Promise<PlaceResult> | PlaceResult =>
    /^[A-Z]{2}\d{2,4}$/.test(params.nta) ? getPlace({ data: { kind: "nta", id: params.nta } }) : { ok: true, v: { missing: true } },
  staleTime: 300_000,
  headers: ({ loaderData }) => notFoundHeaders(loaderData),
  head: ({ loaderData, matches, params }) => placeHead(loaderData, "nta", matches, `/n/${params.nta}`),
  component: NtaRoute,
});
