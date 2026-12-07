// The box a stack frames on the map: its borough or neighborhood, or the five boroughs citywide.
import type { Chain, ChainGrain } from "@bludhaven/schema";
import { serializeChain } from "@bludhaven/schema";
import type { ChainOut } from "./chain";
import type { Places } from "./data";

type Box = [number, number, number, number];

/** The box of the borough or neighborhood a stack is scoped to: the map frames it (QA-424). */
export function scopeBox(chain: Chain, places: Places | undefined): Box | undefined {
  const boxes = places?.bbox;
  if (!boxes) return undefined;
  if (chain.scope.kind !== "city") return boxes[`${chain.scope.kind}:${chain.scope.id}`];
  // Citywide, the five boroughs: the stack never opens where the last view left the map (QA-437).
  const all = Object.entries(boxes).flatMap(([k, b]) => (k.startsWith("borough:") ? [b] : []));
  return all.length
    ? [
        Math.min(...all.map((b) => b[0])),
        Math.min(...all.map((b) => b[1])),
        Math.max(...all.map((b) => b[2])),
        Math.max(...all.map((b) => b[3])),
      ]
    : undefined;
}

/**
 * The box the map frames for a stack's areas: the one picked, else the matches when some areas were
 * left out, else the stack's scope (QA-500, QA-501). Areas with no box on file (tracts) keep the scope.
 */
export function frameBox(scope: Box | undefined, places: Pick<Places, "bbox"> | undefined, keys: readonly string[]): Box | undefined {
  const all = keys.flatMap((k) => {
    const b = places?.bbox?.[k];
    return b ? [b] : [];
  });
  if (all.length === 0) return scope;
  return [
    Math.min(...all.map((b) => b[0])),
    Math.min(...all.map((b) => b[1])),
    Math.max(...all.map((b) => b[2])),
    Math.max(...all.map((b) => b[3])),
  ];
}

/**
 * What the map frames for a stack, and the key that refits it: a new stack frames its areas again,
 * even where its box is the last one's (QA-447); a row picked flies to its area, and back to the
 * matches when let go.
 */
export function chainFrame(p: {
  chain: Chain;
  box: Box | undefined;
  places: Places | undefined;
  ready: { out: ChainOut } | undefined;
  grain: ChainGrain;
  sel: string | undefined;
}): { view: Box | undefined; frame: string } {
  const picked = p.sel?.startsWith(`${p.grain}:`) === true ? p.sel : undefined;
  const frame = `${JSON.stringify({ ...serializeChain(p.chain), sort: 0 })}|${picked ?? ""}`;
  return { view: frameBox(p.box, p.places, picked ? [picked] : matchKeys(p.ready?.out, p.grain)), frame };
}

/** The areas that pass every layer, when some were left out: the map frames them (QA-501). */
function matchKeys(out: ChainOut | undefined, grain: ChainGrain): string[] {
  if (!out || out.kept === 0 || out.kept >= out.eligible) return [];
  return out.rows.flatMap((row) => (row.kept ? [`${grain}:${row.id}`] : []));
}
