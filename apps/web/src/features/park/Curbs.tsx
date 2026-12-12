// Street cleaning on the map (ADR 0033): time buttons, map key, and tapped-curb answer/week/reminder.
import { useEffect, useMemo, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { AspSide } from "@bludhaven/schema/asp";
import {
  addDays, aspVerdict, clock, dayWord, rulesText, sideWord, span, streetName, windowsOn,
  ASP_CALENDAR_END, ASP_DOT_URL, ASP_HOLIDAYS, holidayName,
  type AspVerdict, type AspWindow, type NyTime,
} from "../../lib/asp";
import {
  curbFeatures, curbState, curbStateUntil, horizons, mergeSides, minsTo, remindIcs, tilesInBox,
  AFTER_H, CURB_ZOOM, SOON_H, type CurbState, type HorizonAt,
} from "../../lib/curbs";
import type { Boot } from "../../lib/boot";
import { curbsAsOf, curbTiles } from "./load";
import { PhoneSheet, usePhone } from "../shell/PhoneSheet";
import { Docked } from "../shell/KeyDock";
import { cap, locateUser, pickCurb, setCurbView, setHorizon, useCurbView, useNyNow } from "./store";
import { useEscape } from "../shell/useEscape";
import { intlLocale, localHref } from "../../lib/i18n";
import { Rich } from "../../lib/rich";
import { m as msg } from "../../paraglide/messages.js";

export interface CurbMap {
  map: {
    getZoom(): number;
    getBounds(): { getWest(): number; getSouth(): number; getEast(): number; getNorth(): number };
  };
  setCurbs(fc: object | null, picked?: number | null): void;
  fly(o: { center: [number, number]; zoom: number }, kind: "place" | "city"): void;
}

const EMPTY = { type: "FeatureCollection", features: [] };
export const DOT_ASP = ASP_DOT_URL;

export function Curbs({ boot, m, view, under }: { boot: Boot; m: CurbMap; view: string; under: boolean }) {
  const v = useCurbView();
  const phone = usePhone();
  const now = useNyNow();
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
    return () => { live = false; };
  }, [boot, m, view]);

  const hs = useMemo(() => (now ? horizons(now) : []), [now]);
  const hz = hs.find((h) => h.id === v.horizon) ?? hs[0] ?? null;
  const fc = useMemo(() => (now && hz && !v.far ? curbFeatures(v.sides, now, hz.at) : null), [now, hz, v.sides, v.far]);
  const picked = v.picked ? v.sides.indexOf(v.picked) : -1;
  useEffect(() => m.setCurbs(fc ?? EMPTY, picked >= 0 ? picked : null), [m, fc, picked]);
  useEffect(() => () => {
    m.setCurbs(null);
    setCurbView({ sides: [], picked: null, far: true, loading: false, horizon: "now", horizonLabel: "" });
  }, [m]);

  const onLocate = (lon: number, lat: number) => m.fly({ center: [lon, lat], zoom: 17.5 }, "place");
  const [asOf, setAsOf] = useState<string | null>(null);
  useEffect(() => void curbsAsOf(boot).then(setAsOf), [boot]);
  useEscape(!!v.picked, () => pickCurb(null));

  const box = (
    <aside aria-label={msg.side_park_label()} aria-live="polite" {...stylex.props(k.box, under && k.boxUnder, !!v.picked && k.boxSheet, !!v.picked && under && k.boxSheetUnder, !(v.picked && phone) && k.docked)}>
      {hs.length && !phone ? <When hs={hs} on={hz?.id ?? "now"} /> : null}
      {v.picked && phone ? (
        <>
          <CurbCard side={v.picked} now={now} hz={hz} onClose={() => pickCurb(null)} full />
          {hs.length ? <When hs={hs} on={hz?.id ?? "now"} /> : null}
        </>
      ) : v.picked && now ? (
        <CurbMore side={v.picked} now={now} />
      ) : (
        <CurbKey later={!!hz && hz.id !== "now"} far={v.far} loading={v.loading} none={!v.far && !v.loading && !v.sides.length} onLocate={onLocate} />
      )}
      {v.picked ? <Fine asOf={asOf} /> : <span {...stylex.props(k.wideOnly)}><Fine asOf={asOf} /></span>}
    </aside>
  );
  return (
    <>
      {v.picked && !phone && !v.panel ? <CurbCard side={v.picked} now={now} hz={hz} onClose={() => pickCurb(null)} /> : null}
      {v.picked && phone ? <PhoneSheet>{box}</PhoneSheet> : <Docked>{box}</Docked>}
    </>
  );
}

