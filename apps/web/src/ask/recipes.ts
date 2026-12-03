// Ask's analysis recipes (ADR 0039). A model picks a recipe and fills its arguments; this file does
// the arithmetic over the askfacts tables and returns a typed Analysis. Every recipe builds in the
// checks an obvious query skips: rates per home, a group to compare against, a test against what
// chance and the city's own change explain, and caveats the answer must show. No model reads these
// numbers back into prose: the page words them from templates.
import {
  AREA_MEASURES,
  decodeLots,
  decodeMeasure,
  isAreaMeasure,
  isAreasFile,
  isLotMeasure,
  MIN_HOMES,
  NONE16,
  SMALL_HOMES,
  type Analysis,
  type AreaMeasure,
  type AreasFile,
  type BuildingGroup,
  type BuildingProfile,
  type Change,
  type CompareBuildings,
  type LotMeasure,
  type Lots,
  type ProfileBuildings,
  type Rate,
  type RatePlace,
  type RecipeMeasure,
  type RecipeScope,
  type RecipeWarning,
} from "@bludhaven/schema";

export const RECIPES = ["compare_buildings", "profile_buildings", "change", "rate"] as const;
export type RecipeName = (typeof RECIPES)[number];

/**
 * What each measure counts, in the words the model reads to pick one. The page shows its own
 * translated labels; these never reach it.
 */
export const MEASURE_WORDS: Record<RecipeMeasure, string> = {
  hpdviol: "HPD housing code violations",
  "hpdviol.c": "immediately hazardous (class C) HPD violations",
  hpdcomp: "all problems tenants reported to HPD",
  "hpdcomp.heat-hot-water": "no heat or hot water reported to HPD",
  "hpdcomp.unsanitary-condition": "pests, mold, garbage reported to HPD",
  "hpdcomp.plumbing": "plumbing problems",
  "hpdcomp.paint-plaster": "peeling paint and plaster",
  "hpdcomp.water-leak": "water leaks",
  "hpdcomp.door-window": "broken doors and windows",
  "hpdcomp.flooring-stairs": "floors and stairs",
  "hpdcomp.electric": "electrical problems",
  "hpdcomp.appliance": "broken appliances",
  "hpdcomp.safety": "safety problems (smoke and carbon monoxide detectors, window guards)",
  "hpdcomp.elevator": "broken elevators",
  litig: "housing court cases brought by HPD or tenants",
  "bedbug.units": "apartments reported with bedbugs",
  "rodent.active": "rat inspections that found rats at the building",
  dobviol: "DOB (buildings department) violations",
  ecb: "ECB violations (building code tickets)",
  dobcomp: "complaints to the buildings department",
  evict: "evictions carried out by city marshals",
  "311": "all 311 requests at the building",
  "rodents.inspections": "city rat inspections in the neighborhood",
  "rodents.active": "rat inspections that found rats, by neighborhood",
  "nypd.complaints": "crimes reported to the NYPD",
  "nypd.felony": "felonies reported to the NYPD",
  shootings: "shootings",
  "collisions.crashes": "traffic crashes",
  "collisions.injured": "people injured in crashes",
  "collisions.pedestrians": "pedestrians injured in crashes",
  "collisions.cyclists": "cyclists injured in crashes",
};

/** NTA code prefixes by borough number (1 Manhattan … 5 Staten Island). */
const BORO_PREFIX: Record<number, string> = { 1: "MN", 2: "BX", 3: "BK", 4: "QN", 5: "SI" };
/** County FIPS (the place list's borough ids) to borough number. */
export const BORO_OF_COUNTY: Record<string, number> = { "36061": 1, "36005": 2, "36047": 3, "36081": 4, "36085": 5 };

/** Buildings smaller than this are left out of building comparisons: a few complaints in a three-home building swing its rate. */
export const COMPARE_MIN_HOMES = 6;
/** A change counts as up or down past this z (99%), and past this relative size. */
const Z = 2.58;
const MIN_EFFECT = 0.15;
/** Records under this, across both years, are too few to call a change. */
const MIN_RECORDS = 20;

