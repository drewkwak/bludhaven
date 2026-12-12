// Panel beside the street cleaning map (ADR 0033): picked/nearest block, city status, and spot finder.
import { useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { part, useGlide } from "@bludhaven/ui";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { AspSide } from "@bludhaven/schema/asp";
import { addDays, aspVerdict, clock, daysOff, dayWord, metresTo, rulesText, sideWord, streetName, ASP_DOT_URL, type AspVerdict, type AspWindow, type NyTime } from "../../lib/asp";
import { m as msg } from "../../paraglide/messages.js";
import { curbStateUntil, horizons } from "../../lib/curbs";
import { parkPlace } from "../../lib/parkPlace";
import { localHref } from "../../lib/i18n";
import type { Boot } from "../../lib/boot";
import { findSpot, type Spot } from "./load";
import { cap, locateUser, pickCurb, setCurbView, useCurbView, useNyNow } from "./store";

const NEAR_M = 200;
const OFF_DAYS = 62;
const OPP: Record<string, string> = { N: "S", S: "N", E: "W", W: "E" };
const SKELETON = ["a", "b", "c"] as const;

export default function ParkPanel({ boot, q, at, onGo }: { boot: Boot; q?: string; at?: [number, number]; onGo: (lon: number, lat: number) => void }) {
  const v = useCurbView();
  const now = useNyNow();
  const glide = useGlide("li");
  const first = q ? (parkPlace(q) ?? (/^\s*(alternate|street|asp|parking|park|is|can|where|my|the)\b/i.test(q) ? "" : q)) : "";
  const [text, setText] = useState(first);
  const [note, setNote] = useState<string | null>(null);
  const [place, setPlace] = useState<string | null>(null);
  const [which, setWhich] = useState<Spot[]>([]);
  const [busy, setBusy] = useState(false);

  const go = (s: Spot) => { setWhich([]); setNote(null); setPlace(s.label); onGo(s.lon, s.lat); };
  const find = async (raw: string) => {
    const typed = raw.trim();
    if (!typed) return;
    setBusy(true); setNote(null); setWhich([]);
    const f = await findSpot(boot, typed);
    setBusy(false);
    if ("spot" in f) return go(f.spot);
    if ("which" in f) { setWhich(f.which); return setNote(msg.side_park_many_boros({ place: typed })); }
    setNote("street" in f ? msg.side_park_which_part({ place: typed }) : msg.side_park_not_found({ place: typed }));
  };

  useEffect(() => {
    setCurbView({ panel: true });
    return () => setCurbView({ panel: false });
  }, []);
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || !first) return;
    asked.current = true;
    void find(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first]);

  const near = !!at && !v.far;
  const until = now ? (horizons(now).find((h) => h.id === v.horizon)?.at ?? now) : null;
  const base = v.picked ?? (near ? nearest(v.sides, at[0], at[1]) : null);
  const pair = base ? sidesOf(base, v.sides) : [];

  return (
    <section aria-label={msg.side_park_title()} {...stylex.props(p.panel)}>
      {!near ? (
        <div {...stylex.props(p.head)}>
          <span {...stylex.props(p.kicker)}>{msg.side_park_title()}</span>
          <h2 {...stylex.props(p.big)}>{now ? cityWords(now) : msg.side_park_title()}</h2>
          <p {...stylex.props(p.note)}>{msg.side_park_zoom_in()}</p>
        </div>
      ) : v.loading || !now ? (
        <div aria-hidden="true" {...stylex.props(p.head)}>
          {SKELETON.map((w) => <span key={w} {...stylex.props(p.skel, SKEL_W[w])} />)}
        </div>
      ) : !base ? (
        <div {...stylex.props(p.head)}>
          <span {...stylex.props(p.kicker)}>{msg.side_park_title()}</span>
          <h2 {...stylex.props(p.big)}>{msg.side_park_no_rules()}</h2>
          <p {...stylex.props(p.note)}>{msg.side_park_none_middle()}</p>
        </div>
      ) : (
        <div {...stylex.props(p.head)}>
          <span {...stylex.props(p.kicker)}>{place && !v.picked ? msg.side_park_near({ place }) : msg.side_park_this_block()}</span>
          <h2 {...stylex.props(p.big)}>{streetName(base[2])}</h2>
          <p {...stylex.props(p.note)}>{msg.side_park_between({ from: streetName(base[3]), to: streetName(base[4]) })}</p>
          <ul {...glide.on} {...stylex.props(part.rows, p.list, glide.box)}>
            {glide.layer}
            {pair.map(([sd, side]) => <Side key={sd} sd={sd} side={side} now={now} until={until ?? now} on={!!side && v.picked === side} />)}
          </ul>
          <p {...stylex.props(p.hint)}>{msg.side_park_drag()}</p>
        </div>
      )}
      {now ? <Today now={now} withCity={near} /> : null}
      <form onSubmit={(e) => { e.preventDefault(); void find(text); }} {...stylex.props(p.form)}>
        <input
          id="park-q" aria-label={msg.side_park_input()} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={msg.side_park_input_hint()} autoComplete="off" enterKeyHint="search"
          {...stylex.props(part.input, p.input)}
        />
        <button type="submit" disabled={busy || !text.trim()} {...stylex.props(part.btn, part.raised, p.button)}>
          {busy ? msg.side_park_finding() : msg.side_park_find()}
        </button>
        <button
          type="button"
          onClick={() => locateUser(setNote, (lon, lat) => go({ lon, lat, label: msg.side_park_you() }))}
          aria-label={msg.side_park_use_location()} title={msg.side_park_use_location()}
          {...stylex.props(part.btn, part.raised, p.button, p.iconButton)}
        >
          <svg aria-hidden="true" viewBox="0 0 16 16" {...stylex.props(p.icon)}>
            <circle cx="8" cy="8" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="8" cy="8" r="1.5" fill="currentColor" />
            <path d="M8 0.5v2.5M8 13v2.5M0.5 8h2.5M13 8h2.5" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
      </form>
      {note ? <p role="status" {...stylex.props(p.note)}>{note}</p> : null}
      {which.length ? (
        <div {...stylex.props(p.which)}>
          {which.map((s) => <button key={s.label} type="button" onClick={() => go(s)} {...stylex.props(part.btn, part.raised)}>{s.label}</button>)}
        </div>
      ) : null}
    </section>
  );
}

