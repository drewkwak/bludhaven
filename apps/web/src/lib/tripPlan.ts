// Step-by-step subway trips from the transit set's graph: "how do I get to work from here". The graph
// is the one the station-to-station table is computed on (scheduled weekday mornings, half the
// headway to board, the MTA's transfer times), so a trip's total matches the table's. A trip is a walk
// to one of the stations near the start, the rides and changes, and a walk from a station near the
// end; walking the whole way counts too. Pure.
import { DETOUR, metresBetween, type Station } from "./transit";

export interface TripGraph {
  /** As in the station-to-station table. */
  stations: Station[];
  /** [route, platform "N" | "S", where its trains are signed to]. */
  lines: [string, string, string][];
  /** [kind (0 boarding side, 1 arrival side, 2 on a line), station index, line index or -1] per node. */
  nodes: number[];
  /** [from node, to node, seconds] per edge. */
  edges: number[];
  walk_m_per_min: number;
}

type P = readonly [number, number];
export type Step =
  | { kind: "walk"; min: number; to: string }
  | {
      kind: "ride";
      route: string;
      /** The platform the live arrivals call it by. */
      dir: "N" | "S";
      toward: string;
      board: { id: string; name: string };
      alight: { id: string; name: string };
      stops: number;
      /** Riding only, without the wait to board. */
      min: number;
    }
  | { kind: "ferry"; min: number; to: string };

export interface TripPlan {
  /** Door to door, the waits included. */
  minutes: number;
  walkOnly: boolean;
  steps: Step[];
}

/** Stations tried at each end, and the longest walk to one. */
const ENDS = 6;
const MAX_WALK_MIN = 25;

interface Adj {
  to: Int32Array;
  w: Int32Array;
  start: Int32Array;
}
const cache = new WeakMap<TripGraph, Adj>();
function adjOf(g: TripGraph): Adj {
  const hit = cache.get(g);
  if (hit) return hit;
  const n = g.nodes.length / 3;
  const m = g.edges.length / 3;
  const start = new Int32Array(n + 1);
  for (let e = 0; e < m; e++) start[g.edges[e * 3]! + 1]!++;
  for (let i = 0; i < n; i++) start[i + 1]! += start[i]!;
  const fill = start.slice(0, n);
  const to = new Int32Array(m);
  const w = new Int32Array(m);
  for (let e = 0; e < m; e++) {
    const a = g.edges[e * 3]!;
    const k = fill[a]!++;
    to[k] = g.edges[e * 3 + 1]!;
    w[k] = g.edges[e * 3 + 2]!;
  }
  const out = { to, w, start };
  cache.set(g, out);
  return out;
}

/** The stations nearest a point with the walk to each in minutes, within reach on foot. */
function near(stations: Station[], p: P, per: number) {
  const all = stations
    .map((s, i) => ({ i, min: (metresBetween(p, [s[2], s[3]]) * DETOUR) / per }))
    .sort((a, b) => a.min - b.min);
  const kept = all.filter((x) => x.min <= MAX_WALK_MIN).slice(0, ENDS);
  return kept.length ? kept : all.slice(0, 1);
}

/** The quickest trip from `a` to `b`, by subway or on foot. */
export function planTrip(g: TripGraph, a: P, b: P): TripPlan {
  const stations = g.stations;
  const per = g.walk_m_per_min;
  const walkAll = (metresBetween(a, b) * DETOUR) / per;
  const onFoot: TripPlan = { minutes: walkAll, walkOnly: true, steps: [{ kind: "walk", min: walkAll, to: "" }] };
  const n = g.nodes.length / 3;
  const boarding = new Int32Array(stations.length).fill(-1);
  const arrival = new Int32Array(stations.length).fill(-1);
  for (let v = 0; v < n; v++) {
    const k = g.nodes[v * 3]!;
    const s = g.nodes[v * 3 + 1]!;
    if (k === 0) boarding[s] = v;
    else if (k === 1) arrival[s] = v;
  }
  const { to, w, start } = adjOf(g);
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const heap: [number, number][] = [];
  const push = (x: [number, number]) => {
    heap.push(x);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heap[p]![0] <= x[0]) break;
      heap[k] = heap[p]!;
      k = p;
    }
    heap[k] = x;
  };
  const pop = () => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length) {
      let k = 0;
      for (;;) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = -1;
        let best = last[0];
        if (l < heap.length && heap[l]![0] < best) {
          m = l;
          best = heap[l]![0];
        }
        if (r < heap.length && heap[r]![0] < best) m = r;
        if (m < 0) break;
        heap[k] = heap[m]!;
        k = m;
      }
      heap[k] = last;
    }
    return top;
  };
  for (const s of near(stations, a, per)) {
    const v = boarding[s.i]!;
    if (v < 0) continue;
    const d = s.min * 60;
    if (d < dist[v]!) {
      dist[v] = d;
      push([d, v]);
    }
  }
  while (heap.length) {
    const [d, u] = pop();
    if (d > dist[u]!) continue;
    for (let k = start[u]!; k < start[u + 1]!; k++) {
      const v = to[k]!;
      const nd = d + w[k]!;
      if (nd < dist[v]!) {
        dist[v] = nd;
        prev[v] = u;
        push([nd, v]);
      }
    }
  }
  let best = -1;
  let bestS = Infinity;
  let endWalk = 0;
  for (const e of near(stations, b, per)) {
    const v = arrival[e.i]!;
    if (v < 0 || !Number.isFinite(dist[v]!)) continue;
    const t = dist[v]! + e.min * 60;
    if (t < bestS) {
      bestS = t;
      best = v;
      endWalk = e.min;
    }
  }
  if (best < 0 || bestS / 60 >= walkAll) return onFoot;
  const path: number[] = [];
  for (let v = best; v >= 0; v = prev[v]!) path.push(v);
  path.reverse();
  return { minutes: bestS / 60, walkOnly: false, steps: stepsOf(g, stations, path, dist, endWalk) };
}