/** The tables, read lazily: lots once, each measure when a recipe first needs it. */
export interface AskFacts {
  lots: Lots;
  areas: AreasFile;
  measure: (k: LotMeasure) => Promise<Uint16Array[]>;
}

/** Reads the askfacts tables through `get` (a published path to its bytes), memoized per set. */
export function askFactsReader(get: (path: string) => Promise<ArrayBuffer>) {
  let memo: { base: string; facts: Promise<AskFacts> } | undefined;
  const measures = new Map<string, Promise<Uint16Array[]>>();
  return (files: { lots: string; measures: string; areas: string }): Promise<AskFacts> => {
    if (memo?.base === files.lots) return memo.facts;
    measures.clear();
    const facts = (async () => {
      const [lb, ab] = await Promise.all([get(files.lots), get(files.areas)]);
      const lots = decodeLots(lb);
      const areas = JSON.parse(new TextDecoder().decode(ab)) as unknown;
      if (!isAreasFile(areas)) throw new Error("askfacts: bad areas file");
      const measure = (k: LotMeasure) => {
        let p = measures.get(k);
        if (!p) {
          p = get(`${files.measures}${k}.bin`).then((b) => decodeMeasure(b, lots.header.n));
          measures.set(k, p);
          p.catch(() => measures.delete(k));
        }
        return p;
      };
      return { lots, areas, measure };
    })();
    memo = { base: files.lots, facts };
    facts.catch(() => (memo = undefined));
    return facts;
  };
}

// ── Scope ────────────────────────────────────────────────────────────────────────────────────────

/** NTA ids in a scope ("+"-joined for a neighborhood split in several), or null for the whole city. */
export function scopeNtas(scope: RecipeScope, all: string[]): Set<string> | null {
  if (scope.level === "city") return null;
  if (scope.level === "borough") return new Set(all.filter((x) => x.startsWith(BORO_PREFIX[Number(scope.id)] ?? "??")));
  return new Set(scope.id.split("+"));
}

function lotInScope(lots: Lots, scope: RecipeScope): (i: number) => boolean {
  if (scope.level === "city") return () => true;
  if (scope.level === "borough") {
    const b = Number(scope.id);
    return (i) => lots.boro[i] === b;
  }
  const want = new Set(
    scope.id
      .split("+")
      .map((id) => lots.header.ntas.indexOf(id))
      .filter((x) => x >= 0),
  );
  return (i) => lots.nta[i] !== NONE16 && want.has(lots.nta[i]!);
}

const group = (): BuildingGroup => ({ lots: 0, homes: 0, n: 0, per100: 0 });
const finish = (g: BuildingGroup) => ({ ...g, per100: g.homes ? Math.round((1000 * g.n) / g.homes) / 10 : 0 });

// ── compare_buildings ────────────────────────────────────────────────────────────────────────────

/**
 * Buildings split by a condition over the latest 12 months (none, some, many per home), and an
 * outcome per 100 homes over the latest 24 months in each group. "Many" starts at the median rate
 * among buildings that have the condition at all, so the split adapts to rare and common measures
 * alike. The same split is checked in every borough.
 */
