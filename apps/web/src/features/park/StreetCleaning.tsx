// "Street cleaning" on a building page (ADR 0033): headline + small interactive curb map + tapped detail.
import { useMemo, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Panel } from "../dossier/stage/Workspace";
import { aspVerdict, clock, dayWord, rulesText, sideWord, span, streetName, type Block, type NyTime } from "../../lib/asp";
import { curbState, minsTo, type CurbState } from "../../lib/curbs";
import { curbMapHref } from "../../lib/parkAsk";
import { cap, useNyNow } from "./store";
import type { AspNear } from "./data.server";
import { localHref } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

const lower = (x: string) => x.replace(/^./, (l) => l.toLowerCase());
const [M_X, M_Y, W, H, PAD, GAP_PX] = [84_421, 111_035, 320, 190, 22, 11];

interface CurbLine {
  key: string;
  block: string;
  name: string;
  rules: Block["curbs"][number]["stretches"][number]["rules"];
  pts: [number, number][];
}

export default function StreetCleaning({ near, at }: { near: AspNear; at: [number, number] }) {
  const now = useNyNow();
  const [picked, setPicked] = useState<string | null>(null);
  const curbs = useMemo<CurbLine[]>(
    () => near.blocks.flatMap((b) => b.curbs.map((c) => ({
      key: `${b.on}|${b.from}|${b.to}|${c.side}`,
      block: b.on + b.from + b.to,
      name: msg.side_park_where({ side: cap(sideWord(c.side)), street: streetName(b.on) }),
      rules: c.stretches.flatMap((x) => x.rules),
      pts: c.stretches.flatMap((x) => x.signs),
    }))),
    [near],
  );
  const pick = curbs.find((c) => c.key === picked);
  return (
    <Panel title={msg.side_park_label()} aside={msg.side_park_out_front()} id="street-cleaning">
      <Headline curbs={curbs} now={now} />
      <CurbMap
        curbs={curbs} at={at} near={near} picked={picked}
        onPick={(k) => setPicked(k === picked ? null : k)}
        tone={(c) => (now ? curbState(aspVerdict(c.rules, now), now) : undefined)}
      />
      {pick ? <Detail c={pick} now={now} /> : <p {...stylex.props(p.hint)}>{msg.side_park_tap_side()}</p>}
      <a href={localHref(curbMapHref(at[0], at[1], 17.5))} {...stylex.props(p.more)}>{msg.side_park_every_curb()}</a>
    </Panel>
  );
}

function Headline({ curbs, now }: { curbs: CurbLine[]; now: NyTime | null }) {
  if (!now) return <p {...stylex.props(p.now)}>{msg.side_park_reading_time()}</p>;
  const vs = curbs.map((c) => ({ c, v: aspVerdict(c.rules, now) }));
  const moving = vs.filter((x) => x.v.kind === "move");
  const next = vs
    .flatMap(({ c, v }) => (v.kind === "ok" && v.next ? [{ c, w: v.next }] : []))
    .sort((a, b) => minsTo(a.w, now) - minsTo(b.w, now))[0];
  return (
    <div {...stylex.props(p.lines)}>
      <p {...stylex.props(p.now, moving.length ? p.bad : p.good)}>
        {moving.length
          ? msg.side_park_now_moving({ curbs: moving.map((x) => lower(x.c.name)).reduce((a, b) => msg.side_park_curbs_and({ a, b })), time: clock((moving[0]!.v as { until: { end: number } }).until.end) })
          : curbs.length === 1 ? msg.side_park_now_ok_one() : msg.side_park_now_ok_all()}
      </p>
      <p {...stylex.props(p.next, next && minsTo(next.w, now) < 18 * 60 && p.soon)}>
        {next ? msg.side_park_next({ curb: lower(next.c.name), day: dayWord(next.w.day, now.day), time: clock(next.w.start) }) : msg.side_park_no_other()}
      </p>
    </div>
  );
}

