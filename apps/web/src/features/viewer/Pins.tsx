// Places an answer is about, as dots (ADR 0030): the key that says what the dots are and what they
// miss, with the area shading as an option, and the card a clicked dot opens. Loaded only with
// such an answer, so none of it is in the map's first view.
import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { PinView } from "../../lib/kinds";

const n = (x: number) => x.toLocaleString("en-US");

export function Pins({
  v,
  pin,
  under,
  shade,
  onShade,
  onClose,
}: {
  v: PinView;
  pin: { i: number; x: number; y: number } | null;
  under: boolean;
  /** The areas shaded by count under the dots. */
  shade: boolean;
  onShade?: (on: boolean) => void;
  onClose: () => void;
}) {
  const row = pin ? v.rows[pin.i] : undefined;
  // Folded at first on a phone: open, the key covered most of the short map (QA-214). One press opens it.
  const [open, setOpen] = useState(() => typeof matchMedia !== "function" || !matchMedia("(max-width: 899.98px)").matches);
  return (
    <>
      <aside aria-label={v.label} {...stylex.props(c.key)}>
        <div {...stylex.props(c.headRow)}>
          <span {...stylex.props(c.head)}>{v.label}</span>
          {/* The dots cover the city, so the count says so (QA-195), whatever place the map frames. */}
          <span {...stylex.props(c.n)}>{n(v.rows.length)} citywide</span>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} {...stylex.props(c.btn, c.fold)}>
            {open ? "Hide" : "Show"}
          </button>
        </div>
        {open ? (
          <>
            <p {...stylex.props(c.line)}>
              <i aria-hidden="true" {...stylex.props(c.dot, c.on)} /> License active{" "}
              <span {...stylex.props(c.n)}>{n(v.active)}</span>
            </p>
            <p {...stylex.props(c.line)}>
              <i aria-hidden="true" {...stylex.props(c.dot, c.off)} /> License lapsed{" "}
              <span {...stylex.props(c.n)}>{n(v.rows.length - v.active)}</span>
            </p>
            {v.gap ? <p {...stylex.props(c.note)}>{v.gap}</p> : null}
            {onShade ? (
              <label {...stylex.props(c.line, c.toggle)}>
                <input type="checkbox" checked={shade} onChange={(e) => onShade(e.target.checked)} /> Shade areas by
                count
              </label>
            ) : null}
            <p {...stylex.props(c.note)}>
              Every business DCWP has licensed in this category, from the city's license records. Click a dot for its
              card.
            </p>
          </>
        ) : null}
      </aside>
      {pin && row ? (
        <div
          role="dialog"
          aria-label={row[1]}
          {...stylex.props(c.card)}
          style={{ left: pin.x, top: under ? pin.y + 30 : pin.y }}
        >
          <div {...stylex.props(c.cardHead)}>
            <span {...stylex.props(c.head)}>{row[1]}</span>
            <button type="button" aria-label="Close" onClick={onClose} {...stylex.props(c.btn)}>
              Close
            </button>
          </div>
          {row[2] ? <div {...stylex.props(c.line)}>{row[2]}</div> : null}
          <div {...stylex.props(c.line)}>
            <i aria-hidden="true" {...stylex.props(c.dot, row[5] ? c.on : c.off)} />
            {v.label} license {row[5] ? "active" : "lapsed"}
          </div>
          <a href={`/biz/${encodeURIComponent(row[0])}`} {...stylex.props(c.line, c.a)}>
            Licenses, inspections and complaints
          </a>
        </div>
      ) : null}
    </>
  );
}

const c = stylex.create({
  head: { fontWeight: t.w500, color: color.fg },
  headRow: { display: "flex", alignItems: "baseline" },
  fold: { marginInlineStart: "10px" },
  btn: {
    backgroundColor: "transparent",
    borderWidth: 0,
    borderStyle: "none",
    padding: 0,
    color: color.fg3,
    fontSize: t.sm,
    cursor: "pointer",
    textDecoration: { default: "none", ":hover": "underline" },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  line: {
    fontSize: t.sm,
    color: color.fg2,
    margin: "2px 0 0",
    display: "flex",
    alignItems: "center",
    fontVariantNumeric: "tabular-nums",
  },
  toggle: { marginTop: "6px", gap: "6px", cursor: "pointer" },
  a: {
    color: color.ice,
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    marginTop: "6px",
  },
  n: { marginInlineStart: "auto", paddingInlineStart: "8px", color: color.fg3, fontVariantNumeric: "tabular-nums" },
  note: { margin: "6px 0 0", fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  dot: {
    display: "inline-block",
    width: "8px",
    height: "8px",
    borderRadius: "50%",
    flexShrink: 0,
    marginInlineEnd: "6px",
  },
  on: { backgroundColor: color.ice },
  off: { backgroundColor: color.fg3 },
  key: {
    position: "absolute",
    zIndex: 4,
    left: "12px",
    bottom: { default: `calc(${layout.strip} + 12px)`, [media.phone]: `calc(${layout.stripTouch} + 12px)` },
    maxWidth: "290px",
    backgroundColor: color.panel,
    border: `1px solid ${color.rule2}`,
    paddingBlock: "8px",
    paddingInline: "10px",
    fontSize: t.sm,
  },
  card: {
    position: "absolute",
    zIndex: 6,
    backgroundColor: color.panel,
    border: `1px solid ${color.rule2}`,
    paddingBlock: "8px",
    paddingInline: "10px",
    minWidth: "220px",
    maxWidth: "300px",
    transform: "translate(12px,-50%)",
    fontSize: t.sm,
  },
  cardHead: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "12px" },
});
