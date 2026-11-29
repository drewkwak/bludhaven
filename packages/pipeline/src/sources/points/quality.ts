// Quality rules for generated (tier 2) point sources: which column is a usable category, what a
// dataset is called, which catalog domain it belongs to, and whether it is still maintained.
// Pure functions, so the generator, the cube build and the tests share them.

/** Column names that are never a category: dates, times, identifiers, counts, amounts, geography. */
// Whole words of a snake_case name ("lat" must not match "violation", "tract" not "contract").
const WORDS = new Set([
  "date",
  "dt",
  "time",
  "hours",
  "hour",
  "year",
  "yr",
  "yearqtr",
  "month",
  "day",
  "period",
  "created",
  "edited",
  "updated",
  "expires",
  "expiration",
  "effective",
  "id",
  "ids",
  "uuid",
  "guid",
  "number",
  "no",
  "num",
  "nbr",
  "count",
  "total",
  "amount",
  "cost",
  "price",
  "value",
  "income",
  "revenue",
  "expense",
  "fee",
  "fees",
  "sqft",
  "sq",
  "ft",
  "area",
  "acres",
  "length",
  "width",
  "height",
  "pct",
  "percent",
  "rate",
  "ratio",
  "lat",
  "latitude",
  "lon",
  "long",
  "longitude",
  "lng",
  "x",
  "y",
  "coord",
  "coordinate",
  "coordinates",
  "geom",
  "geometry",
  "shape",
  "bbl",
  "bin",
  "block",
  "lot",
  "zip",
  "zipcode",
  "postcode",
  "council",
  "congressional",
  "congdist",
  "senate",
  "assembly",
  "district",
  "districtcode",
  "precinct",
  "census",
  "tract",
  "nta",
  "cb",
  "cd",
  "boro",
  "borough",
  "borocode",
  "county",
  "city",
  "state",
  "address",
  "street",
  "flag",
  "amt",
  "avg",
  "avgofvio",
  "key",
  "st",
  "bo",
  "bor",
  "corner",
  "stories",
  "seats",
  "generated",
  "calendar",
  "item",
  "actual",
  "measurement",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
  "years",
  "routeid",
  "enumber",
  "rangea",
  "initial",
  "liaison",
  "projectliaison",
  "name",
  "owner",
  "contact",
  "manager",
  "officer",
  "inspector",
  "attested",
  "signer",
  "employee",
  "comment",
  "comments",
  "notes",
  "note",
  "remarks",
  "narrative",
  "url",
  "link",
  "website",
  "user",
  "by",
  "seniors",
  "code",
  "accuracy",
  "start",
  "kgal",
  "sample",
  "fecal",
  "coliform",
  "model",
  "wednsday",
  "thurs",
  "tues",
]);
const SUBSTRINGS =
  /comparable_rental|femafld|outdoor_use|potable|kbtu|water_use|_computer|fuel_oil|months_in_use|swimming|constr_start|opening_hours|closing_hours|(mon|tue|wed|thu|fri|sat|sun)(day|hour)|^is_|^has_|[0-9]+$|description_long|name$|^(bronx|brooklyn|manhattan|queens|staten)/i;

export const badCategoryName = (name: string) =>
  SUBSTRINGS.test(name) ||
  name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .some((w) => WORDS.has(w));

const DATE_LIKE =
  /^\d{4}-\d{2}(-\d{2})?([T ][0-9:.]+)?$|^\d{1,2}\/\d{1,2}\/\d{2,4}|^\d{8}$/;
const NUMBER_LIKE = /^[-+$]?[\d,]+(\.\d+)?%?$/;

export interface CatJudgement {
  ok: boolean;
  why?: string;
}

/**
 * Whether the values a column actually holds read as categories. `cats` is every distinct value
 * with its count, largest first; `topK` is how many get their own cube.
 */
export function judgeCategories(
  cats: { c: string; n: number }[],
  topK: number,
): CatJudgement {
  const total = cats.reduce((a, r) => a + r.n, 0);
  if (!total || cats.length < 2) return { ok: false, why: "one value" };
  const share = (rx: RegExp) =>
    cats.filter((r) => rx.test(r.c.trim())).reduce((a, r) => a + r.n, 0) /
    total;
  if (share(DATE_LIKE) > 0.5) return { ok: false, why: "values are dates" };
  if (share(NUMBER_LIKE) > 0.5)
    return { ok: false, why: "values are numbers or codes" };
  const covered = cats.slice(0, topK).reduce((a, r) => a + r.n, 0) / total;
  // An identifier: almost every row has its own value, so the named categories cover little.
  if (cats.length > 50 && covered < 0.35)
    return {
      ok: false,
      why: `${cats.length} values, top ${topK} cover ${Math.round(covered * 100)}%`,
    };
  const unknown =
    cats
      .filter((r) => /^(unknown|n\/?a|none|null|-|)$/i.test(r.c.trim()))
      .reduce((a, r) => a + r.n, 0) / total;
  if (unknown > 0.8) return { ok: false, why: "mostly blank" };
  return { ok: true };
}

