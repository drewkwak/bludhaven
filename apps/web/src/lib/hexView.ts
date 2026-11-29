// The hex cells for one year as GeoJSON, with class breaks (ADR 0019). Its own chunk: only a
// view drawn as hex loads it.
import { hexFeatures, type HexFile } from "@bludhaven/schema/hex";
import type { HexView } from "./encoding";

/** Hex cells are many and mostly small: classes by quantiles weighted to the top, so only real clusters glow. */
export const HEX_QUANTILES = [0.35, 0.55, 0.72, 0.85, 0.93, 0.98] as const;
export function hexBreaks(values: number[]): number[] {
  const s = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (!s.length) return [];
  const out: number[] = [];
  for (const p of HEX_QUANTILES) {
    const v = Math.max(1, Math.round(s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]!));
    out.push(Math.max(v, (out[out.length - 1] ?? 0) + 1));
  }
  return out;
}
export const classOf = (v: number, breaks: readonly number[]) => {
  let k = 0;
  while (k < breaks.length && v >= breaks[k]!) k++;
  return k;
};

export function hexView(file: HexFile, key: string, year: number, period: string): HexView | undefined {
  const p = file.periods.indexOf(String(year));
  if (p < 0) return undefined;
  const fc = hexFeatures(file, [p]);
  fc.features = fc.features.filter((f) => f.properties.v > 0);
  const values = fc.features.map((f) => f.properties.v);
  const breaks = hexBreaks(values);
  return { key, width: file.width, period, fc, breaks, classes: values.map((v) => ({ k: classOf(v, breaks) })) };
}
