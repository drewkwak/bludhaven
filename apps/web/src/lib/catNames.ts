// Category names from the published data ("Noise", "Failed for Rat Activity") in the page's
// language. The pipeline writes them in English; a name with no entry here keeps that English.
// Every locale is listed, so adding one fails the typecheck until its names are written.
import { getLocale, type Locale } from "./i18n";

const NAMES: Record<Locale, Readonly<Record<string, string>>> = {
  en: {},
  es: {
    // 311 complaint types (311x)
    Noise: "Quejas por ruido",
    "Illegal Parking": "Quejas por estacionamiento ilegal",
    "Heat/hot water": "Sin calefacción ni agua caliente",
    "Blocked Driveway": "Entradas bloqueadas",
    "Unsanitary condition": "Condiciones insalubres",
    "Request Large Bulky Item Collection": "Recolección de objetos grandes",
    Plumbing: "Problemas de plomería",
    "Water System": "Problemas con el agua",
    "Abandoned Vehicle": "Vehículos abandonados",
    "Street Condition": "Calles en mal estado",
    "Paint/plaster": "Pintura o yeso en mal estado",
    Other: "Otras quejas",
    // Rodent inspections
    "Failed for Rat Activity": "Inspecciones con actividad de ratas",
    Passed: "Inspecciones aprobadas",
    "Bait applied": "Visitas con cebo para ratas",
    "Monitoring visit": "Visitas de seguimiento",
    "Cleanup done": "Limpiezas realizadas",
    // NYPD complaint levels
    Felony: "Delitos graves",
    Misdemeanor: "Delitos menores",
    Violation: "Infracciones",
    // Collisions
    "Pedestrians injured": "Peatones heridos",
    "Cyclists injured": "Ciclistas heridos",
    "Motorists injured": "Ocupantes de vehículos heridos",
  },
};

/** A category's name in the page's language, or as published when it has none. */
export const catName = (label: string, l: Locale = getLocale()): string => NAMES[l][label] ?? label;

const OWN = Object.fromEntries(Object.entries(NAMES).map(([l, t]) => [l, new Set(Object.values(t))])) as Record<Locale, Set<string>>;

/** Whether a label is already one of this language's own names (not a published English one). */
export const isCatName = (label: string, l: Locale = getLocale()): boolean => OWN[l].has(label);
