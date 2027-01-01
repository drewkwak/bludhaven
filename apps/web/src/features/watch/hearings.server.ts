// Upcoming OATH hearings on a lot's DOB summonses (ECB violations, dataset 6bgk-3dad), asked of
// NYC Open Data when a Watch email is written: the published sets don't carry hearing dates, and
// a hearing date matters most while it is ahead. Only summons numbers, dates and the city's
// description are read; respondent columns never are. Any failure means no "Coming up" section.
import type { Hearing } from "./digest";

const SODA = "https://data.cityofnewyork.us/resource/6bgk-3dad.json";

/** The dataset's lot columns: borough digit, block to 5 digits, lot to 4 ("02664", "0029"). */
export const ecbLot = (bbl: string) => ({ boro: bbl.slice(0, 1), block: bbl.slice(1, 6), lot: bbl.slice(6, 10) });

/** The query for a lot's hearings on or after a day (ISO). */
export function hearingsUrl(bbl: string, from: string): string {
  const { boro, block, lot } = ecbLot(bbl);
  const q = new URLSearchParams({
    $select: "ecb_violation_number,hearing_date,violation_description",
    $where: `boro='${boro}' AND block='${block}' AND lot='${lot}' AND hearing_date >= '${from.replace(/-/g, "")}'`,
    $order: "hearing_date",
    $limit: "20",
  });
  return `${SODA}?${q}`;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** The rows Open Data answered, as hearings; rows without a number or a date are dropped. */
export function hearingsOf(rows: unknown): Hearing[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((r: unknown) => {
    if (typeof r !== "object" || r === null) return [];
    const id = str(Reflect.get(r, "ecb_violation_number")).trim();
    const m = /^(\d{4})(\d\d)(\d\d)/.exec(str(Reflect.get(r, "hearing_date")));
    if (!id || !m) return [];
    const detail = str(Reflect.get(r, "violation_description")).replace(/\s+/g, " ").trim().slice(0, 300);
    return [{ id, date: `${m[1]}-${m[2]}-${m[3]}`, detail: detail || null }];
  });
}

export async function hearingsAt(bbl: string, from: string): Promise<Hearing[]> {
  try {
    const r = await fetch(hearingsUrl(bbl, from), {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    return r.ok ? hearingsOf(await r.json()) : [];
  } catch {
    return [];
  }
}
