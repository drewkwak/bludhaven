// What the command line understands, shown when it is focused and empty: one working example per
// kind of input, each saying what it opens, and the pages that have no question of their own.
// Arrow keys move through the examples; Enter runs the highlighted one.
import * as stylex from "@stylexjs/stylex";
import { createPortal } from "react-dom";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { EXAMPLES_ID, type ExampleRow } from "../../lib/examples";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

export function Examples({
  rows,
  anchor,
  active,
  onPick,
  onHover,
  pages,
}: {
  rows: ExampleRow[];
  anchor: DOMRect;
  active: number;
  onPick: (q: string) => void;
  onHover: (i: number) => void;
  pages: { href: string; label: string }[];
}) {
  return createPortal(
    <div
      {...stylex.props(s.box)}
      style={{ left: anchor.left - 8, top: anchor.bottom + 6, width: Math.min(820, Math.max(560, anchor.width)) }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <p {...stylex.props(s.head)}>{m.app_examples_head()}</p>
      <ul id={EXAMPLES_ID} role="listbox" aria-label={m.app_examples_label()} {...stylex.props(s.list)}>
        {rows.map((x, i) => (
          <li
            key={`${i}:${x.q}`}
            id={`${EXAMPLES_ID}-${i}`}
            role="option"
            aria-selected={i === active}
            {...stylex.props(s.row, i === active && s.on)}
            onMouseDown={() => onPick(x.q)}
            onMouseEnter={() => onHover(i)}
          >
            <span {...stylex.props(s.group)}>{x.group}</span>
            <span {...stylex.props(s.q)}>{x.q}</span>
            <span {...stylex.props(s.opens)}>{x.opens}</span>
          </li>
        ))}
      </ul>
      <div {...stylex.props(s.foot)}>
        <span {...stylex.props(s.group)}>{m.app_examples_pages()}</span>
        {pages.map((p) => (
          <a key={p.href} href={localHref(p.href)} {...stylex.props(s.page)}>
            {p.label}
          </a>
        ))}
        <span {...stylex.props(s.keys)}>{m.app_examples_keys()}</span>
      </div>
    </div>,
    document.body,
  );
}

const enter = stylex.keyframes({
  from: { opacity: 0, transform: "translateY(-4px)" },
  to: { opacity: 1, transform: "none" },
});

const s = stylex.create({
  box: {
    position: "fixed",
    zIndex: 50,
    backgroundColor: color.panel,
    borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2,
    paddingTop: "6px",
    animationName: enter,
    animationDuration: motion.tooltip,
    animationTimingFunction: motion.easeOut,
  },
  head: { margin: 0, paddingInline: "14px", paddingBlock: "4px 8px", fontSize: t.xs, color: color.fg3 },
  list: { listStyle: "none", margin: 0, padding: 0 },
  row: {
    display: "grid",
    gridTemplateColumns: "88px minmax(0,1fr) auto",
    gap: "16px",
    alignItems: "center",
    minHeight: "34px",
    paddingInline: "14px",
    cursor: "pointer",
  },
  on: { backgroundColor: color.raise },
  group: { fontSize: t.sm, color: color.fg3, whiteSpace: "nowrap" },
  q: { fontSize: t.md, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  opens: { fontSize: t.xs, color: color.fg3, whiteSpace: "nowrap" },
  foot: {
    display: "flex",
    alignItems: "center",
    gap: "18px",
    marginTop: "6px",
    paddingInline: "14px",
    paddingBlock: "10px",
    borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule,
    whiteSpace: "nowrap",
    fontSize: t.sm,
  },
  page: {
    color: { default: color.fg2, ":hover": color.fg },
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  keys: { marginLeft: "auto", fontSize: t.xs, color: color.fg3 },
});
