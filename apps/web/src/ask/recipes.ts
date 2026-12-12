// Ask's analysis recipes (ADR 0039): typed arithmetic over askfacts tables with fair comparisons,
// statistical checks against chance/city change, and caveats.
import {
  AREA_MEASURES, decodeLots, decodeMeasure, isAreaMeasure, isAreasFile, isLotMeasure,
  MIN_HOMES, NONE16, SMALL_HOMES,
  type Analysis, type AreaMeasure, type AreasFile, type BuildingGroup, type BuildingProfile,
  type Change, type CompareBuildings, type LotMeasure, type Lots, type ProfileBuildings,
  type Rate, type RatePlace, type RecipeMeasure, type RecipeScope, type RecipeWarning,
} from "@bludhaven/schema";

export const RECIPES = ["compare_buildings", "profile_buildings", "change", "rate"] as const;
export type RecipeName = (typeof RECIPES)[number];

/** What each measure counts, in the words the model reads to pick one. */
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

const BORO_PREFIX: Record<number, string> = { 1: "MN", 2: "BX", 3: "BK", 4: "QN", 5: "SI" };
export const BORO_OF_COUNTY: Record<string, number> = { "36061": 1, "36005": 2, "36047": 3, "36081": 4, "36085": 5 };
export const COMPARE_MIN_HOMES = 6;
const Z = 2.58;
const MIN_EFFECT = 0.15;
const MIN_RECORDS = 20;

export interface AskFacts {
  lots: Lots;
  areas: AreasFile;
  measure: (k: LotMeasure) => Promise<Uint16Array[]>;
}

/** Reads askfacts tables through `get`, memoized per published set. */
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

// ── Scope & shared math ──────────────────────────────────────────────────────────────────────────

export function scopeNtas(scope: RecipeScope, all: string[]): Set<string> | null {
  if (scope.level === "city") return null;
  if (scope.level === "borough") return new Set(all.filter((x) => x.startsWith(BORO_PREFIX[Number(scope.id)] ?? "??")));
  return new Set(scope.id.split("+"));
}

function lotInScope(lots: Lots, scope: RecipeScope): (i: number) => boolean {
  if (scope.level === "city") return () => true;
  if (scope.level === "borough") { const b = Number(scope.id); return (i) => lots.boro[i] === b; }
  const want = new Set(scope.id.split("+").map((id) => lots.header.ntas.indexOf(id)).filter((x) => x >= 0));
  return (i) => lots.nta[i] !== NONE16 && want.has(lots.nta[i]!);
}

/** Sorted positive per-home rates for lots in scope with >= COMPARE_MIN_HOMES. */
function positiveRates(lots: Lots, cond0: Uint16Array, inScope: (i: number) => boolean): number[] {
  const rates: number[] = [];
  for (let i = 0; i < lots.header.n; i++)
    if (lots.homes[i]! >= COMPARE_MIN_HOMES && inScope(i) && cond0[i]! > 0) rates.push(cond0[i]! / lots.homes[i]!);
  return rates.sort((x, y) => x - y);
}

const pct1 = (k: number, of: number) => (of ? Math.round((1000 * k) / of) / 10 : 0);
const per1000 = (n: number, h: number) => (h ? Math.round((10000 * n) / h) / 10 : 0);
const group = (): BuildingGroup => ({ lots: 0, homes: 0, n: 0, per100: 0 });
const finish = (g: BuildingGroup): BuildingGroup => ({ ...g, per100: pct1(g.n, g.homes) });
const effOf = (k: RecipeMeasure) => (isAreaMeasure(k) ? (AREA_MEASURES[k] as { effort?: AreaMeasure }).effort : undefined);
const verdictOf = (z: number, rel: number): Change["verdict"] => (Math.abs(z) >= Z && rel >= MIN_EFFECT ? (z > 0 ? "up" : "down") : "flat");

// ── compare_buildings ────────────────────────────────────────────────────────────────────────────

