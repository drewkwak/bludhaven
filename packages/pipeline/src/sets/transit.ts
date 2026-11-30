// Subway travel times between every pair of stations, on a weekday morning, from the MTA's published
// schedule (GTFS static). The answer to "within a commute of Midtown": a place's time to a destination
// is the walk to a nearby station, plus this table, plus the walk at the far end.
//
// The model: board a train after waiting half its scheduled headway at that station (7 to 10 am,
// capped at 15 minutes), ride at the schedule's median running time between stops, and change trains
// at the transfer times the MTA publishes (transfers.txt), waiting half the next train's headway
// again. Staten Island joins by the ferry at a fixed 38 minutes. Express and local services are separate routes in the feed, so riding an express is chosen
// when it is faster. Times are scheduled, not observed; delays and crowding are not in them.
import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { config, paths } from "../config";
import { log } from "../log";
import { hash8, openStore, publishDataset, PUB } from "../publish/publish";

/** Morning window, seconds after midnight. */
export const WINDOW: [number, number] = [7 * 3600, 10 * 3600];
export const MAX_WAIT_S = 15 * 60;
/** Minutes in the table cap here; 255 means no path. */
export const NO_PATH = 255;
/**
 * The Staten Island Ferry, St George to South Ferry and Whitehall St: a 25 minute crossing, about 8
 * minutes' wait (boats every 15 to 20 minutes in the morning) and a 5 minute walk at each terminal.
 */
export const FERRY: [string, string][] = [["S31", "142"], ["S31", "R27"]];
export const FERRY_S = (25 + 8 + 5) * 60;
/** Walking speed the index recommends for the ends of a trip. */
export const WALK_M_PER_MIN = 80;

export type Table = Record<string, string>[];

/** A CSV file as rows of strings (GTFS files have no quoted newlines; quoted commas are handled). */
export function parseCsv(text: string): Table {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter(Boolean);
  const split = (l: string) => {
    const out: string[] = [];
    let cur = "", quoted = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i]!;
      if (ch === '"') {
        if (quoted && l[i + 1] === '"') { cur += '"'; i++; } else quoted = !quoted;
      } else if (ch === "," && !quoted) { out.push(cur); cur = ""; } else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const head = split(lines[0] ?? "");
  return lines.slice(1).map((l) => {
    const v = split(l);
    return Object.fromEntries(head.map((h, i) => [h, v[i] ?? ""]));
  });
}

