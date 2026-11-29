// Named sets (NYCHA developments) and the relations follow-up questions use. Thresholds are stated
// once here and repeated in the dossier's method note.
import type {
  DatasetManifest,
  Relation,
  SetId,
  Step,
  WhereCmp,
} from "@bludhaven/schema";
import { pubJson } from "./pub";

export interface SetFile {
  name: string;
  as_of: string | null;
  book?: { n: number; apts: number; pop: number };
  /** id -> [name, borough, apartments, population, NYCHA avg gross rent, year built, x, y, bbox] */
  items: Record<
    string,
    [
      string,
      string,
      number | null,
      number | null,
      number | null,
      number | null,
      number,
      number,
      [number, number, number, number],
    ]
  >;
  /** tract -> [share of land that is the set, metres to the nearest item, nearest id] */
  tracts: Record<string, [number, number, string]>;
}

export const loadSet = (m: DatasetManifest) => pubJson<SetFile>(m.files!.set!);

/** A tract is "in" NYCHA when at least a fifth of its land is NYCHA. */
export const INSIDE_SHARE = 0.2;
/** "Around" is every other tract within 400 m (about a five-minute walk). */
export const AROUND_M = 400;
/** "Outside" starts at 800 m, so the two groups do not touch. */
export const OUTSIDE_M = 800;

export function tractsFor(
  set: SetFile,
  rel: Relation,
  allTracts: string[],
): Set<string> {
  const out = new Set<string>();
  for (const id of allTracts) {
    const t = set.tracts[id];
    const share = t?.[0] ?? 0;
    const dist = t?.[1] ?? Infinity;
    if (rel === "inside" && share >= INSIDE_SHARE) out.add(id);
    else if (
      (rel === "around" || rel === "compare") &&
      share < INSIDE_SHARE &&
      dist <= AROUND_M
    )
      out.add(id);
    else if (rel === "outside" && dist > OUTSIDE_M) out.add(id);
  }
  return out;
}

export const SET_NAMES: Record<SetId, string> = { nycha: "NYCHA developments" };
const REL_WORDS: Record<Relation, string> = {
  around: "around",
  inside: "inside",
  outside: "away from",
  compare: "around vs away from",
};

/** "where it is highest", "with any", for a join step's chip and caption. */
export const CMP_WORDS: Record<WhereCmp, string> = {
  top: "most",
  bottom: "fewest",
  any: "any",
  none: "none",
  vs: "compared with",
};

/** A join step in words: "Tracts with the most evictions", "Tracts where rent rose the most". */
export function whereLabel(
  s: Extract<Step, { kind: "where" }>,
  name: string,
): string {
  if (s.dataset === "rent") {
    const ch = s.x !== "amount";
    return s.cmp === "top"
      ? ch
        ? "where rent rose the most"
        : "with the highest rent"
      : s.cmp === "bottom"
        ? ch
          ? "where rent rose the least"
          : "with the lowest rent"
        : `compared with ${ch ? "rent change" : "rent"}`;
  }
  // The category ("tobacco-retail-dealer") is part of what picks the areas, so it is named too.
  const n = `${name.toLowerCase()}${s.x ? ` (${s.x.replace(/-/g, " ")})` : ""}`;
  return s.cmp === "top"
    ? `with the most ${n}`
    : s.cmp === "bottom"
      ? `with the fewest ${n}`
      : s.cmp === "any"
        ? `with any ${n}`
        : s.cmp === "none"
          ? `with no ${n}`
          : `compared with ${n}`;
}

export function stepLabel(s: Step, steps: Step[]): string {
  if (s.kind === "set") return SET_NAMES[s.set];
  if (s.kind === "where") return `Tracts ${whereLabel(s, s.dataset)}`;
  const ref = steps[s.ref];
  const name =
    ref?.kind === "set"
      ? ref.set === "nycha"
        ? "NYCHA"
        : SET_NAMES[ref.set]
      : "it";
  return `${s.measure === "rent" ? "Rent" : "Measured"} ${REL_WORDS[s.rel]} ${name}`;
}

/** The last measure step, and the set it builds on. */
export function activeMeasure(steps: Step[]) {
  const m = [...steps]
    .reverse()
    .find((s): s is Extract<Step, { kind: "measure" }> => s.kind === "measure");
  const set = m
    ? steps[m.ref]
    : [...steps].reverse().find((s) => s.kind === "set");
  return { measure: m, set: set?.kind === "set" ? set.set : undefined };
}
