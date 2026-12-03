// The owner network page's route component, loaded lazily with its own chunk.
import { getRouteApi } from "@tanstack/react-router";
import { Missing } from "../dossier/Page";
import type { NetworkView } from "../dossier/types";
import type { PageSeo } from "../seo/head";
import { OwnerPage } from "./OwnerPage";
import { m } from "../../paraglide/messages.js";

export type NetworkResult = { ok: true; v: NetworkView | { missing: "data" | "network" }; seo?: PageSeo } | { ok: false; error: string };

const o = getRouteApi("/o/$id");
export function OwnerRoute() {
  const res = o.useLoaderData() as NetworkResult;
  if (!res.ok) return <Missing title={m.side_owner_unreadable()} body={res.error} />;
  if ("missing" in res.v) {
    if (res.v.missing === "data") return <Missing title={m.side_owner_unbuilt()} body={m.side_owner_unbuilt_body()} />;
    return <Missing title={m.side_owner_missing()} body={m.side_owner_missing_body()} />;
  }
  return <OwnerPage v={res.v} />;
}
