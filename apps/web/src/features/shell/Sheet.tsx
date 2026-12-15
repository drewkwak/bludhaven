// The dossier's container: docked on the right at 900 px and up, a bottom sheet below that.
// The sheet's pointer code (about 1 KB): pointer capture, one touch point, resistance past the
// top, and it settles on a flick faster than 0.11 px/ms or past half its travel. It reads its live
// transform when grabbed, so catching it mid-motion never jumps.
import * as stylex from "@stylexjs/stylex";
import { useRef, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { TextButton } from "@bludhaven/ui";
import { useEscape } from "./useEscape";
import { useShareLink } from "../share/Share";
import { usePhone } from "./PhoneSheet";
import { m } from "../../paraglide/messages.js";

/** Fully up, the sheet stops two touch rows short of the old 88dvh, so a strip of the map shows above it
 * (pulled all the way up, it covered the screen and read as the page itself). */
const FULL = `calc(${layout.sheetFull} - 2 * ${layout.touch})`;
/** Lowered, the sheet shows its handle and the first line of the answer, three touch rows,
 * so the map behind it gets most of a phone's screen (a third of the screen left the map a sliver).
 * On a short phone (an iPhone SE) it drops to its handle row, so the map key above it shows whole. */
export const PEEK = `min(${layout.sheetPeek}, calc(3 * ${layout.touch}), max(calc(2 * ${layout.touch}), calc(100dvh - 11 * ${layout.touch})))`;

export function Sheet({ full, setFull, away = false, children }: { full: boolean; setFull: (v: boolean) => void; away?: boolean; children: ReactNode }) {
  const el = useRef<HTMLElement>(null);
  const headEl = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y0: number; t0: number; base: number; moved: boolean } | null>(null);
  const isPhone = () => matchMedia("(max-width: 899.98px)").matches;
  const phone = usePhone();
  const share = useShareLink();
  // Pulled up, it covers the map: Escape lowers it, as a tap on the dimmed map does.
  useEscape(full && phone, () => setFull(false));

  const down = (e: React.PointerEvent) => {
    if (drag.current || !isPhone() || !el.current) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const base = new DOMMatrixReadOnly(getComputedStyle(el.current).transform).m42;
    drag.current = { id: e.pointerId, y0: e.clientY, t0: performance.now(), base, moved: false };
    el.current.style.transition = "none";
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id || !el.current) return;
    let y = d.base + e.clientY - d.y0;
    if (Math.abs(e.clientY - d.y0) > 4) d.moved = true;
    if (y < 0) y *= 0.25;
    el.current.style.transform = `translateY(${y}px)`;
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id || !el.current) return;
    drag.current = null;
    el.current.style.transition = "";
    el.current.style.transform = "";
    if (!d.moved) return setFull(!full);
    const dy = e.clientY - d.y0;
    const v = dy / Math.max(1, performance.now() - d.t0);
    const travel = el.current.offsetHeight - parseFloat(getComputedStyle(el.current).getPropertyValue("--peek") || "0");
    setFull(Math.abs(v) > 0.11 ? v < 0 : d.base + dy < travel / 2);
  };

  // Peeking, the sheet doesn't scroll, so swiping up anywhere on it (or a wheel) opens it: what's
  // below the fold (the Brief's items) is one gesture away, not only behind Expand.
  const touchY = useRef<number | null>(null);
  const peek = {
    onTouchStart: (e: React.TouchEvent) => { touchY.current = !full && isPhone() && e.touches.length === 1 ? e.touches[0]!.clientY : null; },
    onTouchMove: (e: React.TouchEvent) => {
      if (touchY.current == null || drag.current) return;
      if (touchY.current - e.touches[0]!.clientY > 24) { touchY.current = null; setFull(true); }
    },
    onWheel: (e: React.WheelEvent) => { if (!full && isPhone() && e.deltaY > 0) setFull(true); },
  };

  return (
    <>
    {/* Fully up, the map above it dims, and a tap there lowers the sheet: the usual sign of a layer. */}
    {full && !away && <button type="button" aria-label={m.app_sheet_collapse_label()} tabIndex={-1} {...stylex.props(s.scrim)} onClick={() => setFull(false)} />}
    {/* Lowered, most of the sheet is below the screen: Tab into it raises it, so focus is never out of sight (a tap, which shows no focus ring, doesn't). */}
    <aside ref={el} id="dossier" tabIndex={-1} aria-label={m.app_sheet_label()} {...stylex.props(s.dos, full && s.full, away && s.away)} {...peek} inert={away || undefined}
      onFocus={(e) => { if (!full && phone && e.target !== e.currentTarget && !headEl.current?.contains(e.target) && e.target.matches(":focus-visible")) setFull(true); }}>
      <div ref={headEl} {...stylex.props(s.head)}>
        <button type="button" aria-label={full ? m.app_sheet_collapse_label() : m.app_sheet_expand_label()} {...stylex.props(s.grab)}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setFull(!full))} />
        <TextButton sx={s.hb} onClick={(e) => void share.go(e)}><span aria-live="polite">{share.said || m.app_sheet_share()}</span></TextButton>
        <TextButton sx={s.hb} aria-expanded={full} onClick={() => setFull(!full)}>{full ? m.app_sheet_collapse() : m.app_sheet_expand()}</TextButton>
      </div>
      {children}
    </aside>
    </>
  );
}

