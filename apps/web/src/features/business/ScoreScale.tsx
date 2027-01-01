// The inspection score scale: A 0–13, B 14–27, C 28 and up, drawn as one bar with the bands to scale
// up to 42 points, and a mark at a restaurant's latest score when there is one. Fewer points is better.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { BAND_A, BAND_B, bandOf } from "../../lib/foodRules";
import { m } from "../../paraglide/messages.js";

/** The bar's right end, in points: the C band gets as much room as B. */
const END = 42;
const pct = (pts: number) => (Math.min(pts, END) / END) * 100;
const at = (pts: number) => `${pct(pts)}%`;
/** The label sits centered on the mark, kept inside the bar at either end. */
const labelAt = (pts: number) => `${Math.min(Math.max(pct(pts), 8), 92)}%`;

export function ScoreScale({ score }: { score?: number | null }) {
  const has = score != null;
  const band = has ? bandOf(score) : null;
  return (
    <div {...stylex.props(s.wrap)}>
      <div {...stylex.props(s.bar)} role="img" aria-label="A 0–13 · B 14–27 · C 28+">
        <span {...stylex.props(s.band, s.a, band && band !== "A" && s.dim)} style={{ width: at(BAND_A + 1) }}>
          A <span {...stylex.props(s.range)}>0–13</span>
        </span>
        <span {...stylex.props(s.band, s.b, band && band !== "B" && s.dim)} style={{ width: at(BAND_B - BAND_A) }}>
          B <span {...stylex.props(s.range)}>14–27</span>
        </span>
        <span {...stylex.props(s.band, s.c, band && band !== "C" && s.dim)} style={{ flex: 1 }}>
          C <span {...stylex.props(s.range)}>28+</span>
        </span>
        {has ? <span {...stylex.props(s.mark)} style={{ left: at(score + 0.5) }} aria-hidden="true" /> : null}
      </div>
      {has ? (
        <div {...stylex.props(s.markRow)}>
          <span {...stylex.props(s.markLabel, band === "C" && s.bad)} style={{ left: labelAt(score + 0.5) }}>
            {m.biz_scale_latest({ score: String(score) })}
          </span>
        </div>
      ) : null}
    </div>
  );
}

const s = stylex.create({
  wrap: { position: "relative", minWidth: 0 },
  bar: {
    position: "relative",
    display: "flex",
    height: space.s6,
    borderRadius: shape.radius, borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule,
    fontSize: t.sm,
    fontWeight: t.w600,
  },
  band: {
    display: "flex",
    alignItems: "center",
    gap: space.s1,
    paddingInline: space.s2,
    whiteSpace: "nowrap",
    overflow: "hidden",
    minWidth: 0,
  },
  a: { backgroundColor: color.betterTint, color: color.better },
  b: { backgroundColor: color.typicalTint, color: color.typical },
  c: { backgroundColor: color.worseTint, color: color.worse },
  // The other bands lose their tint, not their text: faded text fell under 3:1 (WCAG 1.4.3).
  dim: { backgroundColor: "transparent" },
  range: { fontWeight: t.w400, fontVariantNumeric: "tabular-nums" },
  mark: {
    position: "absolute",
    top: `calc(-1 * ${space.s1})`,
    bottom: `calc(-1 * ${space.s1})`,
    width: space.s0,
    marginLeft: `calc(-1 * ${space.s0} / 2)`,
    backgroundColor: color.fg,
  },
  markRow: { position: "relative", height: space.s5 },
  markLabel: {
    position: "absolute",
    top: space.s1,
    transform: "translateX(-50%)",
    fontSize: t.sm,
    color: color.fg,
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
  },
  bad: { color: color.danger },
});
