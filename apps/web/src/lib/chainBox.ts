// The box a stack frames on the map: its borough or neighborhood, or the five boroughs citywide.
import type { Chain } from "@bludhaven/schema";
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
