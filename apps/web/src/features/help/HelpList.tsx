// Side panel (phone sheet) when the Help layer is on alone: kind chips, nearest open places, and tapped detail.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useMemo, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { help as HELP_COLOR } from "@bludhaven/ui/tokens/help";
import type { Boot } from "../../lib/boot";
import { boxAround, nearestHelp } from "../../lib/help";
import { nameFromHash } from "../../lib/helpKinds";
import { awayLabel, onScreen, waysFor } from "../../lib/helpWays";
import { HELP_KINDS } from "@bludhaven/schema/help";
import { walkMinutes } from "../../lib/subway";
import { CITY_LIST, day, KindChips, useHelpPoints, usePickedPlace } from "./Help";
import { useHelpKinds } from "./kinds";
import { pickRestroomAt, usePickedRestroom } from "./store";
import { locateMe, meLabel, useMe } from "../../lib/myLocation";
import { intlLocale, localHref } from "../../lib/i18n";
import { Rich } from "../../lib/rich";
import { m as msg } from "../../paraglide/messages.js";

const MIDTOWN: [number, number] = [-73.9857, 40.7484];
const FIT_WITHIN = 400;
const titleWords = (x: string) => (x === x.toLowerCase() ? x.replace(/(^|[\s-])(\p{L})/gu, (_, a: string, c: string) => a + c.toUpperCase()) : x);

