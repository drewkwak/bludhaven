// The building page's route component, in its own module so place pages (/t, /n, /z) never load the
// building page's code, and the building page never loads theirs.
import { getRouteApi } from "@tanstack/react-router";
import { BuildingPage } from "./BuildingPage";
import { Missing } from "./Page";
import type { BuildingView } from "./types";
import type { PageSeo } from "../seo/head";

/** `seo` is built on the server with the page data, so the head code stays out of the client bundle. */
export type BuildingResult =
  | {
      ok: true;
      v: BuildingView | { missing: "data" | "lot" | "bad" };
      seo?: PageSeo;
    }
  | { ok: false; error: string };

const b = getRouteApi("/b/$bbl");
export function BuildingRoute() {
  const res = b.useLoaderData() as BuildingResult;
  const { bbl } = b.useParams();
  if (!res.ok)
    return <Missing title="This building could not be read" body={res.error} />;
  if ("missing" in res.v) {
    if (res.v.missing === "bad")
      return (
        <Missing
          title="That is not a tax lot number"
          body={`A BBL is ten digits: borough, five-digit block, four-digit lot, like 1-00835-0041. "${bbl}" is not one.`}
        />
      );
    if (res.v.missing === "data")
      return (
        <Missing
          title="Building pages are not built yet"
          body="This server has no building files. Run bun pipeline buildings:build, then reload."
        />
      );
    return (
      <Missing
        title="No tax lot with this number"
        body={`Lot ${bbl} is not in the city's tax lot file or in any record we load. It may have been merged or renumbered.`}
      />
    );
  }
  return <BuildingPage v={res.v} />;
}
