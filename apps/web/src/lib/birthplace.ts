// Where New Yorkers born abroad were born (the birthplace set: ACS B05006, by neighborhood, borough
// and city), for "where do Dominicans live", "Bangladeshi neighborhoods", "immigrants in Jackson
// Heights" and "dónde viven los mexicanos". Counts of people born in a country, never a person, and
// never a person born here: the Census counts Puerto Rico and US-born children of immigrants as born
// in the United States. Small groups in small places are mostly margin of error, so each estimate
// carries how sure it is (`sureness`), and the panel and map leave out the ones too thin to read.
// Pure, so the panel and tests share it.
import type { EntityRef, Query } from "@bludhaven/schema";

/** [estimate, 90% margin of error]. */
export type EM = [number | null, number | null];
export interface BirthRow {
  pop: EM;
  /** Everyone born abroad. */
  fb: EM;
  /** Country index (in `countries`) -> [E, M]; countries with no one are absent. */
  c: Record<string, EM>;
}
export interface BirthplaceSet {
  vintage: string;
  /** "2020–2024". */
  years: string;
  countries: { key: string; name: string; region: string; other?: true }[];
  nta: Record<string, BirthRow>;
  borough: Record<string, BirthRow>;
  city: { nyc: BirthRow };
  /** The 2015–2019 estimates on today's neighborhoods (2010 tracts carried over by land share). */
  earlier?: {
    vintage: string;
    years: string;
    nta: Record<string, BirthRow>;
    borough: Record<string, BirthRow>;
    city: { nyc?: BirthRow };
  };
  /** 1-year estimates for the city and boroughs, oldest first (no 2020). */
  series: { year: number; borough: Record<string, BirthRow>; city: BirthRow }[];
}

/**
 * Countries as people name them: the set's key (the Census Bureau's name, slugged), the ISO code for
 * the name in the page's language (Intl.DisplayNames), and the words that mean people from there, in
 * English and Spanish. A word that is also a food or a language ("Chinese", "Mexican") is only read
 * beside people words (BIRTH_RE), never alone.
 */
