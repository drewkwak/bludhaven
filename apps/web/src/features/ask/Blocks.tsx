// The typed parts an answer is built from (lib/answer.ts picks the layout). Neutral only: the map
// is the one place with hue, so these use weight, rules and line style. Each value is computed in
// the browser; hovering a row lights its tract on the map, clicking selects it.
import * as stylex from "@stylexjs/stylex";
import { scaleLinear } from "d3-scale";
import { useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count, pct, signed, usd } from "@bludhaven/schema";
import type { BodyData, DeltaData, FigureData, PodiumData, ScatterData, SplitData } from "../../lib/answer";
import { corrWords } from "../../lib/join";

type Unit = "usd" | "pct" | "count";
const fmt = (u: Unit, v: number) => (u === "usd" ? usd(v) : u === "pct" ? pct(v) : count(v));
/** A difference between two values in the same unit: "+$360", "+4.1 pts", "+1,240". */
const diff = (u: Unit, v: number) => (u === "usd" ? signed(v).replace(/^(\D?)/, "$1$") : u === "pct" ? `${pct(v).replace("%", "")} pts` : signed(v));

export function Body({ data, onHover, onPick }: { data: BodyData; onHover: (id: string | null) => void; onPick: (id: string) => void }) {
  if (data.kind === "figure") return <Figure d={data} />;
  if (data.kind === "podium") return <Podium d={data} onHover={onHover} onPick={onPick} />;
  if (data.kind === "delta") return <Delta d={data} />;
  if (data.kind === "scatter") return <Scatter d={data} onHover={onHover} onPick={onPick} />;
  return <Split d={data} />;
}

/** While the view's data loads: the body's own height, so nothing below it moves when it lands. */
export function BodySkeleton() {
  return <div aria-hidden="true" {...stylex.props(s.skel)}><i {...stylex.props(s.skelLine)} /><i {...stylex.props(s.skelLine, s.skelShort)} /></div>;
}

function Figure({ d }: { d: FigureData }) {
  return (
    <div {...stylex.props(s.block)}>
      {d.refs.length || d.share != null ? (
        <dl {...stylex.props(s.refs)}>
          {d.share != null ? <Kv k="Share of the city" v={pct(d.share * 100).replace("+", "")} /> : null}
          {d.refs.map((x) => <Kv key={x.label} k={x.label} v={fmt(d.unit, x.value)} sub={d.unit === "count" ? undefined : diff(d.unit, d.value - x.value)} />)}
          <Kv k={d.areaWord} v={count(d.areas)} />
        </dl>
      ) : null}
      {d.range ? <Range d={d} /> : null}
    </div>
  );
}

function Kv({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div {...stylex.props(s.kv)}>
      <dt {...stylex.props(s.k)}>{k}</dt>
      <dd {...stylex.props(s.v)}>{v}{sub ? <span {...stylex.props(s.sub)}> {sub}</span> : null}</dd>
    </div>
  );
}

/** The city's tracts from the 5th to the 95th percentile, its median ticked, this place's middle half as a bar. */
function Range({ d }: { d: FigureData }) {
  const r = d.range!;
  const [w, setW] = useState(320);
  const x = scaleLinear().domain([r.lo, r.hi]).range([0, w]).clamp(true);
  const H = 22;
  const label = r.mine
    ? `Its middle half of tracts runs ${fmt(d.unit, r.mine[0])} to ${fmt(d.unit, r.mine[1])}; the city's typical tract is ${fmt(d.unit, r.mid)}.`
    : `Nine in ten of the city's tracts fall between ${fmt(d.unit, r.lo)} and ${fmt(d.unit, r.hi)}; the typical tract is ${fmt(d.unit, r.mid)}.`;
  return (
    <figure {...stylex.props(s.fig)}>
      <svg width="100%" height={H} role="img" aria-label={label} {...stylex.props(s.svg)}
        ref={(el) => { if (el && Math.abs(el.clientWidth - w) > 2) setW(el.clientWidth); }}>
        <line x1={0} x2={w} y1={H / 2} y2={H / 2} style={{ stroke: color.rule2 }} />
        {r.mine ? <rect x={x(r.mine[0])} width={Math.max(2, x(r.mine[1]) - x(r.mine[0]))} y={H / 2 - 3} height={6} style={{ fill: color.fg }} /> : null}
        <line x1={x(r.mid)} x2={x(r.mid)} y1={H / 2 - 7} y2={H / 2 + 7} style={{ stroke: color.fg2 }} strokeWidth={1} />
      </svg>
      <figcaption {...stylex.props(s.axis)}>
        <span>{fmt(d.unit, r.lo)}</span>
        <span {...stylex.props(s.axisMid)}>{r.mine ? "Bar: its middle half · tick: the city's typical tract" : "Tick: typical tract · line: nine in ten"}</span>
        <span>{fmt(d.unit, r.hi)}</span>
      </figcaption>
    </figure>
  );
}

