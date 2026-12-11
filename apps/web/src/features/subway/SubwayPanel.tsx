// "Subway" on a building page: the station a person would use from here, its next trains live from
// the MTA, and what the published numbers say about it (elevators, delays on its lines, late nights,
// rush-hour crowds, trains running past above ground). The facts come with the page
// (the subway set, worked out on the server); only the live arrivals are fetched, after the page is up.
import { useEffect, useRef, useState, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Panel } from "../dossier/stage/Workspace";
import { bulletOf, STEP_FREE_EXTRA_MIN, walkMinutes, type SubwayFacts } from "../../lib/subway";
import { MAX_ALERTS, SUBWAY_LIVE_PATH, type StationArrivals } from "../../lib/gtfsrt";
import { RouteBullet, RouteBullets } from "./RouteBullet";
import { Trip } from "./Trip";
import { intlLocale, localHref } from "../../lib/i18n";
import { Rich } from "../../lib/rich";
import { m as msg } from "../../paraglide/messages.js";

const REFRESH_MS = 30_000;
const TICK_MS = 5_000;
/** "2025-03-01" -> "Mar 2025". */
const month = (iso: string) =>
  new Intl.DateTimeFormat(intlLocale(), { timeZone: "UTC", month: "short", year: "numeric" }).format(new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, 15)));
/** An hour of the day: "midnight", "9 am", "noon", "5 pm". */
const hourName = (h: number) => (h === 0 ? msg.side_sub_midnight() : h === 12 ? msg.side_sub_noon() : h < 12 ? msg.side_sub_am({ h: String(h) }) : msg.side_sub_pm({ h: String(h - 12) }));
const tens = (v: number) => (v >= 100 ? Math.round(v / 10) * 10 : v);

/** The next trains at each of the station's platforms, by direction, refreshed every 30 seconds. */
/** A station as the live board needs it: from the Subway panel, or a station tapped on the map. */
export type BoardStation = Pick<SubwayFacts["home"]["c"], "n" | "r" | "lr" | "g" | "dl">;

export function NextTrains({ c, walk = 0 }: { c: BoardStation; walk?: number }) {
  const [live, setLive] = useState<{ at: number; rows: StationArrivals[] } | null>(null);
  const [failed, setFailed] = useState(false);
  // The minutes and "updated Ns ago" count down between reads.
  const [now, setNow] = useState(() => Date.now());
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    let on = true;
    const routes = c.r.split(" ").filter(Boolean).concat(c.lr.split(" ").filter(Boolean));
    const r = [...new Set(routes.flatMap((x) => (x === "S" ? ["GS", "FS", "H"] : [x, `${x}X`])))].join(",");
    const read = () => {
      // Only while this panel is on screen in a visible tab: a page left behind, or a tab in the
      // background, asks nothing (QA: an old page kept polling after navigation).
      if (!on || document.hidden || !box.current?.getClientRects().length) return;
      void Promise.all(
        c.g.slice(0, 4).map((g) =>
          fetch(`${SUBWAY_LIVE_PATH}/${g}?r=${encodeURIComponent(r)}`)
            .then((x) => (x.ok ? (x.json() as Promise<StationArrivals>) : null))
            .catch(() => null),
        ),
      ).then((rows) => {
        if (!on) return;
        const ok = rows.filter((x): x is StationArrivals => x != null);
        if (ok.length) {
          setLive({ at: Date.now(), rows: ok });
          setNow(Date.now());
        } else setFailed(true);
      });
    };
    read();
    const id = setInterval(read, REFRESH_MS);
    const back = () => {
      if (!document.hidden) read();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      on = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", back);
    };
  }, [c.g.join(","), c.r, c.lr]);
  return (
    <section ref={box} aria-label={msg.side_sub_next_at({ name: c.n })} {...stylex.props(s.live)}>
      <div {...stylex.props(s.liveHead)}>
        <h3 {...stylex.props(s.liveTitle)}>{msg.side_sub_next_at({ name: c.n })}</h3>
        {live ? <span {...stylex.props(s.fresh)}>{freshness(live, now)}</span> : null}
      </div>
      {live ? <Changes rows={live.rows} /> : null}
      {board(live, failed, c, now, walk)}
    </section>
  );
}

