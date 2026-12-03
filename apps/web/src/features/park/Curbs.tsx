// Street cleaning on the map (ADR 0033): the key in the map's corner with time buttons that recolor every
// curb for a car left until then, and in its place the answer for
// a curb once one is tapped: "OK until Thu 11:30 AM", today and tomorrow, the week ahead with any
// holiday, the sign's rule and a calendar reminder. Phone first: the box sits over the map's foot.
// Loaded only with the layer.
import { useEffect, useMemo, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { AspSide } from "@bludhaven/schema/asp";
import {
  addDays,
  aspVerdict,
  clock,
  dayWord,
  rulesText,
  sideWord,
  span,
  streetName,
  windowsOn,
  type AspVerdict,
  ASP_CALENDAR_END,
  ASP_HOLIDAYS,
  holidayName,
  type AspWindow,
  type NyTime,
} from "../../lib/asp";
import {
  curbFeatures,
  curbState,
  curbStateUntil,
  horizons,
  mergeSides,
  minsTo,
  remindIcs,
  tilesInBox,
  AFTER_H,
  CURB_ZOOM,
  SOON_H,
  type CurbState,
  type HorizonAt,
} from "../../lib/curbs";
import type { Boot } from "../../lib/boot";
import { curbsAsOf, curbTiles } from "./load";
import { useNyNow } from "./now";
import { PhoneSheet, usePhone } from "../shell/PhoneSheet";
import { Docked } from "../shell/KeyDock";
import { pickCurb, setCurbView, setHorizon, useCurbView } from "./store";
import { useEscape } from "../shell/useEscape";
import { intlLocale, localHref } from "../../lib/i18n";
import { Rich } from "../../lib/rich";
import { m as msg } from "../../paraglide/messages.js";

/** The map calls this module needs (features/viewer/Stage passes its RentMap). */
export interface CurbMap {
  map: {
    getZoom(): number;
    getBounds(): { getWest(): number; getSouth(): number; getEast(): number; getNorth(): number };
  };
  setCurbs(fc: object | null, picked?: number | null): void;
  fly(o: { center: [number, number]; zoom: number }, kind: "place" | "city"): void;
}

const EMPTY = { type: "FeatureCollection", features: [] };

export const DOT_ASP = "https://www.nyc.gov/html/dot/html/motorist/alternate-side-parking.shtml";
const cap = (x: string) => x[0]!.toUpperCase() + x.slice(1);

export function Curbs({
  boot,
  m,
  view,
  under,
}: {
  boot: Boot;
  m: CurbMap;
  /** The map's view as the URL has it: a move ends with a new one, which reads the curbs again. */
  view: string;
  /** The map's caption is showing: sit above it. */
  under: boolean;
}) {
  const v = useCurbView();
  const phone = usePhone();
  const now = useNyNow();
  // The curbs in view, once the map is close enough to tell a block's two sides apart.
  useEffect(() => {
    if (m.map.getZoom() < CURB_ZOOM - 0.01) return setCurbView({ far: true, loading: false });
    const b = m.map.getBounds();
    const keys = tilesInBox(b.getWest(), b.getSouth(), b.getEast(), b.getNorth());
    if (!keys.length) return setCurbView({ far: true, loading: false });
    let live = true;
    setCurbView({ far: false, loading: true });
    void curbTiles(boot, keys).then((ts) => {
      if (live) setCurbView({ sides: mergeSides(ts.flatMap((x) => x.sides)), loading: false });
    });
    return () => {
      live = false;
    };
  }, [boot, m, view]);
  // Drawn for a car left until the time picked (now unless another is), again every half minute; off with the layer.
  const hs = useMemo(() => (now ? horizons(now) : []), [now]);
  const hz = hs.find((h) => h.id === v.horizon) ?? hs[0] ?? null;
  const fc = useMemo(() => (now && hz && !v.far ? curbFeatures(v.sides, now, hz.at) : null), [now, hz, v.sides, v.far]);
  const picked = v.picked ? v.sides.indexOf(v.picked) : -1;
  useEffect(() => m.setCurbs(fc ?? EMPTY, picked >= 0 ? picked : null), [m, fc, picked]);
  useEffect(
    () => () => {
      m.setCurbs(null);
      setCurbView({ sides: [], picked: null, far: true, loading: false, horizon: "now", horizonLabel: "" });
    },
    [m],
  );
  const onLocate = (lon: number, lat: number) => m.fly({ center: [lon, lat], zoom: 17.5 }, "place");
  const [asOf, setAsOf] = useState<string | null>(null);
  useEffect(() => void curbsAsOf(boot).then(setAsOf), [boot]);
  // Escape closes the answer, back to the key.
  useEscape(!!v.picked, () => pickCurb(null));
  // A tapped curb's answer is a sheet over the bottom of the screen on a phone, whose map is too short
  // to show its week (QA-270); the key stays on the map, short.
  const box = (
    <aside aria-label={msg.side_park_label()} aria-live="polite" {...stylex.props(k.box, under && k.boxUnder, !!v.picked && k.boxSheet, !!v.picked && under && k.boxSheetUnder, !(v.picked && phone) && k.docked)}>
      {/* The time buttons: above the key or a laptop's week; under the answer in a phone's sheet. A phone's
          key stays one line, so they show there once a curb is tapped. */}
      {hs.length && !phone ? <When hs={hs} on={hz?.id ?? "now"} /> : null}
      {v.picked && phone ? (
        <>
          <CurbAnswer side={v.picked} now={now} hz={hz} onClose={() => pickCurb(null)} />
          {hs.length ? <When hs={hs} on={hz?.id ?? "now"} /> : null}
        </>
      ) : v.picked && now ? (
        // On a laptop the answer is big at the top of the map; the dock has the week and the reminder.
        <CurbMore side={v.picked} now={now} />
      ) : (
        <CurbKey
          later={!!hz && hz.id !== "now"}
          far={v.far}
          loading={v.loading}
          none={!v.far && !v.loading && !v.sides.length}
          onLocate={onLocate}
        />
      )}
      {v.picked ? <Fine asOf={asOf} /> : <span {...stylex.props(k.wideOnly)}><Fine asOf={asOf} /></span>}
    </aside>
  );
  // On a laptop the key and a curb's answer sit in the map's key dock with the other overlays' keys.
  return (
    <>
      {v.picked && !phone ? <CurbVerdict side={v.picked} now={now} hz={hz} onClose={() => pickCurb(null)} /> : null}
      {v.picked && phone ? <PhoneSheet>{box}</PhoneSheet> : <Docked>{box}</Docked>}
    </>
  );
}

/** How long the car would stay: each press recolors every curb for a car left until then. */
function When({ hs, on }: { hs: HorizonAt[]; on: string }) {
  return (
    <div role="group" aria-label={msg.side_park_when()} {...stylex.props(k.when)}>
      <span {...stylex.props(k.whenLabel)}>{msg.side_park_when()}</span>
      <div {...stylex.props(k.whenRow)}>
        {hs.map((h) => (
          <button
            key={h.id}
            type="button"
            aria-pressed={h.id === on}
            onClick={() => setHorizon(h.id, h.label)}
            aria-label={h.label}
            title={h.label}
            {...stylex.props(k.whenBtn, h.id === on && k.whenOn)}
          >
            {h.short}
          </button>
        ))}
      </div>
    </div>
  );
}

/** For a car left until a later time: whether that works, in words, and its tone. */
function untilWords(v: AspVerdict | null, now: NyTime | null, hz: HorizonAt | null): [string, CurbState] | null {
  if (!v || !now || !hz || hz.id === "now") return null;
  const til = curbStateUntil(v, now, hz.at);
  const when = hz.label[0]!.toLowerCase() + hz.label.slice(1);
  if (til === 0) {
    const at = v.kind === "move" ? msg.side_park_later_now() : msg.side_park_at({ day: dayWord(v.next!.day, now.day), time: clock(v.next!.start) });
    return [msg.side_park_later_bad({ when, at }), 0];
  }
  if (til === 1) return [msg.side_park_later_soon({ when }), 1];
  return [msg.side_park_later_ok({ when }), 2];
}

/** The tapped curb's answer, big, at the top of a laptop's map. */
function CurbVerdict({ side, now, hz, onClose }: { side: AspSide; now: NyTime | null; hz: HorizonAt | null; onClose: () => void }) {
  const [, , on, from, to, sd, rules] = side;
  const v = now ? aspVerdict(rules, now) : null;
  const tone = v && now ? curbState(v, now) : null;
  const where = msg.side_park_where({ side: cap(sideWord(sd)), street: streetName(on) });
  const til = untilWords(v, now, hz);
  return (
    <section aria-label={where} aria-live="polite" {...stylex.props(k.chip, tone !== null && CHIP_EDGE[tone])}>
      <div {...stylex.props(k.chipHead)}>
        <span {...stylex.props(k.kicker)}>
          {where} · {msg.side_park_between({ from: streetName(from), to: streetName(to) })}
        </span>
        <button type="button" onClick={onClose} {...stylex.props(k.close)}>
          {msg.side_close()}
        </button>
      </div>
      {!v || !now ? (
        <p {...stylex.props(k.note)}>{msg.side_park_reading_time()}</p>
      ) : (
        <p {...stylex.props(k.chipBig, TONE_FG[tone!])}>{verdictWords(v, now)}</p>
      )}
      {til ? <p {...stylex.props(k.chipSub, TONE_FG[til[1]])}>{til[0]}</p> : null}
      <p {...stylex.props(k.chipSub)}>{msg.side_park_sign_plain({ rules: rulesText(rules) })}</p>
    </section>
  );
}

/** "OK until Thursday 11:30 AM", "Move your car. Street cleaning until 9 AM." */
function verdictWords(v: AspVerdict, now: NyTime): string {
  return v.kind === "move"
    ? msg.side_park_move_until({ time: clock(v.until.end) })
    : v.next
      ? msg.side_park_ok_until({ day: dayWord(v.next.day, now.day), time: clock(v.next.start) })
      : msg.side_park_ok_two_weeks();
}

/** Under the big answer, in the dock: how long that is, the week ahead and a reminder. */
function CurbMore({ side, now }: { side: AspSide; now: NyTime }) {
  const [, , on, , , sd, rules] = side;
  const v = aspVerdict(rules, now);
  return (
    <div {...stylex.props(k.answer)}>
      {v.kind === "ok" && v.next ? <p {...stylex.props(k.note)}>{until(v.next, now)}</p> : null}
      <Week rules={rules} now={now} />
      <div {...stylex.props(k.actions)}>
        {v.kind === "ok" && v.next ? <Remind w={v.next} where={`${streetName(on)}, ${sideWord(sd)}`} /> : null}
        <span {...stylex.props(k.hint)}>{msg.side_park_other_side()}</span>
      </div>
    </div>
  );
}

/** Each color, in full for the laptop key and short for a phone's, which shares a short map (QA-270). */
const TONES = (): [CurbState, string, string][] => [
  [0, msg.side_park_tone_move(), msg.side_park_tone_move_short()],
  [1, msg.side_park_tone_soon({ h: String(SOON_H) }), msg.side_park_tone_soon_short({ h: String(SOON_H) })],
  [2, msg.side_park_tone_ok({ h: String(SOON_H) }), msg.side_park_tone_ok_short({ h: String(SOON_H) })],
];
/** The same for a car left until a later time. */
const TONES_LATER = (): [CurbState, string, string][] => [
  [0, msg.side_park_tone_before(), msg.side_park_tone_before_short()],
  [1, msg.side_park_tone_after({ h: String(AFTER_H) }), msg.side_park_tone_after_short({ h: String(AFTER_H) })],
  [2, msg.side_park_tone_past(), msg.side_park_tone_past_short()],
];

function CurbKey({
  later,
  far,
  loading,
  none,
  onLocate,
}: {
  /** The time buttons are on a later time: the colors mean that time. */
  later: boolean;
  far: boolean;
  loading: boolean;
  none: boolean;
  onLocate: (lon: number, lat: number) => void;
}) {
  const [note, setNote] = useState<string | null>(null);
  const locate = () => {
    if (!("geolocation" in navigator))
      return setNote(msg.side_park_no_geo());
    setNote(msg.side_park_finding_you());
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setNote(null);
        onLocate(p.coords.longitude, p.coords.latitude);
      },
      () => setNote(msg.side_park_geo_denied()),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  };
  return (
    <>
      {/* On a phone the key is one line: it shares a short map with other keys, the colors are in the
          legend under the map, and My area is in the top bar. */}
      <div {...stylex.props(k.head)}>
        <span {...stylex.props(k.title, k.titleKey)}>
          <span {...stylex.props(k.wideOnly)}>{msg.side_park_key_title()}</span>
          <span {...stylex.props(k.phoneOnly)}>
            {far ? msg.side_park_key_far() : none ? msg.side_park_key_none() : msg.side_park_key_tap()}
          </span>
        </span>
      </div>
      <ul {...stylex.props(k.tones, k.tonesWide)}>
        {(later ? TONES_LATER : TONES)().map(([tn, label, short]) => (
          <li key={tn} {...stylex.props(k.tone)}>
            <i aria-hidden="true" {...stylex.props(k.swatch, TONE_BG[tn])} />
            <span {...stylex.props(k.wideOnly)}>{label}</span>
            <span {...stylex.props(k.phoneOnly)}>{short}</span>
          </li>
        ))}
      </ul>
      <p {...stylex.props(k.note, k.wideOnly)}>
        {far
          ? msg.side_park_note_far()
          : loading
            ? msg.side_park_note_loading()
            : none
              ? msg.side_park_note_none()
              : msg.side_park_note_how()}
      </p>
      <button type="button" onClick={locate} {...stylex.props(k.primary, k.primaryWide)}>
        {msg.side_park_use_location()}
      </button>
      {note ? (
        <p role="status" {...stylex.props(k.note)}>
          {note}
        </p>
      ) : null}
    </>
  );
}