/** Portal metadata for one column, as /api/views/<id>.json gives it. */
export interface PortalCol {
  fieldName: string;
  dataTypeName: string;
  cachedContents?: {
    cardinality?: string | number;
    non_null?: string | number;
    null?: string | number;
    count?: string | number;
    top?: { item: unknown; count: string | number }[];
  };
}

/**
 * The portal's distinct-value count, or NaN when it is not real: on many tables the summary reports
 * the row count as the cardinality (a 4-value column on 55M rows says "cardinality: 54892926").
 */
export function portalCardinality(
  cc: NonNullable<PortalCol["cachedContents"]>,
) {
  const card = Number(cc.cardinality ?? NaN);
  const rows = Math.max(
    Number(cc.non_null ?? NaN) || 0,
    Number(cc.count ?? NaN) || 0,
  );
  return rows > 2000 && card >= rows ? NaN : card;
}

/** Portal-side check before anything is pulled: cardinality and coverage from the column summary. */
export function portalCategoryOk(col: PortalCol): boolean {
  const cc = col.cachedContents;
  if (!cc) return true;
  const card = portalCardinality(cc);
  if (Number.isFinite(card) && (card < 2 || card > 2000)) return false;
  const top = (cc.top ?? []).map((t) => ({
    c: t.item == null ? "" : String(t.item as string | number),
    n: Number(t.count) || 0,
  }));
  if (top.length >= 2) {
    const j = judgeCategories(top, top.length);
    if (!j.ok && j.why?.startsWith("values")) return false;
    const nonNull = Number(cc.non_null ?? NaN);
    // Unknown cardinality with a full top list (the portal lists 20) may be an identifier too.
    if (
      Number.isFinite(nonNull) &&
      nonNull > 0 &&
      (Number.isFinite(card) ? card > 50 : top.length >= 20)
    ) {
      const covered = top.slice(0, 6).reduce((a, r) => a + r.n, 0) / nonNull;
      if (covered < 0.35) return false;
    }
  }
  return true;
}

/** Hints for picking a category when the inventory named none that works. */
const CATEGORY_HINT =
  /(^|_)(type|category|class|classification|status|kind|program|service|violation|complaint|license|facility|use|group|level|grade|result|outcome|action|disposition|sector|industry|crime|offense|tenure)(_|$)/i;

export function fallbackCategory(
  cols: PortalCol[],
  blocked: (name: string) => boolean,
): string | undefined {
  const ok = cols.filter(
    (c) =>
      c.dataTypeName === "text" &&
      !c.fieldName.startsWith(":") &&
      CATEGORY_HINT.test(c.fieldName) &&
      !blocked(c.fieldName) &&
      !badCategoryName(c.fieldName) &&
      portalCategoryOk(c),
  );
  const card = (c: PortalCol) => {
    const n = c.cachedContents ? portalCardinality(c.cachedContents) : NaN;
    return Number.isFinite(n) ? n : c.cachedContents?.top?.length || 50;
  };
  // Prefer a modest number of values: easier to read as a legend than thirty near-duplicates.
  return ok.sort(
    (a, b) => Math.abs(Math.log(card(a) / 8)) - Math.abs(Math.log(card(b) / 8)),
  )[0]?.fieldName;
}

const DATE_HINT =
  /(created|issue|issued|received|inspection|open|start|filed|filing|report|incident|occur|award|approv|complet|certif|effective|record|violation|date)/i;

/** A calendar-date column when the inventory's choice is missing or untyped. */
export function fallbackDate(cols: PortalCol[]): string | undefined {
  const dates = cols.filter(
    (c) =>
      c.dataTypeName === "calendar_date" &&
      !c.fieldName.startsWith(":") &&
      !/expir|end|close|until|last_?mod|updated|edited/i.test(c.fieldName),
  );
  const fill = (c: PortalCol) => {
    const nn = Number(c.cachedContents?.non_null ?? NaN),
      nl = Number(c.cachedContents?.null ?? NaN);
    return Number.isFinite(nn) && Number.isFinite(nl) && nn + nl > 0
      ? nn / (nn + nl)
      : 0.5;
  };
  return dates
    .filter((c) => fill(c) >= 0.5)
    .sort(
      (a, b) =>
        Number(DATE_HINT.test(b.fieldName)) -
          Number(DATE_HINT.test(a.fieldName)) || fill(b) - fill(a),
    )[0]?.fieldName;
}