/** The MTA's service changes in force now: at this station first, then on its lines. */
function Changes({ rows }: { rows: StationArrivals[] }) {
  const seen = new Set<string>();
  const all = rows
    .flatMap((r) => r.alerts ?? [])
    .sort((a, b) => Number(b.here) - Number(a.here))
    .filter((a) => !seen.has(a.text) && seen.add(a.text))
    .slice(0, MAX_ALERTS);
  if (!all.length) return null;
  return (
    <div {...stylex.props(s.changes)}>
      <h4 {...stylex.props(s.changesHead)}>{msg.side_sub_changes()}</h4>
      <ul {...stylex.props(s.changeList)}>
        {all.map((a) => (
          <li key={a.text} {...stylex.props(s.change)}>
            <span {...stylex.props(s.kind)}>{a.kind.replace(/^Planned - /, "Planned: ")}</span>
            <span>{withBullets(firstLine(a.text))}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The headline's first line: some run on into paragraphs of detail. */
const firstLine = (x: string) => x.split("\n").map((l) => l.trim()).find(Boolean) ?? x;

/** "[A][E] trains are delayed" with the lines drawn as bullets. */
function withBullets(text: string): ReactNode[] {
  return text.split(/(\[[0-9A-Z]{1,3}\])/).map((p, i) => {
    const m = /^\[([0-9A-Z]{1,3})\]$/.exec(p);
    return m ? <RouteBullet key={i} route={m[1] === "SIR" ? "SI" : m[1]!} /> : p;
  });
}

/** "Live, updated 12 s ago", from the feed's own time when it gives one. */
function freshness(live: { at: number; rows: StationArrivals[] }, now: number) {
  const feed = Math.min(...live.rows.map((r) => (r.asOf ? r.asOf * 1000 : live.at)));
  const ago = Math.max(0, Math.round((now - Math.min(feed, now)) / 1000));
  return ago < 60 ? msg.side_sub_fresh_s({ n: String(ago) }) : msg.side_sub_fresh_min({ n: String(Math.round(ago / 60)) });
}

const clock = (sec: number) =>
  new Date(sec * 1000)
    .toLocaleTimeString(intlLocale(), { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })
    .replace(" AM", " am")
    .replace(" PM", " pm");

function board(
  live: { at: number; rows: StationArrivals[] } | null,
  failed: boolean,
  c: BoardStation,
  nowMs: number,
  walk: number,
) {
  if (failed && !live) return <p {...stylex.props(s.note)}>{msg.side_sub_failed()}</p>;
  if (!live) return <p {...stylex.props(s.note)}>{msg.side_sub_reading()}</p>;
  const now = nowMs / 1000;
  const boards = live.rows
    .flatMap((a) => {
      const i = c.g.indexOf(a.station);
      const [north, south] = c.dl[i] ?? [msg.side_sub_north(), msg.side_sub_south()];
      return (["N", "S"] as const).map((d) => {
        // Trains already gone since the last read are dropped, not shown as "now".
        const all = a.next.filter((x) => x.dir === d && x.at - now > -30).sort((x, y) => x.at - y.at);
        const dir = (d === "N" ? north : south) || (d === "N" ? msg.side_sub_north() : msg.side_sub_south());
        // A complex has one platform per line group, so its lines go beside the direction: two bare
        // "Uptown" headers can't be told apart.
        // Three trains, starting just before the first you could still catch after the walk, so that
        // one is always on the board (a long walk would otherwise show only trains you'd miss).
        const first = all.findIndex((x) => (x.at - now) / 60 >= walk);
        const from = first > 0 ? first - 1 : 0;
        return { key: `${a.station}${d}`, dir, routes: all.map((x) => x.route), trains: all.slice(from, from + 3) };
      });
    })
    .filter((b) => b.trains.length);
  if (!boards.length) return <p {...stylex.props(s.note)}>{msg.side_sub_none_due()}</p>;
  let early = false;
  const out = (
    <ul {...stylex.props(s.boards)} aria-live="polite">
      {boards.map((b) => {
        // The first train you could still catch after the walk to the platform.
        const catchable = b.trains.findIndex((x) => (x.at - now) / 60 >= walk);
        return (
          <li key={b.key} {...stylex.props(s.board)}>
            <span {...stylex.props(s.dir)}>
              {b.dir} <RouteBullets routes={b.routes} />
            </span>
            <span {...stylex.props(s.trains)}>
              {b.trains.map((x, i) => {
                const m = Math.max(0, Math.round((x.at - now) / 60));
                // No walk known (the map's station card): nothing is faded (QA-255: "the 0-minute walk").
                const soon = walk > 0 && (catchable === -1 ? true : i < catchable);
                if (soon) early = true;
                return (
                  <span
                    key={i}
                    {...stylex.props(s.train, soon && s.gone)}
                    title={soon ? msg.side_sub_too_soon({ walk: String(walk) }) : undefined}
                  >
                    <RouteBullet route={x.route} big />
                    <span {...stylex.props(s.when)}>
                      <span {...stylex.props(s.min)}>{m === 0 ? msg.side_sub_now() : msg.side_sub_min({ n: String(m) })}</span>
                      <span {...stylex.props(s.at)}>{clock(x.at)}</span>
                    </span>
                  </span>
                );
              })}
            </span>
            {walk > 0 ? (
              <span {...stylex.props(s.catch)}>
                {catchable >= 0
                  ? msg.side_sub_catch({ train: bulletOf(b.trains[catchable]!.route).text, time: clock(b.trains[catchable]!.at) })
                  : msg.side_sub_all_early({ walk: String(walk) })}
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
  return (
    <>
      {out}
      <p {...stylex.props(s.fine)}>
        {msg.side_sub_fine()}
        {early ? ` ${msg.side_sub_fine_faded({ walk: String(walk) })}` : ""}
      </p>
    </>
  );
}

export default function SubwayPanel({ f, at, trip }: { f: SubwayFacts; at?: [number, number]; trip?: { graph: string; names: string | null; places: string | null } | null }) {
  const c = f.home.c;
  // The panel loads after the page, so a link that lands on #subway (Ask, the home report) is
  // scrolled here once it's in, and again whenever the hash is set to it. The right column scrolls
  // on its own, so the browser's own jump can miss it (QA-180).
  useEffect(() => {
    const go = () => {
      if (location.hash !== "#subway") return;
      const el = [...document.querySelectorAll<HTMLElement>('[id="subway"]')].find((x) => x.getClientRects().length);
      el?.scrollIntoView({ block: "start" });
    };
    go();
    addEventListener("hashchange", go);
    return () => removeEventListener("hashchange", go);
  }, []);
  const rows: { k: string; label: string; v: ReactNode }[] = [];
  const own = c.r.split(" ").filter(Boolean);
  rows.push({
    k: "station",
    label: msg.side_sub_station(),
    v: <Rich message={msg.side_sub_station_v} inputs={{ name: c.n, n: String(walkMinutes(f.home.m)) }} tags={{ bullets: () => <RouteBullets routes={own} /> }} />,
  });
  if (f.track)
    rows.push({
      k: "track",
      label: msg.side_sub_track(),
      v: (
        <Rich
          parts={(f.track.structure === "Elevated" || f.track.structure === "Viaduct" ? msg.side_sub_track_elevated : msg.side_sub_track_open).parts({
            m: count(Math.max(10, Math.round(f.track.m / 10) * 10)), trains: count(tens(f.track.trains)), night: count(tens(f.track.night)),
          })}
          tags={{ bullets: () => <RouteBullets routes={f.track!.routes} /> }}
        />
      ),
    });
  rows.push({
    k: "elevator",
    label: msg.side_sub_elevator(),
    v:
      c.ada === 1
        ? c.el
          ? msg.side_sub_step_free_worked({ count: c.el.n, n: String(c.el.n), pct: String(Math.round(c.el.avail * 1000) / 10) })
          : msg.side_sub_step_free()
        : `${c.ada === 2 ? msg.side_sub_some_step_free() : msg.side_sub_stairs()}${f.stepFree ? `. ${nearestStepFree(f.stepFree, walkMinutes(f.home.m))}` : ""}`,
  });
  if (f.delays.length)
    rows.push({
      k: "delays",
      label: msg.side_sub_delays({ n: String(f.delays[0]!.of) }),
      v: (
        <span {...stylex.props(s.lines)}>
          {f.delays.map((d) => (
            <span key={d.route} {...stylex.props(s.line)}>
              <Rich message={msg.side_sub_delay_v} inputs={{ rank: d.rank, h: count(Math.round(d.d.hours)) }} tags={{ bullet: () => <RouteBullet route={d.route} /> }} />
            </span>
          ))}
        </span>
      ),
    });
  const lateLines = c.lr.split(" ").filter(Boolean);
  rows.push({
    k: "late",
    label: msg.side_sub_late(),
    v: (
      <>
        {c.late ? (
          <>
            {lateLines.length ? (
              <>
                <RouteBullets routes={lateLines} />{" "}
              </>
            ) : null}
            {c.nw != null ? msg.side_sub_late_every({ n: count(c.nw) }) : msg.side_sub_late_stops({ count: c.late, n: count(c.late) })}
          </>
        ) : (
          msg.side_sub_late_none()
        )}
        {f.nightAlt?.c.nw != null ? (
          <>
            .{" "}
            <Rich
              message={msg.side_sub_night_alt} inputs={{ name: f.nightAlt.c.n, n: String(walkMinutes(f.nightAlt.m)), every: count(f.nightAlt.c.nw) }}
              tags={{ bullets: () => <RouteBullets routes={(f.nightAlt!.c.lr || f.nightAlt!.c.r).split(" ")} /> }}
            />
          </>
        ) : null}
      </>
    ),
  });
  if (f.crowd)
    rows.push({
      k: "crowd",
      label: msg.side_sub_busiest(),
      v: msg.side_sub_crowd_v({ rank: f.crowd.rank, hour: hourName(f.crowd.peakHour), peak: count(tens(f.crowd.peak)), day: count(tens(f.crowd.day)), of: count(f.crowd.of) }),
    });
  const a = f.asOf;
  return (
    <Panel
      title={msg.side_sub_title()}
      aside={msg.side_sub_walk_aside({ n: String(walkMinutes(f.home.m)) })}
      id="subway"
      caption={msg.side_sub_caption({ elevators: month(`${a.elevators}-01`), delays: month(`${a.delays}-01`), from: String(a.ridership[0]), to: String(a.ridership[1]) })}
    >
      {at && trip ? <Trip from={at} files={trip} home={{ name: c.n, min: walkMinutes(f.home.m) }} /> : null}
      <NextTrains c={c} walk={walkMinutes(f.home.m)} />
      {at ? (
        <a
          href={localHref(`/?explore=1&layers=subwaymap,boro&z=15/${c.y}/${c.x}#st=${encodeURIComponent(f.home.id)}&from=${at[0]},${at[1]}&walk=${walkMinutes(f.home.m)}`)}
          {...stylex.props(s.map)}
        >
          {msg.side_sub_see_map()}
        </a>
      ) : null}
      <dl {...stylex.props(s.facts)}>
        {rows.map((r) => (
          <div key={r.k} {...stylex.props(s.fact)}>
            <dt {...stylex.props(s.dt)}>{r.label}</dt>
            <dd {...stylex.props(s.dd)}>
              {r.v}
              {r.k === "delays" ? "" : "."}
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

/** The nearest step-free station, said after this one's own access. */
function nearestStepFree(sf: NonNullable<SubwayFacts["stepFree"]>, homeMin: number) {
  const name = sf.c.ada === 2 ? msg.side_sub_some_platforms({ name: sf.c.n }) : sf.c.n;
  return walkMinutes(sf.m) - homeMin < STEP_FREE_EXTRA_MIN ? msg.side_sub_nearest_same({ name }) : msg.side_sub_nearest_walk({ name, n: String(walkMinutes(sf.m)) });
}

const s = stylex.create({
  live: { display: "grid", gap: space.s2 },
  liveHead: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    columnGap: space.s2,
  },
  liveTitle: { margin: 0, fontSize: t.md, fontWeight: t.w600, color: color.fg },
  fresh: { fontSize: t.xs, color: color.fg3, whiteSpace: "nowrap" },
  note: { margin: 0, color: color.fg2, fontSize: t.sm },
  boards: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: space.s3 },
  board: { display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: space.s1 },
  dir: { display: "flex", alignItems: "center", gap: space.s1, color: color.fg2, fontSize: t.sm, fontWeight: t.w500 },
  trains: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0,1fr))",
    gap: space.s2,
    color: color.fg,
    fontVariantNumeric: "tabular-nums",
  },
  train: { display: "flex", alignItems: "center", gap: space.s2, minWidth: 0 },
  gone: { opacity: 0.45 },
  catch: { fontSize: t.xs, color: color.fg2 },
  when: { display: "grid", minWidth: 0 },
  min: { fontSize: t.lg, fontWeight: t.w600, lineHeight: t.lhTight, whiteSpace: "nowrap" },
  at: { fontSize: t.xs, color: color.fg3, whiteSpace: "nowrap" },
  fine: { margin: 0, fontSize: t.xs, color: color.fg3 },
  changes: { display: "grid", gap: space.s1, paddingBlock: space.s2, borderBlockWidth: shape.border, borderBlockStyle: "solid", borderBlockColor: color.rule },
  changesHead: { margin: 0, fontSize: t.xs, fontWeight: t.w500, color: color.worse },
  changeList: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: space.s2 },
  change: { display: "grid", gap: space.s0, fontSize: t.sm, color: color.fg },
  kind: { fontSize: t.xs, color: color.fg2 },
  map: { display: "inline-block", marginTop: space.s2, fontSize: t.sm, color: color.ice, textDecoration: { default: "none", [media.hover]: { default: "none", ":hover": "underline" } } },
  lines: { display: "grid", gap: space.s1 },
  line: { display: "flex", alignItems: "center", gap: space.s1, flexWrap: "wrap" },
  facts: { margin: 0, marginTop: space.s4, display: "grid", gap: space.s2 },
  fact: { display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: space.s0 },
  dt: { color: color.fg2, fontSize: t.xs },
  dd: { margin: 0, color: color.fg, fontSize: t.sm, lineHeight: t.lhLede },
});
