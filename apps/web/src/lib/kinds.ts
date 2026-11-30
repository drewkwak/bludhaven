// Businesses of one DCWP license category as dots (ADR 0030: a list of places draws as dots, not as
// shading): the kinds file the businesses set publishes, as pins for the map, and what the list
// can't show. Pure, and loaded only with an answer about a category.
import type { KindEntry, KindRow } from "@bludhaven/schema/businesses";

export interface PinView {
  /** The category, as DCWP writes it. */
  label: string;
  rows: KindRow[];
  active: number;
  points: {
    type: "FeatureCollection";
    features: {
      type: "Feature";
      id: number;
      properties: { on: 0 | 1 };
      geometry: { type: "Point"; coordinates: [number, number] };
    }[];
  };
  /** What the license list misses, when it is known to miss a lot. */
  gap?: string;
}

/**
 * Categories whose license list undercounts the shops people mean. Most smoke and vape shops in
 * the city sell without a license (the Sheriff's and OCM's enforcement sweeps since 2023), so the
 * dots are the licensed ones only.
 */
const GAPS: [RegExp, string][] = [
  [
    /tobacco|cigarette/,
    "Licensed dealers only. Most smoke and vape shops in the city sell without a license, so many shops you would see on the street are not on this map.",
  ],
];

export function pinView(label: string, rows: KindRow[]): PinView {
  return {
    label,
    rows,
    active: rows.filter((r) => r[5]).length,
    points: {
      type: "FeatureCollection",
      features: rows.map((r, i) => ({
        type: "Feature",
        id: i,
        properties: { on: r[5] },
        geometry: { type: "Point", coordinates: [r[3], r[4]] },
      })),
    },
    gap: GAPS.find(([re]) => re.test(label.toLowerCase()))?.[1],
  };
}

/** The category a dcwp answer names, from the index's list (its key is the cube's category key). */
export const kindOf = (kinds: readonly KindEntry[] | undefined, cat: string | undefined) =>
  cat ? kinds?.find((k) => k[0] === cat) : undefined;
