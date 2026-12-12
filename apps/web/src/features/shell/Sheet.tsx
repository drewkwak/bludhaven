// Docked dossier container (right panel on desktop, draggable bottom sheet on phone),
// the desktop PickSlot portal host for tapped map cards, and the Casefile PresentBar stepper.
import * as stylex from "@stylexjs/stylex";
import { useCallback, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { TextButton } from "@bludhaven/ui";
import { restoreSearch } from "@bludhaven/schema";
import { setPresent, useCase } from "../../lib/casefile";
import { useEscape } from "./useEscape";
import { useShareLink } from "../share/Share";
import { usePhone } from "./PhoneSheet";
import type { Nav } from "./Workspace";
import { m } from "../../paraglide/messages.js";

// ── Desktop panel PickSlot ────────────────────────────────────────────────────────────────────────
let pickSlot: HTMLElement | null = null;
const slotSubs = new Set<() => void>();
const setPickSlot = (el: HTMLElement | null) => {
  if (el === pickSlot) return;
  pickSlot = el;
  for (const f of slotSubs) f();
};
export const usePickSlot = (): HTMLElement | null =>
  useSyncExternalStore((f) => { slotSubs.add(f); return () => slotSubs.delete(f); }, () => pickSlot, () => null);
export function PickSlot() {
  const ref = useCallback((el: HTMLDivElement | null) => setPickSlot(el), []);
  return <div ref={ref} />;
}

// ── Casefile PresentBar stepper ───────────────────────────────────────────────────────────────────
export function PresentBar({ nav }: { nav: Nav }) {
  const { steps, present } = useCase();
  const st = present != null ? steps[present] : undefined;
  useEffect(() => { if (st) nav({ ...restoreSearch(st.search) }, { push: false, fresh: true }); }, [present]);
  useEffect(() => {
    if (present == null) return;
    const onKey = (e: KeyboardEvent) => {
      if ((document.activeElement?.tagName ?? "").toLowerCase() === "input") return;
      if (e.key === "ArrowRight") setPresent(present + 1);
      else if (e.key === "ArrowLeft") setPresent(present - 1);
      else if (e.key === "Escape") { e.preventDefault(); setPresent(null); }
    };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, [present]);
  if (present == null || !st) return null;
  return (
    <div role="region" aria-label={m.app_present_region()} {...stylex.props(s.bar)}>
      <span {...stylex.props(s.n)}>{present + 1} / {steps.length}</span>
      <div {...stylex.props(s.text)}>
        {st.q ? <div {...stylex.props(s.q)}>{st.q}</div> : null}
        <div {...stylex.props(s.label)}>{st.label}</div>
      </div>
      <button type="button" disabled={present === 0} onClick={() => setPresent(present - 1)} aria-label={m.app_present_prev()} {...stylex.props(s.btn)}>←</button>
      <button type="button" disabled={present === steps.length - 1} onClick={() => setPresent(present + 1)} aria-label={m.app_present_next()} {...stylex.props(s.btn)}>→</button>
      <button type="button" onClick={() => setPresent(null)} {...stylex.props(s.btn, s.done)}>Done</button>
    </div>
  );
}

// ── Dossier Sheet ─────────────────────────────────────────────────────────────────────────────────
const FULL = `calc(${layout.sheetFull} - 2 * ${layout.touch})`;
export const PEEK = `min(${layout.sheetPeek}, calc(4 * ${layout.touch}), max(calc(2 * ${layout.touch}), calc(100dvh - 11 * ${layout.touch})))`;

export function Sheet({ full, setFull, children }: { full: boolean; setFull: (v: boolean) => void; children: ReactNode }) {
  const el = useRef<HTMLElement>(null);
  const headEl = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y0: number; t0: number; base: number; moved: boolean } | null>(null);
  const touchY = useRef<number | null>(null);
  const isPhone = () => matchMedia("(max-width: 899.98px)").matches;
  const phone = usePhone();
  const share = useShareLink();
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

  return (
    <>
      {full && <button type="button" aria-label={m.app_sheet_collapse_label()} tabIndex={-1} {...stylex.props(s.scrim)} onClick={() => setFull(false)} />}
      <aside ref={el} id="dossier" tabIndex={-1} aria-label={m.app_sheet_label()} {...stylex.props(s.dos, full && s.full)}
        onTouchStart={(e) => { touchY.current = !full && isPhone() && e.touches.length === 1 ? e.touches[0]!.clientY : null; }}
        onTouchMove={(e) => { if (touchY.current != null && !drag.current && touchY.current - e.touches[0]!.clientY > 24) { touchY.current = null; setFull(true); } }}
        onWheel={(e) => { if (!full && isPhone() && e.deltaY > 0) setFull(true); }}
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

const rise = stylex.keyframes({ from: { opacity: 0, transform: "translate(-50%, 8px)" }, to: { opacity: 1, transform: "translate(-50%, 0)" } });

const s = stylex.create({
  dos: { gridArea: "dos", backgroundColor: { default: color.panel, [media.phone]: color.raise }, borderRadius: { default: shape.radiusLg, [media.phone]: `${shape.radiusSheet} ${shape.radiusSheet} 0 0` }, boxShadow: { default: depth.pane, [media.phone]: depth.float }, overflow: { default: "auto", [media.phone]: "hidden" }, overflowX: "hidden", overscrollBehaviorY: "contain", position: { default: "relative", [media.phone]: "fixed" }, left: { default: null, [media.phone]: 0 }, right: { default: null, [media.phone]: 0 }, bottom: { default: null, [media.phone]: 0 }, zIndex: { default: null, [media.phone]: 20 }, height: { default: null, [media.phone]: FULL }, "--peek": PEEK, transform: { default: null, [media.phone]: `translateY(calc(${FULL} - ${PEEK}))` }, transitionProperty: { default: null, [media.phone]: "transform" }, transitionDuration: motion.sheet, transitionTimingFunction: motion.easeOut, touchAction: { default: null, [media.phone]: "none" }, paddingBottom: { default: null, [media.phone]: "env(safe-area-inset-bottom, 0px)" } },
  full: { transform: { default: null, [media.phone]: "none" }, overflow: { default: "auto", [media.phone]: "auto" }, touchAction: { default: null, [media.phone]: "pan-y" } },
  head: { display: { default: "none", [media.phone]: "flex" }, position: "sticky", top: 0, zIndex: 2, height: layout.touch, backgroundColor: color.raise, paddingRight: "8px", gap: "4px" },
  grab: { flex: 1, height: layout.touch, backgroundColor: "transparent", borderWidth: 0, padding: 0, touchAction: "none", "::after": { content: '""', display: "block", width: layout.touch, height: "4px", backgroundColor: color.fg3, marginInline: "auto", borderRadius: "999px", cornerShape: "round" } },
  scrim: { display: { default: "none", [media.phone]: "block" }, position: "fixed", insetInline: 0, top: 0, bottom: FULL, zIndex: 19, borderWidth: 0, padding: 0, backgroundColor: color.void, opacity: 0.55, cursor: "pointer" },
  hb: { minHeight: layout.touch, paddingInline: "10px", borderBottomWidth: 0 },
  bar: { position: "fixed", left: "50%", bottom: `calc(${layout.lanes} + 20px)`, transform: "translate(-50%, 0)", zIndex: 30, display: "flex", alignItems: "center", gap: "14px", minWidth: "420px", maxWidth: "min(720px, 90vw)", paddingInline: "16px", paddingBlock: "10px", backgroundColor: color.panel, borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, animationName: rise, animationDuration: motion.sheet, animationTimingFunction: motion.easeOut },
  n: { fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums", flex: "none" },
  text: { flex: 1, minWidth: 0 },
  q: { fontSize: t.md, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  label: { fontSize: t.sm, color: color.fg2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  btn: { flex: "none", borderRadius: shape.round, cornerShape: "round", borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, backgroundColor: "transparent", color: { default: color.fg, ":disabled": color.fg3 }, height: "30px", minWidth: "30px", paddingInline: "8px", fontSize: t.md, cursor: "pointer", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  done: { paddingInline: "12px" },
});
