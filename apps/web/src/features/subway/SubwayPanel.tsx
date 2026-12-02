// "Subway" on a building page: the station a person would use from here, its next trains live from
// the MTA, and what the published numbers say about it (elevators, delays on its lines, late nights,
// rush-hour crowds, trains running past above ground). The facts come with the page
// (the subway set, worked out on the server); only the live arrivals are fetched, after the page is up.
import { useEffect, useRef, useState, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Panel } from "../dossier/stage/Workspace";
import { bulletOf, hourName, STEP_FREE_EXTRA_MIN, walkMinutes, type SubwayFacts } from "../../lib/subway";
import { MAX_ALERTS, SUBWAY_LIVE_PATH, type StationArrivals } from "../../lib/gtfsrt";
import { RouteBullet, RouteBullets } from "./RouteBullet";
import { Trip } from "./Trip";
import { localHref } from "../../lib/i18n";

const REFRESH_MS = 30_000;
const TICK_MS = 5_000;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const month = (iso: string) => `${MON[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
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
    <section ref={box} aria-label={`Next trains at ${c.n}`} {...stylex.props(s.live)}>
      <div {...stylex.props(s.liveHead)}>
        <h3 {...stylex.props(s.liveTitle)}>Next trains at {c.n}</h3>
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
      <h4 {...stylex.props(s.changesHead)}>Service changes now</h4>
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
  return `Live · updated ${ago < 60 ? `${ago} s` : `${Math.round(ago / 60)} min`} ago`;
}

const clock = (sec: number) =>
  new Date(sec * 1000)
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })
    .replace(" AM", " am")
    .replace(" PM", " pm");

function board(
  live: { at: number; rows: StationArrivals[] } | null,
  failed: boolean,
  c: BoardStation,
  nowMs: number,
  walk: number,
) {
  if (failed && !live) return <p {...stylex.props(s.note)}>The MTA's live arrivals aren't answering right now.</p>;
  if (!live) return <p {...stylex.props(s.note)}>Reading the next trains…</p>;
  const now = nowMs / 1000;
  const boards = live.rows
    .flatMap((a) => {
      const i = c.g.indexOf(a.station);
      const [north, south] = c.dl[i] ?? ["Northbound", "Southbound"];
      return (["N", "S"] as const).map((d) => {
        // Trains already gone since the last read are dropped, not shown as "now".
        const all = a.next.filter((x) => x.dir === d && x.at - now > -30).sort((x, y) => x.at - y.at);
        const dir = (d === "N" ? north : south) || (d === "N" ? "Northbound" : "Southbound");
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
  if (!boards.length) return <p {...stylex.props(s.note)}>No trains are due here in the next hour.</p>;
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
                    title={soon ? `Due before you could walk there (${walk} min)` : undefined}
                  >
                    <RouteBullet route={x.route} big />
                    <span {...stylex.props(s.when)}>
                      <span {...stylex.props(s.min)}>{m === 0 ? "now" : `${m} min`}</span>
                      <span {...stylex.props(s.at)}>{clock(x.at)}</span>
                    </span>
                  </span>
                );
              })}
            </span>
            {walk > 0 ? (
              <span {...stylex.props(s.catch)}>
                {catchable >= 0
                  ? `Leave now and you'd catch the ${bulletOf(b.trains[catchable]!.route).text} at ${clock(b.trains[catchable]!.at)}.`
                  : `All of these come before you could walk there (${walk} min).`}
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
        Minutes from now, with the time each train pulls in.
        {early ? ` Faded ones come before the ${walk}-minute walk would get you there.` : ""}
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
    label: "Station",
    v: (
      <>
        {c.n} <RouteBullets routes={own} />, a {walkMinutes(f.home.m)}-minute walk
      </>
    ),
  });
  if (f.track)
    rows.push({
      k: "track",
      label: "Trains outside",
      v: (
        <>
          <RouteBullets routes={f.track.routes} />{" "}
          {f.track.structure === "Elevated" || f.track.structure === "Viaduct" ? "On an elevated line" : "In the open"} about{" "}
          {count(Math.max(10, Math.round(f.track.m / 10) * 10))} m away: {count(tens(f.track.trains))} trains a weekday,{" "}
          {count(tens(f.track.night))} between 11 pm and 6 am
        </>
      ),
    });
  rows.push({
    k: "elevator",
    label: "Elevator",
    v:
      c.ada === 1
        ? c.el
          ? `Step-free. ${c.el.n === 1 ? "Its elevator worked" : `Its ${c.el.n} elevators worked`} ${Math.round(c.el.avail * 1000) / 10}% of the time over the last year`
          : "Step-free"
        : `${c.ada === 2 ? "Only some platforms are step-free" : "Stairs only"}${f.stepFree ? `. Nearest step-free: ${f.stepFree.c.n}${f.stepFree.c.ada === 2 ? " (some platforms)" : ""}, ${walkMinutes(f.stepFree.m) - walkMinutes(f.home.m) < STEP_FREE_EXTRA_MIN ? "about as far as this one" : `a ${walkMinutes(f.stepFree.m)}-minute walk`}` : ""}`,
  });
  if (f.delays.length)
    rows.push({
      k: "delays",
      label: `Rush-hour delays: time a weekday commuter loses in a year (rank of ${f.delays[0]!.of} lines, worst first)`,
      v: (
        <span {...stylex.props(s.lines)}>
          {f.delays.map((d) => (
            <span key={d.route} {...stylex.props(s.line)}>
              <RouteBullet route={d.route} /> about {count(Math.round(d.d.hours))} hours ({ordinal(d.rank)})
            </span>
          ))}
        </span>
      ),
    });
  const lateLines = c.lr.split(" ").filter(Boolean);
  rows.push({
    k: "late",
    label: "1 to 5 am, weeknights",
    v: (
      <>
        {c.late ? (
          <>
            {lateLines.length ? (
              <>
                <RouteBullets routes={lateLines} />{" "}
              </>
            ) : null}
            {c.nw != null ? `A train about every ${count(c.nw)} minutes each way` : `${count(c.late)} trains stop`}
          </>
        ) : (
          "No trains stop"
        )}
        {f.nightAlt?.c.nw != null ? (
          <>
            . {f.nightAlt.c.n} <RouteBullets routes={(f.nightAlt.c.lr || f.nightAlt.c.r).split(" ")} />, a{" "}
            {walkMinutes(f.nightAlt.m)}-minute walk, has one about every {count(f.nightAlt.c.nw)}
          </>
        ) : null}
      </>
    ),
  });
  if (f.crowd)
    rows.push({
      k: "crowd",
      label: "Busiest hour",
      v: `${hourName(f.crowd.peakHour)}: ${count(tens(f.crowd.peak))} people come in. ${count(tens(f.crowd.day))} on a weekday, ${ordinal(f.crowd.rank)} busiest of ${count(f.crowd.of)} stations`,
    });
  const a = f.asOf;
  return (
    <Panel
      title="Subway"
      aside={`${walkMinutes(f.home.m)} min walk`}
      id="subway"
      caption={`From the MTA. Elevators to ${month(`${a.elevators}-01`)}. Delays (extra time waiting and riding, for 500 rush-hour trips a year) to ${month(`${a.delays}-01`)}. Riders ${a.ridership[0]} to ${a.ridership[1]}. Trains from the weekday schedule.`}
    >
      {at && trip ? <Trip from={at} files={trip} home={{ name: c.n, min: walkMinutes(f.home.m) }} /> : null}
      <NextTrains c={c} walk={walkMinutes(f.home.m)} />
      {at ? (
        <a
          href={localHref(`/?explore=1&layers=subwaymap,boro&z=15/${c.y}/${c.x}#st=${encodeURIComponent(f.home.id)}&from=${at[0]},${at[1]}&walk=${walkMinutes(f.home.m)}`)}
          {...stylex.props(s.map)}
        >
          See the walk and the lines on the subway map →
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

const ordinal = (n: number) =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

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
  map: { display: "inline-block", marginTop: space.s2, fontSize: t.sm, color: color.ice, textDecoration: { default: "none", ":hover": "underline" } },
  lines: { display: "grid", gap: space.s1 },
  line: { display: "flex", alignItems: "center", gap: space.s1, flexWrap: "wrap" },
  facts: { margin: 0, marginTop: space.s4, display: "grid", gap: space.s2 },
  fact: { display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: space.s0 },
  dt: { color: color.fg2, fontSize: t.xs },
  dd: { margin: 0, color: color.fg, fontSize: t.sm, lineHeight: t.lhLede },
});