export const COUNTRIES: readonly { key: string; iso: string; re: RegExp }[] = [
  {
    key: "dominican-republic",
    iso: "DO",
    re: /\b(dominican(s| republic)?|dominican[oa]s?|rep[uú]blica dominicana|quisqueyan[oa]s?)\b/i,
  },
  { key: "china", iso: "CN", re: /\b(china|chinese|chin[oa]s?)\b/i },
  { key: "jamaica", iso: "JM", re: /\b(jamaica|jamaicans?|jamaiquin[oa]s?)\b/i },
  { key: "mexico", iso: "MX", re: /\b(mexico|méxico|mexicans?|mexican[oa]s?)\b/i },
  { key: "guyana", iso: "GY", re: /\b(guyana|guyanese|guyanes[ae]s?|guyanés)\b/i },
  { key: "ecuador", iso: "EC", re: /\b(ecuador|ecuadorians?|ecuadoreans?|ecuatorian[oa]s?)\b/i },
  { key: "bangladesh", iso: "BD", re: /\b(bangladesh|bangladeshis?|bengalis?|banglades[ií]e?s?|bangladeshíes)\b/i },
  { key: "haiti", iso: "HT", re: /\b(haiti|haití|haitians?|haitian[oa]s?)\b/i },
  {
    key: "trinidad-and-tobago",
    iso: "TT",
    re: /\b(trinidad( and| y) tobago|trinidad|trinidadians?|trinis?|trinitenses?)\b/i,
  },
  { key: "india", iso: "IN", re: /\b(india|indians?|indi[oa]s de la india|hind[uú]es)\b/i },
  { key: "russia", iso: "RU", re: /\b(russia|rusia|russians?|rus[oa]s?)\b/i },
  { key: "colombia", iso: "CO", re: /\b(colombia|colombians?|colombian[oa]s?)\b/i },
  { key: "korea", iso: "KR", re: /\b((south )?korea|corea( del sur)?|koreans?|corean[oa]s?)\b/i },
  { key: "philippines", iso: "PH", re: /\b(philippines|filipinas|filipin[oa]s?|filipinas?)\b/i },
  { key: "ukraine", iso: "UA", re: /\b(ukraine|ucrania|ukrainians?|ucranian[oa]s?)\b/i },
  { key: "pakistan", iso: "PK", re: /\b(pakistan|pakist[aá]n|pakistanis?|paquist[aá]n|paquistan[ií]e?s?)\b/i },
  { key: "poland", iso: "PL", re: /\b(poland|polonia|polish|poles|polac[oa]s?)\b/i },
  { key: "el-salvador", iso: "SV", re: /\b(el salvador|salvadorans?|salvadoreñ[oa]s?|salvadoren[oa]s?)\b/i },
  { key: "italy", iso: "IT", re: /\b(italy|italia|italians?|italian[oa]s?)\b/i },
  { key: "honduras", iso: "HN", re: /\b(honduras|hondurans?|hondureñ[oa]s?|honduren[oa]s?)\b/i },
  { key: "guatemala", iso: "GT", re: /\b(guatemala|guatemalans?|guatemaltec[oa]s?)\b/i },
  { key: "peru", iso: "PE", re: /\b(peru|perú|peruvians?|peruan[oa]s?)\b/i },
  { key: "venezuela", iso: "VE", re: /\b(venezuela|venezuelans?|venezolan[oa]s?)\b/i },
  { key: "uzbekistan", iso: "UZ", re: /\b(uzbekistan|uzbekist[aá]n|uzbeks?|uzbek[oa]s?)\b/i },
  { key: "nepal", iso: "NP", re: /\b(nepal|nepalis?|nepalese|nepal[ií]e?s?)\b/i },
  { key: "nigeria", iso: "NG", re: /\b(nigeria|nigerians?|nigerian[oa]s?)\b/i },
  { key: "ghana", iso: "GH", re: /\b(ghana|ghanaians?|ghanes[ae]s?|ghan[eé]s)\b/i },
  { key: "egypt", iso: "EG", re: /\b(egypt|egipto|egyptians?|egipci[oa]s?)\b/i },
  { key: "yemen", iso: "YE", re: /\b(yemen|yemenis?|yemen[ií]e?s?)\b/i },
  { key: "israel", iso: "IL", re: /\b(israel|israelis?|israel[ií]e?s?)\b/i },
  { key: "ireland", iso: "IE", re: /\b(ireland|irlanda|irish|irlandes[ae]s?|irlandés)\b/i },
  {
    key: "united-kingdom",
    iso: "GB",
    re: /\b(united kingdom|uk|britain|reino unido|british|brits?|brit[aá]nic[oa]s?|england|english)\b/i,
  },
  { key: "germany", iso: "DE", re: /\b(germany|alemania|germans?|aleman(es|as?)|alemán)\b/i },
  { key: "france", iso: "FR", re: /\b(france|francia|french|frances[ae]s|francés)\b/i },
  { key: "greece", iso: "GR", re: /\b(greece|grecia|greeks?|grieg[oa]s?)\b/i },
  { key: "albania", iso: "AL", re: /\b(albania|albanians?|alban[eé]s|albanes[ae]s)\b/i },
  { key: "japan", iso: "JP", re: /\b(japan|jap[oó]n|japanese|japones[ae]s|japonés)\b/i },
  { key: "taiwan", iso: "TW", re: /\b(taiwan|taiw[aá]n|taiwanese|taiwanes[ae]s|taiwanés)\b/i },
  { key: "hong-kong", iso: "HK", re: /\b(hong kong(ers?)?|hongkoneses?)\b/i },
  { key: "vietnam", iso: "VN", re: /\b(vietnam|viet nam|vietnamese|vietnamitas?)\b/i },
  { key: "burma", iso: "MM", re: /\b(burma|myanmar|birmania|burmese|birman[oa]s?)\b/i },
  { key: "sri-lanka", iso: "LK", re: /\b(sri lanka|sri lankans?|ceilan[eé]s|esrilanqu[eé]s)\b/i },
  { key: "iran", iso: "IR", re: /\b(iran|ir[aá]n|iranians?|iran[ií]e?s?|persians?)\b/i },
  { key: "turkey", iso: "TR", re: /\b(turkey|t[uü]rkiye|turqu[ií]a|turkish|turks|turc[oa]s)\b/i },
  { key: "afghanistan", iso: "AF", re: /\b(afghanistan|afganist[aá]n|afghans?|afgan[oa]s?)\b/i },
  { key: "cuba", iso: "CU", re: /\b(cuba|cubans?|cuban[oa]s?)\b/i },
  { key: "barbados", iso: "BB", re: /\b(barbados|barbadians?|bajans?|barbadens[ea]s?)\b/i },
  { key: "grenada", iso: "GD", re: /\b(grenada|grenadians?|granadin[oa]s?)\b/i },
  {
    key: "st-vincent-and-the-grenadines",
    iso: "VC",
    re: /\b(st\.? vincent|saint vincent|vincentians?|san vicente)\b/i,
  },
  { key: "brazil", iso: "BR", re: /\b(brazil|brasil|brazilians?|brasileñ[oa]s?)\b/i },
  { key: "argentina", iso: "AR", re: /\b(argentina|argentinians?|argentines?|argentin[oa]s?)\b/i },
  { key: "chile", iso: "CL", re: /\b(chile|chileans?|chilen[oa]s?)\b/i },
  { key: "bolivia", iso: "BO", re: /\b(bolivia|bolivians?|bolivian[oa]s?)\b/i },
  { key: "panama", iso: "PA", re: /\b(panama|panamá|panamanians?|panameñ[oa]s?)\b/i },
  { key: "nicaragua", iso: "NI", re: /\b(nicaragua|nicaraguans?|nicaragüenses?|nicaraguenses?)\b/i },
  { key: "costa-rica", iso: "CR", re: /\b(costa rica|costa ricans?|costarricenses?)\b/i },
  { key: "canada", iso: "CA", re: /\b(canada|canadá|canadians?|canadienses?)\b/i },
  { key: "morocco", iso: "MA", re: /\b(morocco|marruecos|moroccans?|marroqu[ií]e?s?)\b/i },
  { key: "senegal", iso: "SN", re: /\b(senegal|senegalese|senegales[ae]s|senegalés)\b/i },
  { key: "ethiopia", iso: "ET", re: /\b(ethiopia|etiop[ií]a|ethiopians?|et[ií]opes?)\b/i },
  { key: "sierra-leone", iso: "SL", re: /\b(sierra leone|sierra leoneans?|sierraleon[eé]s)\b/i },
  { key: "liberia", iso: "LR", re: /\b(liberia|liberians?|liberian[oa]s?)\b/i },
  { key: "romania", iso: "RO", re: /\b(romania|rumania|rumanía|romanians?|ruman[oa]s?)\b/i },
  { key: "lebanon", iso: "LB", re: /\b(lebanon|l[ií]bano|lebanese|libanes[ae]s|libanés)\b/i },
  { key: "syria", iso: "SY", re: /\b(syria|siria|syrians?|siri[oa]s?)\b/i },
  { key: "indonesia", iso: "ID", re: /\b(indonesia|indonesians?|indonesi[oa]s?)\b/i },
  { key: "thailand", iso: "TH", re: /\b(thailand|tailandia|thais?|tailandes[ae]s|tailandés)\b/i },
  { key: "spain", iso: "ES", re: /\b(spain|españa|spaniards?|españoles|española?s?)\b/i },
  { key: "portugal", iso: "PT", re: /\b(portugal|portuguese|portugues[ae]s|portugués)\b/i },
  { key: "australia", iso: "AU", re: /\b(australia|australians?|australian[oa]s?)\b/i },
  { key: "kazakhstan", iso: "KZ", re: /\b(kazakhstan|kazajist[aá]n|kazakhs?|kazaj[oa]s?)\b/i },
  { key: "belarus", iso: "BY", re: /\b(belarus|bielorrusia|belarusians?|bielorrus[oa]s?)\b/i },
  { key: "armenia", iso: "AM", re: /\b(armenia|armenians?|armeni[oa]s?)\b/i },
];