export function compareBuildings(
  lots: Lots,
  cond: Uint16Array[],
  out: Uint16Array[],
  a: { condition: LotMeasure; outcome: LotMeasure; scope: RecipeScope },
): CompareBuildings {
  const inScope = lotInScope(lots, a.scope);
  const n = lots.header.n;
  const rates: number[] = [];
  for (let i = 0; i < n; i++)
    if (lots.homes[i]! >= COMPARE_MIN_HOMES && inScope(i) && cond[0]![i]! > 0)
      rates.push(cond[0]![i]! / lots.homes[i]!);
  rates.sort((x, y) => x - y);
  const cut = rates.length ? rates[Math.floor(rates.length / 2)]! : Infinity;
  const g = { none: group(), some: group(), many: group() };
  const boro = new Map<number, { none: BuildingGroup; many: BuildingGroup }>();
  const ows = Math.min(2, out.length);
  for (let i = 0; i < n; i++) {
    const h = lots.homes[i]!;
    if (h < COMPARE_MIN_HOMES || !inScope(i)) continue;
    const c = cond[0]![i]!;
    const key = c === 0 ? "none" : c / h >= cut ? "many" : "some";
    let o = 0;
    for (let w = 0; w < ows; w++) o += out[w]![i]!;
    const x = g[key];
    x.lots++;
    x.homes += h;
    x.n += o;
    if (key !== "some") {
      const b = boro.get(lots.boro[i]!) ?? { none: group(), many: group() };
      b[key].lots++;
      b[key].homes += h;
      b[key].n += o;
      boro.set(lots.boro[i]!, b);
    }
  }
  const groups = { none: finish(g.none), some: finish(g.some), many: finish(g.many) };
  const ratio =
    groups.none.per100 > 0 && groups.many.homes
      ? Math.round((groups.many.per100 / groups.none.per100) * 10) / 10
      : null;
  const boroughs = [...boro.entries()]
    .filter(([, b]) => b.none.homes >= SMALL_HOMES && b.many.homes >= SMALL_HOMES)
    .sort(([x], [y]) => x - y)
    .map(([b, x]) => ({ boro: b, none: finish(x.none).per100, many: finish(x.many).per100 }));
  const warnings: RecipeWarning[] = ["association", "buildings_only"];
  if (groups.many.homes < SMALL_HOMES || groups.none.homes < SMALL_HOMES || groups.many.n + groups.none.n < MIN_RECORDS)
    warnings.push("small_base");
  const up = groups.many.per100 >= groups.none.per100;
  if (boroughs.length > 1 && boroughs.some((b) => b.many >= b.none !== up)) warnings.push("uneven");
  const wc = lots.header.windows[a.condition];
  const wo = lots.header.windows[a.outcome];
  return {
    kind: "compare_buildings",
    scope: a.scope,
    condition: a.condition,
    outcome: a.outcome,
    window: wc[0]!,
    outcomeSpan: [wo[ows - 1]![0], wo[0]![1]],
    cut: Number.isFinite(cut) ? Math.round(cut * 1000) / 1000 : 0,
    groups,
    ratio,
    boroughs,
    warnings,
  };
}

// ── profile_buildings ────────────────────────────────────────────────────────────────────────────

/** What buildings with none, some, many and the most of a condition are like: age and size. */
export function profileBuildings(
  lots: Lots,
  cond: Uint16Array[],
  a: { condition: LotMeasure; scope: RecipeScope },
): ProfileBuildings {
  const inScope = lotInScope(lots, a.scope);
  const n = lots.header.n;
  const rates: number[] = [];
  for (let i = 0; i < n; i++)
    if (lots.homes[i]! >= COMPARE_MIN_HOMES && inScope(i) && cond[0]![i]! > 0)
      rates.push(cond[0]![i]! / lots.homes[i]!);
  rates.sort((x, y) => x - y);
  const cut = rates.length ? rates[Math.floor(rates.length / 2)]! : Infinity;
  const top = rates.length ? rates[Math.floor(rates.length * 0.9)]! : Infinity;
  const year = Number(lots.header.as_of.slice(0, 4));
  const acc = () => ({ years: [] as number[], homes: [] as number[], h: 0 });
  const g = { none: acc(), some: acc(), many: acc(), most: acc(), all: acc() };
  const add = (x: ReturnType<typeof acc>, i: number) => {
    x.homes.push(lots.homes[i]!);
    x.h += lots.homes[i]!;
    if (lots.built[i]) x.years.push(lots.built[i]!);
  };
  for (let i = 0; i < n; i++) {
    const h = lots.homes[i]!;
    if (h < COMPARE_MIN_HOMES || !inScope(i)) continue;
    const r = cond[0]![i]! / h;
    add(g.all, i);
    add(g[r === 0 ? "none" : r >= cut ? "many" : "some"], i);
    if (r > 0 && r >= top) add(g.most, i);
  }
  const median = (xs: number[]) => {
    if (!xs.length) return null;
    const s = [...xs].sort((p, q) => p - q);
    return s[Math.floor(s.length / 2)]!;
  };
  const pct = (k: number, of: number) => (of ? Math.round((1000 * k) / of) / 10 : 0);
  const out = (x: ReturnType<typeof acc>): BuildingProfile => {
    const k = x.years.length;
    return {
      lots: x.homes.length,
      homes: x.h,
      known: k,
      medianYear: median(x.years),
      meanAge: k ? Math.round((10 * x.years.reduce((s, y) => s + (year - y), 0)) / k) / 10 : null,
      eras: [
        pct(x.years.filter((y) => y < 1940).length, k),
        pct(x.years.filter((y) => y >= 1940 && y < 1980).length, k),
        pct(x.years.filter((y) => y >= 1980).length, k),
      ],
      medianHomes: median(x.homes) ?? 0,
    };
  };
  const groups = { none: out(g.none), some: out(g.some), many: out(g.many), most: out(g.most), all: out(g.all) };
  const warnings: RecipeWarning[] = ["association", "buildings_only"];
  if (groups.most.homes < SMALL_HOMES || groups.most.known < MIN_RECORDS) warnings.push("small_base");
  return {
    kind: "profile_buildings",
    scope: a.scope,
    condition: a.condition,
    window: lots.header.windows[a.condition][0]!,
    groups,
    year,
    warnings,
  };
}

