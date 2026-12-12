// Searching overlay + inline Working line (CSS-only animations, reduced-motion safe).
import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { MARK_BOXES, type Box } from "@bludhaven/ui/brand";
import { m } from "../../paraglide/messages.js";

const at = (b: Box) => ({ x: b[0], y: b[1], width: b[2], height: b[3] });
const beat = (n: number) => `calc(${motion.stagger} * ${n})`;

export function Searching({ q, step, leaving = false, held = false }: { q?: string; step?: string; leaving?: boolean; held?: boolean }) {
  const b = MARK_BOXES;
  const [wait] = useState(held);
  return (
    <div role="status" aria-live="polite" aria-busy={!leaving} {...stylex.props(s.screen, wait && s.held, leaving && s.leaving)}>
      <div {...stylex.props(s.inner)}>
        <svg viewBox="0 0 32 32" aria-hidden="true" {...stylex.props(s.mark)}>
          <rect {...at(b.deck)} {...stylex.props(s.part, s.fg, s.deck)} />
          {b.piles.map((p, i) => <rect key={i} {...at(p)} {...stylex.props(s.part, s.fg, s.pile, s.delay(beat(6 + 2 * i)))} />)}
          <rect {...at(b.water)} {...stylex.props(s.part, s.water)} />
          {b.deep.map((p, i) => <rect key={i} {...at(p)} {...stylex.props(s.part, s.deep, s.sound, s.soundAt(beat(16 + i), beat(30 + 5 * i)))} />)}
        </svg>
        <p {...stylex.props(s.q)}>{q ? m.app_searching_for({ q }) : m.app_searching()}</p>
        <p {...stylex.props(s.step)}>{step ? <span key={step} {...stylex.props(s.stepIn)}>{step}</span> : null}</p>
      </div>
      <div aria-hidden="true" {...stylex.props(s.line)} />
    </div>
  );
}

export function Working() {
  return <span aria-hidden="true" {...stylex.props(s.edge)}><span {...stylex.props(s.line, s.lineEdge)} /></span>;
}

const show = stylex.keyframes({ from: { opacity: 0 } });
const widen = stylex.keyframes({ from: { transform: "scaleX(0)" } });
const drop = stylex.keyframes({ from: { transform: "translateY(-140%)", opacity: 0 } });
const grow = stylex.keyframes({ from: { transform: "scaleY(0)" } });
const sounding = stylex.keyframes({ "0%": { transform: "scaleY(1)" }, "50%": { transform: "scaleY(0.45)" }, "100%": { transform: "scaleY(1.35)" } });
const rise = stylex.keyframes({ from: { transform: "translateY(60%)", opacity: 0 } });
const hide = stylex.keyframes({ to: { opacity: 0 } });
const sweep = stylex.keyframes({ from: { transform: "translateX(-100%)" }, to: { transform: "translateX(340%)" } });

const s = stylex.create({
  screen: { position: "fixed", inset: 0, zIndex: 40, display: "grid", placeContent: "center", backgroundColor: color.void, color: color.fg2, overflow: "hidden" },
  held: { animationName: show, animationDuration: motion.fade, animationTimingFunction: motion.easeOut, animationDelay: motion.fade, animationFillMode: "both" },
  leaving: { pointerEvents: "none", animationName: hide, animationDuration: motion.fade, animationTimingFunction: motion.easeOut, animationFillMode: "both" },
  inner: { display: "grid", justifyItems: "center", gap: space.s4, textAlign: "center", paddingInline: space.s4, maxWidth: "36rem", animationName: show, animationDuration: motion.fade, animationTimingFunction: motion.easeOut, animationDelay: beat(4), animationFillMode: "both" },
  mark: { width: "clamp(4.5rem, 12vw, 7rem)", height: "auto", overflow: "visible", marginBottom: space.s2 },
  part: { transformBox: "fill-box", animationTimingFunction: motion.easeOut, animationFillMode: "both" },
  fg: { fill: color.fg },
  deck: { transformOrigin: "left center", animationName: widen, animationDuration: motion.sheet, animationDelay: beat(4) },
  pile: { animationName: drop, animationDuration: motion.sheet },
  delay: (d: string) => ({ animationDelay: d }),
  water: { fill: color.ice, transformOrigin: "center", animationName: widen, animationDuration: motion.sheet, animationDelay: beat(12) },
  deep: { fill: color.fg3, fillOpacity: 0.45, transformOrigin: "center top" },
  sound: { animationName: `${grow}, ${sounding}`, animationDuration: `${motion.sheet}, ${motion.working}`, animationIterationCount: "1, infinite", animationDirection: "normal, alternate", animationTimingFunction: `${motion.easeOut}, ${motion.easeInOut}` },
  soundAt: (start: string, loop: string) => ({ animationDelay: `${start}, ${loop}` }),
  q: { margin: 0, color: color.fg, fontSize: t.lg, fontWeight: t.w500, lineHeight: t.lhTight, overflowWrap: "anywhere" },
  step: { margin: 0, minHeight: `calc(${t.sm} * ${t.lh})`, color: color.fg3, fontSize: t.sm, fontVariantNumeric: "tabular-nums" },
  stepIn: { display: "inline-block", animationName: rise, animationDuration: motion.sheet, animationTimingFunction: motion.easeOut, animationFillMode: "both" },
  line: { display: { default: "block", [media.reduced]: "none" }, position: "absolute", top: 0, left: 0, width: "30%", height: "2px", backgroundImage: `linear-gradient(90deg, transparent, ${color.ice}, transparent)`, animationName: sweep, animationDuration: motion.working, animationTimingFunction: motion.easeInOut, animationIterationCount: "infinite" },
  edge: { position: "absolute", insetInline: 0, bottom: 0, height: space.s0, overflow: "hidden", pointerEvents: "none", backgroundColor: { default: "transparent", [media.reduced]: color.ice } },
  lineEdge: { top: "auto", bottom: 0 },
});