/** Words that make a demonym mean people ("Dominican families", "Chinese immigrants", "barrios mexicanos"). */
const PEOPLE =
  "(?:people|persons|folks|immigrants?|migrants?|communit(?:y|ies)|neighbou?rhoods?|enclaves?|populations?|residents|families|new yorkers|americans|diaspora|areas?|part of (?:town|the city)|inmigrantes|comunidad(?:es)?|barrios?|gente|personas|familias|poblaci[oó]n|residentes)";
/** Verbs of where people are ("where do Dominicans live"). */
const WHERE =
  "(?:where (?:(?:do|does|did) |(?:are|is|live|lives) )?(?:the |most |all |a lot of |lots of )?|d[oó]nde (?:viven|est[aá]n|se concentran|hay) (?:los |las |m[aá]s )?)";
/** Immigration words that need no demonym ("immigrants in Queens", "foreign-born", "nacidos en el extranjero"). */
const IMMIGRANT_RE =
  /\b(immigra(nts?|tion)|emigra(nts?|tion)|foreign[- ]born|born (abroad|overseas|outside (?:the )?(?:us|u\.s\.?|united states|country))|place of birth|birthplace|countr(y|ies) (?:of origin|(?:do |did )?(?:new yorkers|people|immigrants|they)(?: \w+){0,2} (?:come|came|immigrate|move|moved) from)|where (?:do|did) (?:new yorkers|people|immigrants)(?: \w+){0,2} come from|inmigra(ntes?|ci[oó]n)|nacid[oa]s? (?:en el extranjero|fuera)|extranjer[oa]s?|pa[ií]s(?:es)? de (?:origen|nacimiento))\b/i;