// ── change ───────────────────────────────────────────────────────────────────────────────────────

/** Counts per window for a scope: building measures summed over the scope's lots, area measures over its NTAs. */
function windowCounts(
  f: { lots: Lots; areas: AreasFile },
  k: RecipeMeasure,
  ws: Uint16Array[] | undefined,
  scope: RecipeScope,
): number[] {
  if (isLotMeasure(k)) {
    const inScope = lotInScope(f.lots, scope);
    const sums = ws!.map(() => 0);
    for (let i = 0; i < f.lots.header.n; i++) if (inScope(i)) ws!.forEach((w, j) => (sums[j]! += w[i]!));
    return sums;
  }
  const c = f.areas.counts[k as AreaMeasure];
  const by = c?.nta ?? {};
  const keep = scopeNtas(scope, Object.keys(by));
  const sums = (c?.windows ?? []).map(() => 0);
  for (const [id, v] of Object.entries(by)) if (!keep || keep.has(id)) v.forEach((x, j) => (sums[j]! += x));
  return sums;
}

/** A measure's windows, newest first. */
const spansOf = (f: { lots: Lots; areas: AreasFile }, k: RecipeMeasure): [number, number][] =>
  isLotMeasure(k) ? f.lots.header.windows[k] : (f.areas.counts[k as AreaMeasure]?.windows ?? []);

/** z of `after` against what the city's own change predicts, conditional on the two years' total. */
export function changeZ(before: number, after: number, cityRatio: number): number {
  const t = before + after;
  if (!t) return 0;
  const p = cityRatio / (1 + cityRatio);
  return (after - t * p) / Math.sqrt(t * p * (1 - p));
}

/** Two shares (found ÷ looked) compared: the z of a two-proportion test. */
export function shareZ(n0: number, e0: number, n1: number, e1: number): number {
  if (!e0 || !e1) return 0;
  const p = (n0 + n1) / (e0 + e1);
  const se = Math.sqrt(p * (1 - p) * (1 / e0 + 1 / e1));
  return se ? (n1 / e1 - n0 / e0) / se : 0;
}

