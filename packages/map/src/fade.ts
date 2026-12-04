// The margin fade (ADR 0019) as colors: each class color mixed toward the neutral color by the
// fade step's FADE_MIX. Shared by the live map and the server-drawn poster, so they match.
import { FADE_MIX } from "@bludhaven/schema/encoding";
import { PALETTES, type Palette } from "@bludhaven/ui/tokens/ink";

const rgb = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255] as const;
};
/** `t` of `a` and the rest of `b`, in sRGB. */
export function mixHex(a: string, b: string, t: number) {
  const x = rgb(a),
    y = rgb(b);
  return (
    "#" +
    x
      .map((v, i) =>
        Math.round(v * t + y[i]! * (1 - t))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

/** Colors in k × 4 + fade order: class 0 at each fade step, then class 1, and so on. */
export const fadeRamp = (ramp: readonly string[], neutral: string) =>
  ramp.flatMap((c) => FADE_MIX.map((t) => mixHex(c, neutral, t)));

/**
 * Hex cells in the count ramp, with the top class in the overlay ice: the ramp's own top is muted
 * for areas, and on equal cells only the real clusters (the top 2%) should catch the eye.
 */
export const hexRamp = (P: Palette = PALETTES.dark): string[] => [...P.count.slice(0, -1), P.overlay];

/**
 * The two-variable color (ADR 0019), 3 × 3 in a × 3 + b order. Light adds on the dark map: the
 * first measure pushes the neutral toward amber, the second toward ice, so an area high on both
 * reads near white and one low on both stays the neutral. Built from palette colors only. On the
 * light map the same sum runs toward the colors' own depth, so it stays inside 0 to 255.
 */
export function bivariateRamp(P: Palette = PALETTES.dark): string[] {
  const n = rgb(P.neutral),
    a = rgb(P.change[6]!),
    b = rgb(P.overlay);
  const out: string[] = [];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      out.push(
        "#" +
          n
            .map((v, c) =>
              Math.max(0, Math.min(255, Math.round(v + (i / 2) * (a[c]! - v) + (j / 2) * (b[c]! - v))))
                .toString(16)
                .padStart(2, "0"),
            )
            .join(""),
      );
  return out;
}
