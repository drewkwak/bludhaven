import { useEffect, useState } from "react";
import type { Cube, DatasetManifest, RootManifest } from "@bludhaven/schema";
import { pubCube, pubJson } from "./pub";

/** A promise's value as state; keeps the last value while the next one loads (no flash). */
export function useAsync<T>(f: (() => Promise<T>) | null, deps: unknown[]): { data: T | undefined; error?: string; loading: boolean } {
  const [st, set] = useState<{ data: T | undefined; error?: string; loading: boolean }>({ data: undefined, loading: !!f });
  useEffect(() => {
    if (!f) return;
    let live = true;
    set((s) => ({ ...s, loading: true }));
    f().then(
      (data) => live && set({ data, loading: false }),
      (e) => live && set((s) => ({ ...s, error: String(e), loading: false })),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return st;
}

export type Places = {
  tract: Record<string, [name: string, nta: string, borough: string, x: number, y: number]>;
  nta: Record<string, [name: string, borough: string, x: number, y: number]>;
  borough: Record<string, [name: string, x: number, y: number]>;
  zip?: Record<string, [x: number, y: number]>;
  /** Bounds by "borough:36081", "nta:BK0101". */
  bbox?: Record<string, [w: number, s: number, e: number, n: number]>;
};

export const loadPlaces = (geo: DatasetManifest) => pubJson<Places>(geo.files!.places!);
export const loadLabels = (geo: DatasetManifest) => pubJson<[number, string, number, number][]>(geo.files!.labels!);
export const loadIds = (path: string) => pubJson<string[]>(path);
export const loadCube = (path: string): Promise<Cube> => pubCube(path);

export interface RentProfile {
  id: string;
  years: number[];
  periods: string[];
  value: Record<string, (number | null)[]>;
  moe: Record<string, (number | null)[]>;
  top: number[];
  xw: number[];
}
export const loadProfile = (rent: DatasetManifest, id: string) => pubJson<RentProfile>(`${rent.profiles}tract/${id}.json`);

/** Prefetch the slices next to the shown year on idle (C3: the years next to it prefetch). */
export function prefetchNeighbors(paths: (string | undefined)[]) {
  const run = () => paths.forEach((p) => p && void pubCube(p).catch(() => {}));
  if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 2000 });
  else setTimeout(run, 300);
}

const manifests = new Map<string, Promise<DatasetManifest | undefined>>();
/** A dataset's manifest: inlined in the first page for rent, geo and NYCHA; fetched once otherwise. */
export function loadManifest(root: RootManifest, inline: Record<string, DatasetManifest>, id: string): Promise<DatasetManifest | undefined> {
  if (inline[id]) return Promise.resolve(inline[id]);
  const entry = root.datasets[id];
  if (!entry) return Promise.resolve(undefined);
  let p = manifests.get(id);
  if (!p) {
    // A failed read is forgotten, so the next ask (a layer button, a retry) tries again.
    p = pubJson<unknown>(entry.manifest).then(asDataset).catch(() => {
      manifests.delete(id);
      return undefined;
    });
    manifests.set(id, p);
  }
  return p;
}

/**
 * A dataset manifest fetched in the browser. The pipeline validates every manifest against C4
 * before it publishes, and the server decodes the ones it inlines; here a shape check is enough,
 * which keeps Effect's schema runtime (about 25 KB gzip) out of the client bundle.
 */
export function asDataset(j: unknown): DatasetManifest {
  const m = j as Partial<DatasetManifest> | null;
  if (!m || typeof m !== "object" || typeof m.dataset !== "string" || typeof m.cubes !== "object" || m.cubes === null) throw new Error("not a dataset manifest");
  return m as DatasetManifest;
}

/** The headline cube of an event dataset at the finest level it has (tract, then NTA, then ZIP). */
export function headlineCube(m: DatasetManifest) {
  for (const level of ["tract", "nta", "zip"]) {
    const c = m.cubes[`${m.dataset}.${level}.2020`];
    if (c) return c;
  }
  return Object.values(m.cubes)[0];
}

/**
 * Dataset details (source, link, notes, licence): a separate chunk (about 25 KB), loaded once and
 * only when something on screen needs it, never for the first view.
 */
export function useDetails(when = true) {
  return useAsync(when ? () => import("@bludhaven/catalog").then((m) => m.loadDatasetDetails()) : null, [when]).data;
}
