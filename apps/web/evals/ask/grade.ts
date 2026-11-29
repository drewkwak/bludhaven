// Grading for Spike Ask-3: what Ask would open (compiled C7 search, or a refusal) against a case.
import { parseSearch, whereStep } from "@bludhaven/schema";
import type { Refusal } from "@bludhaven/schema";
import type { AskCatalog } from "../../src/ask/catalog";
import { resolvePlace } from "../../src/ask/compile";
import type { Case, Expect } from "./cases";

export type Outcome =
  | { search: Record<string, string | number>; headline: string }
  | { refusal: Refusal }
  | { error: string };

export interface Grade {
  ok: boolean;
  /** Why it failed, field by field. */
  why: string[];
  /** Checks dropped because the catalog lacks what the case names. */
  dropped: string[];
  /** A digit in the headline outside a slot or a named year. */
  unboundNumber: boolean;
}

const placeId = (cat: AskCatalog, phrase: string) => {
  const p = resolvePlace(cat, phrase);
  return p ? `${p.kind}:${p.id}` : undefined;
};

/** Every gold dataset and place the case names must exist, or the case is skipped. */
export function caseProblems(cat: AskCatalog, c: Case): string[] {
  const out: string[] = [];
  // Only the main expectation must be posable; an alternate naming a missing dataset just never matches.
  const all = [c.expect].filter((e): e is Expect => !!e);
  for (const e of all) {
    const ids =
      e.dataset === undefined
        ? []
        : Array.isArray(e.dataset)
          ? e.dataset
          : [e.dataset];
    if (ids.length && !ids.some((id) => cat.byId.has(id)))
      out.push(`no dataset ${ids.join("|")} in the catalog`);
    const jids = e.join ? [e.join.dataset].flat() : [];
    // A join whose second dataset is not mapped is skipped only when no alternative can be graded.
    if (jids.length && !jids.some((id) => cat.byId.has(id)) && !c.alt?.length)
      out.push(`no join dataset ${jids.join("|")} in the catalog`);
    if (typeof e.place === "string" && !placeId(cat, e.place))
      out.push(`place "${e.place}" does not resolve`);
  }
  return out;
}

function gradeExpect(
  cat: AskCatalog,
  e: Expect,
  o: Outcome,
): Omit<Grade, "unboundNumber"> {
  const why: string[] = [];
  const dropped: string[] = [];
  if (!("search" in o))
    return {
      ok: false,
      why: ["refusal" in o ? `refused (${o.refusal})` : `no view (${o.error})`],
      dropped,
    };
  const s = parseSearch(o.search as Record<string, unknown>);
  const steps = (s.steps ?? []) as {
    kind: string;
    rel?: string;
    set?: string;
  }[];
  const nycha =
    steps.find((x) => x.kind === "measure")?.rel ??
    (steps.some((x) => x.kind === "set" && x.set === "nycha")
      ? "only"
      : undefined);
  const ds = s.layers?.find((l) => l !== "boro");
  const want =
    e.dataset === undefined
      ? []
      : (Array.isArray(e.dataset) ? e.dataset : [e.dataset]).filter((id) =>
          cat.byId.has(id),
        );
  if (e.dataset !== undefined && !want.length)
    return { ok: false, why: ["dataset not in the catalog"], dropped };
  if (want.length && (!ds || !want.includes(ds)))
    why.push(`dataset ${ds} ≠ ${want.join("|")}`);
  if (e.cat) {
    const d = ds ? cat.byId.get(ds) : undefined;
    const matching =
      d?.categories.filter(
        (c) =>
          c.label.toLowerCase().includes(e.cat!) ||
          c.key.toLowerCase().includes(e.cat!),
      ) ?? [];
    if (!matching.length)
      dropped.push(`cat ~${e.cat} (no such category in ${ds})`);
    else if (!matching.some((c) => c.key === s.cat))
      why.push(`cat ${s.cat ?? "all"} ≠ ~${e.cat}`);
  }
  if (e.place !== undefined) {
    const got = s.focus ?? s.sel[0];
    const gold = e.place === null ? undefined : placeId(cat, e.place);
    if (gold !== got) {
      // A multi-NTA neighborhood ("nta:A+B") also passes when the answer focuses on one of its parts.
      const parts = gold?.replace(/^nta:/, "").split("+") ?? [];
      const gotParts = got?.replace(/^nta:/, "").split("+") ?? [];
      if (!(
        gold?.startsWith("nta:") &&
        got?.startsWith("nta:") &&
        gotParts.every((p) => parts.includes(p))
      ))
        why.push(`place ${got ?? "none"} ≠ ${gold ?? "none"}`);
    }
  }
  if ((s.rank ?? undefined) !== e.rank)
    why.push(`rank ${s.rank ?? "none"} ≠ ${e.rank ?? "none"}`);
  if (nycha !== e.nycha)
    why.push(`nycha ${nycha ?? "none"} ≠ ${e.nycha ?? "none"}`);
  const w = whereStep(s.steps);
  if (e.join) {
    const jw = [e.join.dataset].flat();
    if (!jw.some((id) => cat.byId.has(id)))
      why.push(`join dataset ${jw.join("|")} not in the catalog`);
    else if (!w) why.push(`no join ≠ ${jw.join("|")}`);
    else {
      if (!jw.includes(w.dataset))
        why.push(`join ${w.dataset} ≠ ${jw.join("|")}`);
      if (e.join.cmp && !e.join.cmp.includes(w.cmp))
        why.push(`join cmp ${w.cmp} ≠ ${e.join.cmp.join("|")}`);
    }
  } else if (w) why.push(`stray join ${w.dataset}.${w.cmp}`);
  if (e.lens && s.lens !== e.lens) why.push(`lens ${s.lens} ≠ ${e.lens}`);
  if (e.year !== undefined && s.year !== e.year)
    why.push(`year ${s.year ?? "latest"} ≠ ${e.year}`);
  if (e.from !== undefined && s.from !== e.from)
    why.push(`from ${s.from ?? "none"} ≠ ${e.from}`);
  return { ok: why.length === 0, why, dropped };
}

export function grade(cat: AskCatalog, c: Case, o: Outcome): Grade {
  const years = [...c.q.matchAll(/\b(19|20)\d{2}\b/g)].map((m) => m[0]);
  const unboundNumber =
    "headline" in o &&
    /\d/.test(
      years.reduce(
        (h, y) => h.replaceAll(y, ""),
        o.headline.replace(/\{[a-zA-Z]+\}/g, ""),
      ),
    );
  const options: (Expect | { refuse: Refusal[] })[] = [
    ...(c.refuse ? [{ refuse: c.refuse }] : []),
    ...(c.expect ? [c.expect] : []),
    ...(c.alt ?? []),
  ];
  let first: Omit<Grade, "unboundNumber"> | undefined;
  for (const opt of options) {
    const g =
      "refuse" in opt
        ? "refusal" in o && opt.refuse.includes(o.refusal)
          ? { ok: true, why: [], dropped: [] }
          : {
              ok: false,
              why: [
                "refusal" in o
                  ? `refusal ${o.refusal} ≠ ${opt.refuse.join("|")}`
                  : `answered, should refuse (${opt.refuse.join("|")})`,
              ],
              dropped: [],
            }
        : gradeExpect(cat, opt, o);
    if (g.ok)
      return {
        ...g,
        ok: !unboundNumber,
        why: unboundNumber ? ["unbound number in headline"] : [],
        unboundNumber,
      };
    first ??= g;
  }
  return { ...first!, unboundNumber };
}
