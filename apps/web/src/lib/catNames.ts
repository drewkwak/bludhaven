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
    "Heat/hot water": "Quejas por falta de calefacción o agua caliente",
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
    "Infraction": "Faltas",
    // 311 noise complaints by time of day
    Night: "Quejas de ruido de noche",
    Day: "Quejas de ruido de día",
    Unknown: "Sin dato",
    // Storefronts
    Vacant: "Locales vacíos",
    Occupied: "Locales ocupados",
    // Citi Bike trips
    Member: "Viajes de miembros",
    Casual: "Viajes ocasionales",
    // Certificates of occupancy
    "Major alteration (A1)": "Reformas mayores (A1)",
    "New building": "Edificios nuevos",
    // Street trees
    Good: "Árboles en buen estado",
    Fair: "Árboles en estado regular",
    Poor: "Árboles en mal estado",
    // Land use (tax lots)
    "One and two family": "Casas de una y dos familias",
    "Multi-family walk-up": "Edificios multifamiliares sin ascensor",
    "Multi-family elevator": "Edificios multifamiliares con ascensor",
    "Mixed residential and commercial": "Uso mixto, residencial y comercial",
    "Commercial and office": "Comercios y oficinas",
    "Industrial and manufacturing": "Industria y manufactura",
    "Transportation and utility": "Transporte y servicios públicos",
    "Public facilities and institutions": "Instalaciones públicas e instituciones",
    "Open space and outdoor recreation": "Espacios abiertos y recreación al aire libre",
    Parking: "Estacionamientos",
    "Vacant land": "Terrenos baldíos",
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
