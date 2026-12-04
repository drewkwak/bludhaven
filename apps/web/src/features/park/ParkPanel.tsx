// The panel beside the street cleaning map (ADR 0033). It leads with one answer: how long a car can
// stay on the curb picked on the map, or else on the curb nearby that lasts longest, with the other
// side of that block. Under it, today across the city (cleaning on or suspended, the next day off),
// the spot (location, address or a corner like "1st Ave & E 17th St"), and the curbs around it
// grouped by move-by time, longest first. Picking one lights its curb on the map. The search box's
// question ("is my car ok near Stuyvesant Town") arrives as `q` and is looked up once.
import { useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { useGlide } from "@bludhaven/ui";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { AspSide } from "@bludhaven/schema/asp";
import {
  addDays,
  aspVerdict,
  clock,
  daysOff,
  dayWord,
  rulesText,
  sideWord,
  streetName,
  ASP_DOT_URL,
  type AspVerdict,
  type AspWindow,
  type NyTime,
} from "../../lib/asp";
import { m as msg } from "../../paraglide/messages.js";
import { curbStateUntil, curbsByStay, horizons, type CurbState, type NearCurb } from "../../lib/curbs";
import { parkPlace } from "../../lib/parkPlace";
import { localHref } from "../../lib/i18n";
import type { Boot } from "../../lib/boot";
import { findSpot, type Spot } from "./load";
import { useNyNow } from "./now";
import { pickCurb, setCurbView, useCurbView } from "./store";

/** How far from the spot a curb is listed, metres: about a block each way. */
const NEAR_M = 200;
/** Most curbs listed. */
const MAX_ROWS = 12;
/** A day off this far ahead or nearer is named. */
const OFF_DAYS = 62;

const cap = (x: string) => x[0]!.toUpperCase() + x.slice(1);

export default function ParkPanel({
  boot,
  q,
  at,
  onGo,
}: {
  boot: Boot;
  /** The question typed in the search box, if any. */
  q?: string;
  /** The map's center, once it's close enough to show curbs. */
  at?: [number, number];
  onGo: (lon: number, lat: number) => void;
}) {
  const v = useCurbView();
  const now = useNyNow();
  const glide = useGlide("li");
  const first = q
    ? (parkPlace(q) ?? (/^\s*(alternate|street|asp|parking|park|is|can|where|my|the)\b/i.test(q) ? "" : q))
    : "";
  const [text, setText] = useState(first);
  const [note, setNote] = useState<string | null>(null);
  const [place, setPlace] = useState<string | null>(null);
  const [which, setWhich] = useState<Spot[]>([]);
  const [busy, setBusy] = useState(false);
  const go = (s: Spot) => {
    setWhich([]);
    setNote(null);
    setPlace(s.label);
    onGo(s.lon, s.lat);
  };
  const find = async (raw: string) => {
    const typed = raw.trim();
    if (!typed) return;
    setBusy(true);
    setNote(null);
    setWhich([]);
    const f = await findSpot(boot, typed);
    setBusy(false);
    if ("spot" in f) return go(f.spot);
    if ("which" in f) {
      setWhich(f.which);
      return setNote(msg.side_park_many_boros({ place: typed }));
    }
    if ("street" in f) return setNote(msg.side_park_which_part({ place: typed }));
    setNote(msg.side_park_not_found({ place: typed }));
  };
  const locate = () => {
    if (!("geolocation" in navigator)) return setNote(msg.side_park_no_geo());
    setNote(msg.side_park_finding_you());
    navigator.geolocation.getCurrentPosition(
      (p) => go({ lon: p.coords.longitude, lat: p.coords.latitude, label: msg.side_park_you() }),
      () => setNote(msg.side_park_geo_denied()),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  };
  // While the panel is open it carries the picked curb's answer; the map's own card stays away.
  useEffect(() => {
    setCurbView({ panel: true });
    return () => setCurbView({ panel: false });
  }, []);
  // The place in the question typed in the search box, looked up once.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || !first) return;
    asked.current = true;
    void find(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first]);
  const near = !!at && !v.far;
  const rows = near && now ? curbsByStay(v.sides, at[0], at[1], now, NEAR_M, MAX_ROWS) : [];
  // The colors follow the map's, which follow its time buttons.
  const until = now ? (horizons(now).find((h) => h.id === v.horizon)?.at ?? now) : null;
  // The answer: the curb picked on the map, else the one nearby a car can stay on longest.
  const lead = v.picked ?? rows[0]?.side ?? null;
  return (
    <section aria-label={msg.side_park_title()} {...stylex.props(p.panel)}>
      {now && lead ? (
        <Answer side={lead} best={!v.picked} sides={v.sides} now={now} until={until ?? now} />
      ) : (
        <div {...stylex.props(p.head)}>
          <span {...stylex.props(p.kicker)}>{msg.side_park_title()}</span>
          <h2 {...stylex.props(p.big)}>{now ? cityWords(now) : msg.side_park_title()}</h2>
        </div>
      )}
      {now ? <Today now={now} withCity={!!lead} /> : null}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void find(text);
        }}
        {...stylex.props(p.form)}
      >
        <input
          id="park-q"
          aria-label={msg.side_park_input()}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={msg.side_park_input_hint()}
          autoComplete="off"
          enterKeyHint="search"
          {...stylex.props(p.input)}
        />
        <button type="submit" disabled={busy || !text.trim()} {...stylex.props(p.button)}>
          {busy ? msg.side_park_finding() : msg.side_park_find()}
        </button>
        <button
          type="button"
          onClick={locate}
          aria-label={msg.side_park_use_location()}
          title={msg.side_park_use_location()}
          {...stylex.props(p.button, p.iconButton)}
        >
          <svg aria-hidden="true" viewBox="0 0 16 16" {...stylex.props(p.icon)}>
            <circle cx="8" cy="8" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="8" cy="8" r="1.5" fill="currentColor" />
            <path d="M8 0.5v2.5M8 13v2.5M0.5 8h2.5M13 8h2.5" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
      </form>
      {note ? (
        <p role="status" {...stylex.props(p.note)}>
          {note}
        </p>
      ) : null}
      {which.length ? (
        <div {...stylex.props(p.which)}>
          {which.map((s) => (
            <button key={s.label} type="button" onClick={() => go(s)} {...stylex.props(p.button)}>
              {s.label}
            </button>
          ))}
        </div>
      ) : null}
      {!near ? (
        <p {...stylex.props(p.note)}>{msg.side_park_zoom_in()}</p>
      ) : v.loading || !now ? (
        // The list's final shape, filling in.
        <div aria-hidden="true" {...stylex.props(p.card)}>
          {SKELETON.map((w) => (
            <span key={w} {...stylex.props(p.skel, SKEL_W[w])} />
          ))}
        </div>
      ) : !rows.length ? (
        <p {...stylex.props(p.note)}>{msg.side_park_none_middle()}</p>
      ) : (
        <div {...stylex.props(p.card)}>
          <h3 {...stylex.props(p.cardHead)}>{place ? msg.side_park_near({ place }) : msg.side_park_near_middle()}</h3>
          <ul {...glide.on} {...stylex.props(p.list, glide.box)}>
            {glide.layer}
            {groups(rows).flatMap((g) => [
              <li key={g.key} role="presentation" {...stylex.props(p.groupHead, TONE_FG[curbStateUntil(g.rows[0]!.v, now, until ?? now)])}>
                {stayWords(g.rows[0]!.v, now)}
              </li>,
              ...g.rows.map((r) => <Row key={r.side[0] + r.side[5] + r.side[7][0]?.join()} r={r} on={v.picked === r.side} />),
            ])}
          </ul>
        </div>
      )}
    </section>
  );
}

