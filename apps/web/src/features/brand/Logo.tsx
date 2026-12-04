// The Pier logo for headers: mark and wordmark from the shared geometry (packages/ui brand), inked
// with the theme's tokens. It reads as "Pier" to screen readers; the visible capitals are drawn.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { BRAND_NAME, LOCKUP, MARK } from "@bludhaven/ui/brand";

export function Logo({ markOnly = false, style }: { markOnly?: boolean; style?: stylex.StyleXStyles }) {
  const g = markOnly ? MARK : LOCKUP;
  return (
    <svg viewBox={g.viewBox} role="img" aria-label={BRAND_NAME} {...stylex.props(s.svg, style)}>
      <path d={g.paths.fg} {...stylex.props(s.fg)} />
      <path d={g.paths.deep} {...stylex.props(s.deep)} />
      <path d={g.paths.ice} {...stylex.props(s.ice)} />
    </svg>
  );
}

const s = stylex.create({
  svg: { display: "block", height: "20px", width: "auto", flexShrink: 0 },
  fg: { fill: color.fg },
  ice: { fill: color.ice },
  deep: { fill: color.fg3, fillOpacity: 0.45 },
});
