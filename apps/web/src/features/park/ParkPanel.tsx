// The panel beside the street cleaning map (ADR 0033). What a driver checks, in order: whether street
// cleaning is on today citywide (DOT's holiday calendar) and the next day it's off; the spot (the
// phone's location, an address or a corner like "1st Ave & E 17th St"); then the curbs around it,
// longest stay first, each with the time the car has to move by. Picking one lights its curb on the
// map and opens its answer there. The search box's question ("is my car ok near Stuyvesant Town")
// arrives as `q` and is looked up once.
import { useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { addDays, clock, daysOff, dayWord, rulesText, sideWord, streetName, ASP_DOT_URL, type NyTime } from "../../lib/asp";
import { m as msg } from "../../paraglide/messages.js";
import { curbStateUntil, curbsByStay, horizons, type NearCurb } from "../../lib/curbs";
import { parkPlace } from "../../lib/parkPlace";
import { localHref } from "../../lib/i18n";
import type { Boot } from "../../lib/boot";
import { findSpot, type Spot } from "./load";
import { useNyNow } from "./now";
import { pickCurb, useCurbView } from "./store";

/** How far from the spot a curb is listed, metres: about a block each way. */
const NEAR_M = 200;
/** Most curbs listed. */
const MAX_ROWS = 12;
/** A day off this far ahead or nearer is named; past it the line says when the next one is anyway. */
const OFF_DAYS = 62;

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
  // The place in the question typed in the search box, looked up once.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || !first) return;
    asked.current = true;
    void find(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first]);
  const rows = at && !v.far && now ? curbsByStay(v.sides, at[0], at[1], now, NEAR_M, MAX_ROWS) : [];
  // The rows' dots match the map's colors, which follow the map's time buttons.
  const until = now ? (horizons(now).find((h) => h.id === v.horizon)?.at ?? now) : null;
  return (
    <section aria-label={msg.side_park_title()} {...stylex.props(p.panel)}>
      {now ? <Today now={now} /> : <h2 {...stylex.props(p.h2)}>{msg.side_park_title()}</h2>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void find(text);
        }}
        {...stylex.props(p.form)}
      >
        <div {...stylex.props(p.row)}>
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
          <button type="submit" disabled={busy || !text.trim()} {...stylex.props(p.pill)}>
            {busy ? msg.side_park_finding() : msg.side_park_find()}
          </button>
        </div>
        <button type="button" onClick={locate} {...stylex.props(p.pill, p.locate)}>
          <svg aria-hidden="true" viewBox="0 0 16 16" {...stylex.props(p.icon)}>
            <circle cx="8" cy="8" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="8" cy="8" r="1.5" fill="currentColor" />
            <path d="M8 0.5v2.5M8 13v2.5M0.5 8h2.5M13 8h2.5" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          {msg.side_park_use_location()}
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
            <button key={s.label} type="button" onClick={() => go(s)} {...stylex.props(p.pill)}>
              {s.label}
            </button>
          ))}
        </div>
      ) : null}
      {!at || v.far ? (
        <p {...stylex.props(p.note)}>{msg.side_park_zoom_in()}</p>
      ) : v.loading || !now ? null : !rows.length ? (
        <p {...stylex.props(p.note)}>{msg.side_park_none_middle()}</p>
      ) : (
        <div {...stylex.props(p.card)}>
          <h3 {...stylex.props(p.h3, p.cardHead)}>{place ? msg.side_park_near({ place }) : msg.side_park_near_middle()}</h3>
          {groups(rows).map((g) => (
            <div key={g.key} {...stylex.props(p.group)}>
              <p {...stylex.props(p.groupHead)}>
                <i aria-hidden="true" {...stylex.props(p.dot, TONE[curbStateUntil(g.rows[0]!.v, now, until ?? now)])} />
                <span {...stylex.props(g.rows[0]!.v.kind === "move" && p.bad)}>{untilWords(g.rows[0]!, now)}</span>
              </p>
              <ul {...stylex.props(p.list)}>
                {g.rows.map((r) => (
                  <Row key={r.side[0] + r.side[5] + r.side[7][0]?.join()} r={r} on={v.picked === r.side} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Today across the city: cleaning on or suspended, and the next day it's off. */
function Today({ now }: { now: NyTime }) {
  const off = daysOff(now.day, OFF_DAYS);
  const today = off[0]?.day === now.day ? off[0] : null;
  const next = off.find((d) => d.day !== now.day);
  const sunday = now.dow === 0;
  const head = today
    ? msg.side_park_off_today({ name: today.name })
    : sunday
      ? msg.side_park_sunday()
      : msg.side_park_on_today();
  return (
    <div {...stylex.props(p.today)}>
      <span {...stylex.props(p.kicker)}>{msg.side_park_title()}</span>
      <h2 {...stylex.props(p.h2)}>{head}</h2>
      <div {...stylex.props(p.pills)}>
        {today?.meters ? (
          <span {...stylex.props(p.status)}>
            <i aria-hidden="true" {...stylex.props(p.dot, p.dotGood)} />
            {msg.side_park_meters_off()}
          </span>
        ) : null}
        {next ? (
          <span {...stylex.props(p.status)}>
            <i aria-hidden="true" {...stylex.props(p.dot, p.dotGood)} />
            {msg.side_park_next_off({ day: dayWord(next.day, now.day), name: next.name })}
          </span>
        ) : null}
        <a href={localHref(ASP_DOT_URL)} rel="noopener" target="_blank" {...stylex.props(p.link)}>
          {msg.side_park_emergency()}
        </a>
      </div>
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

/** "Park until Monday 9 AM", "Move now · cleaning till 10:30 AM", "Park 2+ weeks". */
function untilWords(r: NearCurb, now: NyTime): string {
  if (r.v.kind === "move") return msg.side_park_move_by({ time: clock(r.v.until.end) });
  if (!r.v.next) return msg.side_park_two_weeks();
  // A window from midnight is the night before's end: "midnight tonight", not "tomorrow midnight".
  if (r.v.next.start === 0) {
    const eve = addDays(r.v.next.day, -1);
    return eve === now.day ? msg.side_park_until_tonight() : msg.side_park_until_night({ day: dayWord(eve, now.day) });
  }
  return msg.side_park_until({ day: dayWord(r.v.next.day, now.day), time: clock(r.v.next.start) });
}

function Row({ r, on }: { r: NearCurb; on: boolean }) {
  const [, , street, from, to, sd, rules] = r.side;
  return (
    <li>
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
  today: { display: "flex", flexDirection: "column", gap: space.s1 },
  kicker: { fontSize: t.sm, color: color.fg3 },
  h2: { margin: 0, fontSize: t.lg, fontWeight: t.w600, lineHeight: t.lhTight },
  pills: { display: "flex", flexWrap: "wrap", gap: space.s2, marginTop: space.s1 },
  status: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s2,
    paddingBlock: space.s1,
    paddingInline: space.s3,
    fontSize: t.sm,
    color: color.fg2,
    backgroundColor: color.well,
    borderRadius: shape.radiusMd,
    borderWidth: layout.hairline,
    borderStyle: "solid",
    borderColor: color.edge,
    textDecoration: "none",
  },
  link: { alignSelf: "center", fontSize: t.sm, color: color.fg3, textDecoration: "none", ":hover": { color: color.fg } },
  dot: { display: "inline-block", flexShrink: 0, width: space.s2, height: space.s2, borderRadius: shape.round },
  dotGood: { backgroundColor: color.better },
  h3: { margin: 0, fontSize: t.sm, fontWeight: t.w500, color: color.fg3 },
  form: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: space.s2 },
  row: { display: "flex", gap: space.s2, alignSelf: "stretch" },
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
  pill: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s2,
    minHeight: layout.touch,
    paddingInline: space.s4,
    fontSize: t.md,
    fontWeight: t.w500,
    fontFamily: t.family,
    color: color.fg,
    backgroundColor: color.raise,
    borderWidth: layout.hairline,
    borderStyle: "solid",
    borderColor: color.edge2,
    borderRadius: shape.round,
    boxShadow: depth.lift,
    cursor: "pointer",
    ":disabled": { opacity: 0.6, cursor: "default" },
  },
  locate: { minHeight: "auto", paddingBlock: space.s1, paddingInline: space.s3, fontSize: t.sm, color: color.fg2 },
  icon: { width: space.s3, height: space.s3 },
  which: { display: "flex", flexWrap: "wrap", gap: space.s2 },
  note: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  card: {
    display: "flex",
    flexDirection: "column",
    paddingBlock: space.s2,
    paddingInline: space.s1,
    backgroundColor: color.well,
    borderWidth: layout.hairline,
    borderStyle: "solid",
    borderColor: color.edge,
    borderRadius: shape.radiusMd,
    boxShadow: depth.card,
  },
  cardHead: { paddingInline: space.s3, paddingBottom: space.s1 },
  group: { display: "flex", flexDirection: "column", paddingTop: space.s2 },
  groupHead: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    margin: 0,
    paddingInline: space.s3,
    paddingBottom: space.s1,
    fontSize: t.md,
    fontWeight: t.w600,
    fontVariantNumeric: "tabular-nums",
  },
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" },
  item: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.s3,
    width: "100%",
    paddingBlock: space.s2,
    paddingInlineStart: space.s6,
    paddingInlineEnd: space.s3,
    textAlign: "left",
    fontFamily: t.family,
    color: color.fg,
    backgroundColor: { default: "transparent", ":hover": color.raise },
    borderWidth: 0,
    borderRadius: shape.radius,
    cursor: "pointer",
  },
  itemOn: { backgroundColor: { default: color.select, ":hover": color.select } },
  itemName: { fontSize: t.md, fontWeight: t.w500, minWidth: 0 },
  itemSide: { fontWeight: t.w400, color: color.fg2 },
  itemSub: { flexShrink: 0, fontSize: t.sm, color: color.fg3 },
  bad: { color: color.worse },
});

const TONE = stylex.create({
  0: { backgroundColor: color.worse },
  1: { backgroundColor: color.typical },
  2: { backgroundColor: color.better },
});
