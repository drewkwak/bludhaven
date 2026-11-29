// The evidence for a finding, in its plainest form: the place's monthly records as bars, and the
// level its earlier share of the city implies as a dotted line. The months the claim covers are
// drawn at full contrast; the rest stay quiet. No axis numbers: the ratio is stated beside it.
import type { Finding } from "@bludhaven/schema";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shortMonth } from "./words";

export function Figure({ f, w = 640, h = 132 }: { f: Pick<Finding, "months" | "from" | "since" | "kind">; w?: number; h?: number }) {
  const ms = f.months;
  if (ms.length < 2) return null;
  const top = 16, bottom = h - 18;
  const max = Math.max(1, ...ms.map((m) => Math.max(m[1], m[2])));
  const bw = w / ms.length;
  const Y = (v: number) => bottom - (v / max) * (bottom - top);
  const start = f.since ?? f.from;
  const at = ms.findIndex((m) => m[0] >= start);
  const line = f.kind === "data_change" ? "" : ms.map((m, i) => `${i ? "L" : "M"}${(i * bw + bw / 2).toFixed(1)} ${Y(m[2]).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label={`Monthly records from ${shortMonth(ms[0]![0])} to ${shortMonth(ms.at(-1)![0])}`} style={{ display: "block" }}>
      {ms.map((m, i) => (
        <rect key={m[0]} x={i * bw + 1} y={Y(m[1])} width={Math.max(1, bw - 2)} height={Math.max(0, bottom - Y(m[1]))}
          fill={i >= at && at >= 0 ? color.fg2 : color.rule2} />
      ))}
      {line ? <path d={line} fill="none" stroke={color.fg3} strokeWidth={1.25} strokeDasharray="2 3" /> : null}
      {at > 0 ? <line x1={at * bw} x2={at * bw} y1={top - 8} y2={bottom} stroke={color.fg3} strokeWidth={1} /> : null}
      {at > 0 ? <text x={at * bw + 4} y={top - 1} fontSize={12} fill={color.fg3}>{shortMonth(ms[at]![0])}</text> : null}
      <text x={0} y={h - 3} fontSize={12} fill={color.fg3}>{shortMonth(ms[0]![0])}</text>
      <text x={w} y={h - 3} fontSize={12} fill={color.fg3} textAnchor="end">{shortMonth(ms.at(-1)![0])}</text>
    </svg>
  );
}