function When({ hs, on }: { hs: HorizonAt[]; on: string }) {
  return (
    <div role="group" aria-label={msg.side_park_when()} {...stylex.props(k.when)}>
      <span {...stylex.props(k.whenLabel)}>{msg.side_park_when()}</span>
      <div {...stylex.props(k.whenRow)}>
        {hs.map((h) => (
          <button key={h.id} type="button" aria-pressed={h.id === on} onClick={() => setHorizon(h.id, h.label)} aria-label={h.label} title={h.label} {...stylex.props(k.whenBtn, h.id === on && k.whenOn)}>
            {h.short}
          </button>
        ))}
      </div>
    </div>
  );
}

function untilWords(v: AspVerdict | null, now: NyTime | null, hz: HorizonAt | null): [string, CurbState] | null {
  if (!v || !now || !hz || hz.id === "now") return null;
  const til = curbStateUntil(v, now, hz.at);
  const when = hz.label[0]!.toLowerCase() + hz.label.slice(1);
  if (til === 0) {
    const at = v.kind === "move" ? msg.side_park_later_now() : msg.side_park_at({ day: dayWord(v.next!.day, now.day), time: clock(v.next!.start) });
    return [msg.side_park_later_bad({ when, at }), 0];
  }
  return til === 1 ? [msg.side_park_later_soon({ when }), 1] : [msg.side_park_later_ok({ when }), 2];
}

function verdictWords(v: AspVerdict, now: NyTime): string {
  return v.kind === "move"
    ? msg.side_park_move_until({ time: clock(v.until.end) })
    : v.next ? msg.side_park_ok_until({ day: dayWord(v.next.day, now.day), time: clock(v.next.start) }) : msg.side_park_ok_two_weeks();
}

/** Tapped curb verdict: compact map chip on desktop (`!full`), full answer sheet on phone (`full`). */
function CurbCard({ side, now, hz, onClose, full }: { side: AspSide; now: NyTime | null; hz: HorizonAt | null; onClose: () => void; full?: boolean }) {
  const [, , on, from, to, sd, rules] = side;
  const v = now ? aspVerdict(rules, now) : null;
  const tone = v && now ? curbState(v, now) : null;
  const where = msg.side_park_where({ side: cap(sideWord(sd)), street: streetName(on) });
  const between = msg.side_park_between({ from: streetName(from), to: streetName(to) });
  const til = untilWords(v, now, hz);
  if (!full) {
    return (
      <section aria-label={where} aria-live="polite" {...stylex.props(k.chip)}>
        <div {...stylex.props(k.chipHead)}>
          <span {...stylex.props(k.kicker)}>{where} · {between}</span>
          <button type="button" onClick={onClose} {...stylex.props(k.close)}>{msg.side_close()}</button>
        </div>
        {!v || !now ? <p {...stylex.props(k.note)}>{msg.side_park_reading_time()}</p> : <p {...stylex.props(k.chipBig, TONE_FG[tone!])}>{verdictWords(v, now)}</p>}
        {til ? <p {...stylex.props(k.chipSub, TONE_FG[til[1]])}>{til[0]}</p> : null}
        <p {...stylex.props(k.chipSub)}>{msg.side_park_sign_plain({ rules: rulesText(rules) })}</p>
      </section>
    );
  }
  return (
    <section aria-label={where} {...stylex.props(k.answer)}>
      <div {...stylex.props(k.head)}>
        <span {...stylex.props(k.title)}>{where}<span {...stylex.props(k.between)}> {between}</span></span>
        <button type="button" onClick={onClose} {...stylex.props(k.close)}>{msg.side_close()}</button>
      </div>
      {!v || !now ? (
        <p {...stylex.props(k.note)}>{msg.side_park_reading_time()}</p>
      ) : (
        <div {...stylex.props(k.verdictBox, TONE_BOX[tone!])}>
          <p {...stylex.props(k.verdict, TONE_FG[tone!])}>{verdictWords(v, now)}</p>
          {v.kind === "ok" && v.next ? <p {...stylex.props(k.sub)}>{until(v.next, now)}</p> : null}
          {v.kind === "move" && v.next ? <p {...stylex.props(k.sub)}>{msg.side_park_next_after({ day: dayWord(v.next.day, now.day), span: span(v.next.start, v.next.end) })}</p> : null}
        </div>
      )}
      {til ? <p {...stylex.props(k.sub, TONE_FG[til[1]])}>{til[0]}</p> : null}
      {now ? <Week rules={rules} now={now} /> : null}
      <p {...stylex.props(k.rule)}><Rich parts={msg.side_park_sign.parts({ rules: rulesText(rules) })} tags={{ b: (c) => <strong {...stylex.props(k.strong)}>{c}</strong> }} /></p>
      <Actions v={v} on={on} sd={sd} />
    </section>
  );
}

