// Lanes for event datasets (HPD violations, NYPD complaints, collisions, sales and the rest): yearly
// counts for the city, a focused place (summed over its tracts) or one tract. Manifests and cubes
// load on demand, so only the datasets on screen cost anything.
import { createContext, useContext } from "react";
import { NO_VALUE, type ViewSearch } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import { PINNED, type Boot } from "../../lib/boot";
import { medianOfGroups } from "./groups";
import {
  headlineCube,
  loadCube,
  loadIds,
  loadManifest,
  useAsync,
} from "../../lib/data";

export interface EventLane {
  id: string;
  name: string;
  years: number[];
  values: (number | null)[];
  partialYear?: number;
  scope: string;
  /** The median place of the same kind each year (the median tract, or with `peers` the median
   * group), so a count reads against a typical place. */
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

/**
 * `peers` maps each tract to the group it belongs to (a neighborhood). With `inside`, the lane is
 * the sum over the tracts inside, and its typical is the median group's sum the same year.
 */
export function useEventLanes(
  search: ViewSearch,
  selId?: string,
  inside?: Set<string>,
  only?: string[],
  peers?: Record<string, string>,
): EventLane[] {
  const boot = useContext(BootContext);
  const present = (id: string) =>
    !!boot?.root.datasets[id] && !!LAYER_INFO[id]?.overlay;
  const active = search.layers.filter(present);
  const ids = (only ?? (active.length ? active : PINNED)).filter(present);
  // Citywide lanes the server already sent: render them synchronously, so the first paint is final.
  const city =
    !selId &&
    !inside &&
    boot &&
    ids.every((id) => boot.lanes?.[id] || !boot.root.datasets[id]);
  const st = useAsync(
    boot && ids.length && !city
      ? async () =>
          (
            await Promise.all(
              ids.map(async (ds): Promise<EventLane | undefined> => {
                const m = await loadManifest(boot.root, boot.datasets, ds);
                if (!m) return undefined;
                const h = m.headline as unknown as EventHeadline | undefined;
                if (!h?.city || h.snapshot) return undefined;
                const entry = headlineCube(m);
                let years = h.city.years;
                let values: (number | null)[] = h.city.values;
                let scope = "citywide";
                let typical: (number | null)[] | undefined;
                const tract =
                  entry?.level === "tract"
                    ? entry
                    : m.cubes[`${ds}.tract.2020`];
                if ((inside || selId) && tract) {
                  const [idList, cube] = await Promise.all([
                    loadIds(tract.ids),
                    loadCube(tract.series.nominal!),
                  ]);
                  years = cube.years.map((y) => y.year);
                  if (selId) {
                    const i = idList.indexOf(selId);
                    if (i < 0) return undefined;
                    values = cube.years.map((y) =>
                      y.value[i] === NO_VALUE
                        ? null
                        : y.value[i]! * (tract.scale ?? 1),
                    );
                    scope = "this tract";
                    typical = cube.years.map((y) => {
                      const xs: number[] = [];
                      for (const v of y.value) if (v !== NO_VALUE) xs.push(v);
                      xs.sort((a, b) => a - b);
                      return xs.length
                        ? xs[xs.length >> 1]! * (tract.scale ?? 1)
                        : null;
                    });
                  } else {
                    const idx = idList
                      .map((id, i) => (inside!.has(id) ? i : -1))
                      .filter((i) => i >= 0);
                    values = cube.years.map(
                      (y) =>
                        idx.reduce(
                          (a, i) =>
                            a + (y.value[i] === NO_VALUE ? 0 : y.value[i]!),
                          0,
                        ) * (tract.scale ?? 1),
                    );
                    scope = "here";
                    if (peers) {
                      const groupOf = idList.map((id) => peers[id]);
                      typical = cube.years.map((y) =>
                        medianOfGroups(y.value, groupOf, tract.scale ?? 1),
                      );
                    }
                  }
                }
                return {
                  id: ds,
                  name: LAYER_INFO[ds]?.name ?? ds,
                  years,
                  values,
                  partialYear: h.partialYear ?? undefined,
                  scope,
                  ...(typical ? { typical } : {}),
                };
              }),
            )
          ).filter((x): x is EventLane => !!x)
      : null,
    [ids.join(","), selId, boot?.root.generated_at, inside, peers],
  );
  if (city) {
    return ids.flatMap((id) => {
      const l = boot.lanes[id];
      return l
        ? [
            {
              id,
              name: LAYER_INFO[id]?.name ?? id,
              years: l.years,
              values: l.values,
              partialYear: l.partialYear,
              scope: "citywide",
            },
          ]
        : [];
    });
  }
  return st.data ?? [];
}
