// The colored geography's layer stack: which layers are its own, and which others sit among them.
/** The colored geography's own layers, bottom to top; setActive swaps them together. */
export const AREA_LAYERS = ["tf", "tx", "p-wm", "p-tc", "p-nd", "edges", "hov", "hl", "selg", "sel"];

/** The other layers placed among the areas (under the hover line), in drawing order. */
export function layersOverAreas(order: string[]): string[] {
  const from = order.indexOf("tf");
  const to = order.indexOf("hov");
  if (from < 0 || to < 0) return [];
  return order.slice(from + 1, to).filter((l) => !AREA_LAYERS.includes(l));
}
