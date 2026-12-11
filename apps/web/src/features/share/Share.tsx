// Share this page (a story, a comparison, a home): the system share sheet where there is one, else the link to the clipboard. The
// label says what happened, and a polite live region reads it out.
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { m } from "../../paraglide/messages.js";

/**
 * Share the page's link from a tap: the system share sheet on a touch screen, else the clipboard.
 * The only path that writes to the clipboard, and only from the tap's own click handler; `said`
 * says what happened, so a copy is never silent.
 */
export function useShareLink(title?: string, text?: string) {
  const [said, setSaid] = useState("");
  const go = async (e: { isTrusted: boolean }) => {
    // A click the page made itself is never a reader's ask to share.
    if (!e.isTrusted) return;
    const url = location.href;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        // Without a title of its own, the page's title, read at the tap.
        await navigator.share({ title: title ?? document.title, text: text ?? title ?? document.title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setSaid(m.side_find_copied());
    } catch {
      setSaid(m.side_find_copy_bar());
    }
    setTimeout(() => setSaid(""), 2400);
  };
  return { said, go };
}

export function Share({ title, text, label, style }: { title: string; text: string; label?: string; style?: StyleXStyles }) {
  const { said, go } = useShareLink(title, text);
  return (
    <button type="button" onClick={(e) => void go(e)} {...stylex.props(style ?? s.b)}>
      <span aria-live="polite">{said || (label ?? m.side_find_share())}</span>
    </button>
  );
}

const s = stylex.create({
  b: { borderRadius: shape.round, cornerShape: "round",
    minHeight: "44px", paddingInline: "18px", backgroundColor: "transparent", color: color.fg, borderWidth: 1, borderStyle: "solid",
    borderColor: { default: color.edge2, [media.hover]: { default: color.edge2, ":hover": color.fg3 } }, font: "inherit", fontSize: t.md, fontWeight: t.w500, cursor: "pointer",
    transitionProperty: "scale, border-color", transitionDuration: motion.press, transitionTimingFunction: motion.easeOut,
    scale: { default: null, ":active": motion.pressScale },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "2px",
  },
});
