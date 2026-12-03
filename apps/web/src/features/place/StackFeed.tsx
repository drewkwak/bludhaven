// Loads the stacked measures for a place and hands the map its layer (stackLayer), with each
// measure's name for the legend. Renders nothing itself. Lazy, with the measures code.
import { useEffect, useMemo } from "react";
import type { MeasureRef } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { useAsync, type Places } from "../../lib/data";
import { canonical, defOf, loadPickable, refKey } from "../../lib/measures";
import { loadMeasures } from "../../lib/measuresLoad";
import { parseFocus, tractsIn } from "../../lib/stats";
import { STACK_COLORS, stackLayer, type StackView } from "./stackLayer";
import { m as msg } from "../../paraglide/messages.js";

const ROLE = [msg.pl2_stack_role_lighter, msg.pl2_stack_role_dot, msg.pl2_stack_role_outline] as const;

export default function StackFeed({
  boot,
  places,
  focusId,
  refs,
  onStack,
}: {
  boot: Boot;
  places: Places | undefined;
  focusId: string | undefined;
  refs: readonly MeasureRef[];
  onStack: (s: StackView | null) => void;
}) {
  const pick = useAsync(loadPickable, []).data;
  const keys = refs.map(refKey).join(",");
  const canon = useMemo(() => (pick ? refs.slice(0, 3).map((r) => canonical(r, pick)) : []), [pick, keys]);
  const focus = parseFocus(focusId, places);
  const tracts = useMemo(() => (focus && places ? [...tractsIn(focus, places)].sort() : []), [focus?.id, places]);
  const data = useAsync(canon.length && tracts.length ? () => loadMeasures(boot, canon, tracts) : null, [
    canon.map(refKey).join(","),
    tracts.length,
    tracts[0],
  ]).data;
  useEffect(() => {
    if (!data || !places || !pick) return onStack(null);
    const series = data.map((m) => m ?? undefined);
    onStack({
      layer: stackLayer(series, places),
      measures: canon.map((r, i) => ({
        no: i + 1,
        color: STACK_COLORS[i]!,
        // The unit with each name, so a reader knows what "more" counts (per homes or per residents).
        text: msg.pl2_stack_measure({ label: defOf(r, pick).label, per: defOf(r, pick).per, role: series[i] ? ROLE[i]!() : msg.pl2_stack_no_data() }),
      })),
      span: ((m) => (m ? msg.pl2_years_span({ from: String(m.from), to: String(m.to) }) : ""))(series.find((m) => m)),
    });
  }, [data, places, pick]);
  useEffect(() => () => onStack(null), []);
  return null;
}
