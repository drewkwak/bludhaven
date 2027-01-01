// "How do I get to work from here": on a building's Subway panel, a place typed in comes back as the
// trip there, step by step (walk, the lines and where to change, walk), door to door on a weekday
// morning by the MTA's schedule, with the next trains for the first ride live.
//
// Privacy: where someone works stays on their device. A place is found in the browser from published
// files (stations, place names, neighborhoods); only an address goes to the city's address search,
// as the search box's addresses do. Work and recent places are kept in this browser's storage with
// their points, so using them again sends nothing anywhere, and they never go into a link.
import { useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { pubJson } from "../../lib/pub";
import { planTrip, ridesOf, withHomeWalk, type Step, type TripGraph, type TripPlan } from "../../lib/tripPlan";
import { SUBWAY_LIVE_PATH, type StationArrivals } from "../../lib/gtfsrt";
import { bulletOf } from "../../lib/subway";
import { isWork, middleOf, sameName, stationNamed } from "../../lib/tripWhere";
import { findLeading, indexNames, type NameIndex, type PlaceName } from "../../lib/namedPlaces";
import { geocodeAll, parseQuestion } from "../../lib/parse";
import type { Places } from "../../lib/data";
import { RouteBullet } from "./RouteBullet";
import { s as a } from "../place/Answer";
import { intlLocale } from "../../lib/i18n";
import { Rich } from "../../lib/rich";
import { m as msg } from "../../paraglide/messages.js";

export interface TripFiles {
  graph: string;
  names: string | null;
  places: string | null;
}
type P = [number, number];
interface Spot {
  label: string;
  at: P;
}

const KEY = "bh.trip";
interface Saved {
  work?: Spot;
  recent: Spot[];
}
const isSpot = (x: unknown): x is Spot =>
  !!x &&
  typeof (x as Spot).label === "string" &&
  Array.isArray((x as Spot).at) &&
  (x as Spot).at.length === 2 &&
  (x as Spot).at.every(Number.isFinite);
function readSaved(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as { work?: unknown; recent?: unknown };
    return {
      work: isSpot(v.work) ? v.work : undefined,
      recent: Array.isArray(v.recent) ? v.recent.filter(isSpot).slice(0, 3) : [],
    };
  } catch {
    return { recent: [] };
  }
}
function writeSaved(v: Saved) {
  try {
    if (!v.work && !v.recent.length) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    // Private windows: the trip still answers, it just isn't remembered.
  }
}

/** A house number first: "350 5th Ave", "1-10 47th Ave". */
const ADDRESS = /^\s*\d+[a-z]?(?:-\d+)?\s+\S/i;
const onFile = <T,>(path: string | null, read: (x: never) => T) => {
  let p: Promise<T | null> | undefined;
  return () =>
    (p ??= path
      ? pubJson<never>(path)
          .then(read)
          .catch(() => null)
      : Promise.resolve(null));
};

/** Where a typed place is, worked out in the browser (see the top of this file). */
async function placeTyped(
  x: string,
  stations: TripGraph["stations"],
  names: () => Promise<NameIndex | null>,
  places: () => Promise<Places | null>,
  near: P,
): Promise<Spot | null> {
  const st = stationNamed(stations, x);
  if (st) return { label: st[1], at: [st[2], st[3]] };
  if (!ADDRESS.test(x)) {
    const pl = await places();
    const p = pl ? parseQuestion(x, pl).place : undefined;
    const hood = p && p.kind !== "address" && !p.loose ? { ...p, center: middleOf(p, pl!.nta) } : undefined;
    // A neighborhood by its own whole name before the name index, which also holds businesses named
    // after one; a landmark in a neighborhood's name ("Union Square") is where the index puts it.
    if (hood && sameName(hood.name, x)) return { label: hood.name, at: hood.center };
    const index = await names();
    const hit = index ? findLeading(x, index, near) : undefined;
    if (hit && !hit.extra.trim()) return { label: hit.place.n, at: [hit.place.x, hit.place.y] };
    if (hood) return { label: hood.name, at: hood.center };
  }
  const named = /\b(ny|nyc|new york|brooklyn|queens|bronx|manhattan|staten island)\b/i.test(x);
  const c = (await geocodeAll(named ? x : `${x}, New York`).catch(() => []))[0];
  return c ? { label: c.place.name, at: c.place.center } : null;
}

const mins = (m: number) => Math.max(1, Math.round(m));
type State =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "askWork" }
  | { kind: "none"; q: string }
  | { kind: "done"; spot: Spot; plan: TripPlan };