/** The latest 12 months against the 12 before, read against the city and, where there is one, the effort. */
export function change(
  f: { lots: Lots; areas: AreasFile },
  k: RecipeMeasure,
  ws: Uint16Array[] | undefined,
  scope: RecipeScope,
  effortWs?: number[][],
): Change {
  const here = windowCounts(f, k, ws, scope);
  const city = windowCounts(f, k, ws, { level: "city" });
  const windows = spansOf(f, k);
  const [after, before] = [here[0] ?? 0, here[1] ?? 0];
  const [cAfter, cBefore] = [city[0] ?? 0, city[1] ?? 0];
  const ratio = before ? Math.round((after / before) * 100) / 100 : null;
  const cityRatio = cBefore ? Math.round((cAfter / cBefore) * 100) / 100 : null;
  const warnings: RecipeWarning[] = [];
  if (isLotMeasure(k)) warnings.push("buildings_only");
  let verdict: Change["verdict"];
  let effort: Change["effort"];
  const eff = isAreaMeasure(k) ? (AREA_MEASURES[k] as { effort?: AreaMeasure }).effort : undefined;
  if (eff && effortWs) {
    const [eAfter, eBefore] = [effortWs[0]?.[0] ?? 0, effortWs[0]?.[1] ?? 0];
    effort = {
      measure: eff,
      before: eBefore,
      after: eAfter,
      shareBefore: eBefore ? Math.round((1000 * before) / eBefore) / 10 : 0,
      shareAfter: eAfter ? Math.round((1000 * after) / eAfter) / 10 : 0,
    };
    const moved = eBefore ? eAfter / eBefore : 0;
    if (!eBefore || !eAfter || moved < 0.5 || moved > 1.5) {
      verdict = "unclear";
      warnings.push("effort_changed");
    } else {
      const z = shareZ(before, eBefore, after, eAfter);
      const rel = effort.shareBefore ? Math.abs(effort.shareAfter / effort.shareBefore - 1) : 0;
      verdict = Math.abs(z) >= Z && rel >= MIN_EFFECT ? (z > 0 ? "up" : "down") : "flat";
    }
  } else {
    // The city is read against its own last year; a place, against the city's change.
    const own = scope.level === "city";
    const z = own
      ? after + before
        ? (after - before) / Math.sqrt(after + before)
        : 0
      : cityRatio
        ? changeZ(before, after, cityRatio)
        : 0;
    const rel = own ? (ratio ? Math.abs(ratio - 1) : 0) : ratio && cityRatio ? Math.abs(ratio / cityRatio - 1) : 0;
    verdict = Math.abs(z) >= Z && rel >= MIN_EFFECT ? (z > 0 ? "up" : "down") : "flat";
  }
  if (before + after < MIN_RECORDS) {
    warnings.push("small_base");
    if (verdict !== "unclear") verdict = "flat";
  }
  return {
    kind: "change",
    measure: k,
    scope,
    before: { span: windows[1]!, n: before },
    after: { span: windows[0]!, n: after },
    city: { before: cBefore, after: cAfter },
    ...(effort ? { effort } : {}),
    verdict,
    ratio,
    cityRatio,
    years: windows.map((span, j) => ({ span, n: here[j] ?? 0 })),
    warnings,
  };
}

// ── rate ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * Records per 1,000 homes over the latest 12 months, by neighborhood: the named ones, or the top or
 * bottom five in a scope. Building measures count homes in buildings with three or more; area
 * measures, every home. Neighborhoods under MIN_HOMES are never ranked.
 */
export function rate(
  f: { lots: Lots; areas: AreasFile },
  k: RecipeMeasure,
  ws: Uint16Array[] | undefined,
  a: { scope: RecipeScope; mode: Rate["mode"]; places?: string[] },
): Rate {
  const n = new Map<string, number>();
  const homes = new Map<string, number>();
  if (isLotMeasure(k)) {
    const { lots } = f;
    for (let i = 0; i < lots.header.n; i++) {
      if (lots.nta[i] === NONE16) continue;
      const id = lots.header.ntas[lots.nta[i]!]!;
      n.set(id, (n.get(id) ?? 0) + ws![0]![i]!);
      homes.set(id, (homes.get(id) ?? 0) + lots.homes[i]!);
    }
  } else {
    for (const [id, v] of Object.entries(f.areas.counts[k as AreaMeasure]?.nta ?? {})) n.set(id, v[0] ?? 0);
    for (const [id, h] of Object.entries(f.areas.homes)) homes.set(id, h);
  }
  const all = [...homes.keys()];
  const keep = scopeNtas(a.scope, all);
  const place = (id: string): RatePlace => {
    const h = homes.get(id) ?? 0;
    const c = n.get(id) ?? 0;
    return { id, homes: h, n: c, per1000: h ? Math.round((10000 * c) / h) / 10 : 0 };
  };
  const pooled = (ids: string[]) => {
    const t = ids.reduce((s, id) => ({ n: s.n + (n.get(id) ?? 0), homes: s.homes + (homes.get(id) ?? 0) }), {
      n: 0,
      homes: 0,
    });
    return { ...t, per1000: t.homes ? Math.round((10000 * t.n) / t.homes) / 10 : 0 };
  };
  const scoped = all.filter((id) => !keep || keep.has(id));
  const rankable = scoped.filter((id) => (homes.get(id) ?? 0) >= MIN_HOMES);
  const warnings: RecipeWarning[] = isLotMeasure(k) ? ["buildings_only"] : [];
  let places: RatePlace[];
  if (a.mode === "one") {
    // A neighborhood split in several NTAs reads as one place: pooled.
    places = (a.places ?? []).map((id) => {
      const ids = id.split("+");
      const p = pooled(ids);
      return { id, homes: p.homes, n: p.n, per1000: p.per1000 };
    });
    if (places.some((p) => p.homes < MIN_HOMES || p.n < MIN_RECORDS)) warnings.push("small_base");
  } else {
    places = rankable
      .map(place)
      .sort((x, y) => (a.mode === "top" ? y.per1000 - x.per1000 : x.per1000 - y.per1000))
      .slice(0, 5);
  }
  return {
    kind: "rate",
    measure: k,
    span: spansOf(f, k)[0]!,
    mode: a.mode,
    scope: a.scope,
    places,
    base: pooled(a.mode === "one" && a.scope.level !== "city" ? scoped : a.mode === "one" ? all : scoped),
    ranked: rankable.length,
    warnings,
  };
}