function Podium({ d, onHover, onPick }: { d: PodiumData; onHover: (id: string | null) => void; onPick: (id: string) => void }) {
  const max = Math.max(...d.rows.map((x) => Math.abs(x.value)), 1e-9);
  return (
    <div {...stylex.props(s.block)}>
      <ol {...stylex.props(s.rows)} aria-label={d.dir === "top" ? "Highest" : "Lowest"}>
        {d.rows.map((x, i) => (
          <li key={x.id}>
            <button type="button" onPointerEnter={() => onHover(x.id)} onPointerLeave={() => onHover(null)} onFocus={() => onHover(x.id)} onBlur={() => onHover(null)}
              onClick={() => onPick(x.id)} {...stylex.props(s.row)}>
              <span {...stylex.props(s.n)}>{i + 1}</span>
              <span {...stylex.props(s.who)}><span {...stylex.props(s.name, i === 0 && s.first)}>{x.name}</span><span {...stylex.props(s.whoSub)}>{x.sub}</span></span>
              <span {...stylex.props(s.val, i === 0 && s.first)}>{fmt(d.unit, x.value)}</span>
              <span {...stylex.props(s.track)} aria-hidden="true"><i {...stylex.props(s.bar, i === 0 && s.barFirst)} style={{ inlineSize: `${(Math.abs(x.value) / max) * 100}%` }} /></span>
            </button>
          </li>
        ))}
      </ol>
      <p {...stylex.props(s.note)}>{d.more ? `And ${count(d.more)} more, all outlined on the map.` : "Outlined on the map."} Hover a row to find it there.</p>
    </div>
  );
}

/** Then and now: the place's typical tract against the city's, as a slope from the baseline. */
function Delta({ d }: { d: DeltaData }) {
  const [w, setW] = useState(320);
  const H = 64;
  const lines = [{ key: "place", label: d.city ? "here" : "",  change: d.place.change, strong: true }, ...(d.city ? [{ key: "city", label: "city", change: d.city.change, strong: false }] : [])];
  const lo = Math.min(0, ...lines.map((l) => l.change)), hi = Math.max(0, ...lines.map((l) => l.change));
  const y = scaleLinear().domain([lo, hi === lo ? lo + 1 : hi]).range([H - 6, 6]);
  const x0 = 4, x1 = Math.max(x0 + 40, w - 112);
  return (
    <div {...stylex.props(s.block)}>
      <dl {...stylex.props(s.refs)}>
        <Kv k={d.from} v={usd(d.place.before)} />
        <Kv k={d.to} v={usd(d.place.now)} sub={diff("usd", d.place.now - d.place.before)} />
        {d.city ? <Kv k="City" v={pct(d.city.change)} sub={`${d.place.change >= d.city.change ? "+" : "−"}${Math.abs(d.place.change - d.city.change).toFixed(1)} pts here`} /> : null}
      </dl>
      <figure {...stylex.props(s.fig)}>
        <svg width="100%" height={H} role="img" {...stylex.props(s.svg)} ref={(el) => { if (el && Math.abs(el.clientWidth - w) > 2) setW(el.clientWidth); }}
          aria-label={`Typical tract ${pct(d.place.change)} from ${d.from} to ${d.to}${d.city ? `; the city ${pct(d.city.change)}` : ""}.`}>
          <line x1={x0} x2={x1} y1={y(0)} y2={y(0)} style={{ stroke: color.rule }} />
          {lines.map((l) => (
            <g key={l.key}>
              <line x1={x0} x2={x1} y1={y(0)} y2={y(l.change)} style={{ stroke: l.strong ? color.fg : color.fg3 }} strokeWidth={l.strong ? 1.5 : 1.25} strokeDasharray={l.strong ? undefined : "4 3"} />
              <circle cx={x1} cy={y(l.change)} r={l.strong ? 2.5 : 2} style={{ fill: l.strong ? color.fg : color.fg3 }} />
              <text x={x1 + 8} y={y(l.change) + 4} {...stylex.props(s.slopeLabel, l.strong && s.slopeStrong)}>{pct(l.change)} {l.label}</text>
            </g>
          ))}
        </svg>
        <figcaption {...stylex.props(s.axis)}><span>{d.from}</span><span>{d.to}</span><span /></figcaption>
      </figure>
      <p {...stylex.props(s.note)}>{pct(d.clear * 100, 0).replace("+", "")} of its {count(d.areas)} tracts changed by more than their margin of error.</p>
    </div>
  );
}