const SKELETON = ["a", "b", "c"] as const;

/** Today across the city in a few words. */
function cityWords(now: NyTime): string {
  const off = daysOff(now.day, 1)[0];
  return off ? msg.side_park_off_today({ name: off.name }) : now.dow === 0 ? msg.side_park_sunday() : msg.side_park_on_today();
}

/** "Monday 9 AM", "midnight tonight": when a window starts, said the way a driver would. */
function whenWords(w: AspWindow, now: NyTime): string {
  if (w.start === 0) {
    // A window from midnight ends the night before: "midnight tonight", not "tomorrow midnight".
    const eve = addDays(w.day, -1);
    return eve === now.day ? msg.side_park_when_tonight() : msg.side_park_when_night({ day: dayWord(eve, now.day) });
  }
  return msg.side_park_at({ day: dayWord(w.day, now.day), time: clock(w.start) });
}

/** "Fine until Monday 9 AM", "Move now · cleaning till 10:30 AM", "Fine for 2+ weeks". */
function stayWords(v: AspVerdict, now: NyTime): string {
  if (v.kind === "move") return msg.side_park_move_by({ time: clock(v.until.end) });
  return v.next ? msg.side_park_fine_until({ when: whenWords(v.next, now) }) : msg.side_park_two_weeks();
}