export default function HelpList({
  boot, view, onGo, onFit,
}: {
  boot: Boot;
  view?: { lon: number; lat: number; zoom: number };
  onGo: (lon: number, lat: number) => void;
  onFit?: (box: [number, number, number, number]) => void;
}) {
  const { points, help, rr, failed } = useHelpPoints(boot);
  const anchor = useRef<[number, number] | null>(null);
  const mid = view && view.zoom >= 11.5 ? ([view.lon, view.lat] as [number, number]) : undefined;
  const at = anchor.current && view && onScreen(anchor.current, view) ? anchor.current : mid;
  const kinds = useHelpKinds();
  const picked = usePickedRestroom();
  const shown = useMemo(() => (points ?? []).filter((p) => kinds.has(p.kind) && !p.small), [points, kinds]);
  const open = shown.filter((p) => p.tone === 0).length;
  const kiosks = useMemo(() => (points ?? []).filter((p) => p.small && kinds.has(p.kind)).length, [points, kinds]);
  const me = useMe();
  const [mapMiddle, setMapMiddle] = useState(false);
  const mine = me.at && !mapMiddle ? ([me.at.lon, me.at.lat] as [number, number]) : null;
  const from = mine ?? at ?? MIDTOWN;
  const close = points ? nearestHelp(points, kinds, from, 8, 5000) : [];
  const near = points && close.length < 3 ? nearestHelp(points, kinds, from, 5, 40_000) : close;

  const named = useRef<{ name: string; at: [number, number] } | null | undefined>(undefined);
  if (named.current === undefined && at) {
    const name = nameFromHash(typeof location === "undefined" ? "" : location.hash);
    named.current = name ? { name, at } : null;
  }
  const placeName = named.current && at && Math.hypot((at[0] - named.current.at[0]) * 0.76, at[1] - named.current.at[1]) < 0.03 ? named.current.name : undefined;

  const fitted = useRef<string | null>(null);
  const kindKey = [...kinds].sort((a, b) => a - b).join(",");
  const lastKinds = useRef(kindKey);
  if (lastKinds.current !== kindKey) { lastKinds.current = kindKey; fitted.current = null; }
  const pivot = mine ?? at;
  const spot = pivot ? `${pivot[0].toFixed(4)},${pivot[1].toFixed(4)}` : null;
  useEffect(() => {
    if (!onFit || !pivot || !spot || fitted.current === spot || !near.length) return;
    if (!mine && fitted.current) return;
    fitted.current = spot;
    if (!mine && picked != null) return;
    if (near[0]!.m <= FIT_WITHIN) return mine ? onGo(mine[0], mine[1]) : undefined;
    if (!mine) anchor.current = pivot;
    onFit(boxAround(pivot, near.slice(0, 3).map(({ p }) => [p.lon, p.lat])));
  }, [spot, near.length, kindKey]);

  const card = usePickedPlace(boot);
  const agencies = help ? [...new Set(help.srcs.map((x) => x.agency))].join(", ") : "";
  const cardRef = useRef<HTMLElement>(null);
  useEffect(() => { if (card) cardRef.current?.scrollIntoView({ block: "nearest" }); }, [card?.label]);

  return (
    <>
      {card ? (
        <section ref={cardRef} aria-label={card.label} {...stylex.props(s.box, s.picked)}>
          <div {...stylex.props(s.row)}>
            <h3 {...stylex.props(s.pName)}>{card.name}</h3>
            <button type="button" onClick={() => pickRestroomAt(null)} {...stylex.props(s.close)}>{msg.side_close()}</button>
          </div>
          {card.body}
        </section>
      ) : null}
      <div {...stylex.props(s.box)}>
        <span {...stylex.props(s.kick)}>{msg.side_help_title()}</span>
        <span {...stylex.props(s.name)}>
          {failed ? msg.side_help_failed_short() : !points ? msg.side_loading() : msg.side_help_open_of({ open: open.toLocaleString(intlLocale()), total: shown.length.toLocaleString(intlLocale()) })}
        </span>
        {points ? <KindChips points={points} /> : null}
        {kiosks ? <span {...stylex.props(s.kick)}>{msg.side_help_kiosks({ n: kiosks.toLocaleString(intlLocale()) })}</span> : null}
      </div>
      {near.length || points ? (
        <div {...stylex.props(s.wrap)}>
          <div {...stylex.props(s.row)}>
            <h3 {...stylex.props(s.h)}>{mine ? msg.side_near_you() : placeName ? msg.side_near_place({ place: titleWords(placeName) }) : at ? msg.side_near_middle() : msg.side_near_midtown()}</h3>
            {mine ? (
              <button type="button" onClick={() => setMapMiddle(true)} {...stylex.props(s.close)}>{msg.side_help_use_map()}</button>
            ) : (
              <button type="button" onClick={() => { setMapMiddle(false); fitted.current = null; void locateMe(); }} disabled={me.status === "asking"} aria-live="polite" {...stylex.props(s.me)}>
                <span aria-hidden="true">⌖ </span>{meLabel(me.status === "here" ? "idle" : me.status)}
              </button>
            )}
          </div>
          {waysFor([...kinds].map((i) => HELP_KINDS[i]!), HELP_KINDS.length).map((w) => (
            <section key={w.title} aria-label={w.title} {...stylex.props(s.ways)}>
              <h4 {...stylex.props(s.waysH)}>{w.title}</h4>
              <ul {...stylex.props(s.waysList)}>{w.lines.map((l) => <li key={l}>{l}</li>)}</ul>
            </section>
          ))}
          {near.length ? null : <p {...stylex.props(s.kick)}>{msg.side_help_none_near()}</p>}
          <ul {...stylex.props(s.list)}>
            {near.map(({ p, m }) => (
              <li key={p.id}>
                <button type="button" aria-pressed={picked === p.id} onClick={() => { pickRestroomAt(p.id); onGo(p.lon, p.lat); }} {...stylex.props(s.btn, picked === p.id && s.on)}>
                  <span {...stylex.props(s.row)}>
                    <span {...stylex.props(s.rName)}>{p.name}</span>
                    <span {...stylex.props(s.away)}>{awayLabel(m, walkMinutes)}</span>
                  </span>
                  <span {...stylex.props(s.line)}>
                    <i aria-hidden="true" {...stylex.props(s.dot)} style={{ backgroundColor: HELP_COLOR.kind[p.kind] }} />
                    <span>{p.sub}</span>
                    <span aria-hidden="true">·</span>
                    <span {...stylex.props(p.tone === 0 ? s.open : p.state.endsWith("call ahead") ? s.unsure : null)}>{p.state}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {points && (help || rr) ? (
        <p {...stylex.props(s.note)}>
          <Rich
            parts={help && rr ? msg.side_help_src_both.parts({ agencies, date: day(rr.as_of) }) : help ? msg.side_help_src_lists({ agencies }) : msg.side_help_src_rr.parts({ date: day(rr!.as_of) })}
            tags={{ a: (c) => <a href={localHref(CITY_LIST)} target="_blank" rel="noopener" {...stylex.props(s.a)}>{c}</a> }}
          />
        </p>
      ) : null}
    </>
  );
}

const s = stylex.create({
  box: { display: "grid", gap: space.s1, paddingBlock: space.s4, paddingInline: space.s6, color: color.fg, borderBottomWidth: 1, borderBottomStyle: "solid", borderBottomColor: color.rule2 },
  picked: { backgroundColor: color.raise },
  kick: { fontSize: t.xs, color: color.fg3 },
  pName: { margin: 0, fontSize: t.md, fontWeight: t.w500 },
  close: { borderWidth: 0, backgroundColor: "transparent", color: color.fg3, fontSize: t.xs, cursor: "pointer", textDecoration: { default: "none", ":hover": "underline" }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  name: { fontSize: t.md, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  dot: { display: "inline-block", width: space.s2, height: space.s2, borderRadius: "50%", cornerShape: "round", flexShrink: 0 },
  wrap: { paddingBlock: space.s3, paddingInline: space.s6 },
  h: { margin: 0, marginBottom: space.s1, fontSize: t.xs, fontWeight: t.w500, color: color.fg3 },
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: space.s0 },
  btn: {
    display: "grid", gap: space.s0, width: `calc(100% + 2 * ${space.s3})`, marginInline: `calc(-1 * ${space.s3})`,
    paddingBlock: space.s2, paddingInline: space.s3, borderWidth: 0, borderStyle: "none", borderRadius: shape.radius, textAlign: "start",
    backgroundColor: { default: "transparent", ":hover": color.raise }, color: color.fg2, fontSize: t.sm, cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  on: { backgroundColor: color.select, boxShadow: depth.lift },
  row: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: space.s2 },
  me: {
    flexShrink: 0, paddingBlock: space.s0, paddingInline: space.s3, borderWidth: 1, borderStyle: "solid", borderColor: color.edge2,
    borderRadius: shape.round, cornerShape: "round", backgroundColor: { default: color.raise, ":hover": color.select }, boxShadow: depth.lift,
    color: color.fg, fontSize: t.xs, fontWeight: t.w500, cursor: "pointer", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  rName: { color: color.fg },
  away: { color: color.fg3, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  line: { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: space.s1, fontSize: t.xs, color: color.fg3 },
  open: { color: color.better }, unsure: { color: color.typical },
  ways: { marginBlock: space.s2, paddingBlock: space.s2, paddingInline: space.s3, borderRadius: shape.radiusMd, backgroundColor: color.raise },
  waysH: { margin: 0, marginBottom: space.s1, fontSize: t.sm, fontWeight: t.w500, color: color.fg },
  waysList: { margin: 0, paddingInlineStart: space.s4, display: "grid", gap: space.s0, fontSize: t.xs, color: color.fg2 },
  note: { margin: 0, paddingBlock: space.s2, paddingInline: space.s6, fontSize: t.xs, color: color.fg3 },
  a: { color: color.ice, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: space.s0 },
});
