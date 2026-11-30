// A subway line as people know it from the station signs: a colored circle with the letter or number
// inside, a diamond for an express run (ADR 0033). Drawn as a small SVG from the line tokens, so the
// glyph is centered on its cap height (Inter's 0.727 em) rather than on the font's line box, which
// sat it low and to one side in CSS (Andrew, Nov 30).
import * as stylex from "@stylexjs/stylex";
import { lines } from "@bludhaven/ui/tokens/lines.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { bulletOf, distinctLines } from "../../lib/subway";

/** The drawing's units: a 20-unit box, the glyph 12 units tall. */
const BOX = 20;
const FONT = 12;
const CAP = 0.727;
/** Baseline that puts the middle of a capital or digit of this size on the box's middle. */
const baseline = (size: number) => BOX / 2 + (CAP * size) / 2;

export function RouteBullet({ route, big = false }: { route: string; big?: boolean }) {
  const b = bulletOf(route);
  const wide = b.text.length > 1;
  const w = wide ? BOX * 1.9 : BOX;
  const size = wide ? FONT * 0.8 : b.express ? FONT * 0.85 : FONT;
  return (
    <svg
      role="img"
      aria-label={b.name}
      viewBox={`0 0 ${w} ${BOX}`}
      {...stylex.props(s.base, big && s.big, wide && s.wide, big && wide && s.bigWide)}
    >
      <title>{b.name}</title>
      {b.express ? (
        <polygon points={`${BOX / 2},0 ${BOX},${BOX / 2} ${BOX / 2},${BOX} 0,${BOX / 2}`} {...stylex.props(FILL[b.group])} />
      ) : (
        <rect width={w} height={BOX} rx={BOX / 2} {...stylex.props(FILL[b.group])} />
      )}
      <text
        x={w / 2}
        y={baseline(size)}
        textAnchor="middle"
        fontSize={size}
        {...stylex.props(s.glyph, INK[b.group])}
      >
        {b.text}
      </text>
    </svg>
  );
}

/** The bullets for a set of lines, side by side. */
export function RouteBullets({ routes, big = false }: { routes: string[]; big?: boolean }) {
  const u = distinctLines(routes);
  if (!u.length) return null;
  return (
    <span {...stylex.props(s.row)}>
      {u.map((r) => (
        <RouteBullet key={r} route={r} big={big} />
      ))}
    </span>
  );
}

const s = stylex.create({
  base: { display: "inline-block", flexShrink: 0, width: lines.size, height: lines.size, verticalAlign: "middle" },
  big: { width: lines.sizeLg, height: lines.sizeLg },
  wide: { width: `calc(${lines.size} * 1.9)` },
  bigWide: { width: `calc(${lines.sizeLg} * 1.9)` },
  glyph: { fontFamily: t.family, fontWeight: t.w600, fontVariantNumeric: "tabular-nums" },
  row: { display: "inline-flex", gap: space.s0, verticalAlign: "middle", flexWrap: "wrap" },
});

const FILL = stylex.create({
  ace: { fill: lines.ace },
  bdfm: { fill: lines.bdfm },
  g: { fill: lines.g },
  jz: { fill: lines.jz },
  l: { fill: lines.l },
  nqrw: { fill: lines.nqrw },
  one: { fill: lines.one },
  four: { fill: lines.four },
  seven: { fill: lines.seven },
  s: { fill: lines.s },
  sir: { fill: lines.sir },
});
const INK = stylex.create({
  ace: { fill: lines.onFill },
  bdfm: { fill: lines.onFill },
  g: { fill: lines.onFill },
  jz: { fill: lines.onFill },
  l: { fill: lines.onLight },
  nqrw: { fill: lines.onLight },
  one: { fill: lines.onFill },
  four: { fill: lines.onFill },
  seven: { fill: lines.onFill },
  s: { fill: lines.onFill },
  sir: { fill: lines.onFill },
});
