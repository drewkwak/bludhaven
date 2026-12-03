// What a count counts, in the page's language: "noise requests" for `requests.noise` in English,
// "quejas por ruido" in Spanish. The pipeline names each count's unit in English (the first part of
// a cube's measure, "inspections", "requests"); a unit with no entry keeps that English word.
// Every locale is listed, so adding one fails the typecheck until its words are written.
// Shared by the browser and the Ask server, so it imports no messages.
import { catName, isCatName } from "./catNames";
import type { Locale } from "./i18n";

const UNITS: Record<Locale, Readonly<Record<string, string>>> = {
  en: {},
  es: {
    affordable_units_started: "viviendas asequibles iniciadas",
    arrests: "arrestos",
    buildings: "edificios",
    cases: "casos",
    certificates: "certificados",
    complaints: "quejas",
    crimes: "delitos",
    events: "registros",
    filings: "solicitudes",
    graded_inspections: "inspecciones con calificación",
    incidents: "incidentes",
    inspections: "inspecciones",
    licenses: "licencias",
    lots: "lotes",
    "median rent": "renta mediana",
    permits: "permisos",
    permits_issued: "permisos emitidos",
    problems: "problemas",
    programs: "programas",
    records: "registros",
    requests: "solicitudes",
    residential_evictions: "desalojos residenciales",
    riders: "pasajeros",
    sales: "ventas",
    shootings: "tiroteos",
    storefronts: "locales comerciales",
    trees: "árboles",
    trips: "viajes",
    units: "viviendas",
    violations: "infracciones",
  },
};

/** A unit ("inspections", "residential_evictions") in the page's language, lowercase. */
export function unitWord(unit: string, l: Locale): string {
  const base = unit.split(".")[0]!;
  return UNITS[l][base] ?? UNITS[l][base.replace(/_/g, " ")] ?? base.replace(/_/g, " ");
}

/**
 * A count with its kind, as words inside a sentence. English puts the kind first ("noise
 * requests"); another language uses the category's own name when it has one ("quejas por ruido"),
 * else the unit with the published kind beside it ("inspecciones (Passed)").
 */
export function measureWords(ev: { unit: string; catLabel?: string }, l: Locale): string {
  if (l === "en") {
    const [base, ...rest] = ev.unit.split(/[._]/);
    const kind = (ev.catLabel ?? rest.join(" ")).replace(/[-_]+/g, " ").trim().toLowerCase();
    return kind && base && !kind.includes(base) ? `${kind} ${base}` : (base ?? ev.unit);
  }
  const unit = unitWord(ev.unit, l);
  if (!ev.catLabel) return unit;
  const named = isCatName(ev.catLabel, l) ? ev.catLabel : catName(ev.catLabel, l);
  return isCatName(named, l) ? named.charAt(0).toLowerCase() + named.slice(1) : `${unit} (${ev.catLabel})`;
}
