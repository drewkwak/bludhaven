// "Subway" on a building page: the station a person would use from here, its next trains live from
// the MTA, and what the published numbers say about it (elevators, delays on its lines, late nights,
// rush-hour crowds, trains running past above ground). The facts come with the page
// (the subway set, worked out on the server); only the live arrivals are fetched, after the page is up.
import { useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Panel } from "../dossier/stage/Workspace";
import { hourName, routeLabel, STEP_FREE_EXTRA_MIN, theLines, walkMinutes, type SubwayFacts } from "../../lib/subway";
import { routeName, SUBWAY_LIVE_PATH, type StationArrivals } from "../../lib/gtfsrt";

const REFRESH_MS = 30_000;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const month = (iso: string) => `${MON[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
const tens = (v: number) => (v >= 100 ? Math.round(v / 10) * 10 : v);

/** The next trains at each of the station's platforms, by direction, refreshed every 30 seconds. */
function NextTrains({ f }: { f: SubwayFacts }) {
  const c = f.home.c;
  const [live, setLive] = useState<{ at: number; rows: StationArrivals[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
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
        if (ok.length) setLive({ at: Date.now(), rows: ok });
        else setFailed(true);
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
  return <div ref={box}>{board(live, failed, c)}</div>;
}

function board(live: { at: number; rows: StationArrivals[] } | null, failed: boolean, c: SubwayFacts["home"]["c"]) {
  if (failed && !live) return <p {...stylex.props(s.note)}>The MTA's live arrivals aren't answering right now.</p>;
  if (!live) return <p {...stylex.props(s.note)}>Reading the next trains…</p>;
  const now = Date.now() / 1000;
  const boards = live.rows
    .flatMap((a) => {
      const i = c.g.indexOf(a.station);
      const [north, south] = c.dl[i] ?? ["Northbound", "Southbound"];
      return (["N", "S"] as const).map((d) => {
        const all = a.next.filter((x) => x.dir === d);
        // A complex has one platform per line group, so name the lines: two bare "Uptown" headers
        // can't be told apart.
        const lines = [...new Set(all.map((x) => routeName(x.route)))].sort().join(" ");
        const dir = (d === "N" ? north : south) || (d === "N" ? "Northbound" : "Southbound");
        return { key: `${a.station}${d}`, label: lines ? `${dir} · ${lines}` : dir, trains: all.slice(0, 4) };
      });
    })
    .filter((b) => b.trains.length);
  if (!boards.length) return <p {...stylex.props(s.note)}>No trains are due here in the next hour.</p>;
  return (
    <ul {...stylex.props(s.boards)} aria-live="polite">
      {boards.map((b) => (
        <li key={b.key} {...stylex.props(s.board)}>
          <span {...stylex.props(s.dir)}>{b.label}</span>
          <span {...stylex.props(s.trains)}>
            {b.trains.map((x, i) => {
              const m = Math.max(0, Math.round((x.at - now) / 60));
              return (
                <span key={i} {...stylex.props(s.train)}>
                  <b {...stylex.props(s.bullet)}>{routeName(x.route)}</b> {m === 0 ? "now" : `${m} min`}
                </span>
              );
            })}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function SubwayPanel({ f }: { f: SubwayFacts }) {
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
  const rows: { k: string; label: string; v: string }[] = [];
  rows.push({
    k: "station",
    label: "Station",
    v: `${c.n}, ${theLines(c.r.split(" ").filter(Boolean))}, a ${walkMinutes(f.home.m)}-minute walk`,
  });
  if (f.track)
    rows.push({
      k: "track",
      label: "Trains outside",
      v: `Trains run ${f.track.structure === "Elevated" || f.track.structure === "Viaduct" ? "on an elevated line" : "in the open"} about ${count(Math.max(10, Math.round(f.track.m / 10) * 10))} m away: ${count(tens(f.track.trains))} a weekday on ${theLines(f.track.routes)}, ${count(tens(f.track.night))} between 11 pm and 6 am`,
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
      label: "Rush-hour delays",
      v:
        f.delays.map((d) => `${routeLabel(d.route)} about ${count(Math.round(d.d.hours))} hours a year`).join(", ") +
        ` for a weekday commuter (${f.delays.length > 1 ? "lines rank" : "ranks"} ${f.delays.map((d) => `${d.rank}`).join(", ")} of ${f.delays[0]!.of}, worst first)`,
    });
  rows.push({
    k: "late",
    label: "1 to 5 am",
    v:
      (c.late
        ? c.nw != null
          ? `A train about every ${count(c.nw)} minutes each way on a weeknight${c.lr ? ` (${theLines(c.lr.split(" "))})` : ""}`
          : `${count(c.late)} trains stop on a weeknight${c.lr ? ` (${theLines(c.lr.split(" "))})` : ""}`
        : "No trains stop") +
      (f.nightAlt?.c.nw != null
        ? `. ${f.nightAlt.c.n}, a ${walkMinutes(f.nightAlt.m)}-minute walk, has one about every ${count(f.nightAlt.c.nw)}`
        : ""),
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
      caption={`Live arrivals from the MTA's feeds. Elevators through ${month(`${a.elevators}-01`)}, rush-hour delays (extra platform and train time, 500 trips a year) through ${month(`${a.delays}-01`)}, ridership ${a.ridership[0]} to ${a.ridership[1]}, trains from the weekday schedule.`}
    >
      <NextTrains f={f} />
      <dl {...stylex.props(s.facts)}>
        {rows.map((r) => (
          <div key={r.k} {...stylex.props(s.fact)}>
            <dt {...stylex.props(s.dt)}>{r.label}</dt>
            <dd {...stylex.props(s.dd)}>{r.v}.</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

const ordinal = (n: number) =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

const s = stylex.create({
  note: { margin: 0, color: color.fg2, fontSize: t.sm },
  boards: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: space.s1 },
  board: { display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: space.s0 },
  dir: { color: color.fg2, fontSize: t.xs },
  trains: {
    display: "flex",
    flexWrap: "wrap",
    gap: space.s2,
    color: color.fg,
    fontSize: t.sm,
    fontVariantNumeric: "tabular-nums",
  },
  train: { whiteSpace: "nowrap" },
  bullet: { fontWeight: t.w600, color: color.ice },
  facts: { margin: 0, marginTop: space.s3, display: "grid", gap: space.s2 },
  fact: { display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: space.s0 },
  dt: { color: color.fg2, fontSize: t.xs },
  dd: { margin: 0, color: color.fg, fontSize: t.sm },
});