function Actions({ v, on, sd }: { v: AspVerdict | null; on: string; sd: string }) {
  return (
    <div {...stylex.props(k.actions)}>
      {v?.kind === "ok" && v.next ? <Remind w={v.next} where={`${streetName(on)}, ${sideWord(sd)}`} /> : null}
      <span {...stylex.props(k.hint)}>{msg.side_park_other_side()}</span>
    </div>
  );
}

function CurbMore({ side, now }: { side: AspSide; now: NyTime }) {
  const [, , on, , , sd, rules] = side;
  const v = aspVerdict(rules, now);
  return (
    <div {...stylex.props(k.answer)}>
      {v.kind === "ok" && v.next ? <p {...stylex.props(k.note)}>{until(v.next, now)}</p> : null}
      <Week rules={rules} now={now} />
      <Actions v={v} on={on} sd={sd} />
    </div>
  );
}

const TONES = (later: boolean): [CurbState, string, string][] => later
  ? [
      [0, msg.side_park_tone_before(), msg.side_park_tone_before_short()],
      [1, msg.side_park_tone_after({ h: String(AFTER_H) }), msg.side_park_tone_after_short({ h: String(AFTER_H) })],
      [2, msg.side_park_tone_past(), msg.side_park_tone_past_short()],
    ]
  : [
      [0, msg.side_park_tone_move(), msg.side_park_tone_move_short()],
      [1, msg.side_park_tone_soon({ h: String(SOON_H) }), msg.side_park_tone_soon_short({ h: String(SOON_H) })],
      [2, msg.side_park_tone_ok({ h: String(SOON_H) }), msg.side_park_tone_ok_short({ h: String(SOON_H) })],
    ];

function CurbKey({ later, far, loading, none, onLocate }: { later: boolean; far: boolean; loading: boolean; none: boolean; onLocate: (lon: number, lat: number) => void }) {
  const [note, setNote] = useState<string | null>(null);
  return (
    <>
      <div {...stylex.props(k.head)}>
        <span {...stylex.props(k.title, k.titleKey)}>
          <span {...stylex.props(k.wideOnly)}>{msg.side_park_key_title()}</span>
          <span {...stylex.props(k.phoneOnly)}>{far ? msg.side_park_key_far() : none ? msg.side_park_key_none() : msg.side_park_key_tap()}</span>
        </span>
      </div>
      <ul {...stylex.props(k.tones, k.tonesWide)}>
        {TONES(later).map(([tn, label, short]) => (
          <li key={tn} {...stylex.props(k.tone)}>
            <i aria-hidden="true" {...stylex.props(k.swatch, TONE_BG[tn])} />
            <span {...stylex.props(k.wideOnly)}>{label}</span>
            <span {...stylex.props(k.phoneOnly)}>{short}</span>
          </li>
        ))}
      </ul>
      <p {...stylex.props(k.note, k.wideOnly)}>
        {far ? msg.side_park_note_far() : loading ? msg.side_park_note_loading() : none ? msg.side_park_note_none() : msg.side_park_note_how()}
      </p>
      <button type="button" onClick={() => locateUser(setNote, onLocate)} {...stylex.props(k.primary, k.primaryWide)}>
        {msg.side_park_use_location()}
      </button>
      {note ? <p role="status" {...stylex.props(k.note)}>{note}</p> : null}
    </>
  );
}

