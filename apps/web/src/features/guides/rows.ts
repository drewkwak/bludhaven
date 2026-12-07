// The guide pages' building lists (/rent-stabilized, /building-violations), from the buildings
// set's top file (files.top) and headline. Pure: data.server.ts reads the files.
import { prettyAddress } from "../dossier/format";
import type { TopLots } from "../../lib/topLots";

/** How many buildings each list shows. */
export const GUIDE_LIST = 10;

export interface GuideRow {
  bbl: string;
  address: string;
  borough: string;
  /** Open violations (violations guide) or stabilized homes lost (stabilized guide). */
  n: number;
  /** Homes on the lot (violations), or stabilized homes on the first bill (stabilized). */
  of: number | null;
}

export interface GuideData {
  open: GuideRow[];
  /** When HPD's open-violation list was pulled (ISO), if the build says. */
  openAsOf: string | null;
  lost: GuideRow[];
  stabYears: [number, number] | null;
  /** Lots with stabilized homes on any tax bill, and the years the bills span. */
  stab: { lots: number; first: number; last: number } | null;
}

const addr = (bbl: string, a: string | null) => prettyAddress(a) ?? bbl;

export type GuideHead = {
  measures?: { key: string; asOf?: string | null }[];
  rentstab?: { first: number; last: number; lots: number } | null;
};

/** The lists from the top file and the set's headline. Pure, so it is tested without the bucket. */
export function guideOf(top: TopLots, h: GuideHead | undefined, borough: Record<string, string>): GuideData {
  const row = (bbl: string, a: string | null, n: number, of: number | null): GuideRow => ({
    bbl,
    address: addr(bbl, a),
    borough: borough[bbl[0] ?? ""] ?? "",
    n,
    of,
  });
  const rs = h?.rentstab;
  return {
    open: top.most.slice(0, GUIDE_LIST).map(([bbl, a, units, open]) => row(bbl, a, open, units)),
    openAsOf: h?.measures?.find((x) => x.key === "hpdviol.open")?.asOf ?? null,
    lost: (top.stabLost ?? [])
      .filter(([, , first, last]) => first > last)
      .slice(0, GUIDE_LIST)
      .map(([bbl, a, first, last]) => row(bbl, a, first - last, first)),
    stabYears: top.stabYears ?? null,
    stab: rs ? { lots: rs.lots, first: rs.first, last: rs.last } : null,
  };
}
