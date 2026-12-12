// Shared cube quantile/break helpers and C3 cube encoding + upload loops.
import { BASES, encodeCube, type Basis } from "@bludhaven/schema";
import { putHashed } from "../publish/publish";
import type { Store } from "../publish/store";

export interface CubeYearData {
  year: number;
  value: Uint16Array;
  moe: Uint16Array;
  flags: Uint8Array;
}

/** Quantile at `p` (0..1) of a sorted array. */
export const quantile = (sorted: readonly number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))))] ?? 0;

/** Round a positive number to a clean legend step (nearest 1, 5, 50, 500, ...). */
export const nice = (v: number) => {
  if (v < 10) return Math.round(v);
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.round(v / (p / 2)) * (p / 2);
};

/** Six quantile breaks for a 7-class map legend, rounded to nice numbers (or a fixed step). */
export function niceBreaks(values: readonly number[], step?: number): number[] {
  const s = [...values].sort((a, b) => a - b);
  if (!s.length) return [];
  const r = step !== undefined && step > 0 ? (v: number) => Math.round(v / step) * step : nice;
  return [1, 2, 3, 4, 5, 6].map((i) => r(quantile(s, i / 7)));
}

/** Encode and upload a nominal series cube (and optional per-year slices) for a count/median cube. */
export async function writeNominalCube(
  store: Store,
  opts: { dir: string; name: string; nAreas: number; years: CubeYearData[]; withSlices?: boolean },
) {
  const { dir, name, nAreas, years, withSlices = true } = opts;
  const series = {
    nominal: await putHashed(
      store,
      dir,
      `${name}.series`,
      "bin",
      encodeCube({ kind: "series", basis: "nominal", dollarYear: 0, nAreas, years }),
    ),
  };
  const slices: Record<string, Record<string, string>> = {};
  if (withSlices)
    for (const y of years)
      slices[y.year] = {
        nominal: await putHashed(
          store,
          dir,
          `${name}.y${y.year}`,
          "bin",
          encodeCube({ kind: "slice", basis: "nominal", dollarYear: 0, nAreas, years: [y] }),
        ),
      };
  return { slices, series };
}

/** Encode and upload per-year slices and a series cube across every dollar basis (real-all, real-rent, nominal). */
export async function writeBasisCubes(
  store: Store,
  opts: { dir: string; name: string; nAreas: number; baseYear: number },
  buildYears: (basis: Basis) => CubeYearData[],
) {
  const { dir, name, nAreas, baseYear } = opts;
  const slices: Record<string, Record<string, string>> = {};
  const series: Record<string, string> = {};
  for (const basis of BASES) {
    const cy = buildYears(basis);
    const dollarYear = basis === "nominal" ? 0 : baseYear;
    for (const y of cy)
      (slices[y.year] ??= {})[basis] = await putHashed(
        store,
        dir,
        `${name}.y${y.year}.${basis}`,
        "bin",
        encodeCube({ kind: "slice", basis, dollarYear, nAreas, years: [y] }),
      );
    series[basis] = await putHashed(
      store,
      dir,
      `${name}.series.${basis}`,
      "bin",
      encodeCube({ kind: "series", basis, dollarYear, nAreas, years: cy }),
    );
  }
  return { slices, series };
}
