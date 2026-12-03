// Each home named by the address the person asked for (?n=, one per entity in ?e= order), with the
// lot's own address, or the tract it is shown by, kept beside it as `listed`.
import { cleanAsked } from "../../lib/asked";
import { askedTitle, sameAddress } from "../../lib/askedName";
import { entityStr, type EntityRef } from "./grammar";

export function nameEntities<T extends { ref: EntityRef; title: string; listed?: string; asked?: string }>(
  es: T[],
  asked: EntityRef[],
  names: string[],
): T[] {
  const by = new Map(asked.map((r, i) => [entityStr(r), cleanAsked(names[i])] as const));
  return es.map((e) => {
    const n = by.get(entityStr(e.ref));
    // A landmark keeps its name over the address typed, as its building page does (QA-206), and
    // says the address typed beside its tax lot's ("350 5th Avenue · tax lot listed as 338 5th Avenue").
    if (n && e.listed && e.ref.kind === "lot" && !sameAddress(n, e.listed) && !sameAddress(n, e.title)) return { ...e, asked: askedTitle(n) };
    if (!n || e.listed || (e.ref.kind === "lot" && sameAddress(n, e.title))) return e;
    return { ...e, title: askedTitle(n), listed: e.title };
  });
}

/**
 * Splits off the places the city's files don't have (`gone`), keeping the asked-for refs and names
 * lined up with the places that stay. The gone ones are named once on the page, never compared.
 */
export function dropGone<T extends { e: { ref: EntityRef; title: string; missing?: string; gone?: boolean } }>(all: T[], refs: EntityRef[], names?: string[]) {
  const keep = all.flatMap((x, i) => (x.e.gone ? [] : [i]));
  return {
    kept: keep.map((i) => all[i]!),
    refs: keep.map((i) => refs[i]!),
    names: names ? keep.map((i) => names[i] ?? "") : undefined,
    notFound: all.filter((x) => x.e.gone).map((x) => ({ ref: x.e.ref, title: x.e.title, why: x.e.missing ?? "" })),
  };
}
