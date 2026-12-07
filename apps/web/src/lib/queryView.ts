// The map's half of a panel answer (lib/viewState): loaded with the first question, off the home view.
import { MAX_SEL, type Query, type ViewSearch } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";

const AREA = new Set(["tract", "nta", "zip"]);

/**
 * What the map shows for a grammar query, so the map and the panel describe the same thing: the
 * places it is about are selected (or, for a borough, focused), and a single dataset it measures
 * colors the map when that dataset is a published map layer.
 */
export function viewOfQuery(q: Query, published: Record<string, unknown>): Partial<ViewSearch> {
  const out: Partial<ViewSearch> = {};
  const areas = q.entities.filter((e) => AREA.has(e.kind));
  const borough = q.entities.find((e) => e.kind === "borough");
  // A verdict on one place the city splits in parts ("is Bushwick safe": two neighborhoods, compared
  // with the city) focuses the whole place, not a comparison of its parts (QA-92, QA-93).
  const whole = q.op === "compare" && q.entities.some((e) => e.kind === "city");
  if (whole && areas.length > 1 && areas.every((e) => e.kind === "nta")) {
    out.focus = `nta:${areas.map((e) => e.id).join("+")}`;
    out.level = "nta";
  } else if (areas.length && areas.every((e) => e.kind === areas[0]!.kind)) {
    const kind = areas[0]!.kind as "tract" | "nta" | "zip";
    out.sel = areas.slice(0, MAX_SEL).map((e) => `${kind}:${e.id}`);
    out.level = kind;
  } else if (borough && q.entities.length === 1) {
    out.focus = `borough:${borough.id}`;
  }
  const ms = q.measures.filter((m): m is { dataset: string; cat?: string } => "dataset" in m);
  if (ms.length === 1 && q.measures.length === 1) {
    const [ds, sub] = ms[0]!.dataset.split(".") as [string, string | undefined];
    // Crime in the subway is a ranking of stations and lines with no map file of its own: the map
    // shows the subway, where each listed station opens.
    if (ds === "subwaycrime") out.layers = ["subwaymap", "boro"];
    // Restaurants by cuisine is a ranking with no map file of its own: the map shows the boroughs.
    else if (ds === "cuisines") out.layers = ["boro"];
    else if (ds !== "rent" && LAYER_INFO[ds]?.overlay && published[ds]) {
      out.layers = [ds, "boro"];
      out.lens = "amount";
      // The measure's category (`311x.noise`, or an explicit cat): the map draws it when the dataset has it.
      const cat = ms[0]!.cat ?? sub;
      if (cat) out.cat = cat;
    } else if (ds === "rent") out.lens = "amount";
  }
  return out;
}