export function Trip({ from, files, home }: { from: P; files: TripFiles; home?: { name: string; min: number } }) {
  const [q, setQ] = useState("");
  const [st, setSt] = useState<State>({ kind: "idle" });
  const [saved, setSaved] = useState<Saved>({ recent: [] });
  const input = useRef<HTMLInputElement>(null);
  const asking = useRef(false);
  const load = useRef<{
    graph: () => Promise<TripGraph | null>;
    names: () => Promise<NameIndex | null>;
    places: () => Promise<Places | null>;
  }>(null);
  load.current ??= {
    graph: onFile(files.graph, (g: TripGraph) => g),
    names: onFile(files.names, (f: { places?: PlaceName[] }) => indexNames(f.places ?? [])),
    places: onFile(files.places, (p: Places) => p),
  };

  const remember = (spot: Spot, asWork: boolean) => {
    const cur = readSaved();
    const next = {
      ...cur,
      ...(asWork ? { work: spot } : {}),
      recent: [spot, ...cur.recent.filter((r) => r.label !== spot.label)].slice(0, 3),
    };
    writeSaved(next);
    setSaved(next);
  };
  const tripTo = async (spot: Spot, asWork = false) => {
    setSt({ kind: "busy" });
    const tg = await load.current!.graph();
    if (!tg) return setSt({ kind: "none", q: spot.label });
    setSt({ kind: "done", spot, plan: withHomeWalk(planTrip(tg, from, spot.at), home) });
    remember(spot, asWork);
  };
  const go = async (text: string) => {
    const x = text.trim();
    if (!x) return;
    if (isWork(x)) {
      const w = readSaved().work;
      if (w) return tripTo(w);
      setQ("");
      asking.current = true;
      setSt({ kind: "askWork" });
      input.current?.focus();
      return;
    }
    // Asked "where's work?", the place typed next is work.
    const asWork = asking.current;
    asking.current = false;
    setSt({ kind: "busy" });
    const tg = await load.current!.graph();
    const spot = tg ? await placeTyped(x, tg.stations, load.current!.names, load.current!.places, from) : null;
    if (!spot) return setSt({ kind: "none", q: x });
    return tripTo(spot, asWork);
  };

  useEffect(() => {
    setSaved(readSaved());
    // "How long to Grand Central from here", asked in the search box, lands here with the place. The
    // place comes off the address bar at once, so a shared link never carries it.
    // From the subway map the place rides in the hash (#st=…&from=…&to=…), which the map reads too.
    const u = new URL(location.href);
    const h = new URLSearchParams(u.hash.replace(/^#/, ""));
    const asked = u.searchParams.get("to") ?? h.get("to");
    if (asked) {
      u.searchParams.delete("to");
      if (h.has("to")) {
        h.delete("to");
        u.hash = h.toString();
      }
      history.replaceState(history.state, "", u.toString());
      void go(asked);
    }
    // "How long to work?" in the summary lands here: the box comes into view, ready to type in.
    const jump = () => {
      if (location.hash !== "#trip") return;
      const el = [...document.querySelectorAll<HTMLElement>('[id="trip"]')].find((x) => x.getClientRects().length);
      el?.scrollIntoView({ block: "center" });
      el?.querySelector("input")?.focus({ preventScroll: true });
    };
    jump();
    // A second tap on the link leaves the hash as it was, so no hashchange: answer the tap itself.
    const tap = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.('a[href="#trip"]')) setTimeout(jump);
    };
    addEventListener("hashchange", jump);
    document.addEventListener("click", tap);
    return () => {
      removeEventListener("hashchange", jump);
      document.removeEventListener("click", tap);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveWork = () => {
    if (st.kind !== "done") return;
    const next = { ...readSaved(), work: st.spot };
    writeSaved(next);
    setSaved(next);
  };
  const forget = () => {
    writeSaved({ recent: [] });
    setSaved({ recent: [] });
  };
  const chips = [
    ...(saved.work ? [{ k: "work", text: msg.side_trip_work_chip({ label: saved.work.label }), spot: saved.work }] : []),
    ...saved.recent.filter((r) => r.label !== saved.work?.label).map((r) => ({ k: r.label, text: r.label, spot: r })),
  ];
  return (
    <section id="trip" aria-label={msg.side_trip_label()} {...stylex.props(s.box)}>
      <form
        {...stylex.props(s.form)}
        onSubmit={(e) => {
          e.preventDefault();
          void go(q);
        }}
      >
        <label {...stylex.props(s.label)}>
          <span {...stylex.props(s.head)}>
            {st.kind === "askWork" ? msg.side_trip_ask_work() : msg.side_trip_ask()}
          </span>
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            enterKeyHint="go"
            autoComplete="off"
            spellCheck={false}
            placeholder={msg.side_trip_placeholder()}
            {...stylex.props(s.input)}
          />
        </label>
        <button type="submit" {...stylex.props(a.chip)}>
          {msg.side_trip_go()}
        </button>
      </form>
      {chips.length && st.kind !== "busy" ? (
        <div {...stylex.props(s.chips)}>
          {chips.map((c) => (
            <button key={c.k} type="button" onClick={() => void tripTo(c.spot)} {...stylex.props(a.chip)}>
              {c.text}
            </button>
          ))}
        </div>
      ) : null}
      {st.kind === "busy" ? <p {...stylex.props(s.note)}>{msg.side_trip_busy()}</p> : null}
      {st.kind === "askWork" ? <p {...stylex.props(s.note)}>{msg.side_trip_once()}</p> : null}
      {st.kind === "none" ? (
        <p {...stylex.props(s.note)}>{msg.side_trip_none({ q: st.q })}</p>
      ) : null}
      {st.kind === "done" ? (
        <TripView
          plan={st.plan}
          label={st.spot.label}
          isWork={saved.work?.label === st.spot.label}
          onSaveWork={saveWork}
        />
      ) : null}
      {chips.length ? (
        <p {...stylex.props(s.fine)}>
          {msg.side_trip_local()}{" "}
          <button type="button" onClick={forget} {...stylex.props(s.link)}>
            {msg.side_trip_forget()}
          </button>
        </p>
      ) : null}
    </section>
  );
}

function TripView({
  plan,
  label,
  isWork: work,
  onSaveWork,
}: {
  plan: TripPlan;
  label: string;
  isWork: boolean;
  onSaveWork: () => void;
}) {
  // Live trains only for a first ride reached on foot: after a ferry, "leave now" for a train on the
  // far side would be wrong.
  const firstAt = plan.steps.findIndex((x) => x.kind === "ride");
  const before = firstAt < 0 ? [] : plan.steps.slice(0, firstAt);
  const first = firstAt >= 0 && before.every((x) => x.kind === "walk") ? ridesOf(plan)[0] : undefined;
  const walkToFirst = before.reduce((a, x) => a + x.min, 0);
  return (
    <div {...stylex.props(s.trip)}>
      <p {...stylex.props(s.total)}>
        <Rich
          parts={(plan.walkOnly ? msg.side_trip_total_foot : msg.side_trip_total).parts({ n: String(mins(plan.minutes)), label })}
          tags={{ big: (c) => <span {...stylex.props(s.big)}>{c}</span> }}
        />
      </p>
      {plan.walkOnly ? null : (
        <ol {...stylex.props(s.steps)}>
          {shown(plan.steps).map((x, i, all) => (
            <li key={i} {...stylex.props(s.step)}>
              <StepLine x={x} last={i === all.length - 1} label={label} />
            </li>
          ))}
        </ol>
      )}
      {first ? <Next ride={first} walk={mins(walkToFirst)} /> : null}
      <p {...stylex.props(s.fine)}>
        {msg.side_trip_schedule()}{" "}
        {work ? null : (
          <button type="button" onClick={onSaveWork} {...stylex.props(s.link)}>
            {msg.side_trip_save_work()}
          </button>
        )}
      </p>
    </div>
  );
}

/** The steps as said: a last walk under a minute (to the station asked for) goes without saying. */
const shown = (steps: Step[]) => {
  const last = steps.at(-1);
  return last?.kind === "walk" && last.min < 1.5 && steps.length > 2 ? steps.slice(0, -1) : steps;
};

function StepLine({ x, last, label }: { x: Step; last: boolean; label: string }) {
  if (x.kind === "walk")
    return (
      <>
        {msg.side_trip_walk({ n: String(mins(x.min)), to: last ? label : x.to })}
      </>
    );
  if (x.kind === "ferry")
    return (
      <>
        {msg.side_trip_ferry({ to: x.to, n: String(mins(x.min)) })}
      </>
    );
  return (
    <span {...stylex.props(s.ride)}>
      <Rich
        message={msg.side_trip_ride} inputs={{ stops: x.stops, n: String(x.stops), toward: x.toward, from: x.board.name, to: x.alight.name }}
        tags={{ bullet: () => <RouteBullet route={x.route} /> }}
      />
    </span>
  );
}

/** The next trains for the first ride, live, those you couldn't walk to in time faded. */
function Next({ ride, walk }: { ride: Extract<Step, { kind: "ride" }>; walk: number }) {
  const [next, setNext] = useState<number[] | null | undefined>(undefined);
  useEffect(() => {
    let on = true;
    const base = bulletOf(ride.route).text;
    const read = () =>
      fetch(`${SUBWAY_LIVE_PATH}/${ride.board.id}?r=${encodeURIComponent(`${ride.route},${base}`)}`)
        .then((r) => (r.ok ? (r.json() as Promise<StationArrivals>) : null))
        .catch(() => null)
        .then((d) => {
          if (!on) return;
          const now = Date.now() / 1000;
          setNext(
            d
              ? d.next
                  .filter((n) => n.dir === ride.dir && bulletOf(n.route).text === base && n.at > now)
                  .map((n) => n.at)
                  .slice(0, 4)
              : null,
          );
        });
    void read();
    const id = setInterval(() => void read(), 30_000);
    return () => {
      on = false;
      clearInterval(id);
    };
  }, [ride.board.id, ride.route, ride.dir]);
  if (next === undefined) return null;
  if (next === null || !next.length) return null;
  const now = Date.now() / 1000;
  const go = next.find((at) => (at - now) / 60 >= walk);
  return (
    <p {...stylex.props(s.next)} aria-live="polite">
      <Rich message={msg.side_trip_next} inputs={{ station: ride.board.name }} tags={{ bullet: () => <RouteBullet route={ride.route} /> }} />{" "}
      {next.map((at, i) => {
        const m = Math.max(0, Math.round((at - now) / 60));
        return (
          <span key={at} {...stylex.props(s.when, m < walk && s.gone)}>
            {i ? ", " : ""}
            {m === 0 ? msg.side_sub_now() : msg.side_sub_min({ n: String(m) })}
          </span>
        );
      })}
      {go ? <span {...stylex.props(s.leave)}>{msg.side_trip_leave({ time: clock(go) })}</span> : null}
    </p>
  );
}

const clock = (sec: number) =>
  new Date(sec * 1000)
    .toLocaleTimeString(intlLocale(), { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })
    .replace(" AM", " am")
    .replace(" PM", " pm");

const s = stylex.create({
  box: {
    display: "grid",
    gap: space.s2,
    paddingBottom: space.s3,
    marginBottom: space.s3,
    borderBottomWidth: shape.border,
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
  },
  form: { display: "flex", alignItems: "flex-end", gap: space.s2 },
  label: { display: "flex", flexDirection: "column", gap: space.s1, flex: 1, minWidth: 0 },
  head: { fontSize: t.sm, fontWeight: t.w500, color: color.fg },
  input: {
    borderWidth: 0,
    borderBottomWidth: shape.border,
    borderBottomStyle: "solid",
    borderBottomColor: color.rule2,
    backgroundColor: "transparent",
    color: color.fg,
    fontSize: t.md,
    paddingBlock: space.s1,
    minWidth: 0,
    outline: { default: "none", ":focus-visible": `${shape.focus} solid ${color.ice}` },
  },
  chips: { display: "flex", flexWrap: "wrap", gap: space.s1 },
  note: { margin: 0, fontSize: t.sm, color: color.fg2 },
  trip: { display: "grid", gap: space.s2 },
  total: { margin: 0, fontSize: t.sm, color: color.fg },
  big: { fontSize: t.lg, fontWeight: t.w600, fontVariantNumeric: "tabular-nums" },
  steps: {
    margin: 0,
    paddingInlineStart: space.s4,
    display: "grid",
    gap: space.s1,
    fontSize: t.sm,
    color: color.fg,
    lineHeight: t.lhLede,
  },
  step: { paddingInlineStart: space.s1 },
  ride: { display: "inline" },
  next: { margin: 0, fontSize: t.sm, color: color.fg, fontVariantNumeric: "tabular-nums" },
  when: { whiteSpace: "nowrap" },
  gone: { opacity: 0.45 },
  leave: { color: color.fg2 },
  fine: { margin: 0, fontSize: t.xs, color: color.fg3 },
  link: {
    padding: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    color: color.ice,
    fontSize: t.xs,
    cursor: "pointer",
    textDecoration: { default: "none", [media.hover]: { default: "none", ":hover": "underline" } },
  },
});
