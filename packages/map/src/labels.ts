// Place-name labels, shared by the live map (DOM markers) and the map picture the stage shows
// before it, so the two set the same type in the same place. No MapLibre here: the first view
// imports this.
import palettes from "@bludhaven/ui/palettes.json";

const P = palettes.dark;

/** A crisp 3 px outline in the water color (paint-order puts it under the glyphs), not a soft
 * glow: it reads on the palest and the darkest tract alike, and never looks like a shadow. */
export function labelStyle(borough: boolean) {
  return {
    font: "600 12px/1 Inter,InterFallback,sans-serif",
    letterSpacing: borough ? ".28em" : ".01em",
    textTransform: borough ? ("uppercase" as const) : ("none" as const),
    color: borough ? P.labelBoroughSolid : P.labelSolid,
    whiteSpace: "nowrap" as const,
    pointerEvents: "none" as const,
    WebkitTextStroke: `3px ${P.labelHalo}`,
    paintOrder: "stroke fill",
  };
}

/** Borough names show below this zoom, neighborhood names above the second. */
export const LABEL_ZOOM = { boroughBelow: 12.4, placeAbove: 11.4 } as const;

/**
 * One label per name: a neighborhood split in two (East and West halves sharing a name) gets one
 * label at the middle of its parts instead of the same name twice.
 */
export function mergeLabels(labels: [number, string, number, number][]): [number, string, number, number][] {
  const by = new Map<string, { b: number; x: number; y: number; n: number }>();
  for (const [b, name, x, y] of labels) {
    const k = `${b}|${name}`;
    const g = by.get(k);
    if (g) { g.x += x; g.y += y; g.n += 1; } else by.set(k, { b, x, y, n: 1 });
  }
  return [...by.entries()].map(([k, g]) => [g.b, k.slice(k.indexOf("|") + 1), g.x / g.n, g.y / g.n]);
}
