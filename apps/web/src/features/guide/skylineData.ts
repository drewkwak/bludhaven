// The Skyline's numbers (ADR 0027): one measure by ZIP code, from its published cube, placed at
// each ZIP's center and named after the nearest neighborhood. One small cube (a few hundred bytes)
// and the places file the home page already loads. Each measure (a lens) is drawn the way its
// numbers read best: counts of requests rise as columns, crime, shootings and rats are dots (a glow
// would hide where incidents actually are), and rent lies flat as a surface of tiles.
import type { DatasetManifest, RootManifest } from "@bludhaven/schema";
import { CubeFlag, NO_VALUE } from "@bludhaven/schema";
import { loadCube, loadIds, loadManifest, type Places } from "../../lib/data";
import { intlLocale } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

export interface Column {
  zip: string;
  count: number;
  lon: number;
  lat: number;
  /** The nearest neighborhood's name, so a ZIP reads as a place. */
  near: string;
  /** At the source's top value ("$3,500 or more"): its true value is unknown, so it is never ranked. */
  capped?: true;
}

/**
 * How a lens draws: rising columns, dots, or flat tiles by ZIP code, or one of the block views
 * (blocks.ts), which draw 250 m cells instead of ZIP codes.
 */
export type Form = "columns" | "dots" | "tiles" | "changed" | "signature" | "city";
export const isBlockForm = (f: Form): f is "changed" | "signature" | "city" => f === "changed" || f === "signature" || f === "city";

export interface Lens {
  id: string;
  /** The switcher's word. */
  label: string;
  dataset: string;
  cube: string;
  form: Form;
  /** Plural, as counted: "311 requests". */
  noun: string;
  /** One of them, for the dot key: "shooting". */
  one: string;
  money?: boolean;
  /** The question a ZIP asks when clicked. */
  ask: (zip: string) => string;
}

export const LENSES: readonly Lens[] = [
  // 311 at the grain of the city (250 m cells, blocks.ts): what rose and fell, what each block
  // calls about, and how few blocks carry the load. They replace counts per ZIP code, which hid all three.
  { id: "changed", get label() { return msg.side_city_lens_changed(); }, dataset: "311x", cube: "", form: "changed", get noun() { return msg.side_city_noun_311(); }, one: "request", ask: (z) => `311 complaints in ${z}` },
  { id: "signature", get label() { return msg.side_city_lens_signature(); }, dataset: "311x", cube: "", form: "signature", get noun() { return msg.side_city_noun_311(); }, one: "request", ask: (z) => `311 complaints in ${z}` },
  { id: "city", get label() { return msg.side_city_lens_city(); }, dataset: "311x", cube: "", form: "city", get noun() { return msg.side_city_noun_311(); }, one: "request", ask: (z) => `311 complaints in ${z}` },
  { id: "crime", get label() { return msg.side_city_lens_crime(); }, dataset: "nypd", cube: "nypd.zip.2020", form: "dots", get noun() { return msg.side_city_noun_crime(); }, one: "crime", ask: (z) => `crime in ${z}` },
  { id: "shootings", get label() { return msg.side_city_lens_shootings(); }, dataset: "shootings", cube: "shootings.zip.2020", form: "dots", get noun() { return msg.side_city_noun_shootings(); }, one: "shooting", ask: (z) => `shootings in ${z}` },
  { id: "rats", get label() { return msg.side_city_lens_rats(); }, dataset: "rodents", cube: "rodents.zip.2020.failed-for-rat-activity", form: "dots", get noun() { return msg.side_city_noun_rats(); }, one: "inspection that found rats", ask: (z) => `rat inspections in ${z}` },
  { id: "rent", get label() { return msg.side_city_lens_rent(); }, dataset: "rent", cube: "acs5.zip.2020", form: "tiles", get noun() { return msg.side_city_noun_rent(); }, one: "ZIP", money: true, ask: (z) => `median rent in ${z}` },
];

/** Dots drawn at most, city-wide: past it one dot stands for several. */
export const MAX_DOTS = 2400;
/** How many records one dot stands for: 1, or a round number that keeps the city under MAX_DOTS. */
export function perDot(total: number): number {
  if (total <= MAX_DOTS) return 1;
  const raw = total / MAX_DOTS;
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((x) => x >= raw);
  return step ?? Math.ceil(raw / 1000) * 1000;
}

export interface SkylineData {
  lens: Lens;
  year: number;
  /** The years a survey covers, e.g. "2020–24", when the year is a survey's last. */
  period?: string;
  /** The last day the data covers, e.g. "Nov 28". */
  through?: string;
  total: number;
  /** Busiest first. */
  columns: Column[];
}

/** The nearest neighborhood center to a point (plain distance; the city is small enough). */
export function nearest(nta: Places["nta"], lon: number, lat: number): string {
  let best = "";
  let d = Infinity;
  const k = Math.cos((lat * Math.PI) / 180);
  for (const [name, , x, y] of Object.values(nta)) {
    const e = ((x - lon) * k) ** 2 + (y - lat) ** 2;
    if (e < d) {
      d = e;
      best = name;
    }
  }
  return best;
}

/** Turns one year's cube values into columns: real counts (value × scale), busiest first. */
export function columnsOf(ids: string[], values: ArrayLike<number>, scale: number, places: Places, flags?: ArrayLike<number>): Column[] {
  const out: Column[] = [];
  ids.forEach((zip, i) => {
    const v = values[i];
    const at = places.zip?.[zip];
    if (v === undefined || v === NO_VALUE || v <= 0 || !at) return;
    const capped = ((flags?.[i] ?? 0) & CubeFlag.topCoded) !== 0;
    out.push({ zip, count: v * scale, lon: at[0], lat: at[1], near: nearest(places.nta, at[0], at[1]), ...(capped ? { capped: true as const } : {}) });
  });
  return out.sort((a, b) => b.count - a.count);
}

export async function loadSkyline(
  root: RootManifest,
  inline: Record<string, DatasetManifest>,
  places: Places,
  lens: Lens = LENSES[0]!,
): Promise<SkylineData | undefined> {
  const m = await loadManifest(root, inline, lens.dataset);
  const c = m?.cubes[lens.cube];
  if (!m || !c) return undefined;
  // A whole cube has one file per year; a category's cube (noise, heat) keeps every year in one series.
  const sliced = Object.keys(c.slices ?? {});
  const years = (sliced.length ? sliced : Object.keys(c.periods ?? {})).map(Number);
  if (!years.length) return undefined;
  let year = Math.max(...years);
  const path = c.slices?.[year]?.nominal ?? c.series?.nominal;
  if (!path || !c.ids) return undefined;
  const [ids, cube] = await Promise.all([loadIds(c.ids), loadCube(path)]);
  // A series can end a year before its periods do (no records yet this year): take its last year.
  const at = cube.years.find((y) => y.year === year) ?? cube.years[cube.years.length - 1];
  const values = at?.value;
  if (!at || !values) return undefined;
  year = at.year;
  const columns = columnsOf(ids, values, c.scale ?? 1, places, at.flags);
  const w = m.watermark ? new Date(m.watermark) : undefined;
  const through =
    !lens.money && w && w.getUTCFullYear() === year
      ? // Spanish reads the month whole ("1 de diciembre"); English keeps "Dec 1".
        w.toLocaleDateString(intlLocale(), { month: intlLocale() === "en-US" ? "short" : "long", day: "numeric", timeZone: "UTC" })
      : undefined;
  const period = lens.money ? c.periods?.[year] : undefined;
  return { lens, year, through, ...(period ? { period } : {}), total: columns.reduce((a, x) => a + x.count, 0), columns };
}