function Week({ rules, now }: { rules: AspSide[6]; now: NyTime }) {
  return (
    <dl {...stylex.props(k.days)}>
      {Array.from({ length: 7 }, (_, i) => {
        const day = addDays(now.day, i);
        const ws = windowsOn(rules, day);
        const hol = ASP_HOLIDAYS[day];
        let text: string;
        let sx: stylex.StyleXStyles = k.fg3;
        if (!ws.length) text = hol ? msg.side_park_no_cleaning_hol({ holiday: holidayName(hol[0]) }) : msg.side_park_no_cleaning();
        else if (ws[0]!.off) { text = msg.side_park_suspended({ holiday: holidayName(ws[0]!.off) }); sx = k.good; }
        else {
          const gone = i === 0 && ws.every((w) => w.end <= now.min);
          const spans = ws.map((w) => span(w.start, w.end)).join(", ");
          text = gone ? msg.side_park_done({ spans }) : spans;
          sx = gone ? k.fg3 : k.bad;
        }
        return (
          <div key={day} {...stylex.props(k.day, i < 2 && k.dayNear)}>
            <dt {...stylex.props(k.dayLabel)}>{cap(dayWord(day, now.day))}</dt>
            <dd {...stylex.props(k.dayText, sx)}>{text}{day > ASP_CALENDAR_END ? msg.side_park_hol_unknown() : ""}</dd>
          </div>
        );
      })}
    </dl>
  );
}

function until(w: AspWindow, now: NyTime): string {
  const mins = minsTo(w, now);
  const h = Math.floor(mins / 60);
  const left = mins < 60
    ? msg.side_park_minutes({ n: String(mins) })
    : h < 24
      ? (mins % 60 ? msg.side_park_hours_min({ count: h, n: String(h), min: String(mins % 60) }) : msg.side_park_hours({ count: h, n: String(h) }))
      : h < 48 ? msg.side_park_day_hours({ count: h - 24, n: String(h - 24) }) : msg.side_park_days({ n: String(Math.round(h / 24)) });
  const skipped: string[] = [];
  for (let d = now.day; d < w.day; d = addDays(d, 1)) {
    const hol = ASP_HOLIDAYS[d];
    if (hol) skipped.push(msg.side_park_skipped({ holiday: holidayName(hol[0]), day: dayWord(d, now.day) }));
  }
  return skipped.length ? msg.side_park_thats_in_skip({ left, holidays: skipped.join(", ") }) : msg.side_park_thats_in({ left });
}

function Remind({ w, where }: { w: AspWindow; where: string }) {
  const ics = useMemo(() => remindIcs(w, where, typeof location === "undefined" ? "" : location.href, new Date()), [w, where]);
  return (
    <a href={localHref(`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`)} download="move-the-car.ics" {...stylex.props(k.primary, k.link)}>
      {msg.side_park_remind()}
    </a>
  );
}

function Fine({ asOf }: { asOf: string | null }) {
  return (
    <p {...stylex.props(k.fine)}>
      <Rich
        parts={asOf ? msg.side_park_fine_asof.parts({ date: new Date(`${asOf}T12:00:00Z`).toLocaleDateString(intlLocale(), { month: "short", day: "numeric", timeZone: "UTC" }) }) : msg.side_park_fine.parts({})}
        tags={{ a: (c) => <a href={localHref(DOT_ASP)} rel="noopener" target="_blank" {...stylex.props(k.a)}>{c}</a> }}
      />
    </p>
  );
}