/** The other side of a curb's block, if it has a cleaning sign. */
function across(side: AspSide, sides: readonly AspSide[]): AspSide | null {
  const opp: Record<string, string> = { N: "S", S: "N", E: "W", W: "E" };
  const want = opp[side[5]];
  const k = [side[3], side[4]].sort().join("|");
  if (!want) return null;
  return sides.find((s) => s[1] === side[1] && s[2] === side[2] && s[5] === want && [s[3], s[4]].sort().join("|") === k) ?? null;
}

/** The lead answer: how long a car can stay on one curb, and the other side of its block. */
function Answer({ side, best, sides, now, until }: { side: AspSide; best: boolean; sides: readonly AspSide[]; now: NyTime; until: NyTime }) {
  const [, , street, from, to, sd, rules] = side;
  const v = aspVerdict(rules, now);
  const tone: CurbState = curbStateUntil(v, now, until);
  const where = `${streetName(street)}, ${sideWord(sd)}`;
  const other = across(side, sides);
  const ow = other ? stayWords(aspVerdict(other[6], now), now) : null;
  return (
    <div aria-live="polite" {...stylex.props(p.head)}>
      <span {...stylex.props(p.kicker)}>
        {best ? msg.side_park_best({ where }) : cap(where)} · {msg.side_park_between({ from: streetName(from), to: streetName(to) })}
      </span>
      <h2 {...stylex.props(p.big, TONE_FG[tone])}>{stayWords(v, now)}</h2>
      <p {...stylex.props(p.note)}>
        {msg.side_park_sign_plain({ rules: rulesText(rules) })}
        {ow ? ` · ${msg.side_park_across({ words: ow[0]!.toLowerCase() + ow.slice(1) })}` : ""}
      </p>
    </div>
  );
}

/** Today across the city: cleaning on or suspended, the next day off, and DOT for snow. */
function Today({ now, withCity }: { now: NyTime; withCity: boolean }) {
  const off = daysOff(now.day, OFF_DAYS);
  const today = off[0]?.day === now.day ? off[0] : null;
  const next = off.find((d) => d.day !== now.day);
  return (
    <div {...stylex.props(p.today)}>
      {withCity ? (
        <span {...stylex.props(p.status)}>
          <i aria-hidden="true" {...stylex.props(p.dot, today ? p.dotGood : p.dotTypical)} />
          {cityWords(now)}
        </span>
      ) : null}
      {today?.meters ? <span {...stylex.props(p.status)}>{msg.side_park_meters_off()}</span> : null}
      {next ? (
        <span {...stylex.props(p.status)}>
          <i aria-hidden="true" {...stylex.props(p.dot, p.dotGood)} />
          {msg.side_park_next_off({ day: dayWord(next.day, now.day), name: next.name })}
        </span>
      ) : null}
      <a href={localHref(ASP_DOT_URL)} rel="noopener" target="_blank" {...stylex.props(p.quiet)}>
        {msg.side_park_emergency()}
      </a>
    </div>
  );
}

/** Curbs with the same move-by time, in the order listed. */
function groups(rows: readonly NearCurb[]): { key: string; rows: NearCurb[] }[] {
  const out: { key: string; rows: NearCurb[] }[] = [];
  for (const r of rows) {
    const key = r.v.kind === "move" ? `m${r.v.until.end}` : r.v.next ? `${r.v.next.day}${r.v.next.start}` : "none";
    const g = out.find((x) => x.key === key);
    if (g) g.rows.push(r);
    else out.push({ key, rows: [r] });
  }
  return out;
}

function Row({ r, on }: { r: NearCurb; on: boolean }) {
  const [, , street, from, to, sd, rules] = r.side;
  return (
    <li data-glide="">
      <button
        type="button"
        aria-pressed={on}
        title={rulesText(rules)}
        onClick={() => pickCurb(on ? null : r.side)}
        {...stylex.props(p.item, on && p.itemOn)}
      >
        <span {...stylex.props(p.itemName)}>
          {streetName(street)}
          <span {...stylex.props(p.itemSide)}> · {sideWord(sd)}</span>
        </span>
        <span {...stylex.props(p.itemSub)}>{msg.side_park_between({ from: streetName(from), to: streetName(to) })}</span>
      </button>
    </li>
  );
}

