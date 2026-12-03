// Free help in the page's language: the kind chips, the kinds of place and the hours' "pantry" or
// "kitchen" are published in English by the help set. Notes the pipeline writes itself are
// translated sentence by sentence; a provider's own words (posted hours, a pantry's note) stay as
// published. Every locale is listed, so adding one fails the typecheck until its words are written.
import { HELP_LABEL, type HelpKind } from "@bludhaven/schema/help";
import { getLocale, type Locale } from "./i18n";

const KIND: Record<Locale, Record<HelpKind, string>> = {
  en: HELP_LABEL,
  es: {
    food: "Comida",
    health: "Salud",
    shelter: "Refugio",
    benefits: "Beneficios",
    wifi: "Wi-Fi",
    pets: "Mascotas",
    legal: "Ayuda legal",
    restrooms: "Baños",
  },
};

const WORDS: Record<Locale, Readonly<Record<string, string>>> = {
  en: {},
  es: {
    // Kinds of place
    "SNAP center": "Centro de SNAP",
    "Benefits Access Center": "Centro de Acceso a Beneficios",
    "Medicaid office": "Oficina de Medicaid",
    "Public hospital": "Hospital público",
    "Community health center": "Centro de salud comunitario",
    Library: "Biblioteca",
    LinkNYC: "LinkNYC",
    "Family Justice Center": "Centro de Justicia Familiar",
    "Drop-in center": "Centro de acogida",
    "Cooling center": "Centro de enfriamiento",
    "Food pantry": "Despensa de alimentos",
    "Soup kitchen": "Comedor comunitario",
    "Pantry and kitchen": "Despensa y comedor",
    // What a schedule is for
    Pantry: "Despensa",
    Kitchen: "Comedor",
    // Restroom places
    Park: "Parque",
    Plaza: "Plaza",
    "Public space": "Espacio público",
    Transit: "Transporte",
    Other: "Otro",
    // Notes the help set writes
    "Free Wi-Fi and computers": "Wi-Fi y computadoras gratis",
    "Free Wi-Fi, phone calls and charging": "Wi-Fi, llamadas y carga de teléfono gratis",
    "Showers, meals, a place to rest; help finding a bed":
      "Duchas, comidas, un lugar para descansar; ayuda para encontrar cama",
    "Free, confidential help with domestic and gender-based violence: legal help, counseling, safety planning":
      "Ayuda gratis y confidencial ante la violencia doméstica y de género: ayuda legal, consejería, plan de seguridad",
    "Walk in, any immigration status": "Sin cita, sea cual sea tu estatus migratorio",
    "Care whatever your insurance or immigration status; NYC Care if you can't get insurance":
      "Atención sin importar tu seguro o estatus migratorio; NYC Care si no puedes conseguir seguro",
    "Emergency room open 24 hours": "Sala de emergencias abierta las 24 horas",
    "Opens only when the city opens cooling centers in a heat emergency; call 311 to check":
      "Abre solo cuando la ciudad abre los centros de enfriamiento en una emergencia de calor; llama al 311 para confirmar",
    "Pets welcome": "Se admiten mascotas",
    "Wheelchair accessible": "Accesible en silla de ruedas",
  },
};

/** A help kind's chip label. */
export const helpKind = (kind: HelpKind, l: Locale = getLocale()) => KIND[l][kind];

/** A kind of place, a schedule's "Pantry" or a restroom's place type, or as published when it has no entry. */
export const helpWord = (word: string, l: Locale = getLocale()) => WORDS[l][word] ?? word;

/** A note, sentence by sentence; a sentence with no entry stays as published. */
export const helpNote = (note: string, l: Locale = getLocale()) =>
  l === "en"
    ? note
    : note
        .split(". ")
        .map((x) => helpWord(x, l))
        .join(". ");
