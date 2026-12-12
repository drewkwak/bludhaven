// The home page's 311 table (Changed.tsx): the requests that moved most between the last complete
// year and four years before, from the 311 manifest's own citywide totals.
import { m } from "../../paraglide/messages.js";

/** The categories the table lists, in this order, where the manifest has them; then every request. */
const ROWS: { cat: string; label: () => string }[] = [
  { cat: "heat-hot-water", label: m.front_311_heat },
  { cat: "illegal-parking", label: m.front_311_parking },
  { cat: "abandoned-vehicle", label: m.front_311_abandoned },
  { cat: "water-system", label: m.front_311_water },
  { cat: "blocked-driveway", label: m.front_311_driveway },
  { cat: "noise", label: m.front_311_noise },
  { cat: "unsanitary-condition", label: m.front_311_unsanitary },
  { cat: "street-condition", label: m.front_311_street },
];

export interface Row {
  cat: string;
  label: string;
  /** One value per year, from `from` to `to`. */
  values: number[];
  first: number;
  last: number;
}

export interface Table {
  from: number;
  to: number;
  rows: Row[];
}

export type Head = {
  city?: { years: number[]; values: number[] };
  cityByCategory?: Record<string, number[]>;
  partialYear?: number | null;
};

/** One line's values from `from` to `to`, when it has every year and starts above zero. */
function spanOf(
  years: number[],
  vals: number[] | undefined,
  from: number,
  to: number,
): Omit<Row, "cat" | "label"> | undefined {
  if (!vals) return undefined;
  const values: number[] = [];
  years.forEach((y, i) => {
    const v = vals[i];
    if (y >= from && y <= to && v !== undefined && Number.isFinite(v)) values.push(v);
  });
  const [first] = values;
  const last = values.at(-1);
  if (values.length !== to - from + 1 || first === undefined || last === undefined || first <= 0) return undefined;
  return { values, first, last };
}

/** The table from the manifest's citywide totals: the last complete year against four before. */
export function tableOf(head: Head | undefined): Table | undefined {
  const years = head?.city?.years ?? [];
  const to = years.filter((y) => y !== head?.partialYear).at(-1);
  if (to === undefined) return undefined;
  const from = to - 4;
  const rows: Row[] = ROWS.flatMap((r) => {
    const line = spanOf(years, head?.cityByCategory?.[r.cat], from, to);
    return line ? [{ cat: r.cat, label: r.label(), ...line }] : [];
  });
  const all = spanOf(years, head?.city?.values, from, to);
  if (!rows.length || !all) return undefined;
  return { from, to, rows: [...rows, { cat: "", label: m.front_311_all(), ...all }] };
}

/** A row's change from its first year to its last, in whole percent. */
export const pctOf = (r: Pick<Row, "first" | "last">) => Math.round((r.last / r.first - 1) * 100);
