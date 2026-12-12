// Lanes for event datasets: yearly counts for the city, a focused place, or one tract.
import { createContext, useContext } from "react";
import { NO_VALUE, type ViewSearch } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import { PINNED, type Boot } from "../../lib/boot";
import { medianOfGroups, middleByYear } from "./groups";
import { headlineCube, loadCube, loadIds, loadManifest, useAsync } from "../../lib/data";

export interface EventLane {
  id: string;
  name: string;
  years: number[];
  values: (number | null)[];
  partialYear?: number;
  scope: string;
  typical?: (number | null)[];
}

export const BootContext = createContext<Boot | null>(null);

export interface EventHeadline {
  city: { years: number[]; values: number[] };
  partialYear?: number | null;
  throughDate?: string;
  snapshot?: boolean;
}

export { PINNED };

export function useEventLanes(search: ViewSearch, selId?: string, inside?: Set<string>, only?: string[], peers?: Record<string, string>): EventLane[] {
  const boot = useContext(BootContext);
  const present = (id: string) => !!boot?.root.datasets[id] && !!LAYER_INFO[id]?.overlay;
  const active = search.layers.filter(present);
  const ids = (only ?? (active.length ? active : PINNED)).filter(present);
  const city = !selId && !inside && boot && ids.every((id) => (boot.lanes && id in boot.lanes) || !boot.root.datasets[id]);
  const st = useAsync(
    boot && ids.length && !city
      ? async () => (await Promise.all(ids.map(async (ds): Promise<EventLane | undefined> => {
          const m = await loadManifest(boot.root, boot.datasets, ds);
          const h = m?.headline as unknown as EventHeadline | undefined;
          if (!m || !h?.city || h.snapshot) return undefined;
          const entry = headlineCube(m);
          const tract = entry?.level === "tract" ? entry : m.cubes[`${ds}.tract.2020`];
          let { years } = h.city, values: (number | null)[] = h.city.values, scope = "citywide", typical: (number | null)[] | undefined;
          if ((inside || selId) && tract) {
            const [idList, cube] = await Promise.all([loadIds(tract.ids), loadCube(tract.series.nominal!)]);
            const scale = tract.scale ?? 1;
            years = cube.years.map((y) => y.year);
            if (selId) {
              const i = idList.indexOf(selId);
              if (i < 0) return undefined;
              values = cube.years.map((y) => (y.value[i] === NO_VALUE ? null : y.value[i]! * scale));
              scope = "this tract";
              typical = middleByYear(cube, scale);
            } else {
              const idx = idList.map((id, i) => (inside!.has(id) ? i : -1)).filter((i) => i >= 0);
              values = cube.years.map((y) => idx.reduce((a, i) => a + (y.value[i] === NO_VALUE ? 0 : y.value[i]!), 0) * scale);
              scope = "here";
              if (peers) {
                const groupOf = idList.map((id) => peers[id]);
                typical = cube.years.map((y) => medianOfGroups(y.value, groupOf, scale));
              }
            }
          }
          return { id: ds, name: LAYER_INFO[ds]?.name ?? ds, years, values, partialYear: h.partialYear ?? undefined, scope, ...(typical ? { typical } : {}) };
        }))).filter((x): x is EventLane => !!x)
      : null,
    [ids.join(","), selId, boot?.root.generated_at, inside, peers],
  );
  if (city) return ids.flatMap((id) => (boot.lanes[id] ? [{ id, name: LAYER_INFO[id]?.name ?? id, years: boot.lanes[id]!.years, values: boot.lanes[id]!.values, partialYear: boot.lanes[id]!.partialYear, scope: "citywide" }] : []));
  return st.data ?? [];
}
