// The compare page's route component: its own chunk, so the map's first load carries none of it.
import { getRouteApi } from "@tanstack/react-router";
import { Missing } from "../dossier/Page";
import { m } from "../../paraglide/messages.js";
import { ComparePage } from "./ComparePage";
import type { CompareView } from "./data.server";
import type { CompareAt } from "./ComparePage";

export type CompareResult =
  { ok: true; v: CompareView | null } | { ok: false; error: string };

const r = getRouteApi("/compare");
export function CompareRoute() {
  const res = r.useLoaderData() as CompareResult;
  const search = r.useSearch() as { e: string; m: string; at?: CompareAt };
  if (!res.ok)
    return (
      <Missing title={m.side_cmp_unreadable()} body={res.error} />
    );
  return <ComparePage v={res.v} e={search.e} m={search.m} at={search.at} />;
}
