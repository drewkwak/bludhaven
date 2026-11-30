// "What sort of crimes" and "where did the murders happen" (Andrew, Nov 30): the crimes reported in
// a place by NYPD's offense type (the crimetypes set), and murders and shootings as dots at the
// locations NYPD publishes, which it generalizes to mid-block or the nearest intersection (the
// violence set). Pure: the question tests, the place's incidents and the dots.
import type { EntityRef } from "@bludhaven/schema";
import type { Places } from "./data";
import { pinPoints, type PinView } from "./kinds";
import { parseQuestion } from "./parse";

/** "What sort of crimes", "which kinds of crime", "crimes by type": a breakdown by offense. */
export const crimeKindsAsked = (q: string) =>
  /\b(sorts?|kinds?|types?) of (crimes?|offen[cs]es)\b|\bwhat crimes?\b|\bcrimes? by (type|kind|offen[cs]e)\b|\bbreak ?down of (the )?crimes?\b|\bmost common crimes?\b/i.test(
    q,
  );

export type Violence = "murder" | "shooting";
/** "Where did the murders happen", "shootings in Bed-Stuy": the incidents asked about. */
export function violenceAsked(q: string): Violence | undefined {
  if (/\b(murders?|murdered|homicides?|killings?)\b/i.test(q)) return "murder";
  if (/\b(shootings?|gunfire|gun violence|people shot)\b/i.test(q)) return "shooting";
  return undefined;
}

/** One incident in the violence set: kind, month, NYPD's generalized point, where it was. */
export interface Incident {
  t: Violence;
  /** "YYYY-MM". */
  m: string;
  x: number;
  y: number;
  pct?: number;
  tract?: string;
  nta?: string;
  /** The kind of place: Street, Home, Public housing, Park… */
  w?: string;
  io?: "inside" | "outside";
  /** 1 for a fatal shooting. */
  f?: 1;
  /** People shot, when more than one. */
  v?: number;
}
export interface ViolenceFile {
  v: number;
  as_of: string;
  from: number;
  through: Partial<Record<"murders" | "shootings", string>>;
  note?: string;
  incidents: Incident[];
}

/** The incidents of one kind inside the neighborhoods asked about (all of them for the city), newest first. */
export const incidentsIn = (all: readonly Incident[], t: Violence, ntas: readonly string[] | undefined) =>
  all.filter((r) => r.t === t && (!ntas || (!!r.nta && ntas.includes(r.nta)))).sort((a, b) => b.m.localeCompare(a.m));

/** Incidents per calendar year, from the first year on file to the latest. */
export function perYear(rows: readonly Incident[], from: number, last: number) {
  const out: { year: number; n: number }[] = [];
  for (let y = from; y <= last; y++) out.push({ year: y, n: 0 });
  for (const r of rows) {
    const x = out.find((o) => o.year === Number(r.m.slice(0, 4)));
    if (x) x.n++;
  }
  return out;
}

const MONTH = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
/** "2025-07" → "July 2025". */
export const monthOf = (m: string) => (/^\d{4}-\d{2}$/.test(m) ? MONTH.format(new Date(`${m}-15T00:00:00Z`)) : m);

/** Where an incident happened, in words: "Street, outside". */
export const placeOf = (r: Incident) => [r.w, r.io].filter(Boolean).join(", ") || "Kind of place not recorded";

export const WORDS: Record<Violence, { one: string; many: string; title: string }> = {
  murder: { one: "murder", many: "murders", title: "Murders" },
  shooting: { one: "shooting", many: "shootings", title: "Shootings" },
};

/** Incidents as dots, the latest year bright. */
export function violencePins(rows: readonly Incident[], t: Violence, where: string, from: number): PinView {
  const latest = rows[0]?.m.slice(0, 4) ?? "";
  const recent = rows.filter((r) => r.m.startsWith(latest)).length;
  const w = WORDS[t];
  return {
    label: w.title,
    caption: `${w.title}: one dot per ${w.one}, at the spot NYPD publishes${latest && Number(latest) > from ? `, bright for ${latest}` : ""}. Click one for its card.`,
    where,
    n: rows.length,
    legend: latest
      ? [
          { label: `In ${latest}`, n: recent, on: true },
          ...(Number(latest) > from
            ? [{ label: `${from} to ${Number(latest) - 1}`, n: rows.length - recent, on: false }]
            : []),
        ]
      : [],
    note: `Every ${w.one} NYPD recorded since ${from}, at the location NYPD publishes, which it moves to the middle of the block or the nearest intersection. Click a dot for its month and the kind of place.`,
    points: pinPoints(rows.map((r) => ({ lon: r.x, lat: r.y, on: r.m.startsWith(latest) }))),
    card: (i) => {
      const r = rows[i];
      if (!r) return undefined;
      const extra =
        t === "shooting"
          ? [r.f ? "Fatal" : "Not fatal", r.v && r.v > 1 ? `${r.v} people shot` : ""].filter(Boolean).join(" · ")
          : "";
      return { title: `${w.title.slice(0, -1)}, ${monthOf(r.m)}`, lines: [placeOf(r), ...(extra ? [extra] : [])] };
    },
  };
}

/**
 * The place asked about, whole. A records query carries one entity (C5), so a name over several
 * neighborhoods ("Bed-Stuy" is West and East) arrives as its first one; the question still names it
 * all, so when the question's place covers the entity, every neighborhood of it is used (QA, Nov 30).
 */
export function placeAsked(at: EntityRef[], q: string | undefined, places: Places | undefined): EntityRef[] {
  const e = at[0];
  if (!q || !places || at.length !== 1 || e?.kind !== "nta") return at;
  const p = parseQuestion(q, places).place;
  const ids = p?.kind === "nta" ? p.id.split("+") : [];
  return ids.length > 1 && ids.includes(e.id) ? ids.slice(0, 4).map((id) => ({ kind: "nta" as const, id })) : at;
}
