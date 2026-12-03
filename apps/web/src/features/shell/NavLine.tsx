// The line across the top of the window while the next page loads: a click on a link acknowledges
// itself at once, even when the page's data is still on its way. It waits a beat before it shows,
// so a page that was already fetched (the pointer rested on its link) opens without a flash.
// Reduced motion: a still line.
import * as stylex from "@stylexjs/stylex";
import { useRouterState } from "@tanstack/react-router";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";

export function NavLine() {
  const loading = useRouterState({ select: (x) => x.status === "pending" });
  if (!loading) return null;
  return (
    <div aria-hidden="true" {...stylex.props(s.track)}>
      <div {...stylex.props(s.bar)} />
    </div>
  );
}

const show = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });
const sweep = stylex.keyframes({ from: { transform: "translateX(-100%)" }, to: { transform: "translateX(250%)" } });

const s = stylex.create({
  track: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    height: "2px",
    overflow: "hidden",
    zIndex: 50,
    pointerEvents: "none",
    opacity: 0,
    animationName: show,
    animationDuration: motion.fade,
    animationDelay: motion.press,
    animationFillMode: "forwards",
  },
  bar: {
    width: "40%",
    height: "100%",
    backgroundColor: color.fg2,
    animationName: sweep,
    animationDuration: motion.working,
    animationIterationCount: "infinite",
    animationTimingFunction: "linear",
  },
});