export function compareBuildings(
  lots: Lots,
  cond: Uint16Array[],
  out: Uint16Array[],
  a: { condition: LotMeasure; outcome: LotMeasure; scope: RecipeScope },
): CompareBuildings {
  const inScope = lotInScope(lots, a.scope);
  const rates = positiveRates(lots, cond[0]!, inScope);
  const cut = rates.length ? rates[Math.floor(rates.length / 2)]! : Infinity;
  const g = { none: group(), some: group(), many: group() };
  const boro = new Map<number, { none: BuildingGroup; many: BuildingGroup }>();
  const ows = Math.min(2, out.length);
  for (let i = 0; i < lots.header.n; i++) {
    const h = lots.homes[i]!;
    if (h < COMPARE_MIN_HOMES || !inScope(i)) continue;
    const c = cond[0]![i]!;
    const key = c === 0 ? "none" : c / h >= cut ? "many" : "some";
    let o = 0;
    for (let w = 0; w < ows; w++) o += out[w]![i]!;
    const addTo = (x: BuildingGroup) => { x.lots++; x.homes += h; x.n += o; };
    addTo(g[key]);
    if (key !== "some") {
      const b = boro.get(lots.boro[i]!) ?? { none: group(), many: group() };
      addTo(b[key]);
      boro.set(lots.boro[i]!, b);
    }
  }
  const groups = { none: finish(g.none), some: finish(g.some), many: finish(g.many) };
  const ratio = groups.none.per100 > 0 && groups.many.homes ? Math.round((groups.many.per100 / groups.none.per100) * 10) / 10 : null;
  const boroughs = [...boro.entries()]
    .filter(([, b]) => b.none.homes >= SMALL_HOMES && b.many.homes >= SMALL_HOMES)
    .sort(([x], [y]) => x - y)
    .map(([b, x]) => ({ boro: b, none: finish(x.none).per100, many: finish(x.many).per100 }));
  const warnings: RecipeWarning[] = ["association", "buildings_only"];
  if (groups.many.homes < SMALL_HOMES || groups.none.homes < SMALL_HOMES || groups.many.n + groups.none.n < MIN_RECORDS)
    warnings.push("small_base");
  const up = groups.many.per100 >= groups.none.per100;
  if (boroughs.length > 1 && boroughs.some((b) => b.many >= b.none !== up)) warnings.push("uneven");
  const wo = lots.header.windows[a.outcome];
  return {
    kind: "compare_buildings", scope: a.scope, condition: a.condition, outcome: a.outcome,
    window: lots.header.windows[a.condition][0]!, outcomeSpan: [wo[ows - 1]![0], wo[0]![1]],
    cut: Number.isFinite(cut) ? Math.round(cut * 1000) / 1000 : 0, groups, ratio, boroughs, warnings,
  };
}

// ── profile_buildings ────────────────────────────────────────────────────────────────────────────

export function profileBuildings(
  lots: Lots,
  cond: Uint16Array[],
  a: { condition: LotMeasure; scope: RecipeScope },
): ProfileBuildings {
  const inScope = lotInScope(lots, a.scope);
  const rates = positiveRates(lots, cond[0]!, inScope);
  const cut = rates.length ? rates[Math.floor(rates.length / 2)]! : Infinity;
  const top = rates.length ? rates[Math.floor(rates.length * 0.9)]! : Infinity;
  const year = Number(lots.header.as_of.slice(0, 4));
  const acc = () => ({ years: [] as number[], homes: [] as number[], h: 0 });
  const g = { none: acc(), some: acc(), many: acc(), most: acc(), all: acc() };
  const add = (x: ReturnType<typeof acc>, i: number) => {
    x.homes.push(lots.homes[i]!);
    x.h += lots.homes[i]!;
    if (lots.built[i]) x.years.push(lots.built[i]);
  };
  for (let i = 0; i < lots.header.n; i++) {
    const h = lots.homes[i]!;
    if (h < COMPARE_MIN_HOMES || !inScope(i)) continue;
    const r = cond[0]![i]! / h;
    add(g.all, i);
    add(g[r === 0 ? "none" : r >= cut ? "many" : "some"], i);
    if (r > 0 && r >= top) add(g.most, i);
  }
  const median = (xs: number[]) => (xs.length ? [...xs].sort((p, q) => p - q)[Math.floor(xs.length / 2)]! : null);
  const out = (x: ReturnType<typeof acc>): BuildingProfile => {
    const k = x.years.length;
    return {
      lots: x.homes.length, homes: x.h, known: k, medianYear: median(x.years),
      meanAge: k ? Math.round((10 * x.years.reduce((s, y) => s + (year - y), 0)) / k) / 10 : null,
      eras: [
        pct1(x.years.filter((y) => y < 1940).length, k),
        pct1(x.years.filter((y) => y >= 1940 && y < 1980).length, k),
        pct1(x.years.filter((y) => y >= 1980).length, k),
      ],
      medianHomes: median(x.homes) ?? 0,
    };
  };
  const groups = { none: out(g.none), some: out(g.some), many: out(g.many), most: out(g.most), all: out(g.all) };
  const warnings: RecipeWarning[] = ["association", "buildings_only"];
  if (groups.most.homes < SMALL_HOMES || groups.most.known < MIN_RECORDS) warnings.push("small_base");
  return { kind: "profile_buildings", scope: a.scope, condition: a.condition, window: lots.header.windows[a.condition][0]!, groups, year, warnings };
}

