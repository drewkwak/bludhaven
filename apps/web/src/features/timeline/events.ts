// Lanes for event datasets (HPD violations, NYPD complaints, collisions, sales and the rest): yearly
// counts for the city, a focused place (summed over its tracts) or one tract. Manifests and cubes
// load on demand, so only the datasets on screen cost anything.
import { createContext, useContext } from "react";
import { NO_VALUE, type ViewSearch } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { headlineCube, loadCube, loadIds, loadManifest, useAsync } from "../../lib/data";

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
  partialYear?: number | null;
  throughDate?: string;
  snapshot?: boolean;
}

/** Shown when no overlay is on: the datasets people ask about most, in this order. */
export const PINNED = ["hpd", "nypd", "collisions", "evictions", "sales", "311x", "restaurants", "dobviol", "affordable", "dob"];

export function useEventLanes(search: ViewSearch, selId?: string, inside?: Set<string>, only?: string[]): EventLane[] {
  const boot = useContext(BootContext);
  const present = (id: string) => !!boot?.root.datasets[id] && !!LAYER_INFO[id]?.overlay;
  const active = search.layers.filter(present);
  const ids = (only ?? (active.length ? active : PINNED)).filter(present);
  const st = useAsync(
    boot && ids.length
      ? async () =>
          (await Promise.all(
            ids.map(async (ds): Promise<EventLane | undefined> => {
              const m = await loadManifest(boot.root, boot.datasets, ds);
              if (!m) return undefined;
              const h = m.headline as unknown as EventHeadline | undefined;
              if (!h?.city || h.snapshot) return undefined;
              const entry = headlineCube(m);
              let years = h.city.years;
              let values: (number | null)[] = h.city.values;
              let scope = "citywide";
              const tract = entry?.level === "tract" ? entry : m.cubes[`${ds}.tract.2020`];
              if ((inside || selId) && tract) {
                const [idList, cube] = await Promise.all([loadIds(tract.ids), loadCube(tract.series.nominal!)]);
                years = cube.years.map((y) => y.year);
                if (selId) {
                  const i = idList.indexOf(selId);
                  if (i < 0) return undefined;
                  values = cube.years.map((y) => (y.value[i] === NO_VALUE ? null : y.value[i]! * (tract.scale ?? 1)));
                  scope = "this tract";
                } else {
                  const idx = idList.map((id, i) => (inside!.has(id) ? i : -1)).filter((i) => i >= 0);
                  values = cube.years.map((y) => idx.reduce((a, i) => a + (y.value[i] === NO_VALUE ? 0 : y.value[i]!), 0) * (tract.scale ?? 1));
                  scope = "here";
                }
              }
              return { id: ds, name: LAYER_INFO[ds]?.name ?? ds, years, values, partialYear: h.partialYear ?? undefined, scope };
            }),
          )).filter((x): x is EventLane => !!x)
      : null,
    [ids.join(","), selId, boot?.root.generated_at, inside],
  );
  return st.data ?? [];
}
