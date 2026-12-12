// Subway route bullet SVG (circle or express diamond) and shared NY arrival clock.
import * as stylex from "@stylexjs/stylex";
import { lines } from "@bludhaven/ui/tokens/lines.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { bulletOf, distinctLines } from "../../lib/subway";
import { intlLocale } from "../../lib/i18n";

const [BOX, FONT, CAP] = [20, 12, 0.697];
const LIGHT = new Set(["l", "nqrw"]);

export const nyClock = (sec: number) =>
  new Date(sec * 1000)
    .toLocaleTimeString(intlLocale(), { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })
    .replace(" AM", " am")
    .replace(" PM", " pm");

export function RouteBullet({ route, big = false }: { route: string; big?: boolean }) {
  const b = bulletOf(route);
  const wide = b.text.length > 1;
  const w = wide ? BOX * 1.9 : BOX;
  const size = wide ? FONT * 0.8 : b.express ? FONT * 0.85 : FONT;
  return (
    <svg role="img" aria-label={b.name} viewBox={`0 0 ${w} ${BOX}`} {...stylex.props(s.base, big && s.big, wide && s.wide, big && wide && s.bigWide)}>
      <title>{b.name}</title>
      {b.express
        ? <polygon points={`${BOX / 2},0 ${BOX},${BOX / 2} ${BOX / 2},${BOX} 0,${BOX / 2}`} {...stylex.props(FILL[b.group])} />
        : <rect width={w} height={BOX} rx={BOX / 2} {...stylex.props(FILL[b.group])} />}
      <text x={w / 2} y={BOX / 2 + (CAP * size) / 2} textAnchor="middle" fontSize={size} {...stylex.props(s.glyph, LIGHT.has(b.group) ? s.onLight : s.onFill)}>
        {b.text}
      </text>
    </svg>
  );
}

export function RouteBullets({ routes, big = false }: { routes: string[]; big?: boolean }) {
  const u = distinctLines(routes);
  if (!u.length) return null;
  return <span {...stylex.props(s.row)}>{u.map((r) => <RouteBullet key={r} route={r} big={big} />)}</span>;
}

const s = stylex.create({
  base: { display: "inline-block", flexShrink: 0, width: lines.size, height: lines.size, verticalAlign: "middle" },
  big: { width: lines.sizeLg, height: lines.sizeLg },
  wide: { width: `calc(${lines.size} * 1.9)` },
  bigWide: { width: `calc(${lines.sizeLg} * 1.9)` },
  glyph: { fontFamily: t.family, fontWeight: t.w600, fontVariantNumeric: "tabular-nums" },
  onFill: { fill: lines.onFill },
  onLight: { fill: lines.onLight },
  row: { display: "inline-flex", gap: space.s0, verticalAlign: "middle", flexWrap: "wrap" },
});

const FILL = stylex.create({
  ace: { fill: lines.ace }, bdfm: { fill: lines.bdfm }, g: { fill: lines.g }, jz: { fill: lines.jz },
  l: { fill: lines.l }, nqrw: { fill: lines.nqrw }, one: { fill: lines.one }, four: { fill: lines.four },
  seven: { fill: lines.seven }, s: { fill: lines.s }, sir: { fill: lines.sir },
});