function Split({ d }: { d: SplitData }) {
  const max = Math.max(...d.groups.map((g) => Math.abs(g.value)), 1e-9);
  const [a, b] = d.groups;
  return (
    <div {...stylex.props(s.block)}>
      <ul {...stylex.props(s.rows)}>
        {d.groups.map((g, i) => (
          <li key={g.label} {...stylex.props(s.row, s.rowStatic)}>
            <span {...stylex.props(s.n)} />
            <span {...stylex.props(s.who)}><span {...stylex.props(s.name, i === 0 && s.first)}>{g.label}</span><span {...stylex.props(s.whoSub)}>{count(g.n)} tracts</span></span>
            <span {...stylex.props(s.val, i === 0 && s.first)}>{fmt(d.unit, g.value)}</span>
            <span {...stylex.props(s.track)} aria-hidden="true"><i {...stylex.props(s.bar, i === 0 && s.barFirst)} style={{ inlineSize: `${(Math.abs(g.value) / max) * 100}%` }} /></span>
          </li>
        ))}
      </ul>
      {a && b ? <p {...stylex.props(s.note)}>The typical tract {a.label.replace(/^\w/, (c) => c.toLowerCase())} is {diff(d.unit, a.value - b.value).replace(/^\+/, "").replace(/^−/, "")} {a.value >= b.value ? "higher" : "lower"} than {b.label.replace(/^\w/, (c) => c.toLowerCase())}.</p> : null}
    </div>
  );
}

const AREA: Record<ScatterData["level"], [string, string]> = { tract: ["tract", "tracts"], nta: ["neighborhood", "neighborhoods"], zip: ["ZIP code", "ZIP codes"] };

/**
 * Two measures area by area, each placed by its rank (so a few extreme areas don't flatten the
 * rest), which is what the rank correlation measures. Hover finds the nearest area on the map.
 */
function Scatter({ d, onHover, onPick }: { d: ScatterData; onHover: (id: string | null) => void; onPick: (id: string) => void }) {
  const [w, setW] = useState(320);
  const [hot, setHot] = useState<ScatterData["points"][number] | null>(null);
  const H = 132, pad = 6;
  const x = (v: number) => pad + v * (w - 2 * pad), y = (v: number) => H - pad - v * (H - 2 * pad);
  const near = (px: number, py: number) => {
    let best = d.points[0]!, e = Infinity;
    for (const p of d.points) { const q = (x(p.x) - px) ** 2 + (y(p.y) - py) ** 2; if (q < e) { e = q; best = p; } }
    return e < 144 ? best : null;
  };
  const [one, many] = AREA[d.level];
  const link = d.rho == null ? "Too few areas to measure a link" : `${corrWords(d.rho).replace(/^\w/, (c) => c.toUpperCase())} rank correlation`;
  const set = (p: typeof hot) => { setHot(p); onHover(p?.id ?? null); };
  return (
    <div {...stylex.props(s.block)}>
      <figure {...stylex.props(s.fig)}>
        <svg width="100%" height={H} role="img" {...stylex.props(s.svg, s.scatter)} ref={(el) => { if (el && Math.abs(el.clientWidth - w) > 2) setW(el.clientWidth); }}
          aria-label={`${count(d.points.length)} ${many}: ${d.yLabel} against ${d.xLabel}. ${link}.`}
          onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); set(near(e.clientX - b.left, e.clientY - b.top)); }}
          onPointerLeave={() => set(null)} onClick={() => hot && onPick(hot.id)}>
          <rect x={pad} y={pad} width={Math.max(0, w - 2 * pad)} height={H - 2 * pad} style={{ fill: "none", stroke: color.rule }} />
          <line x1={x(0.5)} x2={x(0.5)} y1={pad} y2={H - pad} style={{ stroke: color.rule }} />
          <line x1={pad} x2={w - pad} y1={y(0.5)} y2={y(0.5)} style={{ stroke: color.rule }} />
          {d.points.map((p) => <circle key={p.id} cx={x(p.x)} cy={y(p.y)} r={1.6} style={{ fill: color.fg2 }} opacity={0.45} />)}
          {hot ? <circle cx={x(hot.x)} cy={y(hot.y)} r={3.5} style={{ fill: color.fg, stroke: color.panel }} strokeWidth={1.5} /> : null}
        </svg>
        <figcaption {...stylex.props(s.axis)}>
          <span>← lower</span><span {...stylex.props(s.axisMid)}>{d.xLabel}, by rank</span><span>higher →</span>
        </figcaption>
      </figure>
      <p {...stylex.props(s.readout)}>
        {hot ? <><span {...stylex.props(s.name, s.first)}>{hot.name}</span> · <b {...stylex.props(s.v)}>{fmt(d.yUnit, hot.a)}</b> {d.yLabel} · <b {...stylex.props(s.v)}>{fmt(d.xUnit, hot.b)}</b> {d.xLabel}</>
          : <>Up: higher {d.yLabel}. Right: higher {d.xLabel}. One dot per {one}.</>}
      </p>
      <p {...stylex.props(s.note)}>{link} across {count(d.points.length)} {many}.{d.rho != null && Math.abs(d.rho) >= 0.1 ? " That says they move together, not that one causes the other." : ""}</p>
    </div>
  );
}