// ── change ───────────────────────────────────────────────────────────────────────────────────────

function windowCounts(f: { lots: Lots; areas: AreasFile }, k: RecipeMeasure, ws: Uint16Array[] | undefined, scope: RecipeScope): number[] {
  if (isLotMeasure(k)) {
    const inScope = lotInScope(f.lots, scope);
    const sums = ws!.map(() => 0);
    for (let i = 0; i < f.lots.header.n; i++) if (inScope(i)) ws!.forEach((w, j) => (sums[j]! += w[i]!));
    return sums;
  }
  const c = f.areas.counts[k];
  const by = c?.nta ?? {};
  const keep = scopeNtas(scope, Object.keys(by));
  const sums = (c?.windows ?? []).map(() => 0);
  for (const [id, v] of Object.entries(by)) if (!keep || keep.has(id)) v.forEach((x, j) => (sums[j]! += x));
  return sums;
}

const spansOf = (f: { lots: Lots; areas: AreasFile }, k: RecipeMeasure): [number, number][] =>
  isLotMeasure(k) ? f.lots.header.windows[k] : (f.areas.counts[k]?.windows ?? []);

export function changeZ(before: number, after: number, cityRatio: number): number {
  const t = before + after;
  if (!t) return 0;
  const p = cityRatio / (1 + cityRatio);
  return (after - t * p) / Math.sqrt(t * p * (1 - p));
}

export function shareZ(n0: number, e0: number, n1: number, e1: number): number {
  if (!e0 || !e1) return 0;
  const p = (n0 + n1) / (e0 + e1);
  const se = Math.sqrt(p * (1 - p) * (1 / e0 + 1 / e1));
  return se ? (n1 / e1 - n0 / e0) / se : 0;
}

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
  const warnings: RecipeWarning[] = isLotMeasure(k) ? ["buildings_only"] : [];
  let verdict: Change["verdict"];
  let effort: Change["effort"];
  const eff = effOf(k);
  if (eff && effortWs) {
    const [eAfter, eBefore] = [effortWs[0]?.[0] ?? 0, effortWs[0]?.[1] ?? 0];
    effort = { measure: eff, before: eBefore, after: eAfter, shareBefore: pct1(before, eBefore), shareAfter: pct1(after, eAfter) };
    const moved = eBefore ? eAfter / eBefore : 0;
    if (!eBefore || !eAfter || moved < 0.5 || moved > 1.5) {
      verdict = "unclear";
      warnings.push("effort_changed");
    } else {
      verdict = verdictOf(shareZ(before, eBefore, after, eAfter), effort.shareBefore ? Math.abs(effort.shareAfter / effort.shareBefore - 1) : 0);
    }
  } else {
    const own = scope.level === "city";
    const z = own ? (after + before ? (after - before) / Math.sqrt(after + before) : 0) : cityRatio ? changeZ(before, after, cityRatio) : 0;
    const rel = own ? (ratio ? Math.abs(ratio - 1) : 0) : ratio && cityRatio ? Math.abs(ratio / cityRatio - 1) : 0;
    verdict = verdictOf(z, rel);
  }
  if (before + after < MIN_RECORDS) {
    warnings.push("small_base");
    if (verdict !== "unclear") verdict = "flat";
  }
  return {
    kind: "change", measure: k, scope,
    before: { span: windows[1]!, n: before }, after: { span: windows[0]!, n: after },
    city: { before: cBefore, after: cAfter }, ...(effort ? { effort } : {}),
    verdict, ratio, cityRatio, years: windows.map((span, j) => ({ span, n: here[j] ?? 0 })), warnings,
  };
}

