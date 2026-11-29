// The compare page's reading of the query grammar (C11): which entities a link names. Entities are
// lots and areas here; an old building link ("b:") is read as a lot.
import { entityStr, parseEntity, type EntityRef } from "@bludhaven/schema";
import { isBbl } from "@bludhaven/schema/building";

export {
  entityStr,
  resolveGrain,
  type EntityRef,
  type Grain,
} from "@bludhaven/schema";

/** The most entities one compare view holds (C11 OP_ENTITIES.compare). */
export const MAX_ENTITIES = 4;
const KINDS = new Set(["lot", "tract", "nta", "zip"]);
const RX: Record<string, RegExp> = {
  lot: /^[1-5]\d{9}$/,
  tract: /^36(005|047|061|081|085)\d{6}$/,
  nta: /^[A-Z]{2}\d{4}$/,
  zip: /^1[01]\d{3}$/,
};

/** The `e` search param: lots and areas only, valid ids, deduplicated, at most MAX_ENTITIES. */
export function parseEntities(raw: unknown): EntityRef[] {
  const parts =
    typeof raw === "string"
      ? raw.split(",")
      : Array.isArray(raw)
        ? raw.map(String)
        : [];
  const out: EntityRef[] = [];
  for (const p of parts) {
    const e = parseEntity(p.trim().replace(/^b:/, "lot:"));
    if (
      !e ||
      !KINDS.has(e.kind) ||
      !RX[e.kind]!.test(e.id) ||
      (e.kind === "lot" && !isBbl(e.id))
    )
      continue;
    if (!out.some((x) => entityStr(x) === entityStr(e))) out.push(e);
    if (out.length === MAX_ENTITIES) break;
  }
  return out;
}
export const serializeEntities = (es: EntityRef[]) =>
  es.map(entityStr).join(",");
/** The grains this page reads: a lot and the areas that hold it. */
export type AreaGrain = "lot" | "tract" | "nta" | "zip";
