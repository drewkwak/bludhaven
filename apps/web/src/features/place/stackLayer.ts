// Stacked searches on one map: the first measure colors the place's tracts, the second is a dot at
// each tract's center sized by its rate, the third outlines the tracts in its top third. Pure, so
// the map, the legend and the tests read the same layer. A fourth measure stays side by side.
import { ink } from "@bludhaven/ui/tokens/ink";
import type { StackLayer } from "@bludhaven/map";
import type { Places } from "../../lib/data";
import type { MeasureSeries } from "../../lib/measures";

// Light-dark pairs (tokens/ink); the map takes the side for the theme on screen.
const P = ink;
/** The numbered chips' colors (Measures.tsx SERIES), so swatch 2 on a chip is the dots' color. */
export const STACK_COLORS = [P.overlay, P.change[6]!, P.change[0]!] as const;
export const STACK_ROLES = ["fill", "dots", "outline"] as const;

/** Rates above zero, split into even shares (zero is its own floor class). */
function fillOf(m: MeasureSeries): Record<string, string> {
  const ramp = P.count;
  const n = ramp.length - 1;
  const vals = m.tracts
    .map((x) => x.rate)
    .filter((v): v is number => v != null && v > 0)
    .sort((a, b) => a - b);
  const cuts =
    vals.length >= n ? Array.from({ length: n - 1 }, (_, i) => vals[Math.floor((vals.length * (i + 1)) / n)]!) : [];
  const out: Record<string, string> = {};
  for (const t of m.tracts) {
    const v = t.rate;
    out[t.id] =
      v == null
        ? P.noData
        : v <= 0
          ? ramp[0]!
          : cuts.length
            ? ramp[1 + cuts.filter((c) => v >= c).length]!
            : ramp[Math.min(n, 4)]!;
  }
  return out;
}

/** The tracts in a measure's top third by rate (ties at the cut are in). */
export function topThird(m: MeasureSeries): string[] {
  const rated = m.tracts.filter((t) => t.rate != null && t.rate > 0).sort((a, b) => b.rate! - a.rate!);
  if (!rated.length) return [];
  const cut = rated[Math.max(0, Math.ceil(m.tracts.length / 3) - 1)]?.rate ?? rated[rated.length - 1]!.rate!;
  return rated.filter((t) => t.rate! >= cut).map((t) => t.id);
}

/** What the map draws plus what the legend says about it. */
export interface StackView {
  layer: StackLayer;
  /** The first three measures in chip order: color, dots, outline. */
  measures: { no: number; text: string; color: string }[];
  /** "2022 to 2024". */
  span: string;
}

export function stackLayer(
  series: readonly (MeasureSeries | undefined)[],
  places: Places,
  source = "tract-2020",
): StackLayer {
  const [a, b, c] = series;
  const out: StackLayer = { source };
  if (a) out.fill = { colors: fillOf(a) };
  if (b)
    out.dots = {
      color: STACK_COLORS[1],
      points: b.tracts.flatMap((t) => {
        const at = places.tract[t.id];
        return at && t.rate != null ? [[at[3], at[4], t.rate, t.id] as [number, number, number, string]] : [];
      }),
    };
  if (c) out.outline = { color: STACK_COLORS[2], ids: topThird(c) };
  return out;
}
