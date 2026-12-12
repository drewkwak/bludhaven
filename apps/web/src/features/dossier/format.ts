// Labels for PLUTO codes, months, addresses, owners, and localized lists.
import { monthOf } from "@bludhaven/schema/building";
import { usd } from "@bludhaven/schema/format";
import { article } from "../../lib/article";
import { getLocale, intlLocale, type Locale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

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
export const coopClass = (c: string | null | undefined) => /^(C6|C8|D0|D4)$/i.test(c ?? "");
export const buildingClass = (c: string | null | undefined) =>
  coopClass(c) ? COOP[getLocale()] : c ? CLASS[getLocale()][c[0]!.toUpperCase()] ?? null : null;
export const buildingWord = () => (getLocale() === "es" ? "edificio" : "building");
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
export const landUse = (code: string | null | undefined) => (code ? LAND_USE[getLocale()][code] ?? null : null);

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const intlMonth = (month: "short" | "long", year: number, mo: number) =>
  new Date(Date.UTC(year, mo - 1, 15)).toLocaleDateString(intlLocale(), { month, year: "numeric", timeZone: "UTC" });
export const monthShort = (mo: number) => { const x = monthOf(mo); return getLocale() === "en" ? `${MON[x.month - 1]} ${x.year}` : intlMonth("short", x.year, x.month); };
export const monthLong = (mo: number) => { const x = monthOf(mo); return getLocale() === "en" ? `${MONTH[x.month - 1]} ${x.year}` : intlMonth("long", x.year, x.month); };

const STREET = /^(st|street|ave|av|avenue|rd|road|pl|place|dr|drive|ln|lane|ct|court|ter|terrace|blvd|boulevard|pkwy|parkway)$/;
const ABBR: Record<string, string> = { st: "Street", ave: "Avenue", av: "Avenue", rd: "Road", pl: "Place", blvd: "Boulevard", pkwy: "Parkway", dr: "Drive", ln: "Lane", ct: "Court", ter: "Terrace", hwy: "Highway", sq: "Square", e: "East", w: "West", n: "North", s: "South", bch: "Beach", plz: "Plaza", expy: "Expressway", tpke: "Turnpike" };
export const saint = (words: string[], i: number) =>
  /^st\.?$/i.test(words[i] ?? "") && i > 0 && i < words.length - 1 && !(i > 1 && /^\d+(st|nd|rd|th)?$/i.test(words[i - 1]!)) && /^\p{L}/u.test(words[i + 1]!) && !STREET.test(words[i + 1]!.toLowerCase());

export function prettyAddress(a: string | null | undefined) {
  if (!a) return null;
  const words = a.toLowerCase().replace(/\s+/g, " ").trim().split(" ");
  return words.map((w, i) => {
    if (/^\d+$/.test(w) && i > 0 && STREET.test(words[i + 1] ?? "")) {
      const n = Number(w), t = n % 100;
      return w + (t >= 11 && t <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th"));
    }
    if (/^\d+[a-z]?$/.test(w) || /^\d+-\d+$/.test(w)) return w.toUpperCase();
    if (saint(words, i)) return "Saint";
    const x = ABBR[w] && i > 0 ? ABBR[w] : w;
    return x.charAt(0).toUpperCase() + x.slice(1);
  }).join(" ");
}

const CODA = /^(?:[bcdfgklmnprstvwxz]|ck|ct|ft|ld|lf|lk|lm|lp|lt|lv|mb|mp|nd|ng|nk|nt|nch|nth|pt|rb|rc|rd|rf|rg|rk|rl|rm|rn|rp|rt|rch|rth|rst|sk|sp|st|xt|ch|sh|th|tch|ght|wn|wl|wd|ff|ll|ss|zz|dd|gg|tt|nn|mm|pp|rr)s?$/;
const acronym = (w: string) =>
  (/^[b-df-hj-np-tv-xz]{2,4}$/.test(w) && !/^(st|mt|ft|dr|jr|sr|mr|mrs|ms|mgmt|bldg|blvd|pl|rd|ln|ct|pkwy)$/.test(w)) ||
  (/^[aeiou][b-df-hj-np-tv-xz]{2,4}$/.test(w) && !CODA.test(w.slice(1)));

export function prettyOwner(o: string) {
  return o.trim().replace(/[\s,]*\b\d{2}-\d{7}\b/g, "").replace(/[,\s]+$/, "").toLowerCase().split(" ")
    .map((w) => (/^(llc|lp|llp|inc|nyc|ny|hdfc|ii|iii|iv|usa|nycha|l\.?p\.?|l\.l\.c\.?|l\.l\.p\.?|co-op)[,.]?$/.test(w) || acronym(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

export const NY_DATE = (iso: string) =>
  new Date(iso).toLocaleDateString(intlLocale(), { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" });

export function rentChange(a: { v: number | null; m: number | null }, b: { v: number | null; m: number | null }) {
  if (a.v == null || b.v == null || a.v === 0) return null;
  const moe = Math.sqrt((a.m ?? 0) ** 2 + (b.m ?? 0) ** 2);
  return { pct: (b.v / a.v - 1) * 100, diff: b.v - a.v, moe, clear: a.m != null && b.m != null && Math.abs(b.v - a.v) > moe };
}

export function ratioText(v: number | null, typical: number | null) {
  if (v == null || typical == null || typical <= 0) return null;
  const r = v / typical;
  if (Math.abs(r - 1) < 0.05) return "same";
  if (r === 0) return "none";
  return `${r >= 10 ? Math.round(r) : r < 0.1 ? r.toFixed(2).replace(/0$/, "") : r.toFixed(1)}×`;
}

export function niceStep(x: number) {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, x)));
  for (const step of [1, 2, 2.5, 5, 10]) if (step * p >= x) return step * p;
  return 10 * p;
}

const SIDE_ES: Record<string, string> = { north: "norte", "north-east": "noreste", east: "este", "south-east": "sureste", south: "sur", "south-west": "suroeste", west: "oeste", "north-west": "noroeste" };
const GROUP_ES: Record<string, string> = { "Housing code": "Código de vivienda", Pests: "Plagas", Buildings: "Edificios", Ownership: "Propiedad", Street: "Calle", Other: "Otros" };
export const sideWord = (side: string) => (getLocale() === "es" ? SIDE_ES[side] ?? side : side);
export const laneGroup = (g: string) => (getLocale() === "es" ? GROUP_ES[g] ?? g : g);

export function usdShort(v: number) {
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2).replace(/\.?0+$/, "")}B`;
  if (v >= 1e6 || Math.round(v / 1e3) >= 1000) return `$${(v / 1e6).toFixed(v >= 1e7 ? 1 : 2).replace(/\.?0+$/, "")}M`;
  if (v >= 1e4) return `$${Math.round(v / 1e3)}k`;
  return usd(v);
}

export function listOf(xs: readonly string[]): string {
  if (xs.length <= 1) return xs[0] ?? "";
  if (xs.length === 2) return m.bld_list_two({ a: xs[0]!, b: xs[1]! });
  return m.bld_list_many({ rest: xs.slice(0, -1).join(m.bld_list_sep()), last: xs.at(-1)! });
}
