// "Where it stands": one place against every place of its kind, on the map's own key. Each row has
// a rug of the city's percentiles (crowded ticks mean many places), the map's color classes under
// it, the place as a bright tick with its 90% margin as a bracket, and the typical place as a short
// gray tick. The sentence beside it gives the percentile and, when the margin is wide, the range
// of percentiles the estimate allows. Nothing animates.
import * as stylex from "@stylexjs/stylex";
import { count, pct, usd } from "@bludhaven/schema/format";
import palettes from "@bludhaven/ui/palettes.json";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { RentSeries } from "./types";
import { ordinal as ord, standSentence, type Stand } from "./stand";

const MINUS = "−";
const W = 600,
  RUG_T = 18,
  RUG_H = 16,
  RAMP_Y = 38,
  RAMP_H = 4,
  H = 62;

const short = (s: Stand, v: number) =>
  s.kind === "amount"
    ? v >= 1000
      ? `$${(v / 1000).toFixed(1).replace(/[.]0$/, "")}k`
      : usd(v)
    : s.kind === "count"
      ? v >= 1000
        ? `${(v / 1000).toFixed(1).replace(/[.]0$/, "")}k`
        : count(Math.round(v))
      : `${v > 0 ? "+" : v < 0 ? MINUS : ""}${Math.abs(Math.round(v))}%`;
const full = (s: Stand, v: number, m?: number) =>
  s.kind === "amount"
    ? usd(v, m || null)
    : s.kind === "count"
      ? count(Math.round(v))
      : pct(v);

/** `stack` puts the sentence above the strip, for a narrow column such as the workspace's side panel. */
export function StandRow({
  s: st,
  title,
  of,
  name,
  stack = false,
  hideValue = false,
}: {
  s: Stand;
  title: string;
  of: string;
  name: string;
  stack?: boolean;
  /** The value is already said just above (a lede), so the row gives only where it stands. */
  hideValue?: boolean;
}) {
  // The axis runs from the 1st to the 99th percentile, widened to keep the place's bracket in view.
  const a = Math.min(st.q[1]!, st.lo),
    b = Math.max(st.q[99]!, st.hi);
  const pad = (b - a) * 0.02;
  const d0 = a - pad,
    d1 = b + pad;
  const X = (v: number) =>
    ((Math.min(d1, Math.max(d0, v)) - d0) / (d1 - d0 || 1)) * W;
  const ramp =
    st.kind === "amount"
      ? palettes.dark.amount
      : st.kind === "count"
        ? palettes.dark.count
        : palettes.dark.change;
  const edges = [d0, ...st.breaks.filter((x) => x > d0 && x < d1), d1];
  // Class k of an edge's left side, so segments line up with the map's classes.
  const classOf = (v: number) => {
    let k = 0;
    while (k < st.breaks.length && v >= st.breaks[k]!) k++;
    return k;
  };
  const typical = st.q[50]!;
  const within = st.kind === "change" && st.clear === false;
  const pctX = (X(st.value) / W) * 100;
  const typX = (X(typical) / W) * 100;
  return (
    <div {...stylex.props(s.row, stack && s.stack)}>
      <div {...stylex.props(s.head)}>
        <span {...stylex.props(s.title)}>{title}</span>
        {hideValue ? null : (
          <span {...stylex.props(s.big)}>
            {full(st, st.value, (st.hi - st.lo) / 2)}
            {st.top ? " or more" : ""}
          </span>
        )}
        <span {...stylex.props(s.sent)}>
          {standSentence(st, of)}
          {within ? " The change itself is within its margin of error." : ""}
        </span>
      </div>
      <div {...stylex.props(s.plot)}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          height={H}
          preserveAspectRatio="none"
          role="img"
          {...stylex.props(s.svg)}
          aria-label={`${name}: ${full(st, st.value)}, ${ord(Math.min(99, Math.max(1, st.pct)))} percentile of ${st.of} ${of}. Typical: ${full(st, typical)}.`}
        >
          {st.q.map((v, i) => (
            <line
              key={i}
              x1={X(v)}
              x2={X(v)}
              y1={RUG_T}
              y2={RUG_T + RUG_H}
              vectorEffect="non-scaling-stroke"
              {...stylex.props(s.rug, i % 10 === 0 && s.rugDecile)}
            />
          ))}
          {edges.slice(0, -1).map((e, i) => (
            <rect
              key={i}
              x={X(e)}
              width={Math.max(0, X(edges[i + 1]!) - X(e))}
              y={RAMP_Y}
              height={RAMP_H}
              style={{ fill: ramp[classOf(e)] }}
            />
          ))}
          {/* The margin: a bracket across the rug, open on the right when top-coded. */}
          <rect
            x={X(st.lo)}
            width={Math.max(1, X(st.hi) - X(st.lo))}
            y={RUG_T - 2}
            height={RUG_H + 4}
            {...stylex.props(s.moe)}
          />
          <line
            x1={X(st.lo)}
            x2={X(st.lo)}
            y1={RUG_T - 2}
            y2={RUG_T + RUG_H + 2}
            vectorEffect="non-scaling-stroke"
            {...stylex.props(s.moeEdge)}
          />
          {st.top ? null : (
            <line
              x1={X(st.hi)}
              x2={X(st.hi)}
              y1={RUG_T - 2}
              y2={RUG_T + RUG_H + 2}
              vectorEffect="non-scaling-stroke"
              {...stylex.props(s.moeEdge)}
            />
          )}
          <line
            x1={X(typical)}
            x2={X(typical)}
            y1={RAMP_Y - 4}
            y2={RAMP_Y + RAMP_H + 4}
            vectorEffect="non-scaling-stroke"
            {...stylex.props(s.typ)}
          />
          <line
            x1={X(st.value)}
            x2={X(st.value)}
            y1={RUG_T - 6}
            y2={RAMP_Y + RAMP_H + 2}
            vectorEffect="non-scaling-stroke"
            {...stylex.props(s.me, within && s.meWithin)}
          />
        </svg>
        <span
          {...stylex.props(s.meL)}
          style={{
            left: `${pctX}%`,
            transform: `translateX(${pctX > 82 ? "-100%" : pctX < 18 ? "0" : "-50%"})`,
          }}
        >
          {name} <b {...stylex.props(s.meV)}>{ordinal(st.pct)}</b>
        </span>
        {/* An axis end gives way to the typical label when they would touch. */}
        {typX >= 16 ? (
          <span {...stylex.props(s.axL)}>{short(st, d0)}</span>
        ) : null}
        <span
          {...stylex.props(s.typL)}
          style={{
            left: `${typX}%`,
            transform: `translateX(${typX < 8 ? "0" : typX > 92 ? "-100%" : "-50%"})`,
          }}
        >
          typical {short(st, typical)}
        </span>
        {typX <= 84 ? (
          <span {...stylex.props(s.axR)}>{short(st, d1)}</span>
        ) : null}
      </div>
    </div>
  );
}

