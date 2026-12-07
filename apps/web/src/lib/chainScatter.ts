// The chain's chart: the first measure against a later one, each area placed by its rank on both
// (features/place/ChainPanel).
import type { ChainGrain } from "@bludhaven/schema";
import type { ScatterData } from "./answer";
import type { ChainOut, Link } from "./chain";
import { lowerName } from "./lowerName";
import { percentRanks } from "./relate";
import { upperFirst } from "./titleCase";
import { m as msg } from "../paraglide/messages.js";

/** What the chart needs of a run chain: its level, its rows and each step's name. */
export interface Plotted {
  grain: ChainGrain;
  out: ChainOut;
  labels: string[];
}

/** The first measure against a later one, every area placed by its rank on both. */
export function scatterOf(r: Plotted, link: Link | undefined): ScatterData | undefined {
  if (!link || link.word === "too_few") return undefined;
  const pts = r.out.rows.flatMap((row) => {
    const x = row.vals[0],
      y = row.vals[link.step];
    return x == null || y == null ? [] : [{ row, x, y }];
  });
  const xs = percentRanks(pts.map((p) => p.x)),
    ys = percentRanks(pts.map((p) => p.y));
  return {
    kind: "scatter",
    level: r.grain,
    rho: link.rho,
    yLabel: lowerName(r.labels[link.step] ?? ""),
    xLabel: lowerName(r.labels[0] ?? ""),
    yUnit: "count",
    xUnit: "count",
    link: upperFirst(msg.ch_word({ word: link.word })),
    points: pts.map((p, i) => ({
      id: p.row.id,
      name: p.row.name,
      x: xs[i] ?? 0,
      y: ys[i] ?? 0,
      a: Math.round(p.y * 10) / 10,
      b: Math.round(p.x * 10) / 10,
    })),
  };
}
