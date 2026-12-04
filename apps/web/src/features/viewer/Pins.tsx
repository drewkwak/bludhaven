// Places an answer is about, as dots (ADR 0030): licensed businesses of a kind, or where murders
// happened. The key says what the dots are and what they miss, with the area shading as an option,
// and a clicked dot opens its card. Loaded only with such an answer, so none of it is in the map's
// first view.
import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { PinView } from "../../lib/kinds";
import { MapCard } from "../shell/MapCard";
import { intlLocale, localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

const n = (x: number) => x.toLocaleString(intlLocale());

export function Pins({
  v,
  pin,
  shade,
  onShade,
  onClose,
}: {
  v: PinView;
  pin: { i: number; x: number; y: number } | null;
  /** The areas shaded by count under the dots. */
  shade: boolean;
  onShade?: (on: boolean) => void;
  onClose: () => void;
}) {
  const card = pin ? v.card(pin.i) : undefined;
  // Folded at first on a phone: open, the key covered most of the short map (QA-214). One press opens it.
  const [open, setOpen] = useState(() => typeof matchMedia !== "function" || !matchMedia("(max-width: 899.98px)").matches);
  return (
    <>
      <aside aria-label={v.label} {...stylex.props(c.key)}>
        <div {...stylex.props(c.headRow)}>
          <span {...stylex.props(c.head)}>{v.label}</span>
          {/* The dots cover the city, so the count says so (QA-195), whatever place the map frames. */}
          <span {...stylex.props(c.n)}>
            {n(v.n)} {v.where}
          </span>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} {...stylex.props(c.btn, c.fold)}>
            {open ? m.app_hide() : m.app_show()}
          </button>
        </div>
        {open ? (
          <>
            {v.legend.map((l) => (
              <p key={l.label} {...stylex.props(c.line)}>
                <i aria-hidden="true" {...stylex.props(c.dot, l.on ? c.on : c.off)} /> {l.label}{" "}
                <span {...stylex.props(c.n)}>{n(l.n)}</span>
              </p>
            ))}
            {v.gap ? <p {...stylex.props(c.note)}>{v.gap}</p> : null}
            {onShade ? (
              <label {...stylex.props(c.line, c.toggle)}>
                <input type="checkbox" checked={shade} onChange={(e) => onShade(e.target.checked)} /> {m.app_pins_shade()}
              </label>
            ) : null}
            <p {...stylex.props(c.note)}>{v.note}</p>
          </>
        ) : null}
      </aside>
      {pin && card ? (
        <MapCard label={card.title} onClose={onClose} head={<span {...stylex.props(c.head)}>{card.title}</span>}>
          {card.lines.map((l) => (
            <div key={l} {...stylex.props(c.line)}>
              {l}
            </div>
          ))}
          {card.dot ? (
            <div {...stylex.props(c.line)}>
              <i aria-hidden="true" {...stylex.props(c.dot, card.dot.on ? c.on : c.off)} />
              {card.dot.label}
            </div>
          ) : null}
          {card.link ? (
            <a href={localHref(card.link.href)} {...stylex.props(c.line, c.a)}>
              {card.link.label}
            </a>
          ) : null}
        </MapCard>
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
    borderRadius: "50%", cornerShape: "round",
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
    borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2,
    paddingBlock: "8px",
    paddingInline: "10px",
    fontSize: t.sm,
  },
  card: {
    position: "absolute",
    zIndex: 6,
    backgroundColor: color.panel,
    borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2,
    paddingBlock: "8px",
    paddingInline: "10px",
    minWidth: "220px",
    maxWidth: "300px",
    transform: "translate(12px,-50%)",
    fontSize: t.sm,
  },
  cardHead: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "12px" },
});
