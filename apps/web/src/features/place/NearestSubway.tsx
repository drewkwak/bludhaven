// "How far is the nearest subway?" (usefulness Q10): for the building on screen, the nearest subway
// entrance that lets people in (lotfacts: MTA entrances, by station complex) with its lines and the
// walk, then every station within a ten-minute walk with its lines (the transit set's stations), and
// how much of the system a scheduled weekday-morning trip reaches in half an hour.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema";
import { blockOf, formatBbl, type BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { decodeTransit, DETOUR, nearestStations, NO_PATH, routesOf, type TransitFile } from "../../lib/transit";
import { Answer, s } from "./Answer";
import { titleCase } from "./failing";
import { useAnswerMap } from "../../lib/answerPaint";

/** A walk this many minutes or shorter is "within reach on foot". */
const WALK_MIN = 10;
/** The half-hour reach: stations a door-to-station trip gets to in this many minutes. */
const REACH_MIN = 30;
const COLS = "minmax(0,1fr) 72px";
const WALK_M_PER_MIN = 80;
const walkMin = (m: number, per = WALK_M_PER_MIN) => Math.max(1, Math.round((m * DETOUR) / per));

interface LotFactsIndex { fields: string[]; stations: Record<string, [string, string, number, number]> }

export function NearestSubway({ bbl, boot, ask }: { bbl: string; boot: Boot; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const [lf, bm] = await Promise.all([loadManifest(boot.root, boot.datasets, "lotfacts"), loadManifest(boot.root, boot.datasets, "buildings")]);
    const [idx, facts, block] = await Promise.all([
      lf?.files?.index ? pubJson<LotFactsIndex>(lf.files.index).catch(() => null) : null,
      lf?.files?.lots ? pubJson<{ lots: Record<string, unknown[]> }>(`${lf.files.lots}${blockOf(bbl)}.json`).catch(() => null) : null,
      bm?.files?.lots ? pubJson<BlockFile>(`${bm.files.lots}${blockOf(bbl)}.json`).catch(() => null) : null,
    ]);
    if (!idx) return null;
    const row = facts?.lots[bbl];
    const f = (k: string) => (row ? row[idx.fields.indexOf(k)] : undefined);
    const st = f("station"), stm = f("station_m");
    const s0 = typeof st === "string" || typeof st === "number" ? idx.stations[String(st)] : undefined;
    const entrance = s0 && typeof stm === "number" ? { name: s0[0], routes: s0[1].split(" ").filter(Boolean), m: stm } : null;
    const lot = block?.lots[bbl];
    return { entrance, address: lot?.a ? titleCase(lot.a) : `lot ${formatBbl(bbl)}`, at: lot?.lon != null && lot.lat != null ? ([lot.lon, lot.lat] as [number, number]) : null };
  }, [bbl]).data;
  useAnswerMap(d?.at ? { kind: "points", points: [[d.at[0], d.at[1], 1]], title: `Nearest subway: ${d.address}`, unit: "ringed on the map" } : null, [d]);
  // Stations on foot and the half-hour reach, from the transit set, after the nearest entrance is on screen.
  const t = useAsync(async () => {
    if (!d?.at) return null;
    const m = await loadManifest(boot.root, boot.datasets, "transit");
    const tf = m?.files?.matrix ? await pubJson<TransitFile>(m.files.matrix).catch(() => null) : null;
    if (!tf) return null;
    const tr = decodeTransit(tf);
    const n = tr.stations.length;
    const near = nearestStations(tr, d.at, 12).filter((x) => x.walk <= WALK_MIN);
    const from = near.length ? near : nearestStations(tr, d.at, 1);
    let reach = 0;
    for (let j = 0; j < n; j++) {
      const best = Math.min(...from.map((x) => (x.i === j ? x.walk : tr.m[x.i * n + j] === NO_PATH ? Infinity : x.walk + tr.m[x.i * n + j]!)));
      if (best <= REACH_MIN) reach++;
    }
    const lines = new Set(near.flatMap((x) => routesOf(tr.stations[x.i]!)));
    return { near: near.map((x) => ({ s: tr.stations[x.i]!, walk: x.walk, m: x.m })), reach, total: n, lines: [...lines].sort() };
  }, [bbl, !!d?.at]).data;
  const e = d?.entrance;
  return (
    <Answer
      label="Nearest subway"
      kick="Records · MTA subway entrances and schedule · this building"
      headline={d ? (e ? <>The nearest subway entrance is {count(Math.round(e.m))} m from {d.address}, about {walkMin(e.m)} {walkMin(e.m) === 1 ? "minute" : "minutes"} on foot: {titleCase(e.name)}{e.routes.length ? `, the ${e.routes.join(" ")}` : ""}.</> : <>No subway entrance is within reach of {d.address} in the data.</>) : "The nearest subway"}
      lede={d === undefined ? "Reading the subway entrances near this lot…" : d === null ? "Subway entrances aren't published yet."
        : t ? <>{count(t.near.length)} {t.near.length === 1 ? "station is" : "stations are"} within a {WALK_MIN}-minute walk{t.lines.length ? `, serving the ${t.lines.join(" ")}` : ""}. A scheduled weekday-morning trip from here reaches {count(t.reach)} of the {count(t.total)} stations in {REACH_MIN} minutes, the walk and wait included.</>
        : "Distance runs from the lot's point to the nearest entrance that lets people in; lines are the daytime services at that station."}
      note={d ? `Entrance distance is a straight line, and a walk is figured at ${DETOUR} times it at ${WALK_M_PER_MIN} m a minute. ${t ? "Stations on foot are measured to the station's own point, so an entrance can be nearer. The half-hour reach is the MTA's weekday 7–10 am schedule, the first wait counted at half the time between trains; late nights and weekends run less often." : ""}` : undefined}
      next={ask ? [{ label: "Cheapest neighborhoods near Midtown", go: () => ask("cheapest neighborhoods near Midtown with low crime") }, { label: "How noisy is this block at night?", go: () => ask("how noisy is this block at night") }] : undefined}
    >
      {t?.near.length ? (
        <ol {...stylex.props(s.rows)}>
          {t.near.map(({ s: st, walk, m }, i) => (
            <li key={st[0]}>
              <div {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.who)}>
                  <span {...stylex.props(s.name, i === 0 && s.strong)}>{st[1]}</span>
                  <span {...stylex.props(s.sub)}>{routesOf(st).join(" ")} · {count(Math.round(m / 10) * 10)} m</span>
                </span>
                <span {...stylex.props(s.val, i === 0 && s.strong)}>{Math.max(1, Math.round(walk))} min</span>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </Answer>
  );
}
