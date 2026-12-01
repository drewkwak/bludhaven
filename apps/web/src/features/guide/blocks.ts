// The Skyline's block views: 311 requests in equal 250 m cells (the published hex bins, ADR 0019)
// instead of one figure per ZIP code, so the city shows its real grain. Three readings of the
// same cells:
//   changed   - one category's count, then against four years before; each cell rose or fell.
//   signature - each cell's most common kind of request, from the category files.
//   city      - every cell's count as a tower; a small share of cells holds half the requests.
// Only complete years are compared, so a year in progress never reads as a fall.
import type { DatasetManifest, RootManifest } from "@bludhaven/schema";
import { centerOf, radiusFor, type HexFile } from "@bludhaven/schema/hex";
import { loadManifest, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { nearest } from "./skylineData";

export type BlockForm = "changed" | "signature" | "city";

/** A measure the changed view can show: a category's hex file, or every request. */
export interface Measure {
  /** The hex file's category ("" is every request). */
  cat: string;
  label: string;
  /** The headline's subject: "No-heat complaints rose …". */
  title: string;
  /** Plural, as counted, for the tip and the question. */
  noun: string;
}
export const MEASURES: readonly Measure[] = [
  { cat: "heat-hot-water", label: "No heat", title: "No-heat complaints", noun: "heat and hot-water complaints" },
  { cat: "illegal-parking", label: "Parking", title: "Illegal parking complaints", noun: "illegal parking complaints" },
  { cat: "noise", label: "Noise", title: "Noise complaints", noun: "noise complaints" },
  { cat: "", label: "All 311", title: "311 requests", noun: "311 requests" },
];

/**
 * The signature's kinds: groups of the published categories. A cell's kind is the group with the
 * most requests there. "Other" (hundreds of small types) and retired types are left out, so a
 * kind always names something specific.
 */
export const KINDS = [
  { id: "noise", label: "Noise", cats: ["noise"] },
  { id: "cars", label: "Cars and parking", cats: ["illegal-parking", "blocked-driveway", "abandoned-vehicle"] },
  { id: "heat", label: "No heat", cats: ["heat-hot-water"] },
  {
    id: "repairs",
    label: "Building repairs",
    cats: ["unsanitary-condition", "plumbing", "paint-plaster", "door-window", "water-leak", "electric", "general"],
  },
  { id: "street", label: "Street and water", cats: ["street-condition", "water-system", "sewer"] },
] as const;
export type KindId = (typeof KINDS)[number]["id"];

export interface Block {
  lon: number;
  lat: number;
  /** Requests in the view's year (the changed view: the later year). */
  n: number;
  /** The changed view: the earlier year's count. */
  was?: number;
  /** The signature: index into KINDS, and that kind's count. */
  kind?: number;
  top?: number;
}

export interface Blocks {
  form: BlockForm;
  /** The year shown (the later year when comparing). */
  year: number;
  /** The changed view's earlier year. */
  from?: number;
  measure?: Measure;
  blocks: Block[];
  /** City-wide totals by year for each measure, for the change lines (first = `from`). */
  trend?: { measure: Measure; values: number[] }[];
  /** The signature: cells won by each kind. */
  wins?: number[];
  /** City: the fewest cells, as a share of all, that hold half the requests. */
  half?: number;
  total: number;
}

const fmt = (n: number) => n.toLocaleString("en-US");
const hexKey = (cat: string) => (cat ? `hex.250.${cat}` : "hex.250");
const loadHex = (path: string) => pubJson<HexFile>(path);

/** The last year with a whole year of records: a year in progress is left out. */
export function lastFullYear(periods: readonly string[], partial?: number): number {
  const ys = periods.map(Number).filter((y) => Number.isFinite(y) && y !== partial);
  return Math.max(...ys);
}

/** Each cell's centre and count for one period index. */
export function cellsOf(f: HexFile, p: number): { lon: number; lat: number; n: number }[] {
  const R = radiusFor(f.width);
  const P = f.periods.length;
  const out = [];
  for (let i = 0; i < f.cells.length / 2; i++) {
    const [lon, lat] = centerOf(f.cells[2 * i]! + f.q0, f.cells[2 * i + 1]! + f.r0, R);
    out.push({ lon, lat, n: f.n[i * P + p] ?? 0 });
  }
  return out;
}

/** Counts per cell for each period, keyed by the cell's absolute q,r, so several files line up. */
function byCell(f: HexFile): Map<string, number[]> {
  const P = f.periods.length;
  const m = new Map<string, number[]>();
  for (let i = 0; i < f.cells.length / 2; i++)
    m.set(`${f.cells[2 * i]! + f.q0},${f.cells[2 * i + 1]! + f.r0}`, f.n.slice(i * P, i * P + P));
  return m;
}

/** The fewest cells, as a share of all cells, that together hold `part` of the total. */
export function cellsHolding(counts: number[], part: number): number {
  const s = counts.filter((n) => n > 0).sort((a, b) => b - a);
  const all = s.reduce((a, n) => a + n, 0);
  if (!all) return 0;
  let acc = 0;
  for (let i = 0; i < s.length; i++) {
    acc += s[i]!;
    if (acc >= all * part) return (i + 1) / s.length;
  }
  return 1;
}

/** The kind with the most requests in a cell, or -1 when no kind has any. */
export function winner(counts: readonly number[]): number {
  let best = -1,
    v = 0;
  counts.forEach((n, i) => {
    if (n > v) {
      v = n;
      best = i;
    }
  });
  return best;
}

export async function loadBlocks(
  root: RootManifest,
  inline: Record<string, DatasetManifest>,
  form: BlockForm,
  measure: Measure = MEASURES[0]!,
): Promise<Blocks | undefined> {
  const m = await loadManifest(root, inline, "311x");
  const files = m?.files ?? {};
  const head = m?.headline as
    | { partialYear?: number; cityByCategory?: Record<string, number[]>; city?: { years: number[]; values: number[] } }
    | undefined;
  const partial = head?.partialYear;

  if (form === "changed") {
    const path = files[hexKey(measure.cat)];
    if (!path) return undefined;
    const f = await loadHex(path);
    const year = lastFullYear(f.periods, partial);
    const from = year - 4;
    const pz = f.periods.indexOf(String(year)),
      pa = f.periods.indexOf(String(from));
    if (pz < 0 || pa < 0) return undefined;
    const late = cellsOf(f, pz),
      early = cellsOf(f, pa);
    const blocks = late.map((c, i) => ({ ...c, was: early[i]!.n })).filter((c) => c.n + c.was >= 10);
    // City-wide lines from the manifest's own totals: the same numbers the rest of the app quotes.
    const years = head?.city?.years ?? [];
    const span = (vals: number[] | undefined) =>
      vals ? years.map((y, i) => (y >= from && y <= year ? vals[i]! : NaN)).filter((v) => Number.isFinite(v)) : [];
    const trend = MEASURES.filter((x) => files[hexKey(x.cat)])
      .map((x) => ({ measure: x, values: span(x.cat ? head?.cityByCategory?.[x.cat] : head?.city?.values) }))
      .filter((x) => x.values.length >= 2);
    return { form, year, from, measure, blocks, trend, total: blocks.reduce((a, c) => a + c.n, 0) };
  }

  if (form === "signature") {
    const kinds = KINDS.map((k) => k.cats.filter((c) => files[hexKey(c)]));
    const all = [...new Set(kinds.flat())];
    if (!all.length) return undefined;
    const loaded = new Map(await Promise.all(all.map(async (c) => [c, await loadHex(files[hexKey(c)]!)] as const)));
    const first = loaded.values().next().value!;
    const year = lastFullYear(first.periods, partial);
    const p = first.periods.indexOf(String(year));
    const R = radiusFor(first.width);
    const sums = new Map<string, number[]>();
    for (const [c, f] of loaded) {
      const ki = kinds.findIndex((ks) => ks.includes(c));
      const pi = f.periods.indexOf(String(year));
      if (pi < 0) continue;
      for (const [cell, ns] of byCell(f)) {
        let row = sums.get(cell);
        if (!row) sums.set(cell, (row = KINDS.map(() => 0)));
        row[ki]! += ns[pi] ?? 0;
      }
    }
    const wins = KINDS.map(() => 0);
    const blocks: Block[] = [];
    for (const [cell, row] of sums) {
      const n = row.reduce((a, x) => a + x, 0);
      const kind = winner(row);
      if (kind < 0 || n < 3) continue;
      const [q, r] = cell.split(",").map(Number) as [number, number];
      const [lon, lat] = centerOf(q, r, R);
      wins[kind]!++;
      blocks.push({ lon, lat, n, kind, top: row[kind]! });
    }
    return p < 0 ? undefined : { form, year, blocks, wins, total: blocks.reduce((a, c) => a + c.n, 0) };
  }

  const path = files[hexKey("")];
  if (!path) return undefined;
  const f = await loadHex(path);
  const year = lastFullYear(f.periods, partial);
  const blocks = cellsOf(f, f.periods.indexOf(String(year)))
    .filter((c) => c.n > 0)
    .sort((a, b) => b.n - a.n);
  return {
    form,
    year,
    blocks,
    half: cellsHolding(
      blocks.map((b) => b.n),
      0.5,
    ),
    total: blocks.reduce((a, c) => a + c.n, 0),
  };
}

/** "rose 58%" / "fell 12%" / "held steady", from the first and last values. */
export function moved(a: number, b: number): string {
  const p = Math.round((b / a - 1) * 100);
  return p === 0 ? "held steady" : p > 0 ? `rose ${p}%` : `fell ${-p}%`;
}

/** The kinds that won the most blocks, in words: "Cars and parking top 9,312 blocks, noise 2,140 …". */
export function leaders(wins: readonly number[]): string {
  const order = wins
    .map((n, i) => ({ n, i }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);
  const parts = order.map((x, j) =>
    j === 0 ? `${KINDS[x.i]!.label} top ${fmt(x.n)} blocks` : `${KINDS[x.i]!.label.toLowerCase()} ${fmt(x.n)}`,
  );
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}.` : `${parts[0] ?? ""}.`;
}

/** The place a cell reads as: its nearest neighborhood, and the nearest ZIP code to ask about. */
export function placeOf(places: Places, lon: number, lat: number): { near: string; zip?: string } {
  let zip: string | undefined,
    d = Infinity;
  const k = Math.cos((lat * Math.PI) / 180);
  for (const [z, [x, y]] of Object.entries(places.zip ?? {})) {
    const e = ((x - lon) * k) ** 2 + (y - lat) ** 2;
    if (e < d) {
      d = e;
      zip = z;
    }
  }
  return { near: nearest(places.nta, lon, lat), ...(zip ? { zip } : {}) };
}
