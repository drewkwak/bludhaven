// /park: the old street cleaning page. Street cleaning lives on the map now (ADR 0033), so a link or
// calendar reminder that still points here opens the map at the same spot, with the question kept.
import { createFileRoute, redirect } from "@tanstack/react-router";
import { parseAt } from "../features/park/at";

export const Route = createFileRoute("/park")({
  beforeLoad: ({ search }) => {
    const raw = search as Record<string, unknown>;
    const at = parseAt(raw.at);
    const q =
      typeof raw.q === "string" && raw.q && raw.q !== "loc" ? `&q=${encodeURIComponent(raw.q.slice(0, 200))}` : "";
    // The same links lib/parkAsk makes (curbMapHref), spelled out so this route stays tiny.
    const z = at ? `&z=18.00/${at[1].toFixed(4)}/${at[0].toFixed(4)}` : "";
    throw redirect({ href: `/?explore=1&layers=asp,boro${z}${q}`, statusCode: 301 });
  },
});