/** Asks that are about immigration help or the law, which the help pages answer. */
const NOT_RE =
  /\b(help|services?|lawyers?|legal|attorneys?|clinics?|benefits?|aid|ice|deport\w*|visas?|green cards?|citizenship|naturali[sz]\w*|daca|asylum|shelters?|court|raids?|sanctuary|ayuda|abogad[oa]s?|servicios|asilo|refugio|ciudadan[ií]a|food|restaurants?|cuisine|takeout|delivery|bakery|bakeries|grocer\w*|markets?|dishes|dinner|lunch|comida|restaurantes?|panader[ií]as?|language|idioma|spoken|speak\w*|hablan?|american indians?|native americans?|indian food|barrio chino|chinatown)\b/i;

/** The country a question names, by the first one written (the set's key). */
export function countryAsked(q: string): { key: string; at: number; len: number } | undefined {
  let best: { key: string; at: number; len: number } | undefined;
  for (const c of COUNTRIES) {
    const m = c.re.exec(q);
    if (m && (!best || m.index < best.at)) best = { key: c.key, at: m.index, len: m[0].length };
  }
  return best;
}

/** A plural demonym is people by itself: "Dominicans in Washington Heights", "los mexicanos en Queens". */
const PLURAL_RE =
  /^(?:\w+(?:ans|ese|is|ish|ns|n[oa]s|eses|e[ñn][oa]s|ec[oa]s|ens|ses))\b(?!\s+(?:food|restaurants?|cuisine|language))/i;
const LIVE_RE = /\b(live|living|lives|settle\w*|concentrat\w*|in|viven|en)\b/i;
const FROM_RE = new RegExp(
  `\\b(?:${PEOPLE}|born|nacid[oa]s?|gente|personas)\\s+(?:(?:who (?:are|were|came|come) )?from|in|de|en)\\s+$`,
  "i",
);
const WHERE_END_RE = new RegExp(`${WHERE}$`, "i");
/** "barrios mexicanos", "comunidad dominicana": the people word first, as Spanish puts it. */
const PEOPLE_END_RE = new RegExp(`\\b${PEOPLE}\\s+(?:de\\s+)?$`, "i");
const PEOPLE_START_RE = new RegExp(`^\\s+${PEOPLE}\\b`, "i");

/** Whether a question asks where people born in a country live, or about immigrants in a place. */
export function birthAsked(q: string): boolean {
  if (NOT_RE.test(q)) return false;
  if (IMMIGRANT_RE.test(q)) return true;
  const c = countryAsked(q);
  if (!c) return false;
  const before = q.slice(0, c.at),
    word = q.slice(c.at, c.at + c.len),
    after = q.slice(c.at + c.len);
  // "Bangladeshi neighborhoods", "people from Jamaica", "born in Haiti", "where do Haitians live", "barrios mexicanos".
  if (PEOPLE_START_RE.test(after) || FROM_RE.test(before) || WHERE_END_RE.test(before) || PEOPLE_END_RE.test(before))
    return true;
  return PLURAL_RE.test(word + after) && LIVE_RE.test(after);
}