// ── rate ─────────────────────────────────────────────────────────────────────────────────────────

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
    for (const [id, v] of Object.entries(f.areas.counts[k]?.nta ?? {})) n.set(id, v[0] ?? 0);
    for (const [id, h] of Object.entries(f.areas.homes)) homes.set(id, h);
  }
  const all = [...homes.keys()];
  const keep = scopeNtas(a.scope, all);
  const pooled = (ids: string[]) => {
    const t = ids.reduce((s, id) => ({ n: s.n + (n.get(id) ?? 0), homes: s.homes + (homes.get(id) ?? 0) }), { n: 0, homes: 0 });
    return { ...t, per1000: per1000(t.n, t.homes) };
  };
  const scoped = all.filter((id) => !keep || keep.has(id));
  const rankable = scoped.filter((id) => (homes.get(id) ?? 0) >= MIN_HOMES);
  const warnings: RecipeWarning[] = isLotMeasure(k) ? ["buildings_only"] : [];
  let places: RatePlace[];
  if (a.mode === "one") {
    places = (a.places ?? []).map((id) => ({ id, ...pooled(id.split("+")) }));
    if (places.some((p) => p.homes < MIN_HOMES || p.n < MIN_RECORDS)) warnings.push("small_base");
  } else {
    places = rankable
      .map((id): RatePlace => ({ id, homes: homes.get(id) ?? 0, n: n.get(id) ?? 0, per1000: per1000(n.get(id) ?? 0, homes.get(id) ?? 0) }))
      .sort((x, y) => (a.mode === "top" ? y.per1000 - x.per1000 : x.per1000 - y.per1000))
      .slice(0, 5);
  }
  return {
    kind: "rate", measure: k, span: spansOf(f, k)[0]!, mode: a.mode, scope: a.scope, places,
    base: pooled(a.mode === "one" && a.scope.level === "city" ? all : scoped),
    ranked: rankable.length, warnings,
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

export async function runRecipe(f: AskFacts, a: RecipeArgs): Promise<RecipeRun> {
  const known = (k: string | undefined): k is RecipeMeasure => !!k && (isLotMeasure(k) || (isAreaMeasure(k) && !!f.areas.counts[k]));
  if (a.recipe === "compare_buildings") {
    if (!a.condition || !isLotMeasure(a.condition)) return { ok: false, error: "condition must be a building measure" };
    if (!a.outcome || !isLotMeasure(a.outcome)) return { ok: false, error: "outcome must be a building measure" };
    if (a.condition === a.outcome) return { ok: false, error: "condition and outcome must differ" };
    const [c, o] = await Promise.all([f.measure(a.condition), f.measure(a.outcome)]);
    return { ok: true, analysis: compareBuildings(f.lots, c, o, { condition: a.condition, outcome: a.outcome, scope: a.scope }) };
  }
  if (a.recipe === "profile_buildings") {
    if (!a.condition || !isLotMeasure(a.condition)) return { ok: false, error: "condition must be a building measure" };
    if (!f.lots.header.v || f.lots.header.v < 2) return { ok: false, error: "building years are not published yet" };
    return { ok: true, analysis: profileBuildings(f.lots, await f.measure(a.condition), { condition: a.condition, scope: a.scope }) };
  }
  if (!known(a.measure)) return { ok: false, error: "unknown measure" };
  const ws = isLotMeasure(a.measure) ? await f.measure(a.measure) : undefined;
  if (a.recipe === "change") {
    const eff = effOf(a.measure);
    return { ok: true, analysis: change(f, a.measure, ws, a.scope, eff ? [windowCounts(f, eff, undefined, a.scope)] : undefined) };
  }
  const mode = a.mode ?? (a.places?.length ? "one" : "top");
  if (mode === "one" && !a.places?.length) return { ok: false, error: "name a place, or rank with top or bottom" };
  return { ok: true, analysis: rate(f, a.measure, ws, { scope: a.scope, mode, places: a.places }) };
}
