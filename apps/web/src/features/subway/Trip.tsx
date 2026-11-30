// "How do I get to work from here": on a building's Subway panel, a place typed in comes back as the
// trip there, step by step (walk, the lines and where to change, walk), door to door on a weekday
// morning by the MTA's schedule, with the next trains for the first ride live. Work, once saved, and
// the last few places stay in this browser for the next building.
import { useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { pubJson } from "../../lib/pub";
import { planTrip, ridesOf, type Step, type TripGraph, type TripPlan } from "../../lib/tripPlan";
import { SUBWAY_LIVE_PATH, type StationArrivals } from "../../lib/gtfsrt";
import { bulletOf } from "../../lib/subway";
import { isWork, stationNamed } from "../../lib/tripWhere";
import { RouteBullet } from "./RouteBullet";
import { s as a } from "../place/Answer";
import { getWhere } from "./fns";

const KEY = "bh.trip";
interface Saved {
  work?: { q: string; label: string };
  recent: { q: string; label: string }[];
}
function readSaved(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Saved>;
    return { work: v.work, recent: Array.isArray(v.recent) ? v.recent.slice(0, 3) : [] };
  } catch {
    return { recent: [] };
  }
}
function writeSaved(v: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    // Private windows: the trip still answers, it just isn't remembered.
  }
}

const mins = (m: number) => Math.max(1, Math.round(m));
type State =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "askWork" }
  | { kind: "none"; q: string }
  | { kind: "done"; q: string; label: string; plan: TripPlan };

