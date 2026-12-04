// Place-name labels, shared by the live map (DOM markers) and the map picture the stage shows
// before it, so the two set the same type in the same place. No MapLibre here: the first view
// imports this.
// Colors are light-dark() pairs (tokens/ink): the labels are page elements, so they follow the theme.
import { ink as P } from "@bludhaven/ui/tokens/ink";

/** A crisp 3 px outline in the water color (paint-order puts it under the glyphs), not a soft
 * glow: it reads on the palest and the darkest tract alike, and never looks like a shadow. */
export function labelStyle(borough: boolean) {
  return {
    font: "600 12px/1 Hanken,HankenFallback,sans-serif",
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

/** Room kept around a neighborhood name, in pixels, before another may sit beside it. */
export const LABEL_GAP = 4;
