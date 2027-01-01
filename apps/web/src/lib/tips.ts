// Hover hints, drawn by the page instead of the browser. A native `title` tooltip is placed by the
// browser and the operating system: near the window's right edge it runs past the window and is
// cut off, and it can't be styled. This takes over every `title` (and `data-tip`) on the page:
// when the pointer rests on one, the text moves to `data-tip` (so the browser's own tooltip never
// opens) and a hint is drawn under the control, flipped above it when there is no room below and
// shifted sideways so it always stays inside the window.
//
// A hint that only repeats what the control already shows is not drawn, unless the label is cut
// off (an ellipsis) and the hint is the only place the whole of it can be read.
//
// Touch never shows one (a tap is a press); keyboard focus shows one on controls with no words of
// their own (an icon button), the same text a screen reader hears.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type } from "@bludhaven/ui/tokens/type.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { isRedundant, norm, placeTip } from "./tipPlace";

/** motion.tooltipDelay, in ms: how long the pointer rests before a hint opens. */
const DELAY = 400;
/** After a hint closes, the next one within this many ms opens at once (moving along a toolbar). */
const WARM = 300;

/** The element whose hint applies at `target`: the nearest one with a title or data-tip. */
function owner(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest<HTMLElement>("[title],[data-tip]");
  if (!el || !(el instanceof HTMLElement) || el.tagName === "IFRAME" || el === document.documentElement) return null;
  return el;
}

/** Moves `title` to `data-tip`, keeping what a screen reader heard from it. Returns the hint text. */
function adopt(el: HTMLElement): string {
  const title = el.getAttribute("title");
  if (title != null) {
    el.removeAttribute("title");
    el.dataset.tip = title;
    const words = (el.textContent || "").trim();
    const named = el.hasAttribute("aria-label") || el.hasAttribute("aria-labelledby");
    if (title && !named && !words) el.setAttribute("aria-label", title);
    else if (
      title &&
      !el.hasAttribute("aria-describedby") &&
      !el.hasAttribute("aria-description") &&
      norm(title) !== norm(words)
    )
      el.setAttribute("aria-description", title);
  }
  return el.dataset.tip ?? "";
}

/** Starts the hint layer; returns a function that stops it. Runs once, from the root route. */
export function installTips(): () => void {
  const tip = document.createElement("div");
  tip.setAttribute("aria-hidden", "true");
  tip.className = stylex.props(s.tip).className ?? "";
  let on: HTMLElement | null = null;
  let timer = 0;
  let closedAt = -Infinity;
  let warm = false;

  const hide = () => {
    clearTimeout(timer);
    if (on && tip.isConnected) closedAt = performance.now();
    on = null;
    tip.remove();
  };
  const show = (el: HTMLElement) => {
    const text = adopt(el);
    const words = (el.innerText || el.textContent || "").trim();
    const truncated = el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).textOverflow === "ellipsis";
    if (isRedundant(text, words, truncated) || !el.isConnected) return hide();
    tip.textContent = text;
    // A warm hint (the pointer moving along a toolbar) opens with no fade, so neighbours read as one
    // hint moving; only the first one after a rest fades in.
    tip.style.animationName = warm ? "none" : "";
    // Inside an open modal dialog the hint has to be in the dialog to draw above it.
    (el.closest("dialog[open]") ?? document.body).appendChild(tip);
    const r = el.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const at = placeTip(r, [tip.offsetWidth, tip.offsetHeight], [vw, vh]);
    tip.style.transform = `translate(${at.x}px, ${at.y}px)`;
  };
  const arm = (el: HTMLElement) => {
    if (el === on) return;
    hide();
    on = el;
    adopt(el); // before the browser's own tooltip delay runs out
    warm = performance.now() - closedAt < WARM;
    timer = window.setTimeout(() => on === el && show(el), warm ? 0 : DELAY);
  };

  const over = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    const el = owner(e.target);
    if (el) arm(el);
    else if (on) hide();
  };
  const out = (e: PointerEvent) => {
    if (on && !(e.relatedTarget instanceof Node && on.contains(e.relatedTarget))) hide();
  };
  // A label that changes while the pointer rests on it (the theme switch after a press) sets a new
  // title: take it over again before the browser shows its own.
  const move = () => {
    if (on?.hasAttribute("title")) adopt(on);
  };
  const focus = (e: FocusEvent) => {
    const el = owner(e.target);
    if (el && el === e.target && el.matches(":focus-visible") && !(el.textContent || "").trim()) arm(el);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") hide();
  };

  const opts = { capture: true, passive: true } as const;
  document.addEventListener("pointerover", over, opts);
  document.addEventListener("pointerout", out, opts);
  document.addEventListener("pointermove", move, opts);
  document.addEventListener("pointerdown", hide, opts);
  document.addEventListener("focusin", focus, opts);
  document.addEventListener("focusout", hide, opts);
  document.addEventListener("scroll", hide, opts);
  document.addEventListener("keydown", key, opts);
  addEventListener("blur", hide);
  addEventListener("resize", hide);
  return () => {
    hide();
    document.removeEventListener("pointerover", over, opts);
    document.removeEventListener("pointerout", out, opts);
    document.removeEventListener("pointermove", move, opts);
    document.removeEventListener("pointerdown", hide, opts);
    document.removeEventListener("focusin", focus, opts);
    document.removeEventListener("focusout", hide, opts);
    document.removeEventListener("scroll", hide, opts);
    document.removeEventListener("keydown", key, opts);
    removeEventListener("blur", hide);
    removeEventListener("resize", hide);
  };
}

const fadeIn = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

const s = stylex.create({
  tip: {
    position: "fixed",
    top: 0,
    left: 0,
    zIndex: 2147483647,
    pointerEvents: "none",
    // Never wider than the window less TIP_EDGE on each side, so placeTip can always fit it inside.
    maxWidth: "min(20rem, calc(100vw - 16px))",
    width: "max-content",
    paddingBlock: space.s1,
    paddingInline: space.s2,
    borderRadius: shape.radiusSm,
    backgroundColor: color.panel,
    color: color.fg,
    boxShadow: depth.float,
    fontFamily: type.family,
    fontSize: type.sm,
    fontWeight: type.w400,
    lineHeight: type.lhTight,
    whiteSpace: "normal",
    overflowWrap: "anywhere",
    textAlign: "start",
    animationName: fadeIn,
    animationDuration: motion.tooltip,
    animationTimingFunction: motion.easeOut,
  },
});
