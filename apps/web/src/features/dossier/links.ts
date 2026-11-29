// Internal links for the building and place pages: the lots next door on the block, and the
// places around a place. Pure, so tests can run them without a bucket.
import type { BlockFile } from "@bludhaven/schema/building";
import type { Places } from "../../lib/data";
import type { PlaceKind, PlaceView } from "./types";

/** Up to twelve other addressed lots on the block, the ones next to this lot in lot order. */
export function blockNeighbors(block: BlockFile, bbl: string): [string, string | null, number | null][] {
  const keys = Object.keys(block.lots).filter((k) => k === bbl || block.lots[k]!.a).sort();
  const i = keys.indexOf(bbl);
  const pick = keys.slice(Math.max(0, i - 6), i).concat(keys.slice(i + 1, i + 7));
  return pick.map((k) => [k, block.lots[k]!.a, block.lots[k]!.u]);
}

const KX = Math.cos((40.7 * Math.PI) / 180);
const dist2 = (a: [number, number], b: [number, number]) => ((a[0] - b[0]) * KX) ** 2 + (a[1] - b[1]) ** 2;
function nearest<T>(from: [number, number], items: [string, T, [number, number]][], n: number, skip?: (id: string) => boolean) {
  return items.filter(([id]) => !skip?.(id)).map((x) => [dist2(from, x[2]), x] as const).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]);
}

/** Where a place is, its borough, and the places its page links to (internal links for readers and crawlers). */
export function placeLinks(pl: Places, kind: PlaceKind, id: string): Pick<PlaceView, "at" | "borough" | "nearby"> {
  const ntas = Object.entries(pl.nta).map(([k, n]) => [k, n, [n[2], n[3]] as [number, number]] as [string, typeof n, [number, number]]);
  const zips = Object.entries(pl.zip ?? {}).map(([k, z]) => [k, z, [z[0], z[1]] as [number, number]] as [string, typeof z, [number, number]]);
  const ntaLink = ([k, n]: [string, [string, string, number, number], unknown], borough?: string | null) => ({ kind: "nta" as const, id: k, name: n[0], sub: n[1] !== borough ? n[1] : "neighborhood" });
  const zipLink = ([k]: [string, unknown, unknown]) => ({ kind: "zip" as const, id: k, name: `ZIP ${k}` });
  if (kind === "tract") {
    const t = pl.tract[id];
    if (!t) return {};
    const at: [number, number] = [t[3], t[4]];
    const siblings = Object.entries(pl.tract).filter(([k, x]) => x[1] === t[1] && k !== id).map(([k, x]) => [k, x, [x[3], x[4]]] as [string, typeof x, [number, number]]);
    return {
      at, borough: t[2],
      nearby: [
        ...nearest(at, siblings, 8).map(([k, x]) => ({ kind: "tract" as const, id: k, name: x[0].replace("Census tract", "Tract"), sub: "same neighborhood" })),
        ...nearest(at, ntas, 4, (k) => k === t[1]).map((x) => ntaLink(x, t[2])),
      ],
    };
  }
  if (kind === "nta") {
    const n = pl.nta[id];
    if (!n) return {};
    const at: [number, number] = [n[2], n[3]];
    return { at, borough: n[1], nearby: [...nearest(at, ntas, 8, (k) => k === id).map((x) => ntaLink(x, n[1])), ...nearest(at, zips, 4).map(zipLink)] };
  }
  const z = pl.zip?.[id];
  if (!z) return {};
  const at: [number, number] = [z[0], z[1]];
  const tracts = Object.entries(pl.tract).map(([k, x]) => [k, x, [x[3], x[4]]] as [string, typeof x, [number, number]]);
  const borough = nearest(at, tracts, 1)[0]?.[1][2] ?? null;
  return { at, borough, nearby: [...nearest(at, ntas, 6).map((x) => ntaLink(x, borough)), ...nearest(at, zips, 6, (k) => k === id).map(zipLink)] };
}

/** Worth knowing: the map of one measure (dataset or dataset.cat) with the place selected. */
export const worthHref = (level: string, id: string, m: string) => {
  const [ds, cat] = m.split(".");
  return `/?layers=${encodeURIComponent(ds!)},boro&level=${level}&sel=${level}:${encodeURIComponent(id)}${cat ? `&cat=${encodeURIComponent(cat)}` : ""}`;
};

const LANE_KEYS = new Set(["hpdviol", "hpdcomp", "litig", "bedbug", "rodent", "dobviol", "ecb", "dobcomp", "permits", "filings", "sales", "evict", "311"]);
/**
 * The building page opened on one lane of its strip: #lane-<key>, or #lane-hpdviol-c for class C
 * violations. The page lights that lane, names its months and scrolls to it (BuildingPage). A key
 * that isn't a lane ("rodent:active", a measure) opens on its lane's root, else on the whole strip.
 */
export function laneHref(bbl: string, lane?: string | null): string {
  if (lane === "hpdviol:C") return `/b/${bbl}#lane-hpdviol-c`;
  const root = lane?.split(/[:.]/)[0];
  return root && LANE_KEYS.has(root) ? `/b/${bbl}#lane-${root}` : `/b/${bbl}#strip`;
}

/** A map layer's lane on the building page, so a building opens on the records behind a place's count (QA-49). */
export const LAYER_LANE: Record<string, string> = {
  hpd: "hpdviol", hpdcomplaints: "hpdcomp", litigations: "litig", evictions: "evict", bedbugs: "bedbug", rodents: "rodent", dobviol: "dobviol", ecb: "ecb", sales: "sales",
};
/** The building page opened on the lane behind a map layer, else on its whole strip. */
export const layerLaneHref = (bbl: string, layer: string) => laneHref(bbl, LAYER_LANE[layer]);

/**
 * A "most active" row (HPD violations, else records of any kind) opened on the records behind its
 * number: the HPD violations lane when it has some, else the whole strip (QA-49).
 */
export const busiestHref = (bbl: string, hpd: number | null | undefined) => laneHref(bbl, hpd ? "hpdviol" : null);