/** The answer for one stretch of curb, from its own signs. */
function CurbAnswer({ side, now, hz, onClose }: { side: AspSide; now: NyTime | null; hz: HorizonAt | null; onClose: () => void }) {
  const [, , on, from, to, sd, rules] = side;
  const v = now ? aspVerdict(rules, now) : null;
  const tone = v && now ? curbState(v, now) : null;
  const where = msg.side_park_where({ side: cap(sideWord(sd)), street: streetName(on) });
  const til = untilWords(v, now, hz);
  return (
    <section aria-label={where} {...stylex.props(k.answer)}>
      <div {...stylex.props(k.head)}>
        <span {...stylex.props(k.title)}>
          {where}
          <span {...stylex.props(k.between)}>
            {" "}
            {msg.side_park_between({ from: streetName(from), to: streetName(to) })}
          </span>
        </span>
        <button type="button" onClick={onClose} {...stylex.props(k.close)}>
          {msg.side_close()}
        </button>
      </div>
      {!v || !now ? (
        <p {...stylex.props(k.note)}>{msg.side_park_reading_time()}</p>
      ) : (
        <div {...stylex.props(k.verdictBox, tone === 0 ? k.boxBad : tone === 1 ? k.boxSoon : k.boxGood)}>
          <p {...stylex.props(k.verdict, TONE_FG[tone!])}>{verdictWords(v, now)}</p>
          {v.kind === "ok" && v.next ? <p {...stylex.props(k.sub)}>{until(v.next, now)}</p> : null}
          {v.kind === "move" && v.next ? (
            <p {...stylex.props(k.sub)}>
              {msg.side_park_next_after({ day: dayWord(v.next.day, now.day), span: span(v.next.start, v.next.end) })}
            </p>
          ) : null}
        </div>
      )}
      {til ? <p {...stylex.props(k.sub, TONE_FG[til[1]])}>{til[0]}</p> : null}
      {now ? <Week rules={rules} now={now} /> : null}
      <p {...stylex.props(k.rule)}>
        <Rich parts={msg.side_park_sign.parts({ rules: rulesText(rules) })} tags={{ b: (c) => <strong {...stylex.props(k.strong)}>{c}</strong> }} />
      </p>
      <div {...stylex.props(k.actions)}>
        {v?.kind === "ok" && v.next ? <Remind w={v.next} where={`${streetName(on)}, ${sideWord(sd)}`} /> : null}
        <span {...stylex.props(k.hint)}>{msg.side_park_other_side()}</span>
      </div>
    </section>
  );
}

