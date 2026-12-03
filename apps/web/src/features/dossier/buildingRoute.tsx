// The building page's route component, in its own module so place pages (/t, /n, /z) never load the
// building page's code, and the building page never loads theirs.
import { getRouteApi } from "@tanstack/react-router";
import { BuildingPage } from "./BuildingPage";
import { Missing } from "./Page";
import { m } from "../../paraglide/messages.js";
import type { BuildingView } from "./types";
import type { PageSeo } from "../seo/head";

/** `seo` is built on the server with the page data, so the head code stays out of the client bundle. */
export type BuildingResult = { ok: true; v: BuildingView | { missing: "data" | "lot" | "bad" }; seo?: PageSeo } | { ok: false; error: string };

const b = getRouteApi("/b/$bbl");
export function BuildingRoute() {
  const res = b.useLoaderData() as BuildingResult;
  const { bbl } = b.useParams();
  const { a, simple } = b.useSearch() as { a?: string; simple?: 1 };
  if (!res.ok) return <Missing title={m.bld_err_read()} body={res.error} />;
  if ("missing" in res.v) {
    if (res.v.missing === "bad") return <Missing title={m.bld_err_bad()} body={m.bld_err_bad_body({ bbl })} />;
    if (res.v.missing === "data") return <Missing title={m.bld_err_data()} body={m.bld_err_data_body()} />;
    return <Missing title={m.bld_err_lot()} body={m.bld_err_lot_body({ bbl })} />;
  }
  return <BuildingPage v={res.v} asked={a} simple={!!simple} />;
}

