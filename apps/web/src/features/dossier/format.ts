// Labels for PLUTO codes and months, shared by the building and place pages.
import { monthOf } from "@bludhaven/schema/building";
import { usd } from "@bludhaven/schema/format";
import { article } from "../../lib/article";
import { getLocale, intlLocale, type Locale } from "../../lib/i18n";

const CLASS: Record<Locale, Record<string, string>> = {
  en: {
    A: "one-family home", B: "two-family home", C: "walk-up apartment building", D: "elevator apartment building",
    E: "warehouse", F: "factory", G: "garage or gas station", H: "hotel", I: "health care building", J: "theater",
    K: "store building", L: "loft building", M: "religious building", N: "asylum or home", O: "office building",
    P: "place of public assembly", Q: "park or outdoor recreation", R: "condominium", S: "mixed residential and store building",
    T: "transportation facility", U: "utility", V: "vacant lot", W: "school or education building", Y: "government building", Z: "building",
  },
  es: {
    A: "casa de una familia", B: "casa de dos familias", C: "edificio de apartamentos sin ascensor", D: "edificio de apartamentos con ascensor",
    E: "almacén", F: "fábrica", G: "garaje o gasolinera", H: "hotel", I: "centro de salud", J: "teatro",
    K: "edificio comercial", L: "edificio de lofts", M: "edificio religioso", N: "asilo o residencia", O: "edificio de oficinas",
    P: "lugar de reunión pública", Q: "parque o área recreativa", R: "condominio", S: "edificio de viviendas con locales comerciales",
    T: "instalación de transporte", U: "instalación de servicios públicos", V: "lote vacío", W: "escuela o edificio educativo", Y: "edificio del gobierno", Z: "edificio",
  },
};
const COOP: Record<Locale, string> = { en: "co-op apartment building", es: "edificio de apartamentos en cooperativa" };
/** A co-op's building classes: residents own shares in the building (Fordham Hill, 2 Fifth Ave). */
export const coopClass = (c: string | null | undefined) => /^(C6|C8|D0|D4)$/i.test(c ?? "");
/** "C1" -> "walk-up apartment building", "D4" -> "co-op apartment building", in the page's language. */
export const buildingClass = (c: string | null | undefined) =>
  coopClass(c) ? COOP[getLocale()] : c ? CLASS[getLocale()][c[0]!.toUpperCase()] ?? null : null;

/** The word for a building of no known class, the fallback for buildingClass. */
export const buildingWord = () => (getLocale() === "es" ? "edificio" : "building");

/** The indefinite article a kind of building takes: "an" office building, "una" casa. */
export const kindArticle = (kind: string) =>
  getLocale() === "es" ? (/^(casa|fábrica|escuela|instalación)(\s|$)/.test(kind) ? "una" : "un") : article(kind);

const LAND_USE: Record<Locale, Record<string, string>> = {
  en: {
    "1": "One and two family", "2": "Multi-family walk-up", "3": "Multi-family elevator", "4": "Mixed residential and commercial",
    "5": "Commercial and office", "6": "Industrial and manufacturing", "7": "Transportation and utility", "8": "Public facilities and institutions",
    "9": "Open space and outdoor recreation", "10": "Parking", "11": "Vacant land",
  },
  es: {
    "1": "Una y dos familias", "2": "Multifamiliar sin ascensor", "3": "Multifamiliar con ascensor", "4": "Mixto residencial y comercial",
    "5": "Comercial y oficinas", "6": "Industrial y manufactura", "7": "Transporte y servicios públicos", "8": "Instalaciones públicas e instituciones",
    "9": "Espacios abiertos y recreación", "10": "Estacionamiento", "11": "Terreno vacío",
  },
};
/** PLUTO's land use code in words. */
export const landUse = (code: string | null | undefined) => (code ? LAND_USE[getLocale()][code] ?? null : null);

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** A month in another language, from Intl ("sept 2024", "septiembre de 2024"); English keeps its own spelling. */
const intlMonth = (month: "short" | "long", year: number, mo: number) =>
  new Date(Date.UTC(year, mo - 1, 15)).toLocaleDateString(intlLocale(), { month, year: "numeric", timeZone: "UTC" });
export const monthShort = (m: number) => { const x = monthOf(m); return getLocale() === "en" ? `${MON[x.month - 1]} ${x.year}` : intlMonth("short", x.year, x.month); };
export const monthLong = (m: number) => { const x = monthOf(m); return getLocale() === "en" ? `${MONTH[x.month - 1]} ${x.year}` : intlMonth("long", x.year, x.month); };

const STREET = /^(st|street|ave|av|avenue|rd|road|pl|place|dr|drive|ln|lane|ct|court|ter|terrace|blvd|boulevard|pkwy|parkway)$/;

/** "St" before a name (not last, not after a street number): Saint James, Saint Marks, Saint Nicholas. */
export const saint = (words: string[], i: number) =>
  /^st\.?$/i.test(words[i] ?? "") && i > 0 && i < words.length - 1 && !(i > 1 && /^\d+(st|nd|rd|th)?$/i.test(words[i - 1]!)) && /^\p{L}/u.test(words[i + 1]!) && !STREET.test(words[i + 1]!.toLowerCase());