/** Today, tomorrow and the five days after: each day's cleaning on this curb, or none, or a holiday. */
function Week({ rules, now }: { rules: AspSide[6]; now: NyTime }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(now.day, i));
  return (
    <dl {...stylex.props(k.days)}>
      {days.map((day, i) => {
        const ws = windowsOn(rules, day);
        const hol = ASP_HOLIDAYS[day];
        let text: string;
        let sx: stylex.StyleXStyles = k.fg3;
        if (!ws.length) text = hol ? msg.side_park_no_cleaning_hol({ holiday: holidayName(hol[0]) }) : msg.side_park_no_cleaning();
        else if (ws[0]!.off) {
          text = msg.side_park_suspended({ holiday: holidayName(ws[0]!.off) });
          sx = k.good;
        } else {
          const gone = i === 0 && ws.every((w) => w.end <= now.min);
          const spans = ws.map((w) => span(w.start, w.end)).join(", ");
          text = gone ? msg.side_park_done({ spans }) : spans;
          sx = gone ? k.fg3 : k.bad;
        }
        return (
          <div key={day} {...stylex.props(k.day, i < 2 && k.dayNear)}>
            <dt {...stylex.props(k.dayLabel)}>{cap(dayWord(day, now.day))}</dt>
            <dd {...stylex.props(k.dayText, sx)}>
              {text}
              {day > ASP_CALENDAR_END ? msg.side_park_hol_unknown() : ""}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** "That's in 3 hours 20 min." with any holiday skipped on the way. */
function until(w: AspWindow, now: NyTime): string {
  const mins = minsTo(w, now);
  const h = Math.floor(mins / 60);
  const left =
    mins < 60
      ? msg.side_park_minutes({ n: String(mins) })
      : h < 24
        ? mins % 60
          ? msg.side_park_hours_min({ count: h, n: String(h), min: String(mins % 60) })
          : msg.side_park_hours({ count: h, n: String(h) })
        : h < 48
          ? msg.side_park_day_hours({ count: h - 24, n: String(h - 24) })
          : msg.side_park_days({ n: String(Math.round(h / 24)) });
  const skipped: string[] = [];
  for (let d = now.day; d < w.day; d = addDays(d, 1)) {
    const hol = ASP_HOLIDAYS[d];
    if (hol) skipped.push(msg.side_park_skipped({ holiday: holidayName(hol[0]), day: dayWord(d, now.day) }));
  }
  return skipped.length ? msg.side_park_thats_in_skip({ left, holidays: skipped.join(", ") }) : msg.side_park_thats_in({ left });
}

/** The reminder links back to this map view, which shows the same curb. */
function Remind({ w, where }: { w: AspWindow; where: string }) {
  const ics = useMemo(
    () => remindIcs(w, where, typeof location === "undefined" ? "" : location.href, new Date()),
    [w, where],
  );
  return (
    <a
      href={localHref(`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`)}
      download="move-the-car.ics"
      {...stylex.props(k.primary, k.link)}
    >
      {msg.side_park_remind()}
    </a>
  );
}

function Fine({ asOf }: { asOf: string | null }) {
  return (
    <p {...stylex.props(k.fine)}>
      <Rich
        parts={asOf
          ? msg.side_park_fine_asof.parts({ date: new Date(`${asOf}T12:00:00Z`).toLocaleDateString(intlLocale(), { month: "short", day: "numeric", timeZone: "UTC" }) })
          : msg.side_park_fine.parts({})}
        tags={{ a: (c) => <a href={localHref(DOT_ASP)} rel="noopener" target="_blank" {...stylex.props(k.a)}>{c}</a> }}
      />
    </p>
  );
}

const k = stylex.create({
  // In the map's key dock (features/shell/KeyDock), which places it.
  docked: { position: "static", left: "auto", right: "auto", bottom: "auto", maxWidth: "100%", flexShrink: 0, pointerEvents: "auto" },
  box: {
    position: "absolute",
    zIndex: 5,
    right: { default: "12px", [media.phone]: "8px" },
    left: { default: "auto", [media.phone]: "8px" },
    bottom: { default: `calc(${layout.strip} + 12px)`, [media.phone]: `calc(${layout.stripTouch} + 8px)` },
    width: { default: "340px", [media.phone]: "auto" },
    maxHeight: { default: "70%", [media.phone]: "60%" },
    overflowY: "auto",
    backgroundColor: color.panel,
    borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2,
    paddingBlock: { default: space.s3, [media.phone]: space.s2 },
    paddingInline: space.s3,
    fontSize: t.sm,
    color: color.fg,
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
  },
  boxSheet: {
    position: { default: "absolute", [media.phone]: "fixed" },
    zIndex: { default: 5, [media.phone]: 40 },
    left: { default: "auto", [media.phone]: 0 },
    right: { default: "12px", [media.phone]: 0 },
    bottom: { default: `calc(${layout.strip} + 12px)`, [media.phone]: 0 },
    maxHeight: { default: "70%", [media.phone]: "60dvh" },
  },
  boxSheetUnder: { bottom: { default: `calc(${layout.strip} + 56px)`, [media.phone]: 0 } },
  wideOnly: { display: { default: null, [media.phone]: "none" } },
  phoneOnly: { display: { default: "none", [media.phone]: "inline" } },
  // The same size as the subway and camera keys' lines beside it on a phone.
  titleKey: { fontSize: { default: t.md, [media.phone]: t.sm }, fontWeight: { default: t.w600, [media.phone]: t.w500 } },
  tonesWide: { display: { default: "flex", [media.phone]: "none" } },
  primaryWide: { display: { default: "inline-flex", [media.phone]: "none" } },
  boxUnder: { bottom: { default: `calc(${layout.strip} + 56px)`, [media.phone]: `calc(${layout.stripTouch} + 56px)` } },
  head: { display: "flex", alignItems: "baseline", gap: space.s2, justifyContent: "space-between" },
  chip: {
    position: "absolute",
    zIndex: 5,
    // Under the map's corner buttons, where the other map cards open (shell/MapCard).
    top: `var(--map-card-top, calc(${space.s3} + ${layout.row} + ${space.s2}))`,
    // Top left like the other map cards, so it never covers the key dock in the right corner.
    left: space.s3,
    width: `min(calc(1.5 * ${layout.dossierNarrow}), calc(100% - 2 * ${space.s3}))`,
    backgroundColor: color.panel,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule2,
    borderLeftWidth: space.s1,
    paddingBlock: space.s2,
    paddingInline: space.s3,
    color: color.fg,
    display: "flex",
    flexDirection: "column",
    gap: space.s1,
  },
  chipHead: { display: "flex", alignItems: "center", gap: space.s2, justifyContent: "space-between" },
  kicker: { fontSize: t.xs, letterSpacing: "0.06em", textTransform: "uppercase", color: color.fg3, minWidth: 0 },
  chipBig: { margin: 0, fontSize: t.xl, fontWeight: t.w600, lineHeight: t.lhTight },
  chipSub: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  edgeBad: { borderLeftColor: color.worse },
  edgeSoon: { borderLeftColor: color.typical },
  edgeGood: { borderLeftColor: color.better },
  when: { display: "flex", flexDirection: "column", gap: space.s1 },
  whenLabel: { fontSize: t.xs, letterSpacing: "0.06em", textTransform: "uppercase", color: color.fg3 },
  whenRow: { display: "grid", gridAutoFlow: "column", gridAutoColumns: "1fr", gap: space.s1 },
  whenBtn: {
    minHeight: layout.touch,
    paddingInline: space.s1,
    fontSize: t.sm,
    fontWeight: t.w500,
    fontFamily: t.family,
    color: color.fg2,
    backgroundColor: color.raise,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule2,
    cursor: "pointer",
    whiteSpace: "nowrap",
  },
  whenOn: { backgroundColor: color.fg, color: color.void, borderColor: color.fg, fontWeight: t.w600 },
  title: { fontWeight: t.w600, color: color.fg, fontSize: t.md },
  between: { fontWeight: t.w400, color: color.fg2 },
  close: {
    backgroundColor: "transparent",
    borderWidth: 0,
    borderStyle: "none",
    padding: 0,
    minHeight: layout.touch,
    color: color.fg3,
    fontSize: t.sm,
    cursor: "pointer",
    flexShrink: 0,
    textDecoration: { default: "none", ":hover": "underline" },
  },
  tones: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: { default: "column", [media.phone]: "row" }, flexWrap: "wrap", columnGap: space.s3, rowGap: space.s1 },
  tone: { display: "flex", alignItems: "center", gap: space.s2, color: color.fg2 },
  swatch: { display: "inline-block", width: space.s5, height: space.s1, flexShrink: 0 },
  note: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  primary: {
    minHeight: layout.touch,
    paddingInline: space.s4,
    fontSize: t.md,
    fontWeight: t.w600,
    color: color.void,
    backgroundColor: color.fg,
    border: "none",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: t.family,
  },
  link: { textDecoration: "none" },
  answer: { display: "flex", flexDirection: "column", gap: space.s2 },
  verdictBox: { padding: space.s3, borderLeftWidth: space.s1, borderLeftStyle: "solid", borderLeftColor: color.rule2 },
  boxGood: { backgroundColor: color.betterTint, borderLeftColor: color.better },
  boxSoon: { backgroundColor: color.typicalTint, borderLeftColor: color.typical },
  boxBad: { backgroundColor: color.worseTint, borderLeftColor: color.worse },
  verdict: { margin: 0, fontSize: t.lg, fontWeight: t.w600, lineHeight: t.lhTight },
  sub: { margin: `${space.s1} 0 0`, color: color.fg2, fontSize: t.sm, lineHeight: t.lh },
  good: { color: color.better },
  soon: { color: color.typical },
  bad: { color: color.worse },
  bgGood: { backgroundColor: color.better },
  bgSoon: { backgroundColor: color.typical },
  bgBad: { backgroundColor: color.worse },
  fg3: { color: color.fg3 },
  days: { margin: 0, display: "flex", flexDirection: "column" },
  day: { display: "flex", gap: space.s3, paddingBlock: space.s1, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  dayNear: { fontWeight: t.w600 },
  dayLabel: { width: "6.5rem", flexShrink: 0, color: color.fg3 },
  dayText: { margin: 0 },
  rule: { margin: 0, color: color.fg2 },
  strong: { color: color.fg, fontWeight: t.w600 },
  actions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.s2 },
  hint: { color: color.fg3, fontSize: t.xs },
  fine: { margin: 0, fontSize: t.xs, color: color.fg3, lineHeight: t.lh },
  a: { color: color.fg2 },
});
const TONE_FG = [k.bad, k.soon, k.good];
const CHIP_EDGE = [k.edgeBad, k.edgeSoon, k.edgeGood];
const TONE_BG = [k.bgBad, k.bgSoon, k.bgGood];
