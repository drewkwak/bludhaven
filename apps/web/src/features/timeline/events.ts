// Lanes for event datasets (HPD violations, evictions, 311): yearly counts for the city, or for the
// selected place when its geography has them. Counts come from each dataset's series cube.
import { createContext, useContext } from "react";
import { NO_VALUE, type ViewSearch } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, useAsync } from "../../lib/data";

export interface EventLane {
  id: string;
  name: string;
  years: number[];
  values: (number | null)[];
  partialYear?: number;
  scope: string;
}

export const BootContext = createContext<Boot | null>(null);

export interface EventHeadline {
  city: { years: number[]; values: number[] };
  partialYear?: number;
  throughDate?: string;
}

export function useEventLanes(search: ViewSearch, selId?: string, inside?: Set<string>): EventLane[] {
  const boot = useContext(BootContext);
  const active = search.layers.filter((l) => LAYER_INFO[l]?.overlay && LAYER_INFO[l]?.dataset && boot?.datasets[LAYER_INFO[l]!.dataset!]);
  // With nothing turned on, show every event dataset there is, so a selection's dossier and lanes agree.
  const ids = (active.length ? active : (["hpd", "evictions", "311", "affordable", "dob"] as const).filter((l) => boot?.datasets[LAYER_INFO[l].dataset!])).map((l) => LAYER_INFO[l].dataset!);
  const st = useAsync(
    boot && ids.length
      ? async () =>
          Promise.all(
            ids.map(async (ds) => {
              const m = boot.datasets[ds]!;
              const h = m.headline as unknown as EventHeadline;
              const entry = Object.values(m.cubes).find((c) => c.level === "tract");
              let years = h.city.years;
              let values: (number | null)[] = h.city.values;
              let scope = "citywide";
              if (inside && entry && !selId && entry.level === "tract") {
                const [idList, cube] = await Promise.all([loadIds(entry.ids), loadCube(entry.series.nominal!)]);
                const idx = idList.map((id, i) => (inside.has(id) ? i : -1)).filter((i) => i >= 0);
                years = cube.years.map((y) => y.year);
                values = cube.years.map((y) => idx.reduce((a, i) => a + (y.value[i] === NO_VALUE ? 0 : y.value[i]!), 0) * (entry.scale ?? 1));
                scope = "here";
              }
              if (selId && entry) {
                const [idList, cube] = await Promise.all([loadIds(entry.ids), loadCube(entry.series.nominal!)]);
                const i = idList.indexOf(selId);
                if (i >= 0) {
                  years = cube.years.map((y) => y.year);
                  values = cube.years.map((y) => (y.value[i] === NO_VALUE ? null : y.value[i]! * (entry.scale ?? 1)));
                  scope = "this tract";
                }
              }
              return { id: ds, name: LAYER_INFO[ds as keyof typeof LAYER_INFO]?.name ?? ds, years, values, partialYear: h.partialYear, scope } satisfies EventLane;
            }),
          )
      : null,
    [ids.join(","), selId, boot?.root.generated_at, inside],
  );
  return st.data ?? [];
}
