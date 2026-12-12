// Pure builder for the guide pages' building lists (/rent-stabilized, /building-violations).
import { prettyAddress } from "../dossier/format";
import type { TopLots } from "../../lib/topLots";

export const GUIDE_LIST = 10;
export interface GuideRow { bbl: string; address: string; borough: string; n: number; of: number | null; }
export interface GuideData {
  open: GuideRow[];
  openAsOf: string | null;
  lost: GuideRow[];
  stabYears: [number, number] | null;
  stab: { lots: number; first: number; last: number } | null;
}
export type GuideHead = {
  measures?: { key: string; asOf?: string | null }[];
  rentstab?: { first: number; last: number; lots: number } | null;
};

export function guideOf(top: TopLots, h: GuideHead | undefined, borough: Record<string, string>): GuideData {
  const row = (bbl: string, a: string | null, n: number, of: number | null): GuideRow => ({
    bbl, address: prettyAddress(a) ?? bbl, borough: borough[bbl[0] ?? ""] ?? "", n, of,
  });
  const rs = h?.rentstab;
  return {
    open: top.most.slice(0, GUIDE_LIST).map(([bbl, a, units, open]) => row(bbl, a, open, units)),
    openAsOf: h?.measures?.find((x) => x.key === "hpdviol.open")?.asOf ?? null,
    lost: (top.stabLost ?? []).filter(([, , f, l]) => f > l).slice(0, GUIDE_LIST).map(([bbl, a, f, l]) => row(bbl, a, f - l, f)),
    stabYears: top.stabYears ?? null,
    stab: rs ? { lots: rs.lots, first: rs.first, last: rs.last } : null,
  };
}