const s = stylex.create({
  dos: {
    gridArea: "dos",
    // On a phone the sheet is one step lighter than the map and the page, so it reads as a layer.
    backgroundColor: { default: color.panel, [media.phone]: color.raise },
    // A pane beside the map; on a phone, a sheet with round top corners rising over it.
    borderRadius: { default: shape.radiusLg, [media.phone]: `${shape.radiusSheet} ${shape.radiusSheet} 0 0` },
    boxShadow: { default: depth.pane, [media.phone]: depth.float },
    overflow: { default: "auto", [media.phone]: "hidden" },
    // The panel scrolls up and down only; content that is too wide wraps or ends in an ellipsis.
    overflowX: "hidden",
    overscrollBehaviorY: "contain",
    position: { default: "relative", [media.phone]: "fixed" },
    left: { default: null, [media.phone]: 0 },
    right: { default: null, [media.phone]: 0 },
    bottom: { default: null, [media.phone]: 0 },
    zIndex: { default: null, [media.phone]: 20 },
    height: { default: null, [media.phone]: FULL },
    "--peek": PEEK,
    transform: { default: null, [media.phone]: `translateY(calc(${FULL} - ${PEEK}))` },
    transitionProperty: { default: null, [media.phone]: "transform" },
    transitionDuration: motion.sheet,
    // The drawer curve: quick off the finger, long soft landing, so a flick and a tap both settle naturally.
    transitionTimingFunction: motion.easeDrawer,
    touchAction: { default: null, [media.phone]: "none" },
    paddingBottom: { default: null, [media.phone]: "env(safe-area-inset-bottom, 0px)" },
  },
  full: {
    transform: { default: null, [media.phone]: "none" },
    overflow: { default: "auto", [media.phone]: "auto" },
    touchAction: { default: null, [media.phone]: "pan-y" },
  },
  // Out of the way while the map is full screen: slid below the screen's foot.
  away: { transform: { default: null, [media.phone]: "translateY(100%)" } },
  head: {
    display: { default: "none", [media.phone]: "flex" },
    position: "sticky",
    top: 0,
    zIndex: 2,
    height: layout.touch,
    backgroundColor: color.raise,
    paddingRight: "8px",
    gap: "4px",
  },
  grab: {
    flex: 1,
    height: layout.touch,
    backgroundColor: "transparent",
    borderWidth: 0,
    padding: 0,
    touchAction: "none",
    "::after": { content: '""', display: "block", width: layout.touch, height: "4px", backgroundColor: color.fg3, marginInline: "auto", borderRadius: "999px", cornerShape: "round" },
  },
  scrim: {
    display: { default: "none", [media.phone]: "block" },
    position: "fixed",
    insetInline: 0,
    top: 0,
    bottom: FULL,
    zIndex: 19,
    borderWidth: 0,
    padding: 0,
    backgroundColor: color.void,
    opacity: 0.55,
    cursor: "pointer",
  },
  hb: { minHeight: layout.touch, paddingInline: "10px", borderBottomWidth: 0 },
});