/** Both rows for a rent series: the latest estimate, then the change since the base period. */
export function Standing({
  stand,
  period,
  of,
  name,
}: {
  stand: NonNullable<RentSeries["stand"]>;
  period: string;
  of: string;
  name: string;
}) {
  return (
    <>
      {stand.amount ? (
        <StandRow
          s={stand.amount}
          title={`Median rent, ${period}`}
          of={of}
          name={name}
        />
      ) : null}
      {stand.change ? (
        <StandRow
          s={stand.change}
          title={`Change since ${stand.basePeriod}, after inflation`}
          of={of}
          name={name}
        />
      ) : null}
    </>
  );
}

const ordinal = (p: number) => `${ord(Math.min(99, Math.max(1, p)))} pct.`;

const s = stylex.create({
  row: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(180px, 220px) minmax(0, 1fr)",
      [media.phone]: "1fr",
    },
    columnGap: "28px",
    rowGap: "8px",
    alignItems: "start",
    paddingBlock: "12px",
    borderTop: `1px solid ${color.rule}`,
  },
  stack: {
    gridTemplateColumns: "minmax(0, 1fr)",
    rowGap: "14px",
    borderTop: "none",
    paddingBlock: 0,
  },
  head: { display: "flex", flexDirection: "column", gap: "2px", minWidth: 0 },
  title: { fontSize: t.sm, color: color.fg3 },
  big: {
    fontSize: t.lg,
    color: color.fg,
    fontWeight: t.w500,
    fontVariantNumeric: "tabular-nums",
  },
  sent: {
    fontSize: t.sm,
    color: color.fg2,
    lineHeight: t.lh,
    marginTop: "4px",
    textWrap: "pretty",
  },
  plot: { position: "relative", height: `${H + 16}px`, minWidth: 0 },
  svg: { display: "block", overflow: "visible" },
  rug: { stroke: color.fg3, strokeWidth: 1, opacity: 0.45 },
  rugDecile: { opacity: 0.8 },
  moe: { fill: color.fg, opacity: 0.14 },
  moeEdge: { stroke: color.fg, strokeWidth: 1 },
  typ: { stroke: color.fg2, strokeWidth: 1 },
  me: { stroke: color.fg, strokeWidth: 2 },
  meWithin: { strokeDasharray: "2 2" },
  meL: {
    position: "absolute",
    top: "-4px",
    fontSize: t.xs,
    color: color.fg2,
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
  },
  meV: { color: color.fg, fontWeight: t.w500 },
  typL: {
    position: "absolute",
    top: `${RAMP_Y + RAMP_H + 6}px`,
    fontSize: t.xs,
    color: color.fg3,
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
  },
  axL: {
    position: "absolute",
    left: 0,
    top: `${RAMP_Y + RAMP_H + 6}px`,
    fontSize: t.xs,
    color: color.fg3,
    fontVariantNumeric: "tabular-nums",
  },
  axR: {
    position: "absolute",
    right: 0,
    top: `${RAMP_Y + RAMP_H + 6}px`,
    fontSize: t.xs,
    color: color.fg3,
    fontVariantNumeric: "tabular-nums",
  },
});