/** The question with the country taken out, for finding the place it names ("people from Jamaica" is not Jamaica, Queens). */
export function withoutCountry(q: string): string {
  const c = countryAsked(q);
  return c ? `${q.slice(0, c.at)} ${q.slice(c.at + c.len)}`.replace(/\s+/g, " ").trim() : q;
}

/** "Where do Dominicans live", "immigrants in Queens": the birthplace set, for a country or everyone born abroad. */
export function birthQuery(q: string, entities: EntityRef[] = []): Query | undefined {
  if (!birthAsked(q)) return undefined;
  const c = countryAsked(q);
  return {
    op: "rank",
    entities,
    time: { kind: "latest" },
    norm: { kind: "raw" },
    measures: [{ dataset: "birthplace", cat: c?.key ?? "all" }],
  };
}

/** How sure an estimate is, from its coefficient of variation (the margin over 1.645, over the estimate). */
export type Sureness = "sure" | "rough" | "thin";
export function sureness([e, m]: EM): Sureness {
  if (e == null || e <= 0) return "thin";
  if (m == null) return "sure";
  const cv = m / 1.645 / e;
  if (cv <= 0.3) return "sure";
  return cv <= 0.5 ? "rough" : "thin";
}

/** Sum estimates; the margin is the root of the summed squares. */
function addEM(xs: EM[]): EM {
  let e: number | null = 0,
    m2: number | null = 0;
  for (const [xe, xm] of xs) {
    e = e === null || xe === null ? null : e + xe;
    m2 = m2 === null || xm === null ? null : m2 + xm ** 2;
  }
  return [e, m2 === null ? null : Math.round(Math.sqrt(m2))];
}

/** Sum rows of several places ("Astoria" is two NTAs): margins add in quadrature. */
export function sumRows(rows: (BirthRow | undefined)[]): BirthRow | undefined {
  const have = rows.filter((r): r is BirthRow => r !== undefined);
  if (have.length <= 1) return have[0];
  const keys = new Set(have.flatMap((r) => Object.keys(r.c)));
  return {
    pop: addEM(have.map((r) => r.pop)),
    fb: addEM(have.map((r) => r.fb)),
    c: Object.fromEntries([...keys].map((k) => [k, addEM(have.map((r) => r.c[k] ?? [0, 0]))])),
  };
}

/** A share's 90% margin in points, by the Census Bureau's formula for a proportion. */
export function shareMoe([e, m]: EM, [pe, pm]: EM): number | undefined {
  if (e == null || m == null || pe == null || pe === 0 || pm == null) return undefined;
  const p = e / pe;
  const under = m ** 2 - p ** 2 * pm ** 2;
  return (Math.sqrt(under > 0 ? under : m ** 2 + p ** 2 * pm ** 2) / pe) * 100;
}

/** The earlier estimate when the change from it is clear: larger than the root of the summed squared margins (ADR 0009). */
export function clearWas([ne, nm]: EM, then: EM | undefined): number | undefined {
  if (!then) return undefined;
  const [te, tm] = then;
  if (ne == null || nm == null || te == null || tm == null) return undefined;
  return Math.abs(ne - te) > Math.sqrt(nm ** 2 + tm ** 2) ? te : undefined;
}

export interface Hood {
  id: string;
  n: number;
  moe: number | null;
  /** Share of everyone living there, 0–100. */
  pct: number;
  sure: Sureness;
  /** The 2015–2019 estimate, when the change is clear. */
  was?: number;
}

/** A row's count for a country index, or everyone born abroad. */
const pickEM = (r: BirthRow, i: number | "all"): EM | undefined => (i === "all" ? r.fb : r.c[i]);

/** Neighborhoods by how many people born in the country (index `i`, or everyone born abroad) live there, most first; thin estimates left out. */
export function hoodsOf(set: BirthplaceSet, i: number | "all", inside?: (id: string) => boolean): Hood[] {
  const out: Hood[] = [];
  for (const [id, r] of Object.entries(set.nta)) {
    const v = pickEM(r, i);
    const [n, moe] = v ?? [null, null];
    const pop = r.pop[0];
    if ((inside && !inside(id)) || !v || n == null || pop == null || pop === 0 || sureness(v) === "thin") continue;
    const t = set.earlier?.nta[id];
    const was = clearWas(v, t ? (pickEM(t, i) ?? [0, 0]) : undefined);
    out.push({ id, n, moe, pct: (n / pop) * 100, sure: sureness(v), ...(was === undefined ? {} : { was }) });
  }
  return out.sort((a, b) => b.n - a.n);
}

