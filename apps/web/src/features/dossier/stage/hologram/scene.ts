// 3D scene builders from @bludhaven/schema/lotsun, plus localized callout rest-count copy.
import { count } from "@bludhaven/schema/format";
import { m } from "../../../../paraglide/messages.js";
export {
  buildScene,
  cellsAround,
  litFloors,
  PLAN_FRAME_M,
  prismsIn,
  ring,
  type LitFloor,
  type PlanIn,
  type Prism,
  type Scene,
  type XY,
} from "@bludhaven/schema/lotsun";

/** Open violations past the shown floors, so callouts always add up to the open total (QA-52). */
export function restOpen(open: number, shown: readonly { n: number }[], lit: readonly { n: number }[]) {
  const unplaced = Math.max(0, open - shown.reduce((a, f) => a + f.n, 0));
  const noFloor = Math.max(0, open - lit.reduce((a, f) => a + f.n, 0));
  const sub =
    noFloor >= unplaced
      ? m.bld_3d_rest_nofloor()
      : noFloor
        ? m.bld_3d_rest_mixed({ a: count(unplaced - noFloor), b: count(noFloor) })
        : m.bld_3d_rest_other();
  return { unplaced, sub };
}
