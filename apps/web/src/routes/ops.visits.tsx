// /ops/visits: the site's visitors, for its owner only. The Worker answers anyone else with a 404
// before the app draws anything (features/visits/visits.server.ts); the numbers come from
// /api/ops/visits behind the same gate.
import { createFileRoute } from "@tanstack/react-router";
import { VisitsPage } from "../features/visits/VisitsPage";

export const Route = createFileRoute("/ops/visits")({
  head: () => ({ meta: [{ title: "Visitors" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: VisitsPage,
});