function cityWords(now: NyTime): string {
  const off = daysOff(now.day, 1)[0];
  return off ? msg.side_park_off_today({ name: off.name }) : now.dow === 0 ? msg.side_park_sunday() : msg.side_park_on_today();
}

function whenWords(w: AspWindow, now: NyTime): string {
  if (w.start === 0) {
    const eve = addDays(w.day, -1);
    return eve === now.day ? msg.side_park_when_tonight() : msg.side_park_when_night({ day: dayWord(eve, now.day) });
  }
  return msg.side_park_at({ day: dayWord(w.day, now.day), time: clock(w.start) });
}

function stayWords(v: AspVerdict, now: NyTime): string {
  if (v.kind === "move") return msg.side_park_move_by({ time: clock(v.until.end) });
  return v.next ? msg.side_park_fine_until({ when: whenWords(v.next, now) }) : msg.side_park_two_weeks();
}

function Today({ now, withCity }: { now: NyTime; withCity: boolean }) {
  const off = daysOff(now.day, OFF_DAYS);
  const today = off[0]?.day === now.day ? off[0] : null;
  const next = off.find((d) => d.day !== now.day);
  return (
    <div {...stylex.props(p.today)}>
      {withCity ? <span {...stylex.props(p.status)}><i aria-hidden="true" {...stylex.props(p.dot, today ? p.dotGood : p.dotTypical)} />{cityWords(now)}</span> : null}
      {today?.meters ? <span {...stylex.props(p.status)}>{msg.side_park_meters_off()}</span> : null}
      {next ? <span {...stylex.props(p.status)}><i aria-hidden="true" {...stylex.props(p.dot, p.dotGood)} />{msg.side_park_next_off({ day: dayWord(next.day, now.day), name: next.name })}</span> : null}
      <a href={localHref(ASP_DOT_URL)} rel="noopener" target="_blank" {...stylex.props(part.btn, part.quiet)}>{msg.side_park_emergency()}</a>
    </div>
  );
}

function nearest(sides: readonly AspSide[], lon: number, lat: number): AspSide | null {
  let best: AspSide | null = null;
  let bm = NEAR_M;
  for (const sd of sides) {
    const m = metresTo(lon, lat, sd[7]);
    if (m < bm) [best, bm] = [sd, m];
  }
  return best;
}

