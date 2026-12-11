// Emil Kowalski's rules, as the UI plan states them. Frequent and keyboard actions are instant.
import * as stylex from "@stylexjs/stylex";

const REDUCED = "@media (prefers-reduced-motion: reduce)";

export const motion = stylex.defineVars({
  easeOut: "cubic-bezier(0.23, 1, 0.32, 1)", // things that enter, leave or respond
  easeInOut: "cubic-bezier(0.77, 0, 0.175, 1)", // things already on screen that move
  easeDrawer: "cubic-bezier(0.32, 0.72, 0, 1)", // sheets and drawers that follow a finger
  press: { default: "100ms", [REDUCED]: "0ms" },
  tooltip: "150ms",
  fade: "150ms",
  /** Things leaving: shorter than any entrance, so the screen gets out of the way. */
  leave: "100ms",
  sheet: { default: "240ms", [REDUCED]: "0ms" },
  relief: "240ms",
  /** The hover highlight sliding from one row to the next (Glide). */
  glide: { default: "200ms", [REDUCED]: "0ms" },
  tooltipDelay: "400ms",
  /** Between the parts of an answer as they enter, one after another (kept short: 3 parts ≈ 100 ms). */
  stagger: { default: "35ms", [REDUCED]: "0ms" },
  /** One sweep of an indeterminate progress line. */
  working: { default: "1100ms", [REDUCED]: "0ms" },
  pressScale: { default: "0.97", [REDUCED]: "1" },
  /** How far a part travels as it enters (a few px); none with reduced motion, which keeps the fade. */
  nudge: { default: "4px", [REDUCED]: "0px" },
  popScale: { default: "0.95", [REDUCED]: "1" },
});

/** Durations JS needs (camera flights, play), in ms. Reduced motion is applied at the call site. */
export const MOTION_MS = { place: 650, city: 800, play: 700, relief: 240, fade: 150, press: 100, sheet: 240, rise: 700 } as const;
/** The building page's 3D view (ADR 0022): one slow turn in this many ms, after the building rises once. Reduced motion: neither. */
export const TURN_MS = 120_000;
export const EASE_IN_OUT = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
