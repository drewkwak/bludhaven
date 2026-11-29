// A finding's evidence at full width: the place's monthly records as bars, the level its earlier
// share of the city implies as a dashed line, and the chart's three notes written on the chart
// itself (where the claim starts, the usual level, the peak), so the figure reads without a legend.
// Bars rise once on load; reduced motion skips it.
import * as stylex from "@stylexjs/stylex";
import type { Finding } from "@bludhaven/schema";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { shortMonth } from "./words";
import { longMonth, marks } from "./page-words";

const W = 1056,
  H = 320,
  TOP = 48,
  BOTTOM = H - 28;

export function Evidence({
  f,
}: {
  f: Pick<Finding, "months" | "from" | "since" | "kind" | "label" | "place">;
}) {
  const ms = f.months;
  if (ms.length < 2) return null;
  const { at, usual, peak } = marks(f);
  const max = Math.max(1, ...ms.map((m) => Math.max(m[1], m[2]))) * 1.08;
  const bw = W / ms.length,
    gap = Math.min(4, bw * 0.2);
  const Y = (v: number) => BOTTOM - (v / max) * (BOTTOM - TOP);
  const X = (i: number) => i * bw;
  const place = f.kind !== "data_change";
  const line = place
    ? ms
        .map(
          (m, i) =>
            `${i ? "L" : "M"}${(X(i) + bw / 2).toFixed(1)} ${Y(m[2]).toFixed(1)}`,
        )
        .join(" ")
    : "";
  const years = ms
    .map((m, i) => [m[0], i] as const)
    .filter(([ym, i]) => i > 0 && ym.endsWith("-01"));
  const startWords =
    f.kind === "anomaly"
      ? "The unusual months start."
      : f.kind === "data_change"
        ? "The jump."
        : "The shift starts.";
  const peakX = peak ? X(peak.index) + bw / 2 : 0;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      role="img"
      {...stylex.props(s.svg)}
      aria-label={`${f.label} in ${f.place} each month from ${longMonth(ms[0]![0])} to ${longMonth(ms.at(-1)![0])}${at > 0 ? `; the claim starts in ${longMonth(ms[at]![0])}` : ""}${peak ? `, peaking at ${peak.value} in ${longMonth(peak.ym)}` : ""}.`}
    >
      <g {...stylex.props(s.bars)}>
        {ms.map((m, i) => (
          <rect
            key={m[0]}
            x={X(i) + gap / 2}
            y={Y(m[1])}
            width={Math.max(1, bw - gap)}
            height={Math.max(0, BOTTOM - Y(m[1]))}
            fill={at >= 0 && i >= at ? color.fg : color.rule2}
          />
        ))}
      </g>
      {line ? (
        <path
          d={line}
          fill="none"
          stroke={color.fg3}
          strokeWidth={1.25}
          strokeDasharray="3 4"
        />
      ) : null}
      {place && usual > 0 ? (
        <text x={0} y={Y(usual) - 8} {...stylex.props(s.note)} fill={color.fg3}>
          Usual share, about {Math.round(usual)} a month
        </text>
      ) : null}
      {at > 0 ? (
        <g>
          <line
            x1={X(at)}
            x2={X(at)}
            y1={0}
            y2={BOTTOM}
            stroke={color.ice}
            strokeWidth={1}
          />
          <text
            x={X(at) + 10}
            y={14}
            {...stylex.props(s.note, s.strong)}
            fill={color.ice}
          >
            {longMonth(ms[at]![0])}
          </text>
          <text
            x={X(at) + 10}
            y={32}
            {...stylex.props(s.note)}
            fill={color.fg2}
          >
            {startWords}
          </text>
        </g>
      ) : null}
      {peak && peak.index > at + 1 ? (
        <text
          x={Math.min(W - 4, peakX)}
          y={Y(peak.value) - 8}
          textAnchor={peakX > W - 120 ? "end" : "middle"}
          {...stylex.props(s.note)}
          fill={color.fg2}
        >
          {peak.value.toLocaleString("en-US")} in{" "}
          {shortMonth(peak.ym).slice(0, 3)}
        </text>
      ) : null}
      <line
        x1={0}
        x2={W}
        y1={BOTTOM + 0.5}
        y2={BOTTOM + 0.5}
        stroke={color.rule2}
      />
      <text x={0} y={H - 6} {...stylex.props(s.tick)} fill={color.fg3}>
        {shortMonth(ms[0]![0])}
      </text>
      {years.map(([ym, i]) => (
        <text
          key={ym}
          x={X(i)}
          y={H - 6}
          {...stylex.props(s.tick)}
          fill={color.fg3}
        >
          {ym.slice(0, 4)}
        </text>
      ))}
      <text
        x={W}
        y={H - 6}
        textAnchor="end"
        {...stylex.props(s.tick)}
        fill={color.fg3}
      >
        {shortMonth(ms.at(-1)![0])}
      </text>
    </svg>
  );
}

const rise = stylex.keyframes({
  from: { transform: "scaleY(0)" },
  to: { transform: "scaleY(1)" },
});
const s = stylex.create({
  svg: { display: "block", overflow: "visible" },
  bars: {
    transformOrigin: `0 ${BOTTOM}px`,
    animationName: rise,
    animationDuration: motion.sheet,
    animationTimingFunction: motion.easeOut,
    animationFillMode: "both",
  },
  // A halo in the page colour keeps notes readable where they cross bars.
  note: {
    fontSize: "12px",
    paintOrder: "stroke",
    stroke: color.void,
    strokeWidth: 4,
    strokeLinejoin: "round",
  },
  strong: { fontWeight: 500 },
  tick: { fontSize: "11px" },
});

/** The same evidence at list size: bars only, the claim's months bright. Decorative; the row says it in words. */
export function Mini({
  f,
  w = 120,
  h = 32,
}: {
  f: Pick<Finding, "months" | "from" | "since">;
  w?: number;
  h?: number;
}) {
  const ms = f.months.slice(-24);
  if (ms.length < 2) return null;
  const start = f.since ?? f.from;
  const max = Math.max(1, ...ms.map((m) => m[1]));
  const bw = w / ms.length;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width={w}
      height={h}
      aria-hidden="true"
      {...stylex.props(s.svg)}
    >
      {ms.map((m, i) => (
        <rect
          key={m[0]}
          x={i * bw + 0.5}
          y={h - (m[1] / max) * h}
          width={Math.max(1, bw - 1)}
          height={(m[1] / max) * h}
          fill={m[0] >= start ? color.fg2 : color.rule2}
        />
      ))}
    </svg>
  );
}
