// The owner network page's route component, loaded lazily with its own chunk.
import { getRouteApi } from "@tanstack/react-router";
import { Missing } from "../dossier/Page";
import type { NetworkView } from "../dossier/types";
import type { PageSeo } from "../seo/head";
import { OwnerPage } from "./OwnerPage";

export type NetworkResult =
  | {
      ok: true;
      v: NetworkView | { missing: "data" | "network" };
      seo?: PageSeo;
    }
  | { ok: false; error: string };

const o = getRouteApi("/o/$id");
export function OwnerRoute() {
  const res = o.useLoaderData() as NetworkResult;
  if (!res.ok)
    return (
      <Missing title="This owner network could not be read" body={res.error} />
    );
  if ("missing" in res.v) {
    if (res.v.missing === "data")
      return (
        <Missing
          title="Owner networks are not built yet"
          body="This server has no owner network files. Run bun pipeline owners:build, then reload."
        />
      );
    return (
      <Missing
        title="No owner network with this id"
        body="Networks are rebuilt when HPD registrations change, and a network can merge into another. Open a building to find its network."
      />
    );
  }
  return <OwnerPage v={res.v} />;
}