// ── Running a recipe from a tool call ────────────────────────────────────────────────────────────

export interface RecipeArgs {
  recipe: RecipeName;
  measure?: string;
  condition?: string;
  outcome?: string;
  scope: RecipeScope;
  mode?: Rate["mode"];
  places?: string[];
}

export type RecipeRun = { ok: true; analysis: Analysis } | { ok: false; error: string };

/** Checks a recipe call's arguments and runs it. Errors are short, for the model to repair one call. */
export async function runRecipe(f: AskFacts, a: RecipeArgs): Promise<RecipeRun> {
  const known = (k: string | undefined): k is RecipeMeasure =>
    !!k && (isLotMeasure(k) || (isAreaMeasure(k) && !!f.areas.counts[k]));
  if (a.recipe === "compare_buildings") {
    if (!a.condition || !isLotMeasure(a.condition)) return { ok: false, error: "condition must be a building measure" };
    if (!a.outcome || !isLotMeasure(a.outcome)) return { ok: false, error: "outcome must be a building measure" };
    if (a.condition === a.outcome) return { ok: false, error: "condition and outcome must differ" };
    const [c, o] = await Promise.all([f.measure(a.condition), f.measure(a.outcome)]);
    return {
      ok: true,
      analysis: compareBuildings(f.lots, c, o, { condition: a.condition, outcome: a.outcome, scope: a.scope }),
    };
  }
  if (a.recipe === "profile_buildings") {
    if (!a.condition || !isLotMeasure(a.condition)) return { ok: false, error: "condition must be a building measure" };
    if (!f.lots.header.v || f.lots.header.v < 2) return { ok: false, error: "building years are not published yet" };
    return {
      ok: true,
      analysis: profileBuildings(f.lots, await f.measure(a.condition), { condition: a.condition, scope: a.scope }),
    };
  }
  if (!known(a.measure)) return { ok: false, error: "unknown measure" };
  const ws = isLotMeasure(a.measure) ? await f.measure(a.measure) : undefined;
  if (a.recipe === "change") {
    const eff = isAreaMeasure(a.measure) ? (AREA_MEASURES[a.measure] as { effort?: AreaMeasure }).effort : undefined;
    const effortWs = eff ? [windowCounts(f, eff, undefined, a.scope)] : undefined;
    return { ok: true, analysis: change(f, a.measure, ws, a.scope, effortWs) };
  }
  const mode = a.mode ?? (a.places?.length ? "one" : "top");
  if (mode === "one" && !a.places?.length) return { ok: false, error: "name a place, or rank with top or bottom" };
  return { ok: true, analysis: rate(f, a.measure, ws, { scope: a.scope, mode, places: a.places }) };
}