const ACRONYMS = [
  "NYC",
  "NYS",
  "NY",
  "DOB",
  "HPD",
  "DOE",
  "DOT",
  "DEP",
  "DSNY",
  "DOHMH",
  "DCWP",
  "DCA",
  "DCP",
  "DOF",
  "FDNY",
  "NYPD",
  "NYCHA",
  "MTA",
  "DMV",
  "SBS",
  "TLC",
  "OATH",
  "ECB",
  "LL84",
  "LL97",
  "LIHTC",
  "ADA",
  "HVAC",
  "EV",
  "LGBTQ",
  "ID",
  "II",
  "III",
  "IV",
  "K-12",
  "CUNY",
  "SUNY",
  "HRA",
  "DHS",
  "ACS",
  "DFTA",
  "DYCD",
  "EDC",
  "OTI",
  "DoITT",
  "BIC",
  "SCA",
  "UPK",
  "3-K",
  "CofO",
  "PLUTO",
  "GIS",
  "WiFi",
  "LinkNYC",
];
const ACRONYM_BY_LOWER = new Map(ACRONYMS.map((a) => [a.toLowerCase(), a]));

/** Sentence case for an all-caps value, keeping agency acronyms as they are written. */
export function sentenceCase(s: string) {
  if (s !== s.toUpperCase() || !/[A-Z]/.test(s)) return s;
  const lower = s.toLowerCase();
  const out = lower.charAt(0).toUpperCase() + lower.slice(1);
  return out.replace(
    /[A-Za-z0-9-]+/g,
    (w) => ACRONYM_BY_LOWER.get(w.toLowerCase()) ?? w,
  );
}

/** A readable dataset name: no underscores, no shouting, no "(INACTIVE)". */
export function cleanName(name: string) {
  let n = name.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  let historical = false;
  n = n
    .replace(
      /\s*\((inactive|historical|historic|archived?)\)\s*/gi,
      () => ((historical = true), " "),
    )
    .replace(/\s*-\s*(inactive|archived?)$/i, () => ((historical = true), ""))
    .trim();
  return sentenceCase(n) + (historical ? " (historical)" : "");
}

const ARCHIVED =
  /\((inactive|historical|historic|archived?)\)|\b(inactive|archived)\b/i;

/** Whether a dataset is no longer maintained: marked so in its name, or not touched in three years. */
export function isArchived(
  name: string,
  dataUpdated: string,
  now = new Date(),
) {
  if (ARCHIVED.test(name)) return true;
  const y = Number(dataUpdated.slice(0, 4));
  return Number.isFinite(y) && y > 1990 && now.getFullYear() - y >= 3;
}

const NAME_DOMAINS: [RegExp, string][] = [
  [
    /\b(dob|building|buildings|permit|certificate of occupancy|elevator|boiler|facade|lot|tax lot|zoning|property|condominium|assessment|pluto|demolition|construction|footprint|e-designation|landmark)\b/i,
    "buildings",
  ],
  [
    /\b(hpd|housing|affordable|rent|tenant|nycha|lihtc|homeless|shelter|eviction)\b/i,
    "housing",
  ],
  [
    /\b(nypd|crime|arrest|summons|shooting|fire|fdny|police|court|criminal|safety|emergency)\b/i,
    "safety",
  ],
  [
    /\b(school|doe|education|student|cuny|suny|college|pre-?k|3-k|library)\b/i,
    "education",
  ],
  [
    /\b(mta|bus|subway|transit|traffic|bridge|street|bike|parking|vehicle|dmv|tlc|taxi|crash|collision|ferry|pedestrian|sidewalk)\b/i,
    "transit",
  ],
  [
    /\b(health|hospital|medicaid|nursing|clinic|food service|restaurant|inspection|air|water|tree|park|green|energy|emission|environment|asbestos|lead)\b/i,
    "health",
  ],
  [
    /\b(business|license|licen[cs]e|vendor|sbs|dcwp|grant|contract|economic|jobs?|workforce|tourism|market)\b/i,
    "business",
  ],
  [
    /\b(social|senior|youth|child|family|benefit|snap|hra|dhs|dfta|dycd|community)\b/i,
    "social",
  ],
  [/\b(311|dsny|sanitation|noise|graffiti|recycling|waste|compost)\b/i, "311"],
];

/** The catalog domain: the dataset's name first (it names the thing), then the portal's theme. */
export function domainByName(name: string): string | undefined {
  return NAME_DOMAINS.find(([rx]) => rx.test(name))?.[1];
}
