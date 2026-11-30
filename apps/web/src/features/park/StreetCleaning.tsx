// "Street cleaning" on a building page (ADR 0033): the answer, not a table. One plain line for right
// now and one for the next cleaning, over a small map of the curbs out front colored like the map
// layer (red cleaning now, yellow within 18 hours, green free). Tap a curb for how long a car can
// stay there and its sign. Times are New York's, read in the browser, so the server render shows
// the map and the lines fill in once the page is up.
import { useMemo, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Panel } from "../dossier/stage/Workspace";
import { aspVerdict, clock, dayWord, rulesText, sideWord, span, streetName, type Block, type NyTime } from "../../lib/asp";
import { curbState, minsTo, type CurbState } from "../../lib/curbs";
import { curbMapHref } from "../../lib/parkAsk";
import { useNyNow } from "./now";
import type { AspNear } from "./data.server";

interface CurbLine {
  key: string;
  /** Its block's key (street and cross streets). */
  block: string;
  name: string;
  side: string;
  street: string;
  rules: Block["curbs"][number]["stretches"][number]["rules"];
  pts: [number, number][];
}

const M_X = 84_421;
const M_Y = 111_035;
const W = 320;
const H = 190;
const PAD = 22;
const SCREEN_COMPASS: Record<string, [number, number]> = { E: [1, 0], W: [-1, 0], N: [0, -1], S: [0, 1] };
/** How far each curb is drawn from its street's middle line, in the sketch's units. */
const GAP_PX = 11;

export default function StreetCleaning({ near, at }: { near: AspNear; at: [number, number] }) {
  const now = useNyNow();
  const [picked, setPicked] = useState<string | null>(null);
  // Each curb out front: a side of a block, its rules (every stretch's, so an early move beats a
  // ticket) and its signs as one line.
  const curbs = useMemo<CurbLine[]>(
    () =>
      near.blocks.flatMap((b) =>
        b.curbs.map((c) => ({
          key: `${b.on}|${b.from}|${b.to}|${c.side}`,
          block: b.on + b.from + b.to,
          name: `${cap(sideWord(c.side))} of ${streetName(b.on)}`,
          side: c.side,
          street: b.on,
          rules: c.stretches.flatMap((x) => x.rules),
          pts: c.stretches.flatMap((x) => x.signs),
        })),
      ),
    [near],
  );
  const state = (c: CurbLine): { s: CurbState; v: ReturnType<typeof aspVerdict> } | null => {
    if (!now) return null;
    const v = aspVerdict(c.rules, now);
    return { s: curbState(v, now), v };
  };
  const pick = curbs.find((c) => c.key === picked);
  return (
    <Panel title="Street cleaning" aside="out front" id="street-cleaning">
      <Headline curbs={curbs} now={now} />
      <CurbMap curbs={curbs} at={at} near={near} picked={picked} onPick={(k) => setPicked(k === picked ? null : k)} tone={(c) => state(c)?.s} />
      {pick ? (
        <Detail c={pick} now={now} />
      ) : (
        <p {...stylex.props(p.hint)}>Tap the side of the street your car is on.</p>
      )}
      <a href={curbMapHref(at[0], at[1], 17.5)} {...stylex.props(p.more)}>
        Every curb around here on the map →
      </a>
    </Panel>
  );
}

/** "Right now: OK on every curb out front." and "Next cleaning: north side of X St, Thu 11 AM." */
function Headline({ curbs, now }: { curbs: CurbLine[]; now: NyTime | null }) {
  if (!now) return <p {...stylex.props(p.now)}>Reading the time…</p>;
  const vs = curbs.map((c) => ({ c, v: aspVerdict(c.rules, now) }));
  const moving = vs.filter((x) => x.v.kind === "move");
  const next = vs
    .flatMap(({ c, v }) => (v.kind === "ok" && v.next ? [{ c, w: v.next }] : []))
    .sort((a, b) => minsTo(a.w, now) - minsTo(b.w, now))[0];
  return (
    <div {...stylex.props(p.lines)}>
      <p {...stylex.props(p.now, moving.length ? p.bad : p.good)}>
        Right now:{" "}
        {moving.length
          ? `cleaning on the ${moving.map((x) => x.c.name.replace(/^./, (l) => l.toLowerCase())).join(" and the ")}, until ${clock((moving[0]!.v as { until: { end: number } }).until.end)}.`
          : curbs.length === 1
            ? "OK to park out front."
            : "OK to park on every curb out front."}
      </p>
      {next ? (
        <p {...stylex.props(p.next, minsTo(next.w, now) < 18 * 60 && p.soon)}>
          Next cleaning: {next.c.name.replace(/^./, (l) => l.toLowerCase())}, {dayWord(next.w.day, now.day)}{" "}
          {clock(next.w.start)}.
        </p>
      ) : (
        <p {...stylex.props(p.next)}>No other cleaning in the next two weeks.</p>
      )}
    </div>
  );
}

