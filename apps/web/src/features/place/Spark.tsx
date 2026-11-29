// A 60 × 16 neutral sparkline. Gaps break the line; the last point gets a dot. An optional
// reference series (the typical place) shares the y scale as a faint dotted line, so the gap
// between them reads as the ratio over time. `at` marks the map's year with a short tick.
import palettes from "@bludhaven/ui/palettes.json";

type Vals = readonly (number | null | undefined)[];

export function Spark({
  values,
  typical,
  at,
  w = 60,
  h = 16,
  stroke = palettes.dark.lane,
}: {
  values: Vals;
  typical?: Vals;
  at?: number;
  w?: number;
  h?: number;
  stroke?: string;
}) {
  const pts = points(values);
  if (pts.length < 2) return null;
  const rp = typical ? points(typical) : [];
  const vs = [...pts, ...rp].map((p) => p[1]);
  const mx = Math.max(...vs),
    mn = Math.min(...vs);
  const n = values.length - 1 || 1;
  const X = (i: number) => (i / n) * (w - 4) + 1;
  const Y = (v: number) => h - 2 - ((v - mn) / (mx - mn || 1)) * (h - 4);
  const path = (ps: (readonly [number, number])[]) => {
    let d = "";
    let prev = -2;
    for (const [i, v] of ps) {
      d += `${i - prev > 1 ? "M" : "L"}${X(i).toFixed(1)} ${Y(v).toFixed(1)} `;
      prev = i;
    }
    return d;
  };
  const [li, lv] = pts[pts.length - 1]!;
  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      aria-hidden="true"
      style={{ display: "block", overflow: "visible" }}
    >
      {at != null && at >= 0 && at <= n ? (
        <line
          x1={X(at)}
          x2={X(at)}
          y1={0}
          y2={h}
          stroke={stroke}
          strokeOpacity="0.35"
          strokeWidth="1"
        />
      ) : null}
      {rp.length > 1 ? (
        <path
          d={path(rp)}
          fill="none"
          stroke={stroke}
          strokeOpacity="0.55"
          strokeWidth="1"
          strokeDasharray="1.5 2"
        />
      ) : null}
      <path
        d={path(pts)}
        fill="none"
        stroke={stroke}
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      <circle cx={X(li)} cy={Y(lv)} r="1.8" fill={stroke} />
    </svg>
  );
}

function points(values: Vals) {
  return values
    .map((v, i) => [i, v] as const)
    .filter((p): p is readonly [number, number] => p[1] != null);
}
