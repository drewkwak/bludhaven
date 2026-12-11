// The shared frame for every answer Ask gives on its own (design canvas B, "Instrument"): a kicker
// naming the operation, the answer as one sentence, how it was worked out, the rows, what the data
// does not show, and the next questions. Rows draw each value on a Rail against every place in the
// city, so "first" never hides whether first is close to the rest or far out on its own.
import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { railAt, type RailScale } from "../../lib/rail";
import { mark311 } from "../../lib/pill311";
import { intlLocale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

export interface Next { label: string; go: () => void }

export function Answer({ label, kick, headline, lede, note, next, children }: { label: string; kick: string; headline?: ReactNode; lede?: ReactNode; note?: ReactNode; next?: Next[]; children?: ReactNode }) {
  return (
    <section aria-label={label} {...stylex.props(s.panel)}>
      <p {...stylex.props(s.kick)}>{mark311(kick)}</p>
      {headline ? <h2 {...stylex.props(s.headline)}>{mark311(headline)}</h2> : null}
      {lede ? <p {...stylex.props(s.lede)}>{mark311(lede)}</p> : null}
      {mark311(children)}
      {note ? <p {...stylex.props(s.note)}>{mark311(note)}</p> : null}
      {next?.length ? (
        <div role="group" aria-label={m.pl_next_questions()} {...stylex.props(s.next)}>
          {next.map((n) => <button key={n.label} type="button" onClick={n.go} {...stylex.props(s.chip)}>{n.label}</button>)}
        </div>
      ) : null}
    </section>
  );
}

/** One value against every place: faint ticks at even quantiles, the median's notch, this place's mark. */
export function Rail({ scale, value, strong, title }: { scale: RailScale; value: number; strong?: boolean; title: string }) {
  const at = railAt(scale.max, value);
  return (
    <svg viewBox="0 0 100 16" preserveAspectRatio="none" role="img" aria-label={title} {...stylex.props(s.rail)}>
      <title>{title}</title>
      <path d="M0 8H100" {...stylex.props(s.axis)} />
      <path d={scale.path} {...stylex.props(s.tick)} />
      <path d={`M${scale.median} 3V13`} {...stylex.props(s.median)} />
      <path d={`M${at} 2V14`} {...stylex.props(s.mark, strong && s.markStrong)} />
    </svg>
  );
}

/** Numbers in rows: one decimal under 10, whole and grouped above. */
export const num = (v: number) => (v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString(intlLocale()));

const fadeIn = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

export const s = stylex.create({
  panel: { paddingTop: "14px", paddingInline: "20px", paddingBottom: "12px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, animationName: fadeIn, animationDuration: motion.fade, animationTimingFunction: motion.easeOut },
  kick: { margin: 0, fontSize: t.sm, color: color.fg3, "::first-letter": { textTransform: "uppercase" } },
  headline: { margin: "4px 0 6px", fontSize: t.lg, fontWeight: t.w500, lineHeight: t.lhTight, letterSpacing: t.trackTitle, color: color.fg, textWrap: "balance" },
  lede: { margin: "0 0 10px", fontSize: t.sm, lineHeight: t.lh, color: color.fg2, textWrap: "pretty" },
  note: { margin: "10px 0 0", fontSize: t.sm, color: color.fg3, lineHeight: t.lh, textWrap: "pretty" },
  next: { display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "12px" },
  chip: {
    font: "inherit", fontSize: t.sm, color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, cursor: "pointer", backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, borderRadius: shape.round, cornerShape: "round", paddingBlock: "5px", paddingInline: "10px", minHeight: layout.hit,
    transitionProperty: "background-color, color, scale", transitionDuration: motion.press, transitionTimingFunction: motion.easeOut,
    scale: { default: null, ":active": motion.pressScale }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  head: { display: "grid", columnGap: "10px", paddingInline: "2px", marginBottom: "2px" },
  hcol: { fontSize: t.sm, color: color.fg3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  // One column no wider than the panel: a long line inside a row wraps or ends in "…" (QA-191).
  rows: { listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)" },
  row: {
    display: "grid", columnGap: "10px", alignItems: "center", inlineSize: "100%", textAlign: "start", font: "inherit", color: color.fg2,
    borderWidth: 0, borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    paddingBlock: "7px", paddingInline: "2px", minHeight: layout.hit, transitionProperty: "background-color, scale", transitionDuration: motion.press,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  button: { cursor: "pointer" },
  /** A row whose mark is lit on the map (useMarkRow), or that was pointed at. */
  lit: { backgroundColor: color.raise },
  nLit: { color: color.ice, fontWeight: t.w500 },
  /** A listed record opened under its row. */
  record: { paddingLeft: "30px", paddingTop: "2px", paddingBottom: "10px" },
  recordLine: { margin: "0 0 4px", fontSize: t.sm, lineHeight: t.lh, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  more: { marginTop: "6px", padding: 0, borderWidth: 0, backgroundColor: "transparent", fontFamily: "inherit", fontSize: t.sm, color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.ice } }, cursor: "pointer", minHeight: layout.hit },
  anchor: { textDecoration: "none" },
  link: { color: "inherit", textDecorationColor: color.rule2, textUnderlineOffset: "3px", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  big: { margin: "0 0 8px", fontSize: t.md, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  bigV: { fontSize: t.xl, fontWeight: t.w500, color: color.fg },
  railWide: { display: "block", marginBlock: "4px 8px" },
  n: { fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  who: { display: "grid", rowGap: "1px", minWidth: 0 },
  name: { fontSize: t.md, color: color.fg2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  strong: { color: color.fg, fontWeight: t.w500 },
  // A row's second line carries the comparison ("about 1.4 times the typical neighborhood"): on a
  // phone it wraps rather than being cut at the word that says how it compares.
  sub: { fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: { default: "nowrap", [media.phone]: "normal" } },
  cell: { display: "grid", rowGap: "1px", minWidth: 0 },
  val: { fontSize: t.sm, color: color.fg2, fontVariantNumeric: "tabular-nums", textAlign: "end" },
  rail: { display: "block", inlineSize: "100%", blockSize: "16px", overflow: "visible" },
  axis: { stroke: color.rule, strokeWidth: 1, vectorEffect: "non-scaling-stroke", fill: "none" },
  tick: { stroke: color.rule2, strokeWidth: 1, vectorEffect: "non-scaling-stroke", fill: "none" },
  median: { stroke: color.fg3, strokeWidth: 1, vectorEffect: "non-scaling-stroke", fill: "none" },
  mark: { stroke: color.fg3, strokeWidth: 3, vectorEffect: "non-scaling-stroke", fill: "none" },
  markStrong: { stroke: color.fg },
});