/** The curbs drawn small, north up, with the building as a square in the middle. */
function CurbMap({
  curbs,
  at,
  near,
  picked,
  onPick,
  tone,
}: {
  curbs: CurbLine[];
  at: [number, number];
  near: AspNear;
  picked: string | null;
  onPick: (k: string) => void;
  tone: (c: CurbLine) => CurbState | undefined;
}) {
  const xy = (q: readonly [number, number]) => [(q[0] - at[0]) * M_X, (at[1] - q[1]) * M_Y] as const;
  // Each street's middle line (its signs' main axis). The two curbs of a street are a car's width
  // apart, a few pixels at this scale, so each is drawn a fixed GAP_PX off the middle, on its own side.
  const axes = new Map(
    near.blocks.map((b) => {
      const ps = b.curbs.flatMap((c) => c.stretches.flatMap((x) => x.signs)).map(xy);
      const mx = ps.reduce((a, q) => a + q[0], 0) / ps.length;
      const my = ps.reduce((a, q) => a + q[1], 0) / ps.length;
      let sxx = 0;
      let syy = 0;
      let sxy = 0;
      for (const [x, y] of ps) {
        sxx += (x - mx) ** 2;
        syy += (y - my) ** 2;
        sxy += (x - mx) * (y - my);
      }
      const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      return [b.on + b.from + b.to, { mx, my, ux: Math.cos(th), uy: Math.sin(th), b }] as const;
    }),
  );
  const axisOf = (c: CurbLine) => axes.get(c.block)!;
  // Along the street as measured; across it, only which side.
  const along = (c: CurbLine) => {
    const a = axisOf(c);
    const ps = c.pts.map(xy);
    // Which way to push it: toward the side DOT names (east, west, north or south; y runs down here),
    // not where its signs sit, which on avenues is often the same spot for both sides.
    const cv = SCREEN_COMPASS[c.side] ?? [0, 0];
    const across = -a.uy * cv[0] + a.ux * cv[1];
    return { a, ts: ps.map((q) => (q[0] - a.mx) * a.ux + (q[1] - a.my) * a.uy), side: across >= 0 ? 1 : -1 };
  };
  const all = curbs.flatMap((c) => {
    const { a, ts } = along(c);
    return ts.map((s) => [a.mx + s * a.ux, a.my + s * a.uy] as const);
  });
  all.push([0, 0]);
  const [x0, x1] = [Math.min(...all.map((q) => q[0])), Math.max(...all.map((q) => q[0]))];
  const [y0, y1] = [Math.min(...all.map((q) => q[1])), Math.max(...all.map((q) => q[1]))];
  const k = Math.min((W - 2 * PAD) / Math.max(x1 - x0, 1), (H - 2 * PAD) / Math.max(y1 - y0, 1), 3);
  const ox = W / 2 - ((x0 + x1) / 2) * k;
  const oy = H / 2 - ((y0 + y1) / 2) * k;
  const X = (x: number) => ox + x * k;
  const Y = (y: number) => oy + y * k;
  const path = (c: CurbLine) => {
    const { a, ts, side } = along(c);
    const [lo, hi] = [Math.min(...ts), Math.max(...ts)];
    const end = (s: number) => [X(a.mx + s * a.ux) - a.uy * side * GAP_PX, Y(a.my + s * a.uy) + a.ux * side * GAP_PX] as const;
    // One sign: a short dash, so it can still be tapped.
    const [p0, p1] = hi - lo < 1 ? [end(lo - 4 / k), end(lo + 4 / k)] : [end(lo), end(hi)];
    return `M${p0[0].toFixed(1)},${p0[1].toFixed(1)}L${p1[0].toFixed(1)},${p1[1].toFixed(1)}`;
  };
  // Each street's name once, along its middle, between its two curbs.
  const labels = [...axes.values()].map(({ mx, my, ux, uy, b }) => {
    let deg = (Math.atan2(uy, ux) * 180) / Math.PI;
    if (deg > 90) deg -= 180;
    if (deg < -90) deg += 180;
    return { key: `${b.on}|${b.from}|${b.to}`, x: X(mx), y: Y(my), deg, name: streetName(b.on) };
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="The curbs out front, colored for right now" {...stylex.props(p.map)}>
      {labels.map((l) => (
        <text
          key={l.key}
          x={l.x}
          y={l.y}
          dy="0.35em"
          textAnchor="middle"
          transform={`rotate(${l.deg.toFixed(0)} ${l.x.toFixed(1)} ${l.y.toFixed(1)})`}
          {...stylex.props(p.street)}
        >
          {l.name}
        </text>
      ))}
      <rect x={X(0) - 6} y={Y(0) - 6} width={12} height={12} {...stylex.props(p.home)} />
      {curbs.map((c) => {
        const s = tone(c);
        const on = picked === c.key;
        return (
          <g
            key={c.key}
            role="button"
            tabIndex={0}
            aria-pressed={on}
            aria-label={c.name}
            onClick={() => onPick(c.key)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick(c.key))}
            {...stylex.props(p.curb)}
          >
            {on ? <path d={path(c)} {...stylex.props(p.ring)} /> : null}
            <path d={path(c)} {...stylex.props(p.line, s === 0 ? p.sBad : s === 1 ? p.sSoon : s === 2 ? p.sGood : p.sNone)} />
            <path d={path(c)} {...stylex.props(p.hit)} />
          </g>
        );
      })}
    </svg>
  );
}

