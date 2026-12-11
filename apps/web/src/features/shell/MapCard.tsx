// The card a tapped map feature opens (a subway station, a curb, a restroom), shared by every layer.
// On a desktop it floats in the map's top-left corner, under the Live and Subway buttons. On a phone
// On a desktop it opens at the top of the side panel (shell/pickSlot), above whatever area the panel
// was about, so it covers nothing on the map; Back closes it and the area is right under it. With no
// panel on screen it floats in the map's top-left corner. On a phone
// it leaves the map's box and slides up from the bottom of the screen as a sheet: a handle to drag it
// down, Close in reach of the thumb, no taller than half the screen, so the place tapped stays in view.
// Escape closes it everywhere.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, type ReactNode } from "react";
import { useEscape } from "./useEscape";
import { createPortal } from "react-dom";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { usePhone } from "./PhoneSheet";
import { usePickSlot } from "./pickSlot";
import { m } from "../../paraglide/messages.js";

/** Dragged down this far (px) or flicked down faster than this (px/ms), the sheet closes. */
const CLOSE_AT = 80;
const FLICK = 0.5;

export function MapCard({
  label,
  head,
  onClose,
  children,
}: {
  /** What the card is, for screen readers ("Next trains at 14 St"). */
  label: string;
  /** The card's top line, left of Close: a name, route bullets, a status. */
  head: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const phone = usePhone();
  const slot = usePickSlot();
  const inPanel = !phone && !!slot;
  const el = useRef<HTMLDivElement>(null);
  // Opened in the panel, the card scrolls into view: the panel may be scrolled down a long report.
  useEffect(() => {
    if (inPanel) el.current?.scrollIntoView({ block: "nearest" });
  }, [inPanel, label]);
  const drag = useRef<{ id: number; y0: number; t0: number } | null>(null);

  useEscape(true, onClose);

  const down = (e: React.PointerEvent) => {
    if (!phone || drag.current || !el.current) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, y0: e.clientY, t0: performance.now() };
    el.current.style.transition = "none";
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id || !el.current) return;
    const dy = e.clientY - d.y0;
    el.current.style.transform = `translateY(${dy > 0 ? dy : dy * 0.25}px)`;
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id || !el.current) return;
    drag.current = null;
    const dy = e.clientY - d.y0;
    const v = dy / Math.max(1, performance.now() - d.t0);
    el.current.style.transition = "";
    el.current.style.transform = "";
    if (dy > CLOSE_AT || v > FLICK) onClose();
  };

  const card = (
    <div ref={el} role="dialog" aria-label={label} {...stylex.props(s.card, inPanel && s.inPanel)}>
      <div
        aria-hidden="true"
        {...stylex.props(s.grab)}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />
      <div {...stylex.props(s.head)}>
        <div {...stylex.props(s.headMain)}>{head}</div>
        <button type="button" onClick={onClose} {...stylex.props(s.close)}>
          {inPanel ? m.app_back() : m.app_close()}
        </button>
      </div>
      {children}
    </div>
  );
  return phone ? createPortal(card, document.body) : slot ? createPortal(card, slot) : card;
}

const rise = stylex.keyframes({ from: { transform: "translateY(100%)" }, to: { transform: "none" } });

const s = stylex.create({
  card: {
    position: { default: "absolute", [media.phone]: "fixed" },
    zIndex: { default: 6, [media.phone]: 40 },
    left: { default: space.s3, [media.phone]: 0 },
    right: { default: "auto", [media.phone]: 0 },
    top: { default: `var(--map-card-top, calc(${space.s3} + ${layout.row} + ${space.s2}))`, [media.phone]: "auto" },
    bottom: { default: "auto", [media.phone]: 0 },
    width: { default: layout.dossierNarrow, [media.phone]: "auto" },
    maxHeight: { default: `calc(100% - var(--map-card-top, ${layout.row} + 3 * ${space.s3}) - ${space.s3})`, [media.phone]: "50dvh" },
    overflowY: "auto",
    overscrollBehaviorY: "contain",
    backgroundColor: { default: color.panel, [media.phone]: color.raise },
    borderWidth: { default: shape.border, [media.phone]: 0 },
    borderTopWidth: shape.border,
    borderStyle: "solid",
    borderColor: { default: color.edge2, [media.phone]: color.fg3 },
    paddingTop: { default: space.s2, [media.phone]: 0 },
    paddingBottom: { default: space.s2, [media.phone]: `calc(${space.s3} + env(safe-area-inset-bottom, 0px))` },
    paddingInline: space.s3,
    fontSize: t.sm,
    display: "grid",
    gap: space.s2,
    animationName: { default: null, [media.phone]: rise },
    animationDuration: motion.sheet,
    animationTimingFunction: motion.easeOut,
    transitionProperty: "transform",
    transitionDuration: motion.sheet,
    transitionTimingFunction: motion.easeOut,
  },
  // In the side panel: part of the panel's flow, a rule under it to set it off from the area below.
  inPanel: {
    position: "static",
    width: "auto",
    maxHeight: "none",
    overflowY: "visible",
    borderWidth: 0,
    borderBottomWidth: shape.border,
    paddingTop: space.s3,
    paddingBottom: space.s3,
  },
  // The phone sheet's handle: the same bar as the answer sheet's, and the place to drag it down.
  grab: {
    display: { default: "none", [media.phone]: "block" },
    height: `calc(${layout.touch} / 2)`,
    marginBottom: `calc(-1 * ${space.s2})`,
    touchAction: "none",
    cursor: "grab",
    "::after": {
      content: '""',
      display: "block",
      width: layout.touch,
      height: "4px",
      backgroundColor: color.fg3,
      marginInline: "auto",
      marginTop: space.s2,
      borderRadius: "999px", cornerShape: "round",
    },
  },
  head: { display: "flex", alignItems: "center", gap: space.s2, justifyContent: "space-between", minWidth: 0 },
  headMain: { minWidth: 0, display: "flex", alignItems: "center", gap: space.s2, flexWrap: "wrap" },
  close: {
    flexShrink: 0,
    minHeight: { default: null, [media.phone]: layout.touch },
    backgroundColor: "transparent",
    borderWidth: 0,
    borderStyle: "none",
    padding: 0,
    color: color.fg3,
    fontSize: t.sm,
    cursor: "pointer",
    textDecoration: { default: "none", [media.hover]: { default: "none", ":hover": "underline" } },
    outline: { default: null, ":focus-visible": `${shape.focus} solid ${color.ice}` },
  },
});
