// Labels for PLUTO codes and months, shared by the building and place pages.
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
  "zh-hans": {
    A: "独户住宅", B: "双户住宅", C: "无电梯公寓楼", D: "有电梯公寓楼",
    E: "仓库", F: "工厂", G: "车库或加油站", H: "酒店", I: "医疗大楼", J: "剧院",
    K: "商店大楼", L: "阁楼式大楼", M: "宗教建筑", N: "收容机构或护理院", O: "办公大楼",
    P: "公共集会场所", Q: "公园或户外休闲场所", R: "共管公寓", S: "住宅商铺混合大楼",
    T: "交通设施", U: "公用设施", V: "空地", W: "学校或教育大楼", Y: "政府大楼", Z: "大楼",
  },
  "zh-hant": {
    A: "獨戶住宅", B: "雙戶住宅", C: "無電梯公寓樓", D: "有電梯公寓樓",
    E: "倉庫", F: "工廠", G: "車庫或加油站", H: "酒店", I: "醫療大樓", J: "劇院",
    K: "商店大樓", L: "閣樓式大樓", M: "宗教建築", N: "收容機構或護理院", O: "辦公大樓",
    P: "公共集會場所", Q: "公園或戶外休閒場所", R: "共管公寓", S: "住宅商鋪混合大樓",
    T: "交通設施", U: "公用設施", V: "空地", W: "學校或教育大樓", Y: "政府大樓", Z: "大樓",
  },
};
const COOP: Record<Locale, string> = { en: "co-op apartment building", es: "edificio de apartamentos en cooperativa", "zh-hans": "合作公寓楼", "zh-hant": "合作公寓樓" };
/** A co-op's building classes: residents own shares in the building (Fordham Hill, 2 Fifth Ave). */
export const coopClass = (c: string | null | undefined) => /^(C6|C8|D0|D4)$/i.test(c ?? "");
/** "C1" -> "walk-up apartment building", "D4" -> "co-op apartment building", in the page's language. */
export const buildingClass = (c: string | null | undefined) =>
  coopClass(c) ? COOP[getLocale()] : c ? CLASS[getLocale()][c[0]!.toUpperCase()] ?? null : null;

/** The word for a building of no known class, the fallback for buildingClass. */
const BUILDING: Record<Locale, string> = { en: "building", es: "edificio", "zh-hans": "大楼", "zh-hant": "大樓" };
export const buildingWord = () => BUILDING[getLocale()];

/** The indefinite article a kind of building takes: "an" office building, "una" casa; none in Chinese. */
export const kindArticle = (kind: string) => {
  const l = getLocale();
  if (l === "es") return /^(casa|fábrica|escuela|instalación)(\s|$)/.test(kind) ? "una" : "un";
  return l === "en" ? article(kind) : "";
};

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
  "zh-hans": {
    "1": "一至两户住宅", "2": "无电梯多户住宅", "3": "有电梯多户住宅", "4": "住宅商业混合",
    "5": "商业和办公", "6": "工业和制造业", "7": "交通和公用设施", "8": "公共设施和机构",
    "9": "开放空间和户外休闲", "10": "停车场", "11": "空地",
  },
  "zh-hant": {
    "1": "一至兩戶住宅", "2": "無電梯多戶住宅", "3": "有電梯多戶住宅", "4": "住宅商業混合",
    "5": "商業和辦公", "6": "工業和製造業", "7": "交通和公用設施", "8": "公共設施和機構",
    "9": "開放空間和戶外休閒", "10": "停車場", "11": "空地",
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
  "zh-hans": { north: "北", "north-east": "东北", east: "东", "south-east": "东南", south: "南", "south-west": "西南", west: "西", "north-west": "西北" },
  "zh-hant": { north: "北", "north-east": "東北", east: "東", "south-east": "東南", south: "南", "south-west": "西南", west: "西", "north-west": "西北" },
};
/** A compass side in the page's language: "north" in English, "norte" in Spanish. */
export const sideWord = (side: string) => SIDE[getLocale()][side] ?? side;

const GROUP: Record<Locale, Record<string, string>> = {
  en: {},
  es: { "Housing code": "Código de vivienda", Pests: "Plagas", Buildings: "Edificios", Ownership: "Propiedad", Street: "Calle", Other: "Otros" },
  "zh-hans": { "Housing code": "住房法规", Pests: "虫害", Buildings: "大楼", Ownership: "产权", Street: "街道", Other: "其他" },
  "zh-hant": { "Housing code": "住房法規", Pests: "蟲害", Buildings: "大樓", Ownership: "產權", Street: "街道", Other: "其他" },
};
/** A record type's group, as the strip heads it, in the page's language. */
export const laneGroup = (g: string) => GROUP[getLocale()][g] ?? g;

/** Chinese counts money by 万 (ten thousand) and 亿 (a hundred million), in each script's letters. */
const WAN: Partial<Record<Locale, [string, string]>> = { "zh-hans": ["万", "亿"], "zh-hant": ["萬", "億"] };
/** Ten-thousands or hundred-millions for a Chinese page (v at least 10,000), else null. */
function wanAmount(v: number): string | null {
  const wan = WAN[getLocale()];
  if (!wan || v < 1e4) return null;
  const [n, u] = v >= 1e8 ? [v / 1e8, wan[1]] : [v / 1e4, wan[0]];
  return `${n >= 100 ? Math.round(n) : n.toFixed(n >= 10 ? 1 : 2).replace(/\.?0+$/, "")}${u}`;
}
/** Chinese money words for amounts written in words ("$4.11 billion"), else null. */
export const usdWanWords = (v: number) => {
  const wan = wanAmount(v);
  return wan === null ? null : m.bld_usd_wan({ n: wan });
};
/** $4.11B, $3.85M, $610k, $9,500; in Chinese $41.1亿, $385万, $61万, as Chinese papers write money. */
export function usdShort(v: number) {
  const wan = wanAmount(v);
  if (wan !== null) return `$${wan}`;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2).replace(/\.?0+$/, "")}B`;
  // $999,999 is "$1M", not "$1000k" (spot-check, Nov 30).
  if (v >= 1e6 || Math.round(v / 1e3) >= 1000) return `$${(v / 1e6).toFixed(v >= 1e7 ? 1 : 2).replace(/\.?0+$/, "")}M`;
  if (v >= 1e4) return `$${Math.round(v / 1e3)}k`;
  return usd(v);
}
