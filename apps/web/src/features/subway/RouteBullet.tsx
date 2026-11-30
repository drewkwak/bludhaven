// A subway line as people know it from the station signs: a colored circle with the letter or number
// inside, a diamond for an express run (ADR 0033). Drawn in CSS from the line tokens.
import * as stylex from "@stylexjs/stylex";
import { lines } from "@bludhaven/ui/tokens/lines.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { bulletOf, distinctLines } from "../../lib/subway";

export function RouteBullet({ route, big = false }: { route: string; big?: boolean }) {
  const b = bulletOf(route);
  return (
    <span
      role="img"
      aria-label={b.name}
      title={b.name}
      {...stylex.props(
        s.base,
        big && s.big,
        b.express ? s.diamond : s.circle,
        FILL[b.group],
        b.text.length > 1 && s.long,
      )}
    >
      <span aria-hidden="true" {...stylex.props(b.express && s.upright)}>
        {b.text}
      </span>
    </span>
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
  base: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    width: lines.size,
    height: lines.size,
    fontFamily: t.family,
    fontWeight: t.w600,
    fontSize: "0.82em",
    lineHeight: 1,
    verticalAlign: "middle",
    fontVariantNumeric: "tabular-nums",
  },
  big: { width: lines.sizeLg, height: lines.sizeLg },
  circle: { borderRadius: "50%" },
  // A rotated square: a little smaller, so its corners don't outgrow a circle beside it.
  diamond: { transform: "rotate(45deg) scale(0.8)" },
  upright: { transform: "rotate(-45deg) scale(1.25)" },
  long: { fontSize: "0.62em", borderRadius: "999em", width: "auto", paddingInline: "0.5em" },
  row: { display: "inline-flex", gap: space.s0, verticalAlign: "middle", flexWrap: "wrap" },
});

const FILL = stylex.create({
  ace: { backgroundColor: lines.ace, color: lines.onFill },
  bdfm: { backgroundColor: lines.bdfm, color: lines.onFill },
  g: { backgroundColor: lines.g, color: lines.onFill },
  jz: { backgroundColor: lines.jz, color: lines.onFill },
  l: { backgroundColor: lines.l, color: lines.onLight },
  nqrw: { backgroundColor: lines.nqrw, color: lines.onLight },
  one: { backgroundColor: lines.one, color: lines.onFill },
  four: { backgroundColor: lines.four, color: lines.onFill },
  seven: { backgroundColor: lines.seven, color: lines.onFill },
  s: { backgroundColor: lines.s, color: lines.onFill },
  sir: { backgroundColor: lines.sir, color: lines.onFill },
});