/** DOF writes "350 5 AVENUE"; the page reads better as "350 5th Avenue". */
export function prettyAddress(a: string | null | undefined) {
  if (!a) return null;
  const words = a.toLowerCase().replace(/\s+/g, " ").trim().split(" ");
  return words.map((w, i) => {
    // A number right before a street word is an ordinal street name: "5 AVENUE", "33 ST".
    if (/^\d+$/.test(w) && i > 0 && STREET.test(words[i + 1] ?? "")) {
      const n = Number(w), t = n % 100;
      return w + (t >= 11 && t <= 13 ? "th" : n % 10 === 1 ? "st" : n % 10 === 2 ? "nd" : n % 10 === 3 ? "rd" : "th");
    }
    if (/^\d+[a-z]?$/.test(w) || /^\d+-\d+$/.test(w)) return w.toUpperCase();
    const ab: Record<string, string> = { st: "Street", ave: "Avenue", av: "Avenue", rd: "Road", pl: "Place", blvd: "Boulevard", pkwy: "Parkway", dr: "Drive", ln: "Lane", ct: "Court", ter: "Terrace", hwy: "Highway", sq: "Square", e: "East", w: "West", n: "North", s: "South", bch: "Beach", plz: "Plaza", expy: "Expressway", tpke: "Turnpike" };
    // "ST" before a name is Saint, not Street: "306 ST JAMES PL", "4 ST MARKS PL".
    if (saint(words, i)) return "Saint";
    const x = ab[w] && i > 0 ? ab[w] : w;
    return x.charAt(0).toUpperCase() + x.slice(1);
  }).join(" ");
}

/** Owner names arrive upper case; keep corporate suffixes upper case, the rest in title case. */
/** Initials kept in capitals: two to four letters with no vowel ("BPP", "PCV", "JMB"), but not the usual abbreviations ("St", "Mt", "Dr"). */
/**
 * Or a vowel then consonants no English word ends in ("ESRT", "IBM", "AHRC"), where a word would
 * end in a sound one can say ("Arts", "Elks", "Inch", "Own").
 */
const CODA = /^(?:[bcdfgklmnprstvwxz]|ck|ct|ft|ld|lf|lk|lm|lp|lt|lv|mb|mp|nd|ng|nk|nt|nch|nth|pt|rb|rc|rd|rf|rg|rk|rl|rm|rn|rp|rt|rch|rth|rst|sk|sp|st|xt|ch|sh|th|tch|ght|wn|wl|wd|ff|ll|ss|zz|dd|gg|tt|nn|mm|pp|rr)s?$/;
const acronym = (w: string) =>
  (/^[b-df-hj-np-tv-xz]{2,4}$/.test(w) && !/^(st|mt|ft|dr|jr|sr|mr|mrs|ms|mgmt|bldg|blvd|pl|rd|ln|ct|pkwy)$/.test(w)) ||
  (/^[aeiou][b-df-hj-np-tv-xz]{2,4}$/.test(w) && !CODA.test(w.slice(1)));

export function prettyOwner(o: string) {
  // A trailing comma in the city's spelling ("RED HOOK STORES,") doubled up in sentences; a federal tax
  // ID some filers type after the name ("EAST 149TH STREET PARTNERS 46-5019263") reads as noise.
  return o.trim().replace(/[\s,]*\b\d{2}-\d{7}\b/g, "").replace(/[,\s]+$/, "").toLowerCase().split(" ").map((w) => (/^(llc|lp|llp|inc|nyc|ny|hdfc|ii|iii|iv|usa|nycha|l\.?p\.?|l\.l\.c\.?|l\.l\.p\.?|co-op)[,.]?$/.test(w) || acronym(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
}

export const NY_DATE = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(), { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" });

/** Change between two ACS estimates and whether it is clear of the combined 90% margin. */
export function rentChange(a: { v: number | null; m: number | null }, b: { v: number | null; m: number | null }) {
  if (a.v == null || b.v == null || a.v === 0) return null;
  const moe = Math.sqrt((a.m ?? 0) ** 2 + (b.m ?? 0) ** 2);
  return { pct: (b.v / a.v - 1) * 100, diff: b.v - a.v, moe, clear: a.m != null && b.m != null && Math.abs(b.v - a.v) > moe };
}

/** A count against the typical place: "2.3×", "0.4×", "12×"; "same" within 5%; null with no typical. */
export function ratioText(v: number | null, typical: number | null) {
  if (v == null || typical == null || typical <= 0) return null;
  const r = v / typical;
  if (Math.abs(r - 1) < 0.05) return "same";
  if (r === 0) return "none";
  return `${r >= 10 ? Math.round(r) : r < 0.1 ? r.toFixed(2).replace(/0$/, "") : r.toFixed(1)}×`;
}

/** A round grid step at least x: 1, 2, 2.5 or 5 times a power of ten. */
export function niceStep(x: number) {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, x)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= x) return m * p;
  return 10 * p;
}

const SIDE: Record<Locale, Record<string, string>> = {
  en: {},
  es: { north: "norte", "north-east": "noreste", east: "este", "south-east": "sureste", south: "sur", "south-west": "suroeste", west: "oeste", "north-west": "noroeste" },
};
/** A compass side in the page's language: "north" in English, "norte" in Spanish. */
export const sideWord = (side: string) => SIDE[getLocale()][side] ?? side;

const GROUP: Record<Locale, Record<string, string>> = {
  en: {},
  es: { "Housing code": "Código de vivienda", Pests: "Plagas", Buildings: "Edificios", Ownership: "Propiedad", Street: "Calle", Other: "Otros" },
};
/** A record type's group, as the strip heads it, in the page's language. */
export const laneGroup = (g: string) => GROUP[getLocale()][g] ?? g;

/** $4.11B, $3.85M, $610k, $9,500. */
export function usdShort(v: number) {
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2).replace(/\.?0+$/, "")}B`;
  // $999,999 is "$1M", not "$1000k" (spot-check, Nov 30).
  if (v >= 1e6 || Math.round(v / 1e3) >= 1000) return `$${(v / 1e6).toFixed(v >= 1e7 ? 1 : 2).replace(/\.?0+$/, "")}M`;
  if (v >= 1e4) return `$${Math.round(v / 1e3)}k`;
  return usd(v);
}