/** The curb tapped: how long a car can stay, and its sign. */
function Detail({ c, now }: { c: CurbLine; now: NyTime | null }) {
  const v = now ? aspVerdict(c.rules, now) : null;
  const s = v && now ? curbState(v, now) : null;
  return (
    <div {...stylex.props(p.detail)} aria-live="polite">
      <p {...stylex.props(p.dName)}>{c.name}</p>
      {v && now ? (
        <p {...stylex.props(p.dVerdict, s === 0 ? p.bad : s === 1 ? p.soon : p.good)}>
          {v.kind === "move"
            ? `Move your car: cleaning until ${clock(v.until.end)}.`
            : v.next
              ? `OK until ${dayWord(v.next.day, now.day)} ${clock(v.next.start)} (cleaning ${span(v.next.start, v.next.end)}).`
              : "OK. No cleaning here in the next two weeks."}
        </p>
      ) : null}
      <p {...stylex.props(p.dSign)}>Sign: {rulesText(c.rules)}</p>
    </div>
  );
}

const cap = (x: string) => x[0]!.toUpperCase() + x.slice(1);

const p = stylex.create({
  lines: { display: "flex", flexDirection: "column", gap: space.s1, marginBottom: space.s2 },
  now: { margin: 0, fontSize: t.md, fontWeight: t.w600, lineHeight: t.lhTight },
  next: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  good: { color: color.better },
  soon: { color: color.typical },
  bad: { color: color.worse },
  map: { width: "100%", height: "auto", display: "block", backgroundColor: color.void },
  street: { fill: color.fg3, fontSize: t.xs, fontFamily: t.family, pointerEvents: "none" },
  home: { fill: color.fg2 },
  curb: { cursor: "pointer", outline: "none" },
  line: { fill: "none", strokeWidth: 6, strokeLinecap: "round" },
  ring: { fill: "none", stroke: color.fg, strokeWidth: 11, strokeLinecap: "round" },
  hit: { fill: "none", stroke: "transparent", strokeWidth: 22, strokeLinecap: "round" },
  sGood: { stroke: color.better },
  sSoon: { stroke: color.typical },
  sBad: { stroke: color.worse },
  sNone: { stroke: color.fg3 },
  hint: { margin: `${space.s2} 0 0`, fontSize: t.sm, color: color.fg3 },
  detail: { marginTop: space.s2, display: "flex", flexDirection: "column", gap: space.s1 },
  dName: { margin: 0, fontSize: t.sm, color: color.fg2 },
  dVerdict: { margin: 0, fontSize: t.md, fontWeight: t.w600, lineHeight: t.lhTight },
  dSign: { margin: 0, fontSize: t.sm, color: color.fg3 },
  more: { display: "inline-block", marginTop: space.s2, fontSize: t.sm, color: color.fg2 },
});
