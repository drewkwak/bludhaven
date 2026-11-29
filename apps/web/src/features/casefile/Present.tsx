// Present: the case as a stepper over the map. Arrow keys or the buttons move between steps; each
// step restores its exact view. Escape or Done ends it. Stepping never adds steps to the case.
import * as stylex from "@stylexjs/stylex";
import { useEffect } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { restoreSearch } from "@bludhaven/schema";
import { setPresent, useCase } from "../../lib/casefile";
import type { Nav } from "../shell/Workspace";

export function PresentBar({ nav }: { nav: Nav }) {
  const { steps, present } = useCase();
  const st = present != null ? steps[present] : undefined;
  useEffect(() => {
    if (st) nav({ ...restoreSearch(st.search) }, { push: false });
  }, [present]);
  useEffect(() => {
    if (present == null) return;
    const onKey = (e: KeyboardEvent) => {
      if ((document.activeElement?.tagName ?? "").toLowerCase() === "input")
        return;
      if (e.key === "ArrowRight") setPresent(present + 1);
      if (e.key === "ArrowLeft") setPresent(present - 1);
      // Escape ends Present only; it must not also clear the place the step had focused.
      if (e.key === "Escape") {
        e.preventDefault();
        setPresent(null);
      }
    };
    // Capture runs before the command line's Escape handler, which skips handled keys.
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, [present]);
  if (present == null || !st) return null;
  return (
    <div
      role="region"
      aria-label="Presenting the case"
      {...stylex.props(s.bar)}
    >
      <span {...stylex.props(s.n)}>
        {present + 1} / {steps.length}
      </span>
      <div {...stylex.props(s.text)}>
        {st.q ? <div {...stylex.props(s.q)}>{st.q}</div> : null}
        <div {...stylex.props(s.label)}>{st.label}</div>
      </div>
      <button
        type="button"
        disabled={present === 0}
        onClick={() => setPresent(present - 1)}
        aria-label="Previous step"
        {...stylex.props(s.btn)}
      >
        ←
      </button>
      <button
        type="button"
        disabled={present === steps.length - 1}
        onClick={() => setPresent(present + 1)}
        aria-label="Next step"
        {...stylex.props(s.btn)}
      >
        →
      </button>
      <button
        type="button"
        onClick={() => setPresent(null)}
        {...stylex.props(s.btn, s.done)}
      >
        Done
      </button>
    </div>
  );
}

const rise = stylex.keyframes({
  from: { opacity: 0, transform: "translate(-50%, 8px)" },
  to: { opacity: 1, transform: "translate(-50%, 0)" },
});

const s = stylex.create({
  bar: {
    position: "fixed",
    left: "50%",
    bottom: `calc(${layout.lanes} + 20px)`,
    transform: "translate(-50%, 0)",
    zIndex: 30,
    display: "flex",
    alignItems: "center",
    gap: "14px",
    minWidth: "420px",
    maxWidth: "min(720px, 90vw)",
    paddingInline: "16px",
    paddingBlock: "10px",
    backgroundColor: color.panel,
    border: `1px solid ${color.rule2}`,
    animationName: rise,
    animationDuration: motion.sheet,
    animationTimingFunction: motion.easeOut,
  },
  n: {
    fontSize: t.sm,
    color: color.fg3,
    fontVariantNumeric: "tabular-nums",
    flex: "none",
  },
  text: { flex: 1, minWidth: 0 },
  q: {
    fontSize: t.md,
    color: color.fg,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  label: {
    fontSize: t.sm,
    color: color.fg2,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  btn: {
    flex: "none",
    border: `1px solid ${color.rule2}`,
    backgroundColor: "transparent",
    color: { default: color.fg, ":disabled": color.fg3 },
    height: "30px",
    minWidth: "30px",
    paddingInline: "8px",
    fontSize: t.md,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  done: { paddingInline: "12px" },
});
