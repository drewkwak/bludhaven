// A 60 × 16 neutral sparkline. Gaps break the line; the last point gets a dot.
import palettes from "@bludhaven/ui/palettes.json";

export function Spark({ values, w = 60, h = 16, stroke = palettes.dark.lane }: { values: (number | null | undefined)[]; w?: number; h?: number; stroke?: string }) {
  const pts = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] != null);
  if (pts.length < 2) return null;
  const vs = pts.map((p) => p[1]);
  const mx = Math.max(...vs), mn = Math.min(...vs);
  const n = values.length - 1 || 1;
  const X = (i: number) => (i / n) * (w - 4) + 1;
  const Y = (v: number) => h - 2 - ((v - mn) / (mx - mn || 1)) * (h - 4);
  let d = "";
  let prev = -2;
  for (const [i, v] of pts) {
    d += `${i - prev > 1 ? "M" : "L"}${X(i).toFixed(1)} ${Y(v).toFixed(1)} `;
    prev = i;
  }
  const [li, lv] = pts[pts.length - 1]!;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" style={{ display: "block" }}>
      <path d={d} fill="none" stroke={stroke} strokeWidth="1.25" strokeLinejoin="round" />
      <circle cx={X(li)} cy={Y(lv)} r="1.8" fill={stroke} />
    </svg>
  );
}
