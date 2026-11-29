// /b/{BBL}: the building page, server-rendered from one block file (C4 buildings). The page itself
// is a lazy chunk; this file keeps only the loader and the head tags.
import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { parseBbl } from "@bludhaven/schema/building";
import { buildingDescription, buildingTitle } from "../features/dossier/meta";
import { loadBuilding } from "../features/dossier/data.server";
import type { BuildingResult } from "../features/dossier/routes";

const getBuilding = createServerFn({ method: "GET" })
  .validator((bbl: string) => bbl)
  .handler(async ({ data: bbl }): Promise<BuildingResult> => {
    try {
      return { ok: true, v: await loadBuilding(bbl) };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  });

export const Route = createFileRoute("/b/$bbl")({
  loader: ({ params }): Promise<BuildingResult> | BuildingResult => {
    const bbl = parseBbl(params.bbl);
    return bbl ? getBuilding({ data: bbl }) : { ok: true, v: { missing: "bad" } };
  },
  staleTime: 300_000,
  head: ({ loaderData }) => {
    const v = loaderData?.ok && !("missing" in loaderData.v) ? loaderData.v : undefined;
    return {
      meta: v
        ? [{ title: `${buildingTitle(v)}, ${v.place.borough} · bludhaven` }, { name: "description", content: buildingDescription(v) }]
        : [{ title: "Building · bludhaven" }],
    };
  },
  component: lazyRouteComponent(() => import("../features/dossier/routes"), "BuildingRoute"),
});
