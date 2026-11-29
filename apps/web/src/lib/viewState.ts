// One source of truth for the workspace: the URL. A new question replaces the whole view; it never
// patches the view before it. Only how the person likes to look at things carries over (dollars,
// the price index, classes, the rail, relief, map or table, and the camera). Everything that says
// what is being asked (place, measure, year, rank, steps, the grammar query, the question text)
// starts from the defaults, so nothing from the last question lingers on the map or in the panel.
import { DEFAULT_SEARCH, type Query, type ViewSearch } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";

/** The fields a new question keeps from the view before it: display preferences and the camera. */
export const KEPT = [
  "dollars",
  "cpi",
  "classes",
  "rail",
  "relief",
  "view",
  "z",
  "pitch",
  "bearing",
] as const satisfies readonly (keyof ViewSearch)[];

/** The view a new question starts from: the defaults, plus the person's display preferences. */
export function freshBase(prev: ViewSearch): ViewSearch {
  const out: ViewSearch = { ...DEFAULT_SEARCH, sel: [], layers: [...DEFAULT_SEARCH.layers], steps: [] };
  for (const k of KEPT) if (prev[k] !== undefined) (out as unknown as Record<string, unknown>)[k] = prev[k];
  return out;
}

/** The next view: a new question replaces it (fresh), a refinement (a chip, a year, a click) patches it. */
export function nextSearch(prev: ViewSearch, patch: Partial<ViewSearch>, fresh = false): ViewSearch {
  return { ...(fresh ? freshBase(prev) : prev), ...patch };
}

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
  if (areas.length && areas.every((e) => e.kind === areas[0]!.kind)) {
    const kind = areas[0]!.kind as "tract" | "nta" | "zip";
    out.sel = areas.slice(0, 4).map((e) => `${kind}:${e.id}`);
    out.level = kind;
  } else if (borough && q.entities.length === 1) {
    out.focus = `borough:${borough.id}`;
  }
  const ms = q.measures.filter((m): m is { dataset: string; cat?: string } => "dataset" in m);
  if (ms.length === 1 && q.measures.length === 1) {
    const [ds, sub] = ms[0]!.dataset.split(".") as [string, string | undefined];
    if (ds !== "rent" && LAYER_INFO[ds as keyof typeof LAYER_INFO]?.overlay && published[ds]) {
      out.layers = [ds as ViewSearch["layers"][number], "boro"];
      out.lens = "amount";
      // The measure's category (`311x.noise`, or an explicit cat): the map draws it when the dataset has it.
      const cat = ms[0]!.cat ?? sub;
      if (cat) out.cat = cat;
    } else if (ds === "rent") out.lens = "amount";
  }
  return out;
}