const kind = (g: TripGraph, v: number) => g.nodes[v * 3]!;
const stationOf = (g: TripGraph, v: number) => g.nodes[v * 3 + 1]!;
const lineOf = (g: TripGraph, v: number) => g.nodes[v * 3 + 2]!;

function stepsOf(g: TripGraph, stations: Station[], path: number[], dist: Float64Array, endWalk: number): Step[] {
  const name = (i: number) => stations[i]![1];
  const out: Step[] = [{ kind: "walk", min: dist[path[0]!]! / 60, to: name(stationOf(g, path[0]!)) }];
  for (let k = 1; k < path.length; k++) {
    const u = path[k - 1]!;
    const v = path[k]!;
    const ku = kind(g, u);
    const kv = kind(g, v);
    if (kv === 2 && ku === 2 && lineOf(g, u) === lineOf(g, v)) {
      const last = out[out.length - 1]!;
      if (last.kind === "ride") {
        last.stops++;
        last.min += (dist[v]! - dist[u]!) / 60;
        last.alight = { id: stations[stationOf(g, v)]![0], name: name(stationOf(g, v)) };
      }
    } else if (kv === 2) {
      const [route, dir, toward] = g.lines[lineOf(g, v)]!;
      const s = stationOf(g, v);
      const here = { id: stations[s]![0], name: name(s) };
      out.push({
        kind: "ride",
        route,
        dir: dir === "S" ? "S" : "N",
        toward,
        board: here,
        alight: here,
        stops: 0,
        min: 0,
      });
    } else if (kv === 1 && ku !== 2 && stationOf(g, u) !== stationOf(g, v)) {
      // Staten Island joins the rest only by the ferry, from either side of St George.
      if (out.length === 1 && ku === 0) out[0] = { kind: "walk", min: dist[u]! / 60, to: name(stationOf(g, u)) };
      out.push({ kind: "ferry", min: (dist[v]! - dist[u]!) / 60, to: name(stationOf(g, v)) });
    } else if (ku === 1 && kv === 0 && name(stationOf(g, u)) !== name(stationOf(g, v))) {
      // A change between two stations of one complex under different names: a walk between them.
      // Under one name (14 St-Union Sq, L to N) the next ride says where it boards.
      out.push({ kind: "walk", min: (dist[v]! - dist[u]!) / 60, to: name(stationOf(g, v)) });
    }
  }
  out.push({ kind: "walk", min: endWalk, to: "" });
  return out;
}

/**
 * The walk to the station the panel names, as the panel says it (from the nearest open entrance),
 * so the trip's first step and the panel's header agree (a trip measures to the station's middle).
 */
export function withHomeWalk(plan: TripPlan, home?: { name: string; min: number }): TripPlan {
  const first = plan.steps[0];
  if (!home || plan.walkOnly || first?.kind !== "walk" || first.to !== home.name) return plan;
  return { ...plan, minutes: plan.minutes - first.min + home.min, steps: [{ ...first, min: home.min }, ...plan.steps.slice(1)] };
}

/** The trip's rides, for the line bullets and the live trains. */
export const ridesOf = (p: TripPlan) => p.steps.filter((x): x is Extract<Step, { kind: "ride" }> => x.kind === "ride");
