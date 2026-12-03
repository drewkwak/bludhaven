// The business page's route component, loaded lazily with its own chunk.
import { getRouteApi } from "@tanstack/react-router";
import { Missing } from "../dossier/Page";
import { BusinessPage } from "./BusinessPage";
import type { BusinessResult } from "./types";
import { m } from "../../paraglide/messages.js";

const r = getRouteApi("/biz/$id");
export function BusinessRoute() {
  const res = r.useLoaderData() as BusinessResult;
  if (!res.ok) return <Missing title={m.biz_unread()} body={res.error} />;
  if ("missing" in res.v) {
    if (res.v.missing === "data")
      return (
        <Missing
          title={m.biz_unbuilt()}
          body={m.biz_unbuilt_body()}
        />
      );
    return (
      <Missing
        title={m.biz_missing()}
        body={m.biz_missing_body()}
      />
    );
  }
  return <BusinessPage v={res.v} />;
}