export function Trip({ from, graph, to }: { from: [number, number]; graph: string; to?: string }) {
  const [q, setQ] = useState("");
  const [st, setSt] = useState<State>({ kind: "idle" });
  const [saved, setSaved] = useState<Saved>({ recent: [] });
  const input = useRef<HTMLInputElement>(null);
  const asking = useRef(false);
  const g = useRef<Promise<TripGraph | null> | null>(null);
  const loadGraph = () => (g.current ??= pubJson<TripGraph>(graph).catch(() => null));

  const go = async (text: string) => {
    const x = text.trim();
    if (!x) return;
    if (isWork(x)) {
      const w = readSaved().work;
      if (!w) {
        setQ("");
        asking.current = true;
        setSt({ kind: "askWork" });
        input.current?.focus();
        return;
      }
      return go(w.q);
    }
    // Asked "where's work?", the place typed next is work.
    const asWork = asking.current;
    asking.current = false;
    setQ(x);
    setSt({ kind: "busy" });
    const tg = await loadGraph();
    if (!tg) return setSt({ kind: "none", q: x });
    const station = stationNamed(tg.stations, x);
    const w = station
      ? { at: [station[2], station[3]] as [number, number], label: station[1] }
      : await getWhere({ data: { q: x, near: from } }).catch(() => ({ none: true }) as const);
    if ("none" in w) return setSt({ kind: "none", q: x });
    const plan = planTrip(tg, from, w.at);
    setSt({ kind: "done", q: x, label: w.label, plan });
    const cur = readSaved();
    const next = {
      ...cur,
      ...(asWork ? { work: { q: x, label: w.label } } : {}),
      recent: [{ q: x, label: w.label }, ...cur.recent.filter((r) => r.label !== w.label)].slice(0, 3),
    };
    writeSaved(next);
    setSaved(next);
  };

  useEffect(() => {
    setSaved(readSaved());
    // "How long to Grand Central from here", asked in the search box, lands here with the place.
    const asked = to ?? new URLSearchParams(location.search).get("to") ?? undefined;
    if (asked) void go(asked);
    // "Trip times" in the summary lands here: the box comes into view, ready to type in.
    const jump = () => {
      if (location.hash !== "#trip") return;
      const el = [...document.querySelectorAll<HTMLElement>('[id="trip"]')].find((x) => x.getClientRects().length);
      el?.scrollIntoView({ block: "center" });
      el?.querySelector("input")?.focus({ preventScroll: true });
    };
    jump();
    addEventListener("hashchange", jump);
    return () => removeEventListener("hashchange", jump);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveWork = () => {
    if (st.kind !== "done") return;
    const next = { ...readSaved(), work: { q: st.q, label: st.label } };
    writeSaved(next);
    setSaved(next);
  };
  const chips = [
    ...(saved.work ? [{ k: "work", text: `Work: ${saved.work.label}`, q: saved.work.q }] : []),
    ...saved.recent.filter((r) => r.label !== saved.work?.label).map((r) => ({ k: r.label, text: r.label, q: r.q })),
  ];
  return (
    <section id="trip" aria-label="Trip from here" {...stylex.props(s.box)}>
      <form
        {...stylex.props(s.form)}
        onSubmit={(e) => {
          e.preventDefault();
          void go(q);
        }}
      >
        <label {...stylex.props(s.label)}>
          <span {...stylex.props(s.head)}>
            {st.kind === "askWork" ? "Where's work?" : "How long to work, or anywhere?"}
          </span>
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            enterKeyHint="go"
            autoComplete="off"
            spellCheck={false}
            placeholder="Address, place or station"
            {...stylex.props(s.input)}
          />
        </label>
        <button type="submit" {...stylex.props(a.chip)}>
          Go
        </button>
      </form>
      {chips.length && st.kind !== "done" && st.kind !== "busy" ? (
        <div {...stylex.props(s.chips)}>
          {chips.map((c) => (
            <button key={c.k} type="button" onClick={() => void go(c.q)} {...stylex.props(a.chip)}>
              {c.text}
            </button>
          ))}
        </div>
      ) : null}
      {st.kind === "busy" ? <p {...stylex.props(s.note)}>Working out the trip…</p> : null}
      {st.kind === "askWork" ? <p {...stylex.props(s.note)}>Type it once; this browser remembers it.</p> : null}
      {st.kind === "none" ? (
        <p {...stylex.props(s.note)}>Couldn't place "{st.q}". Try an address or a station.</p>
      ) : null}
      {st.kind === "done" ? (
        <TripView plan={st.plan} label={st.label} isWork={saved.work?.label === st.label} onSaveWork={saveWork} />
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
  const first = ridesOf(plan)[0];
  const walkToFirst = plan.steps[0]?.kind === "walk" ? plan.steps[0].min : 0;
  return (
    <div {...stylex.props(s.trip)}>
      <p {...stylex.props(s.total)}>
        <span {...stylex.props(s.big)}>{mins(plan.minutes)} min</span> to {label}
        {plan.walkOnly ? ", on foot" : ""}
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
        Weekday mornings by the MTA schedule, waits included.{" "}
        {work ? null : (
          <button type="button" onClick={onSaveWork} {...stylex.props(s.link)}>
            Save as work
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
        Walk {mins(x.min)} min to {last ? label : x.to}
      </>
    );
  if (x.kind === "ferry")
    return (
      <>
        Staten Island Ferry to {x.to}, about {mins(x.min)} min with the wait
      </>
    );
  return (
    <span {...stylex.props(s.ride)}>
      <RouteBullet route={x.route} /> toward {x.toward} from {x.board.name}, {x.stops}{" "}
      {x.stops === 1 ? "stop" : "stops"} to {x.alight.name}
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
    const id = setInterval(read, 30_000);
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
      <RouteBullet route={ride.route} /> next at {ride.board.name}:{" "}
      {next.map((at, i) => {
        const m = Math.max(0, Math.round((at - now) / 60));
        return (
          <span key={at} {...stylex.props(s.when, m < walk && s.gone)}>
            {i ? ", " : ""}
            {m === 0 ? "now" : `${m} min`}
          </span>
        );
      })}
      {go ? <span {...stylex.props(s.leave)}>. Leave now for the {clock(go)} train</span> : null}
    </p>
  );
}

const clock = (sec: number) =>
  new Date(sec * 1000)
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })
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
    textDecoration: { default: "none", ":hover": "underline" },
  },
});