function sidesOf(side: AspSide, sides: readonly AspSide[]): [string, AspSide | null][] {
  const os = OPP[side[5]];
  const k = [side[3], side[4]].sort().join("|");
  const other = os ? (sides.find((s) => s[1] === side[1] && s[2] === side[2] && s[5] === os && [s[3], s[4]].sort().join("|") === k) ?? null) : null;
  const both: [string, AspSide | null][] = os ? [[side[5], side], [os, other]] : [[side[5], side]];
  return both.sort((a, b) => "NSEW".indexOf(a[0]) - "NSEW".indexOf(b[0]));
}

function Side({ sd, side, now, until, on }: { sd: string; side: AspSide | null; now: NyTime; until: NyTime; on: boolean }) {
  const name = cap(sideWord(sd));
  if (!side) {
    return (
      <li {...stylex.props(part.row, p.side, p.sideNone)}>
        <span {...stylex.props(p.sideName)}>{name}</span>
        <span {...stylex.props(p.sideRule)}>{msg.side_park_no_sign_here()}</span>
      </li>
    );
  }
  const v = aspVerdict(side[6], now);
  return (
    <li data-glide="">
      <button type="button" aria-pressed={on} onClick={() => pickCurb(on ? null : side)} {...stylex.props(part.row, p.side, on && part.on)}>
        <span {...stylex.props(p.sideTop)}>
          <span {...stylex.props(p.sideName)}>{name}</span>
          <span {...stylex.props(p.sideWhen, TONE_FG[curbStateUntil(v, now, until)])}>{stayWords(v, now)}</span>
        </span>
        <span {...stylex.props(p.sideRule)}>{rulesText(side[6])}</span>
      </button>
    </li>
  );
}

const p = stylex.create({
  panel: { display: "flex", flexDirection: "column", gap: space.s4, paddingBlock: space.s4, paddingInline: space.s4, color: color.fg },
  head: { display: "flex", flexDirection: "column", gap: space.s1 },
  kicker: { fontSize: t.sm, color: color.fg3 },
  big: { margin: 0, fontSize: t.xl, fontWeight: t.w600, letterSpacing: t.trackTitle, lineHeight: t.lhTight },
  note: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  today: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.s2 },
  status: { display: "inline-flex", alignItems: "center", gap: space.s2, minHeight: layout.rowCompact, paddingInline: space.s3, fontSize: t.sm, color: color.fg2, backgroundColor: color.well, borderRadius: shape.radius },
  dot: { display: "inline-block", flexShrink: 0, width: space.s2, height: space.s2, borderRadius: shape.round, cornerShape: "round" },
  dotGood: { backgroundColor: color.better },
  dotTypical: { backgroundColor: color.typical },
  form: { display: "flex", alignItems: "center", gap: space.s2 },
  input: { flex: 1, minWidth: 0 },
  button: { minHeight: layout.touch, paddingInline: space.s4, fontSize: t.md },
  iconButton: { width: layout.touch, paddingInline: 0, flexShrink: 0 },
  icon: { width: space.s4, height: space.s4 },
  which: { display: "flex", flexWrap: "wrap", gap: space.s2 },
  skel: { display: "block", height: space.s4, marginBlock: space.s1, borderRadius: shape.radiusSm, backgroundColor: color.raise },
  list: { listStyle: "none", margin: 0, padding: 0, marginTop: space.s2 },
  side: { flexDirection: "column", alignItems: "stretch", gap: space.s0, width: "100%", borderWidth: 0, fontFamily: t.family, color: color.fg },
  sideNone: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", cursor: "default" },
  sideTop: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.s3 },
  sideName: { fontSize: t.md, fontWeight: t.w500, color: color.fg },
  sideRule: { fontSize: t.sm, color: color.fg3 },
  sideWhen: { flexShrink: 0, textAlign: "end", fontSize: t.md, fontWeight: t.w600 },
  hint: { margin: 0, marginTop: space.s1, fontSize: t.sm, color: color.fg3 },
});
const SKEL_W = stylex.create({ a: { width: "70%" }, b: { width: "55%" }, c: { width: "62%" } });
const TONE_FG = stylex.create({ 0: { color: color.worse }, 1: { color: color.typical }, 2: { color: color.better } });