export interface CountryRow {
  i: number;
  key: string;
  name: string;
  n: number;
  moe: number | null;
  /** Share of everyone born abroad there, 0–100. */
  pct: number;
  sure: Sureness;
  was?: number;
}

/** Countries in a row, most first, with their share of everyone born abroad there; remainders ("Other Caribbean") left out. */
export function countriesIn(set: BirthplaceSet, row: BirthRow, thenRow?: BirthRow): CountryRow[] {
  const fb = row.fb[0] ?? 0;
  const out: CountryRow[] = [];
  for (const [k, v] of Object.entries(row.c)) {
    const i = Number(k),
      c = set.countries[i],
      n = v[0];
    if (!c || c.other === true || n == null || n <= 0) continue;
    const was = clearWas(v, thenRow ? (thenRow.c[i] ?? [0, 0]) : undefined);
    out.push({
      i,
      key: c.key,
      name: c.name,
      n,
      moe: v[1],
      pct: fb > 0 ? (n / fb) * 100 : 0,
      sure: sureness(v),
      ...(was === undefined ? {} : { was }),
    });
  }
  return out.sort((a, b) => b.n - a.n);
}

/** The year-by-year count, citywide or in a borough, for a country index or everyone born abroad. */
export function seriesOf(
  set: BirthplaceSet,
  i: number | "all",
  borough?: string,
): { year: number; n: number; moe: number | null }[] {
  return set.series.flatMap((s) => {
    const r = borough === undefined ? s.city : s.borough[borough];
    const v = r ? pickEM(r, i) : undefined;
    return v && v[0] != null ? [{ year: s.year, n: v[0], moe: v[1] }] : [];
  });
}

/** The set's index of a country key; a key the Bureau spells longer ("korea" for "korea-republic-of") by prefix. */
export function indexOf(set: Pick<BirthplaceSet, "countries">, key: string): number | undefined {
  const i = set.countries.findIndex((c) => c.key === key);
  if (i >= 0) return i;
  const j = set.countries.findIndex((c) => !c.other && (c.key.startsWith(`${key}-`) || key.startsWith(`${c.key}-`)));
  return j >= 0 ? j : undefined;
}

const names = new Map<string, Intl.DisplayNames>();
/** A country's name in the page's language ("República Dominicana"); the Census Bureau's name when there is no ISO code. */
export function countryName(set: Pick<BirthplaceSet, "countries">, i: number, locale: string): string {
  const c = set.countries[i];
  if (!c) return "";
  const iso = COUNTRIES.find((x) => x.key === c.key)?.iso;
  if (!iso || locale.startsWith("en")) return c.name;
  let dn = names.get(locale);
  if (!dn) {
    try {
      dn = new Intl.DisplayNames([locale], { type: "region" });
      names.set(locale, dn);
    } catch {
      return c.name;
    }
  }
  return dn.of(iso) ?? c.name;
}

/** The article a country's name takes inside a sentence ("born in the Dominican Republic"). */
const ARTICLE: Record<string, { en: string; es: string }> = {
  "dominican-republic": { en: "the", es: "la" },
  philippines: { en: "the", es: "" },
  "united-kingdom": { en: "the", es: "el" },
  netherlands: { en: "the", es: "los" },
  bahamas: { en: "the", es: "las" },
  "united-arab-emirates": { en: "the", es: "los" },
  "marshall-islands": { en: "the", es: "las" },
  "democratic-republic-of-congo": { en: "the", es: "la" },
  "west-indies": { en: "the", es: "las" },
};

/** A country's name as it reads inside a sentence, with its article where the language wants one. */
export function countryIn(set: Pick<BirthplaceSet, "countries">, i: number, locale: string): string {
  const name = countryName(set, i, locale);
  const a = ARTICLE[set.countries[i]?.key ?? ""];
  if (a === undefined) return name;
  // Chinese takes no article.
  if (!locale.startsWith("es") && !locale.startsWith("en")) return name;
  const the = locale.startsWith("es") ? a.es : a.en;
  return the === "" ? name : `${the} ${name}`;
}
