import * as stylex from "@stylexjs/stylex";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { m } from "../../../paraglide/messages.js";

/**
 * A panel's note on its sources and method: one line until asked: a laptop screen of
 * long paragraphs reads as clutter. "More" shows only when the note runs past its line.
 */
export function Caption({ children }: { children: ReactNode }) {
  const p = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = p.current;
    if (!el || open) return;
    const check = () => setLong(el.scrollWidth > el.clientWidth + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);
  return (
    <div {...stylex.props(s.capRow)}>
      <p ref={p} {...stylex.props(s.cap, !open && s.capShut)}>
        {children}
      </p>
      {long || open ? (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} {...stylex.props(s.capBtn)}>
          {open ? m.bld_cap_less() : m.bld_cap_more()}
        </button>
      ) : null}
    </div>
  );
}

const s = stylex.create({
  capRow: { display: "flex", alignItems: "baseline", gap: "8px", marginTop: "10px" },
  cap: { flex: "1 1 0", minWidth: 0, margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  capShut: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  capBtn: {
    flexShrink: 0,
    padding: 0,
    borderWidth: 0,
    borderStyle: "none",
    backgroundColor: "transparent",
    color: color.fg2,
    fontSize: t.sm,
    cursor: "pointer",
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
});