/** One part of the answer entering after the one before it (opacity and 4 px; opacity only under reduced motion). */
export function Enter({ i, children }: { i: number; children: ReactNode }) {
  return <div {...stylex.props(s.enter)} style={{ animationDelay: `calc(${motion.stagger} * ${i})` }}>{children}</div>;
}

const fadeIn = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });
const rise = stylex.keyframes({ from: { opacity: 0, transform: "translateY(4px)" }, to: { opacity: 1, transform: "none" } });

const s = stylex.create({
  enter: { animationName: { default: rise, "@media (prefers-reduced-motion: reduce)": fadeIn }, animationDuration: motion.fade, animationTimingFunction: motion.easeOut, animationFillMode: "both" },
  block: { marginBottom: "10px" },
  skel: { display: "grid", gap: "8px", paddingBlock: "6px", marginBottom: "10px", minHeight: "54px" },
  skelLine: { display: "block", height: "1px", backgroundColor: color.rule2, inlineSize: "100%" },
  skelShort: { inlineSize: "62%" },
  refs: { margin: "0 0 8px", display: "flex", flexWrap: "wrap", columnGap: "20px", rowGap: "6px" },
  kv: { display: "grid", gap: "1px" },
  k: { fontSize: t.sm, color: color.fg3 },
  v: { margin: 0, fontSize: t.md, color: color.fg, fontVariantNumeric: "tabular-nums", fontWeight: t.w500 },
  sub: { fontWeight: t.w400, color: color.fg3 },
  fig: { margin: 0 },
  svg: { display: "block", overflow: "visible" },
  axis: { display: "flex", justifyContent: "space-between", gap: "8px", fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums", marginTop: "2px" },
  axisMid: { textAlign: "center", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  rows: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
  row: {
    display: "grid", gridTemplateColumns: "16px minmax(0,1fr) auto", gridTemplateRows: "auto auto", columnGap: "8px", alignItems: "baseline", width: "100%",
    borderWidth: 0, borderTop: `1px solid ${color.rule}`, backgroundColor: { default: "transparent", ":hover": color.raise }, textAlign: "left", cursor: "pointer",
    paddingBlock: "7px 6px", paddingInline: "2px", minHeight: layout.hit, color: color.fg2,
    transitionProperty: "background-color", transitionDuration: motion.press, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  rowStatic: { cursor: "default", backgroundColor: "transparent" },
  n: { fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  who: { display: "flex", alignItems: "baseline", gap: "6px", minWidth: 0 },
  name: { fontSize: t.md, color: color.fg2, whiteSpace: "nowrap" },
  whoSub: { fontSize: t.sm, color: color.fg3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  first: { color: color.fg, fontWeight: t.w500 },
  val: { fontSize: t.md, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  track: { gridColumn: "2 / 4", display: "block", height: "2px", marginTop: "5px", backgroundColor: color.rule },
  bar: { display: "block", height: "100%", backgroundColor: color.fg3 },
  barFirst: { backgroundColor: color.fg },
  note: { margin: "6px 0 0", fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  scatter: { cursor: "crosshair", touchAction: "none" },
  readout: { margin: "4px 0 0", minHeight: "2.9em", fontSize: t.sm, lineHeight: t.lh, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  slopeLabel: { fontSize: t.sm, fill: color.fg3, fontVariantNumeric: "tabular-nums" },
  slopeStrong: { fill: color.fg, fontWeight: t.w500 },
});