function CurbMap({ curbs, at, near, picked, onPick, tone }: { curbs: CurbLine[]; at: [number, number]; near: AspNear; picked: string | null; onPick: (k: string) => void; tone: (c: CurbLine) => CurbState | undefined }) {
  const xy = (q: readonly [number, number]) => [(q[0] - at[0]) * M_X, (at[1] - q[1]) * M_Y] as const;
  const axes = new Map(near.blocks.map((b) => {
    const ps = b.curbs.flatMap((c) => c.stretches.flatMap((x) => x.signs)).map(xy);
    const mx = ps.reduce((a, q) => a + q[0], 0) / ps.length;
    const my = ps.reduce((a, q) => a + q[1], 0) / ps.length;
    let sxx = 0, syy = 0, sxy = 0;
    for (const [x, y] of ps) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    return [b.on + b.from + b.to, { mx, my, ux: Math.cos(th), uy: Math.sin(th), b }] as const;
  }));
  const along = (c: CurbLine) => {
    const a = axes.get(c.block)!;
    const ps = c.pts.map(xy);
    const across = ps.reduce((s, q) => s + (q[0] - a.mx) * -a.uy + (q[1] - a.my) * a.ux, 0);
    return { a, ts: ps.map((q) => (q[0] - a.mx) * a.ux + (q[1] - a.my) * a.uy), side: across >= 0 ? 1 : -1 };
  };
  const all = [...curbs.flatMap((c) => { const { a, ts } = along(c); return ts.map((s) => [a.mx + s * a.ux, a.my + s * a.uy] as const); }), [0, 0] as const];
  const [x0, x1] = [Math.min(...all.map((q) => q[0])), Math.max(...all.map((q) => q[0]))];
  const [y0, y1] = [Math.min(...all.map((q) => q[1])), Math.max(...all.map((q) => q[1]))];
  const k = Math.min((W - 2 * PAD) / Math.max(x1 - x0, 1), (H - 2 * PAD) / Math.max(y1 - y0, 1), 3);
  const X = (x: number) => W / 2 - ((x0 + x1) / 2) * k + x * k;
  const Y = (y: number) => H / 2 - ((y0 + y1) / 2) * k + y * k;
  const path = (c: CurbLine) => {
    const { a, ts, side } = along(c);
    const [lo, hi] = [Math.min(...ts), Math.max(...ts)];
    const end = (s: number) => [X(a.mx + s * a.ux) - a.uy * side * GAP_PX, Y(a.my + s * a.uy) + a.ux * side * GAP_PX] as const;
    const [p0, p1] = hi - lo < 1 ? [end(lo - 4 / k), end(lo + 4 / k)] : [end(lo), end(hi)];
    return `M${p0[0].toFixed(1)},${p0[1].toFixed(1)}L${p1[0].toFixed(1)},${p1[1].toFixed(1)}`;
  };
  const labels = [...axes.values()].map(({ mx, my, ux, uy, b }) => {
    let deg = (Math.atan2(uy, ux) * 180) / Math.PI;
    if (deg > 90) deg -= 180;
    if (deg < -90) deg += 180;
    return { key: `${b.on}|${b.from}|${b.to}`, x: X(mx), y: Y(my), deg, name: streetName(b.on) };
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={msg.side_park_curbs_label()} {...stylex.props(p.map)}>
      {labels.map((l) => (
        <text key={l.key} x={l.x} y={l.y} dy="0.35em" textAnchor="middle" transform={`rotate(${l.deg.toFixed(0)} ${l.x.toFixed(1)} ${l.y.toFixed(1)})`} {...stylex.props(p.street)}>{l.name}</text>
      ))}
      <rect x={X(0) - 6} y={Y(0) - 6} width={12} height={12} {...stylex.props(p.home)} />
      {curbs.map((c) => {
        const s = tone(c);
        const on = picked === c.key;
        const d = path(c);
        return (
          <g key={c.key} role="button" tabIndex={0} aria-pressed={on} aria-label={c.name} onClick={() => onPick(c.key)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick(c.key))} {...stylex.props(p.curb)}>
            {on ? <path d={d} {...stylex.props(p.ring)} /> : null}
            <path d={d} {...stylex.props(p.line, s === 0 ? p.sBad : s === 1 ? p.sSoon : s === 2 ? p.sGood : p.sNone)} />
            <path d={d} {...stylex.props(p.hit)} />
          </g>
        );
      })}
    </svg>
  );
}

function Detail({ c, now }: { c: CurbLine; now: NyTime | null }) {
  const v = now ? aspVerdict(c.rules, now) : null;
  const s = v && now ? curbState(v, now) : null;
  return (
    <div {...stylex.props(p.detail)} aria-live="polite">
      <p {...stylex.props(p.dName)}>{c.name}</p>
      {v && now ? (
        <p {...stylex.props(p.dVerdict, s === 0 ? p.bad : s === 1 ? p.soon : p.good)}>
          {v.kind === "move"
            ? msg.side_park_move_colon({ time: clock(v.until.end) })
            : v.next ? msg.side_park_ok_until_span({ day: dayWord(v.next.day, now.day), time: clock(v.next.start), span: span(v.next.start, v.next.end) }) : msg.side_park_ok_no_cleaning()}
        </p>
      ) : null}
      <p {...stylex.props(p.dSign)}>{msg.side_park_sign_plain({ rules: rulesText(c.rules) })}</p>
    </div>
  );
}

const p = stylex.create({
  lines: { display: "flex", flexDirection: "column", gap: space.s1, marginBottom: space.s2 },
  now: { margin: 0, fontSize: t.md, fontWeight: t.w600, lineHeight: t.lhTight },
  next: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  good: { color: color.better }, soon: { color: color.typical }, bad: { color: color.worse },
  map: { width: "100%", height: "auto", display: "block", backgroundColor: color.void },
  street: { fill: color.fg3, fontSize: t.xs, fontFamily: t.family, pointerEvents: "none" },
  home: { fill: color.fg2 },
  curb: { cursor: "pointer", outline: "none" },
  line: { fill: "none", strokeWidth: 6, strokeLinecap: "round" },
  ring: { fill: "none", stroke: color.fg, strokeWidth: 11, strokeLinecap: "round" },
  hit: { fill: "none", stroke: "transparent", strokeWidth: 22, strokeLinecap: "round" },
  sGood: { stroke: color.better }, sSoon: { stroke: color.typical }, sBad: { stroke: color.worse }, sNone: { stroke: color.fg3 },
  hint: { margin: `${space.s2} 0 0`, fontSize: t.sm, color: color.fg3 },
  detail: { marginTop: space.s2, display: "flex", flexDirection: "column", gap: space.s1 },
  dName: { margin: 0, fontSize: t.sm, color: color.fg2 },
  dVerdict: { margin: 0, fontSize: t.md, fontWeight: t.w600, lineHeight: t.lhTight },
  dSign: { margin: 0, fontSize: t.sm, color: color.fg3 },
  more: { display: "inline-block", marginTop: space.s2, fontSize: t.sm, color: color.fg2 },
});
