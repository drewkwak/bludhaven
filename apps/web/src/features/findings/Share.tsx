// Share a finding: the system share sheet where there is one, else the link to the clipboard. The
// label says what happened, and a polite live region reads it out.
import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";

export function Share({ title, text }: { title: string; text: string }) {
  const [said, setSaid] = useState("");
  const go = async () => {
    const url = location.href;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title, text, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setSaid("Link copied");
    } catch {
      setSaid("Copy the address bar to share");
    }
    setTimeout(() => setSaid(""), 2400);
  };
  return (
    <button type="button" onClick={go} {...stylex.props(s.b)}>
      <span aria-live="polite">{said || "Share this finding"}</span>
    </button>
  );
}

const s = stylex.create({
  b: {
    minHeight: "44px",
    paddingInline: "18px",
    backgroundColor: "transparent",
    color: color.fg,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: { default: color.rule2, ":hover": color.fg3 },
    font: "inherit",
    fontSize: t.md,
    fontWeight: t.w500,
    cursor: "pointer",
    transitionProperty: "transform, border-color",
    transitionDuration: motion.press,
    transitionTimingFunction: motion.easeOut,
    transform: { default: null, ":active": `scale(${motion.pressScale})` },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    outlineOffset: "2px",
  },
});
