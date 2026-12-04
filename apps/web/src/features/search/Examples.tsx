// What the command line offers when it is focused and empty: this device's last searches (one tap
// runs one again, × forgets it), then one working example per kind of input, each saying in a few
// words what it opens, then the pages that have no question of their own. Arrow keys move through
// the rows and wrap; Enter runs a recent search or puts an example in the box (examples never send).
import * as stylex from "@stylexjs/stylex";
import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { part } from "@bludhaven/ui";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { EXAMPLES_ID, type ExampleRow } from "../../lib/examples";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { drop, dropAt } from "./drop";

export function Examples({
  rows,
  anchor,
  active,
  onPick,
  onHover,
  onRemove,
  onClear,
  pages,
  onShown,
}: {
  rows: ExampleRow[];
  /** The search box's text field: the list lines up with the box around it. */
  anchor: HTMLElement;
  active: number;
  onPick: (row: ExampleRow) => void;
  onHover: (i: number) => void;
  onRemove: (q: string) => void;
  onClear: () => void;
  /** After the rows in arrow-key order: the chosen one is `active - rows.length`. */
  pages: { href: string; label: string }[];
  /** Told when the rows are on the page and when they leave it. */
  onShown: (shown: boolean) => void;
}) {
  useLayoutEffect(() => {
    onShown(true);
    return () => onShown(false);
  }, [onShown]);
  const list = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const placed = useRef(false);
  // One highlight that slides to the chosen row, whether the pointer or the arrow keys chose it.
  useLayoutEffect(() => {
    const row = list.current?.querySelector<HTMLElement>(`#${EXAMPLES_ID}-${active}`);
    const h = mark.current;
    if (h && !row) {
      h.style.opacity = "0";
      placed.current = false;
    }
    if (!row || !h || !list.current) return;
    row.scrollIntoView({ block: "nearest" });
    // A page capsule shows its own chosen look; the row highlight steps aside.
    if (active >= rows.length) {
      h.style.opacity = "0";
      placed.current = false;
      return;
    }
    const box = list.current.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    h.style.transitionProperty = placed.current ? "" : "none";
    h.style.transform = `translateY(${r.top - box.top}px)`;
    h.style.height = `${r.height}px`;
    h.style.opacity = "1";
    placed.current = true;
  }, [active, rows]);

  const recent = rows.filter((x) => x.kind === "recent").length;

  const option = (x: ExampleRow, i: number) => (
    <div
      key={`${x.kind}:${x.q}`}
      id={`${EXAMPLES_ID}-${i}`}
      role="option"
      aria-selected={i === active}
      aria-keyshortcuts={x.kind === "recent" ? "Delete" : undefined}
      {...stylex.props(drop.row)}
      onMouseDown={() => onPick(x)}
      onMouseMove={() => i !== active && onHover(i)}
    >
      <Icon kind={x.kind} />
      <span {...stylex.props(s.text)}>
        <span {...stylex.props(s.q, x.kind === "recent" && s.qRecent)}>{x.q}</span>
        {x.opens ? <span {...stylex.props(s.opens)}>{x.opens}</span> : null}
      </span>
      {x.kind === "recent" ? (
        // A pointer's way to forget it, not a control inside the option: the keyboard's is Delete.
        <span
          aria-hidden="true"
          title={m.side_guide_remove()}
          data-remove={x.q}
          onMouseDown={(e) => {
            // The list stays open and the box keeps focus, ready for the next one.
            e.preventDefault();
            e.stopPropagation();
            onRemove(x.q);
          }}
          {...stylex.props(s.drop, i !== active && s.dropIdle)}
        >
          <svg viewBox="0 0 16 16" {...stylex.props(s.icon)}>
            <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
          </svg>
        </span>
      ) : null}
    </div>
  );

  return createPortal(
    <div {...stylex.props(drop.box)} style={dropAt(anchor, 360)} onMouseDown={(e) => e.preventDefault()}>
      {/* Above the list, not in it: a list's rows hold no buttons of their own. */}
      {recent ? (
        <div {...stylex.props(drop.cap, drop.capIcon, s.capClear)}>
          <span aria-hidden="true">{m.app_ex_recent()}</span>
          <button type="button" tabIndex={-1} onMouseDown={onClear} {...stylex.props(part.btn, part.chip, s.clear)}>
            {m.side_guide_clear()}
          </button>
        </div>
      ) : null}
      <div ref={list} id={EXAMPLES_ID} role="listbox" aria-label={m.app_examples_label()} {...stylex.props(s.list)}>
        <div ref={mark} aria-hidden="true" {...stylex.props(s.mark)} />
        {recent ? (
          <div role="group" aria-label={m.app_ex_recent()}>
            {rows.slice(0, recent).map(option)}
          </div>
        ) : null}
        <div role="group" aria-labelledby={`${EXAMPLES_ID}-try`} {...stylex.props(recent > 0 && s.after)}>
          <div role="presentation" {...stylex.props(drop.cap, drop.capIcon)}>
            <span id={`${EXAMPLES_ID}-try`}>{m.app_examples_try()}</span>
            <span aria-hidden="true" {...stylex.props(drop.keys)}>
              {m.app_examples_fills()}
            </span>
          </div>
          {rows.slice(recent).map((x, i) => option(x, recent + i))}
        </div>
        <div role="group" aria-labelledby={`${EXAMPLES_ID}-pages`} {...stylex.props(s.pages)}>
          <div role="presentation" id={`${EXAMPLES_ID}-pages`} {...stylex.props(drop.cap, drop.capIcon)}>
            {m.app_examples_pages()}
          </div>
          <div role="presentation" {...stylex.props(s.links)}>
            {pages.map((p, j) => {
              const i = rows.length + j;
              return (
                <a
                  key={p.href}
                  id={`${EXAMPLES_ID}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  tabIndex={-1}
                  href={localHref(p.href)}
                  onMouseMove={() => i !== active && onHover(i)}
                  {...stylex.props(part.btn, part.chip, s.page, i === active && part.on)}
                >
                  {p.label}
                </a>
              );
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** One small line drawing per kind, so the rows can be told apart without reading them. */
function Icon({ kind }: { kind: ExampleRow["kind"] }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(s.icon, s.kind)}>
      {kind === "recent" ? (
        <>
          <circle cx="8" cy="8" r="6" />
          <path d="M8 4.75V8l2.25 1.5" />
        </>
      ) : kind === "address" ? (
        <path d="M3.5 13.5v-9l5-2v11M8.5 6.5l4 1.5v5.5M2 13.5h12M5.5 6.5v.01M5.5 9v.01M5.5 11.5v.01" />
      ) : kind === "sun" ? (
        <>
          <circle cx="8" cy="8" r="2.75" />
          <path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5" />
          <path d="M3.6 3.6l1 1M11.4 11.4l1 1M3.6 12.4l1-1M11.4 4.6l1-1" />
        </>
      ) : kind === "place" ? (
        <>
          <path d="M8 14s-4.5-4.1-4.5-7.5a4.5 4.5 0 0 1 9 0C12.5 9.9 8 14 8 14z" />
          <circle cx="8" cy="6.5" r="1.5" />
        </>
      ) : kind === "map" ? (
        <path d="M2 4l4-1.5 4 1.5 4-1.5v9.5l-4 1.5-4-1.5-4 1.5zM6 2.5v9.5M10 4v9.5" />
      ) : kind === "help" ? (
        <path d="M8 13.5S2 10 2 6a3 3 0 0 1 6-1 3 3 0 0 1 6 1c0 4-6 7.5-6 7.5z" />
      ) : (
        <path d="M2.5 13.5v-6h4v6M9.5 13.5v-11h4v11M1.5 13.5h13" />
      )}
    </svg>
  );
}

const s = stylex.create({
  list: { position: "relative", isolation: "isolate", display: "grid" },
  mark: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: -1,
    height: 0,
    opacity: 0,
    pointerEvents: "none",
    borderRadius: shape.radius,
    backgroundColor: color.select,
    transitionProperty: "transform, height",
    transitionDuration: motion.glide,
    transitionTimingFunction: motion.easeOut,
  },
  after: { marginTop: space.s1 },
  capClear: { marginBottom: `calc(-1 * ${space.s1})` },
  clear: {
    flexShrink: 0,
    minHeight: { default: "24px", [media.noHover]: layout.touch },
    minWidth: { default: null, [media.noHover]: layout.touch },
    paddingInline: "10px",
    marginInlineEnd: "-6px",
    fontSize: t.xs,
  },
  icon: {
    flexShrink: 0,
    width: "16px",
    height: "16px",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.25,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  },
  kind: { color: color.fg3 },
  // The words and what they open: on one line when both fit, what it opens under the words when
  // not, and always under them on a phone.
  text: {
    flex: 1,
    minWidth: 0,
    display: "flex",
    flexDirection: { default: "row", [media.phone]: "column" },
    flexWrap: "wrap",
    alignItems: { default: "baseline", [media.phone]: "flex-start" },
    justifyContent: "space-between",
    columnGap: space.s4,
    rowGap: space.s0,
  },
  q: { fontSize: t.md, color: color.fg, overflowWrap: "anywhere" },
  qRecent: { color: color.fg2 },
  opens: { fontSize: t.sm, color: color.fg3 },
  // The × to forget a search: shown on the chosen row where there is a pointer, on every row on touch.
  drop: {
    appearance: "none",
    flexShrink: 0,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: { default: "28px", [media.noHover]: layout.touch },
    height: { default: "28px", [media.noHover]: layout.touch },
    marginBlock: "-6px",
    marginInlineEnd: { default: "-4px", [media.noHover]: "-10px" },
    padding: 0,
    borderWidth: 0,
    // Above the option's own touch area (app.css grows every option's hit box with a ::before),
    // so a tap on × forgets the search instead of running it.
    position: "relative",
    zIndex: 1,
    borderRadius: shape.round,
    cornerShape: "round",
    backgroundColor: { default: "transparent", ":hover": color.raise },
    color: { default: color.fg3, ":hover": color.fg },
    cursor: "pointer",
  },
  dropIdle: { opacity: { default: 0, [media.noHover]: 1 } },
  // Not on a phone, where the keyboard leaves room for the searches alone.
  pages: { display: { default: "grid", [media.phone]: "none" }, gap: space.s1, marginTop: space.s1, paddingBottom: "4px" },
  links: { display: "flex", flexWrap: "wrap", gap: "6px", paddingInlineStart: "36px", paddingInlineEnd: "10px" },
  page: { minHeight: { default: "28px", [media.noHover]: layout.touch }, paddingInline: "12px" },
});