export const secs = (t: string) => {
  const [h, m, s] = t.split(":").map(Number);
  return (h ?? 0) * 3600 + (m ?? 0) * 60 + (s ?? 0);
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

export interface Feed { stops: Table; trips: Table; stopTimes: Table; transfers: Table; calendar: Table }

/** The station graph: parent stations, ride edges by (route, direction) with median seconds, and headways. */
export function graphOf(feed: Feed) {
  const parent = new Map(feed.stops.map((s) => [s.stop_id!, s.parent_station || s.stop_id!]));
  const stations = feed.stops.filter((s) => !s.parent_station && (s.location_type === "1" || !feed.stops.some((c) => c.parent_station === s.stop_id)));
  const weekday = new Set(feed.calendar.filter((c) => c.monday === "1").map((c) => c.service_id!));
  const wk = feed.trips.filter((t) => weekday.has(t.service_id!));
  const tripLine = new Map(wk.map((t) => [t.trip_id!, `${t.route_id}|${t.direction_id}`]));
  // Where each line runs to, as its trains are signed ("8 Av"): the commonest headsign.
  const signs = new Map<string, Map<string, number>>();
  for (const t of wk) {
    const k = `${t.route_id}|${t.direction_id}`;
    const m = signs.get(k) ?? signs.set(k, new Map()).get(k)!;
    if (t.trip_headsign) m.set(t.trip_headsign, (m.get(t.trip_headsign) ?? 0) + 1);
  }
  const plat = new Map<string, Map<string, number>>(); // line -> platform suffix (N or S) counts
  const byTrip = new Map<string, { stop: string; dep: number; arr: number; seq: number }[]>();
  for (const st of feed.stopTimes) {
    if (!tripLine.has(st.trip_id!)) continue;
    const suf = /([NS])$/.exec(st.stop_id!)?.[1];
    if (suf) {
      const k = tripLine.get(st.trip_id!)!;
      const m = plat.get(k) ?? plat.set(k, new Map()).get(k)!;
      m.set(suf, (m.get(suf) ?? 0) + 1);
    }
    (byTrip.get(st.trip_id!) ?? byTrip.set(st.trip_id!, []).get(st.trip_id!)!).push({ stop: parent.get(st.stop_id!) ?? st.stop_id!, dep: secs(st.departure_time!), arr: secs(st.arrival_time!), seq: Number(st.stop_sequence) });
  }
  const runs = new Map<string, number[]>(); // line|from|to -> seconds
  const deps = new Map<string, number>(); // line|stop -> departures in the window
  for (const [trip, sts] of byTrip) {
    sts.sort((a, b) => a.seq - b.seq);
    const line = tripLine.get(trip)!;
    for (let i = 0; i < sts.length; i++) {
      const a = sts[i]!;
      if (a.dep < WINDOW[0] || a.dep >= WINDOW[1]) continue;
      const k = `${line}|${a.stop}`;
      deps.set(k, (deps.get(k) ?? 0) + 1);
      const b = sts[i + 1];
      if (b && b.stop !== a.stop) {
        const rk = `${line}|${a.stop}|${b.stop}`;
        (runs.get(rk) ?? runs.set(rk, []).get(rk)!).push(Math.max(30, b.arr - a.dep));
      }
    }
  }
  const ride = [...runs].map(([k, v]) => {
    const [route, dir, from, to] = k.split("|") as [string, string, string, string];
    return { line: `${route}|${dir}`, from, to, s: median(v) };
  });
  const wait = new Map([...deps].map(([k, n]) => [k, Math.min(MAX_WAIT_S, (WINDOW[1] - WINDOW[0]) / n / 2)]));
  const transfers = feed.transfers.map((t) => ({ from: parent.get(t.from_stop_id!) ?? t.from_stop_id!, to: parent.get(t.to_stop_id!) ?? t.to_stop_id!, s: Number(t.min_transfer_time) || 180 }));
  const top = (m: Map<string, number> | undefined) => (m ? [...m].sort((a, b) => b[1] - a[1])[0]?.[0] : undefined) ?? "";
  const lines = new Map([...tripLine.values()].map((k) => [k, { toward: top(signs.get(k)), dir: top(plat.get(k)) }]));
  return { stations, ride, wait, transfers, lines };
}

/**
 * Seconds from every station to every other, as minutes in a row-major Uint8Array (NO_PATH when none).
 * Nodes: a station's boarding side, its arrival side, and one node per line stopping there. Boarding a
 * line costs half its headway; riding costs the run time; alighting is free; changing at a station costs
 * its transfer time, then boarding again.
 */
export function nodeGraph(g: ReturnType<typeof graphOf>) {
  const ids = g.stations.map((s) => s.stop_id!);
  const at = new Map(ids.map((id, i) => [id, i]));
  const n = ids.length;
  const nodes = new Map<string, number>();
  const node = (k: string) => nodes.get(k) ?? nodes.set(k, nodes.size).get(k)!;
  ids.forEach((id) => { node(`B|${id}`); node(`A|${id}`); });
  const adj: [number, number][][] = [];
  const edge = (a: number, b: number, w: number) => (adj[a] ??= []).push([b, w]);
  const lineStops = new Set<string>();
  for (const r of g.ride) { lineStops.add(`${r.line}|${r.from}`); lineStops.add(`${r.line}|${r.to}`); }
  for (const ls of lineStops) {
    const stop = ls.split("|")[2]!;
    if (!at.has(stop)) continue;
    const L = node(`L|${ls}`);
    const w = g.wait.get(ls);
    if (w != null) edge(node(`B|${stop}`), L, w);
    edge(L, node(`A|${stop}`), 0);
  }
  for (const r of g.ride) if (at.has(r.from) && at.has(r.to)) edge(node(`L|${r.line}|${r.from}`), node(`L|${r.line}|${r.to}`), r.s);
  const seenSelf = new Set<string>();
  for (const t of g.transfers) {
    if (!at.has(t.from) || !at.has(t.to)) continue;
    if (t.from === t.to) seenSelf.add(t.from);
    edge(node(`A|${t.from}`), node(`B|${t.to}`), t.s);
  }
  for (const id of ids) if (!seenSelf.has(id)) edge(node(`A|${id}`), node(`B|${id}`), 180);
  // The Staten Island Railway meets the rest of the system only by ferry.
  for (const [a, b] of FERRY) if (at.has(a) && at.has(b))
    for (const [x, y] of [[a, b], [b, a]] as const) for (const side of ["A", "B"]) edge(node(`${side}|${x}`), node(`A|${y}`), FERRY_S);

  return { ids, at, n, nodes, node, adj };
}

/**
 * The node graph as a trip planner reads it in the browser: each node's kind (0 boarding side, 1
 * arrival side, 2 on a line), station index and line index, and the edges in seconds. A path through
 * it is the trip: walk to a boarding side, ride, alight, change, ride, walk.
 */
export function tripGraph(g: ReturnType<typeof graphOf>, ng: ReturnType<typeof nodeGraph>) {
  const lineIds = [...new Set([...ng.nodes.keys()].filter((k) => k.startsWith("L|")).map((k) => k.split("|").slice(1, 3).join("|")))].sort();
  const lineAt = new Map(lineIds.map((l, i) => [l, i]));
  const nodes: number[] = [];
  for (const k of ng.nodes.keys()) {
    const p = k.split("|");
    if (p[0] === "L") nodes.push(2, ng.at.get(p[3]!)!, lineAt.get(`${p[1]}|${p[2]}`)!);
    else nodes.push(p[0] === "B" ? 0 : 1, ng.at.get(p[1]!)!, -1);
  }
  const edges: number[] = [];
  ng.adj.forEach((out, a) => { for (const [b, w] of out ?? []) edges.push(a, b, Math.round(w)); });
  const lines = lineIds.map((l) => { const [route, dir] = l.split("|") as [string, string]; const m = g.lines.get(l); return [route, m?.dir || (dir === "0" ? "N" : "S"), m?.toward ?? ""]; });
  return { lines, nodes, edges };
}

export function travelMatrix(g: ReturnType<typeof graphOf>, ng = nodeGraph(g)) {
  const { ids, n, nodes, node, adj } = ng;
  const out = new Uint8Array(n * n).fill(NO_PATH);
  const N = nodes.size;
  const dist = new Float64Array(N);
  for (let i = 0; i < n; i++) {
    dist.fill(Infinity);
    const src = node(`B|${ids[i]}`);
    dist[src] = 0;
    // A binary heap of [distance, node].
    const heap: [number, number][] = [[0, src]];
    const push = (x: [number, number]) => {
      heap.push(x);
      let k = heap.length - 1;
      while (k > 0) { const p = (k - 1) >> 1; if (heap[p]![0] <= x[0]) break; heap[k] = heap[p]!; k = p; }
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
          if (l < heap.length && heap[l]![0] < best) { m = l; best = heap[l]![0]; }
          if (r < heap.length && heap[r]![0] < best) m = r;
          if (m < 0) break;
          heap[k] = heap[m]!;
          k = m;
        }
        heap[k] = last;
      }
      return top;
    };
    while (heap.length) {
      const [d, u] = pop();
      if (d > dist[u]!) continue;
      for (const [v, w] of adj[u] ?? []) {
        const nd = d + w;
        if (nd < dist[v]!) { dist[v] = nd; push([nd, v]); }
      }
    }
    for (let j = 0; j < n; j++) {
      const d = i === j ? 0 : dist[node(`A|${ids[j]}`)]!;
      if (Number.isFinite(d)) out[i * n + j] = Math.min(NO_PATH - 1, Math.round(d / 60));
    }
  }
  return { ids, minutes: out };
}