const p = stylex.create({
  panel: {
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
    paddingBlock: space.s4,
    paddingInline: space.s4,
    color: color.fg,
  },
  head: { display: "flex", flexDirection: "column", gap: space.s1 },
  kicker: { fontSize: t.sm, color: color.fg3 },
  big: { margin: 0, fontSize: t.xl, fontWeight: t.w600, letterSpacing: t.trackTitle, lineHeight: t.lhTight },
  note: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  today: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.s2 },
  status: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s2,
    minHeight: layout.rowCompact,
    paddingInline: space.s3,
    fontSize: t.sm,
    color: color.fg2,
    backgroundColor: color.well,
    borderRadius: shape.radius,
  },
  dot: { display: "inline-block", flexShrink: 0, width: space.s2, height: space.s2, borderRadius: shape.round, cornerShape: "round" },
  dotGood: { backgroundColor: color.better },
  dotTypical: { backgroundColor: color.typical },
  quiet: {
    display: "inline-flex",
    alignItems: "center",
    minHeight: layout.rowCompact,
    paddingInline: space.s2,
    fontSize: t.sm,
    color: { default: color.fg2, ":hover": color.fg },
    textDecoration: "none",
    borderRadius: shape.round,
    cornerShape: "round",
    backgroundColor: { default: "transparent", ":hover": color.raise },
    transitionProperty: "transform, background-color",
    transitionDuration: motion.press,
    transitionTimingFunction: motion.easeOut,
    transform: { default: null, ":active:not(:focus-visible)": `scale(${motion.pressScale})` },
  },
  form: { display: "flex", alignItems: "center", gap: space.s2 },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: layout.touch,
    paddingInline: space.s3,
    fontSize: t.touchInput,
    fontFamily: t.family,
    color: color.fg,
    backgroundColor: color.well,
    borderWidth: layout.hairline,
    borderStyle: "solid",
    borderColor: color.edge2,
    borderRadius: shape.radius,
  },
  button: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s2,
    minHeight: layout.touch,
    paddingInline: space.s4,
    fontSize: t.md,
    fontWeight: t.w500,
    fontFamily: t.family,
    color: color.fg,
    backgroundColor: { default: color.raise, ":hover": color.select },
    borderWidth: layout.hairline,
    borderStyle: "solid",
    borderColor: color.edge2,
    borderRadius: shape.round,
    cornerShape: "round",
    boxShadow: depth.lift,
    cursor: "pointer",
    ":disabled": { opacity: 0.6, cursor: "default" },
    transitionProperty: "transform, background-color",
    transitionDuration: motion.press,
    transitionTimingFunction: motion.easeOut,
    transform: { default: null, ":active:not(:focus-visible)": `scale(${motion.pressScale})` },
  },
  iconButton: { width: layout.touch, paddingInline: 0, flexShrink: 0 },
  icon: { width: space.s4, height: space.s4 },
  which: { display: "flex", flexWrap: "wrap", gap: space.s2 },
  card: {
    display: "flex",
    flexDirection: "column",
    gap: space.s1,
    padding: space.s1,
    backgroundColor: color.well,
    borderRadius: shape.radiusMd,
    boxShadow: depth.card,
  },
  cardHead: { margin: 0, paddingInline: space.s3, paddingTop: space.s2, fontSize: t.sm, fontWeight: t.w500, color: color.fg3 },
  skel: { display: "block", height: space.s3, marginBlock: space.s2, marginInline: space.s3, borderRadius: shape.radiusSm, backgroundColor: color.raise },
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" },
  groupHead: {
    paddingInline: space.s3,
    paddingTop: space.s3,
    paddingBottom: space.s1,
    fontSize: t.md,
    fontWeight: t.w600,
    fontVariantNumeric: "tabular-nums",
  },
  item: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s3,
    width: "100%",
    minHeight: layout.row,
    paddingBlock: space.s2,
    paddingInline: space.s3,
    textAlign: "left",
    fontFamily: t.family,
    color: color.fg,
    backgroundColor: "transparent",
    borderWidth: 0,
    borderRadius: shape.radius,
    cursor: "pointer",
    transitionProperty: "transform",
    transitionDuration: motion.press,
    transitionTimingFunction: motion.easeOut,
    transform: { default: null, ":active:not(:focus-visible)": `scale(${motion.pressScale})` },
  },
  itemOn: { backgroundColor: color.select, boxShadow: depth.lift },
  itemName: { fontSize: t.md, fontWeight: t.w500, minWidth: 0 },
  itemSide: { fontWeight: t.w400, color: color.fg2 },
  itemSub: { flexShrink: 0, fontSize: t.sm, color: color.fg3 },
});

const SKEL_W = stylex.create({
  a: { width: "70%" },
  b: { width: "55%" },
  c: { width: "62%" },
});

const TONE_FG = stylex.create({
  0: { color: color.worse },
  1: { color: color.typical },
  2: { color: color.better },
});
