// "How far is the nearest subway?" (usefulness Q10): for the building on screen, the nearest subway
// entrance that lets people in (lotfacts: MTA entrances, by station complex) with its lines and the
// walk, then every station within a ten-minute walk with its lines (the transit set's stations), and
// how much of the system a scheduled weekday-morning trip reaches in half an hour.
import * as stylex from "@stylexjs/stylex";
import { askedBuilding } from "../../lib/askedBuilding";
import { count } from "@bludhaven/schema";
import { blockOf, formatBbl, type BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { decodeTransit, DETOUR, nearestStations, NO_PATH, routesOf, type TransitFile } from "../../lib/transit";
import { Answer, s } from "./Answer";
import { titleCase } from "./failing";
import { useAnswerMap } from "../../lib/answerPaint";
import { m as msg } from "../../paraglide/messages.js";

/** A walk this many minutes or shorter is "within reach on foot". */
const WALK_MIN = 10;
/** The half-hour reach: stations a door-to-station trip gets to in this many minutes. */
const REACH_MIN = 30;
const COLS = "minmax(0,1fr) 72px";
const WALK_M_PER_MIN = 80;
const walkMin = (m: number, per = WALK_M_PER_MIN) => Math.max(1, Math.round((m * DETOUR) / per));

interface LotFactsIndex { fields: string[]; stations: Record<string, [string, string, number, number]> }

export function NearestSubway({ bbl, q, boot, ask }: { bbl: string; q?: string; boot: Boot; ask?: (q: string) => void }) {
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
    return { entrance, address: askedBuilding(q) ?? (lot?.a ? titleCase(lot.a) : msg.pl2_ns_lot({ bbl: formatBbl(bbl) })), at: lot?.lon != null && lot.lat != null ? ([lot.lon, lot.lat] as [number, number]) : null };
  }, [bbl]).data;
  useAnswerMap(d?.at ? { kind: "points", points: [[d.at[0], d.at[1], 1]], title: msg.pl2_ns_map_title({ address: d.address }), unit: msg.pl2_ns_map_unit() } : null, [d]);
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
      label={msg.pl2_ns_label()}
      kick={msg.pl2_ns_kick()}
      headline={d ? (e ? msg.pl2_ns_headline({ m: count(Math.round(e.m)), address: d.address, count: walkMin(e.m), min: String(walkMin(e.m)), station: titleCase(e.name), lines: e.routes.length ? "yes" : "no", routes: e.routes.join(" ") }) : msg.pl2_ns_none({ address: d.address })) : msg.pl2_ns_title()}
      lede={d === undefined ? msg.pl2_ns_reading() : d === null ? msg.pl2_ns_unpublished()
        : t ? `${msg.pl2_ns_near({ count: t.near.length, n: count(t.near.length), walk: String(WALK_MIN), lines: t.lines.length ? "yes" : "no", routes: t.lines.join(" ") })} ${msg.pl2_ns_reach({ reach: count(t.reach), total: count(t.total), min: String(REACH_MIN) })}`
        : msg.pl2_ns_lede()}
      note={d ? [msg.pl2_ns_walk_note({ detour: String(DETOUR), speed: String(WALK_M_PER_MIN) }), ...(t ? [msg.pl2_ns_reach_note()] : [])].join(" ") : undefined}
      next={ask ? [{ label: msg.pl2_ns_next_cheap(), go: () => ask("cheapest neighborhoods near Midtown with low crime") }, { label: msg.pl2_ns_next_noise(), go: () => ask("how noisy is this block at night") }] : undefined}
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
