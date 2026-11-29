// Each home named by the address the person asked for (?n=, one per entity in ?e= order), with the
// lot's own address, or the tract it is shown by, kept beside it as `listed`.
import { cleanAsked } from "../../lib/asked";
import { askedTitle, sameAddress } from "../../lib/askedName";
import { entityStr, type EntityRef } from "./grammar";

export function nameEntities<T extends { ref: EntityRef; title: string; listed?: string }>(
  es: T[],
  asked: EntityRef[],
  names: string[],
): T[] {
  const by = new Map(asked.map((r, i) => [entityStr(r), cleanAsked(names[i])] as const));
  return es.map((e) => {
    const n = by.get(entityStr(e.ref));
    if (!n || (e.ref.kind === "lot" && sameAddress(n, e.title))) return e;
    return { ...e, title: askedTitle(n), listed: e.title };
  });
}