const k = stylex.create({
  docked: { position: "static", left: "auto", right: "auto", bottom: "auto", maxWidth: "100%", flexShrink: 0, pointerEvents: "auto" },
  box: {
    position: "absolute", zIndex: 5,
    right: { default: "12px", [media.phone]: "8px" }, left: { default: "auto", [media.phone]: "8px" },
    bottom: { default: `calc(${layout.strip} + 12px)`, [media.phone]: `calc(${layout.stripTouch} + 8px)` },
    width: { default: "340px", [media.phone]: "auto" }, maxHeight: { default: "70%", [media.phone]: "60%" },
    overflowY: "auto", backgroundColor: color.panel, borderRadius: shape.radius,
    borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2,
    paddingBlock: { default: space.s3, [media.phone]: space.s2 }, paddingInline: space.s3,
    fontSize: t.sm, color: color.fg, display: "flex", flexDirection: "column", gap: space.s2,
  },
  boxSheet: {
    position: { default: "absolute", [media.phone]: "fixed" }, zIndex: { default: 5, [media.phone]: 40 },
    left: { default: "auto", [media.phone]: 0 }, right: { default: "12px", [media.phone]: 0 },
    bottom: { default: `calc(${layout.strip} + 12px)`, [media.phone]: 0 }, maxHeight: { default: "70%", [media.phone]: "60dvh" },
  },
  boxSheetUnder: { bottom: { default: `calc(${layout.strip} + 56px)`, [media.phone]: 0 } },
  wideOnly: { display: { default: null, [media.phone]: "none" } },
  phoneOnly: { display: { default: "none", [media.phone]: "inline" } },
  titleKey: { fontSize: { default: t.md, [media.phone]: t.sm }, fontWeight: { default: t.w600, [media.phone]: t.w500 } },
  tonesWide: { display: { default: "flex", [media.phone]: "none" } },
  primaryWide: { display: { default: "inline-flex", [media.phone]: "none" } },
  boxUnder: { bottom: { default: `calc(${layout.strip} + 56px)`, [media.phone]: `calc(${layout.stripTouch} + 56px)` } },
  head: { display: "flex", alignItems: "baseline", gap: space.s2, justifyContent: "space-between" },
  chip: {
    position: "absolute", zIndex: 5,
    top: `var(--map-card-top, calc(${space.s3} + ${layout.row} + ${space.s2}))`, left: space.s3,
    width: `min(calc(1.5 * ${layout.dossierNarrow}), calc(100% - 2 * ${space.s3}))`,
    backgroundColor: color.panel, borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2,
    paddingBlock: space.s2, paddingInline: space.s3, color: color.fg, display: "flex", flexDirection: "column", gap: space.s1,
  },
  chipHead: { display: "flex", alignItems: "center", gap: space.s2, justifyContent: "space-between" },
  kicker: { fontSize: t.xs, color: color.fg3, minWidth: 0, "::first-letter": { textTransform: "uppercase" } },
  chipBig: { margin: 0, fontSize: t.xl, fontWeight: t.w600, lineHeight: t.lhTight },
  chipSub: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  when: { display: "flex", flexDirection: "column", gap: space.s1 },
  whenLabel: { fontSize: t.xs, color: color.fg3, "::first-letter": { textTransform: "uppercase" } },
  whenRow: { display: "grid", gridAutoFlow: "column", gridAutoColumns: "1fr", gap: space.s1 },
  whenBtn: {
    boxShadow: depth.lift, minHeight: layout.touch, paddingInline: space.s1, fontSize: t.sm, fontWeight: t.w500, fontFamily: t.family,
    color: color.fg2, backgroundColor: color.raise, borderRadius: shape.round, cornerShape: "round",
    borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, cursor: "pointer", whiteSpace: "nowrap",
  },
  whenOn: { backgroundColor: color.fg, color: color.void, borderColor: color.fg, fontWeight: t.w600 },
  title: { fontWeight: t.w600, color: color.fg, fontSize: t.md },
  between: { fontWeight: t.w400, color: color.fg2 },
  close: {
    backgroundColor: "transparent", borderWidth: 0, borderStyle: "none", padding: 0, minHeight: layout.touch,
    color: color.fg3, fontSize: t.sm, cursor: "pointer", flexShrink: 0, textDecoration: { default: "none", ":hover": "underline" },
  },
  tones: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: { default: "column", [media.phone]: "row" }, flexWrap: "wrap", columnGap: space.s3, rowGap: space.s1 },
  tone: { display: "flex", alignItems: "center", gap: space.s2, color: color.fg2 },
  swatch: { display: "inline-block", width: space.s5, height: space.s1, flexShrink: 0 },
  note: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  primary: {
    minHeight: layout.touch, paddingInline: space.s4, fontSize: t.md, fontWeight: t.w600, color: color.void,
    backgroundColor: color.fg, border: "none", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", fontFamily: t.family,
  },
  link: { textDecoration: "none" },
  answer: { display: "flex", flexDirection: "column", gap: space.s2 },
  verdictBox: { padding: space.s3, borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule },
  boxGood: { backgroundColor: color.betterTint },
  boxSoon: { backgroundColor: color.typicalTint },
  boxBad: { backgroundColor: color.worseTint },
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
const TONE_BG = [k.bgBad, k.bgSoon, k.bgGood];
const TONE_BOX = [k.boxBad, k.boxSoon, k.boxGood];