async function readFeed(): Promise<{ feed: Feed; stamp: string; file: string }> {
  const dir = paths.raw("transit", "gtfs_subway");
  await mkdir(dir, { recursive: true });
  const res = await fetch(config.transit.gtfsSubway, { signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new Error(`gtfs: HTTP ${res.status}`);
  const body = new Uint8Array(await res.arrayBuffer());
  const sha = createHash("sha256").update(body).digest("hex");
  const file = `${dir}/${sha.slice(0, 12)}.zip`;
  if (!(await Bun.file(file).exists())) await Bun.write(file, body);
  const out = `${dir}/${sha.slice(0, 12)}`;
  if (!(await Bun.file(`${out}/stops.txt`).exists())) {
    await mkdir(out, { recursive: true });
    const p = Bun.spawn(["unzip", "-o", "-q", file, "-d", out], { stdout: "pipe", stderr: "pipe" });
    if ((await p.exited) !== 0) throw new Error(`gtfs: unzip failed: ${await new Response(p.stderr).text()}`);
  }
  const t = async (name: string) => parseCsv(await Bun.file(`${out}/${name}`).text());
  const feedInfo = (await Bun.file(`${out}/feed_info.txt`).exists()) ? await t("feed_info.txt") : [];
  const stamp = feedInfo[0]?.feed_start_date || feedInfo[0]?.feed_version || sha.slice(0, 12);
  return { feed: { stops: await t("stops.txt"), trips: await t("trips.txt"), stopTimes: await t("stop_times.txt"), transfers: await t("transfers.txt"), calendar: await t("calendar.txt") }, stamp, file };
}

export async function buildTransit() {
  const { feed, stamp, file } = await readFeed();
  const g = graphOf(feed);
  const ng = nodeGraph(g);
  const { ids, minutes } = travelMatrix(g, ng);
  const routesAt = new Map<string, Set<string>>();
  for (const r of g.ride) for (const s of [r.from, r.to]) (routesAt.get(s) ?? routesAt.set(s, new Set()).get(s)!).add(r.line.split("|")[0]!);
  const byId = new Map(g.stations.map((s) => [s.stop_id!, s]));
  const r5 = (v: string) => Math.round(Number(v) * 1e5) / 1e5;
  const reach = minutes.filter((m) => m !== NO_PATH).length;
  const file_ = {
    v: 1,
    service: "Weekday, trains leaving 7 to 10 am, scheduled times",
    feed: stamp,
    walk_m_per_min: WALK_M_PER_MIN,
    /** [GTFS parent stop id, name, lon, lat, routes] in matrix order. */
    stations: ids.map((id) => { const s = byId.get(id)!; return [id, s.stop_name, r5(s.stop_lon!), r5(s.stop_lat!), [...(routesAt.get(id) ?? [])].sort().join(" ")]; }),
    /** Minutes from station i to station j at minutes[i * n + j], base64 of n*n bytes; 255 = no path. Includes the first wait. */
    minutes: Buffer.from(minutes).toString("base64"),
  };
  const body = JSON.stringify(file_);
  const store = openStore();
  const rel = `transit/${hash8(body)}/matrix.json`;
  if (!(await store.exists(PUB + rel))) await store.put(PUB + rel, body, "application/json");
  // The graph behind the table, for step-by-step trips: the stations as in the table, lines as
  // [route, platform N|S, headsign], nodes as [kind, station, line] triples in matrix station order, edges as [from, to, seconds].
  const graph = JSON.stringify({ v: 1, feed: stamp, walk_m_per_min: WALK_M_PER_MIN, stations: file_.stations, ...tripGraph(g, ng) });
  const relG = `transit/${hash8(graph)}/graph.json`;
  if (!(await store.exists(PUB + relG))) await store.put(PUB + relG, graph, "application/json");
  const v = await publishDataset(store, {
    dataset: "transit",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { gtfs_subway: stamp },
    watermark: null,
    inputs: { gtfs_subway: file.replace(paths.raw(), "raw") },
    years: {},
    breaks: {},
    cubes: {},
    files: { matrix: rel, graph: relG },
    headline: { stations: ids.length, pairs_reachable: reach },
    changes: { kind: "publish", summary: `Weekday morning subway times between all ${ids.length} stations` },
  });
  log(`transit: ${ids.length} stations, ${reach.toLocaleString()} of ${(ids.length ** 2).toLocaleString()} pairs reachable; ${v}`);
}
