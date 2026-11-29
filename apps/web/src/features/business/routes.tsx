// The business page's route component, loaded lazily with its own chunk.
import { getRouteApi } from "@tanstack/react-router";
import { Missing } from "../dossier/Page";
import { BusinessPage } from "./BusinessPage";
import type { BusinessResult } from "./types";

const r = getRouteApi("/biz/$id");
export function BusinessRoute() {
  const res = r.useLoaderData() as BusinessResult;
  if (!res.ok) return <Missing title="This business could not be read" body={res.error} />;
  if ("missing" in res.v) {
    if (res.v.missing === "data")
      return (
        <Missing
          title="Business records are not built yet"
          body="This server has no business files. Run bun pipeline sets:businesses, then reload."
        />
      );
    return (
      <Missing
        title="No business with this id"
        body="It may have closed for good or changed its records. Search for it by name with ⌘K."
      />
    );
  }
  return <BusinessPage v={res.v} />;
}
