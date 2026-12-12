// Empty-box suggestions: recent searches, one working example per kind, and quick page links.
import * as stylex from "@stylexjs/stylex";
import { useLayoutEffect, useRef, useState } from "react";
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
import { drop, dropAt, KindIcon as Icon } from "./Suggest";
const INSET = `calc(${space.s2} + ${space.s0})`;
const NUDGE = `calc(${space.s1} + ${space.s0})`;

export function Examples({ rows, anchor, active, onPick, onHover, onRemove, onClear, pages, onShown }: {
  rows: ExampleRow[]; anchor: HTMLElement; active: number;
  onPick: (row: ExampleRow) => void; onHover: (i: number) => void;
  onRemove: (q: string) => void; onClear: () => void;
  pages: { href: string; label: string }[]; onShown: (shown: boolean) => void;
}) {
  useLayoutEffect(() => { onShown(true); return () => onShown(false); }, [onShown]);
  const list = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const placed = useRef(false);

  useLayoutEffect(() => {
    const row = list.current?.querySelector<HTMLElement>(`#${EXAMPLES_ID}-${active}`);
    const h = mark.current;
    if (!h) return;
    if (!row || !list.current || active >= rows.length) {
      if (row) row.scrollIntoView({ block: "nearest" });
      h.style.opacity = "0";
      placed.current = false;
      return;
    }
    row.scrollIntoView({ block: "nearest" });
    const box = list.current.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    h.style.transitionProperty = placed.current ? "" : "none";
    h.style.transform = `translateY(${r.top - box.top}px)`;
    h.style.height = `${r.height}px`;
    h.style.opacity = "1";
    placed.current = true;
  }, [active, rows]);

  const [stacked, setStacked] = useState(false);
  useLayoutEffect(() => setStacked(false), [rows, anchor]);
  useLayoutEffect(() => {
    if (stacked || !list.current) return;
    const wrapped = [...list.current.querySelectorAll<HTMLElement>("[data-text]")].some(
      (el) => el.children.length > 1 && (el.children[1] as HTMLElement).offsetTop > (el.children[0] as HTMLElement).offsetTop + (el.children[0] as HTMLElement).offsetHeight / 2,
    );
    if (wrapped) setStacked(true);
  });

  const recent = rows.filter((x) => x.kind === "recent").length;
  const option = (x: ExampleRow, i: number) => (
    <div key={`${x.kind}:${x.q}`} id={`${EXAMPLES_ID}-${i}`} role="option" aria-selected={i === active}
      aria-keyshortcuts={x.kind === "recent" ? "Delete Shift+Delete" : undefined} {...stylex.props(drop.row)}
      onMouseDown={() => onPick(x)} onMouseMove={() => i !== active && onHover(i)}>
      <Icon kind={x.kind} />
      <span data-text="" {...stylex.props(s.text, stacked && s.textStacked)}>
        <span {...stylex.props(s.q, x.kind === "recent" && s.qRecent)}>{x.q}</span>
        {x.opens ? <span {...stylex.props(s.opens)}>{x.opens}</span> : null}
      </span>
      {x.kind === "recent" ? (
        <span aria-hidden="true" title={m.side_guide_remove()} data-remove={x.q}
          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); onRemove(x.q); }}
          {...stylex.props(s.drop, i !== active && s.dropIdle)}>
          <svg viewBox="0 0 16 16" {...stylex.props(s.icon)}><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></svg>
        </span>
      ) : null}
    </div>
  );

  return createPortal(
    <div role="region" aria-label={m.app_examples_region()} {...stylex.props(drop.box)} style={dropAt(anchor)} onMouseDown={(e) => e.preventDefault()}>
      {recent ? (
        <div {...stylex.props(drop.cap, drop.capIcon, s.capClear)}>
          <span aria-hidden="true">{m.app_ex_recent()}</span>
          <button type="button" tabIndex={-1} onMouseDown={onClear} {...stylex.props(part.btn, part.chip, s.clear)}>{m.side_guide_clear()}</button>
        </div>
      ) : null}
      <div ref={list} id={EXAMPLES_ID} role="listbox" aria-label={m.app_examples_label()} {...stylex.props(s.list)}>
        <div ref={mark} aria-hidden="true" {...stylex.props(s.mark)} />
        {recent ? <div role="group" aria-label={m.app_ex_recent()}>{rows.slice(0, recent).map(option)}</div> : null}
        <div role="group" aria-labelledby={`${EXAMPLES_ID}-try`} {...stylex.props(recent > 0 && s.after)}>
          <div role="presentation" {...stylex.props(drop.cap, drop.capIcon)}>
            <span id={`${EXAMPLES_ID}-try`}>{m.app_examples_try()}</span>
            <span aria-hidden="true" {...stylex.props(drop.keys)}>{m.app_examples_fills()}</span>
            <span aria-hidden="true" {...stylex.props(s.touchOnly)}>{m.app_examples_fills_touch()}</span>
          </div>
          {rows.slice(recent).map((x, i) => option(x, recent + i))}
        </div>
        <div role="group" aria-labelledby={`${EXAMPLES_ID}-pages`} {...stylex.props(s.pages)}>
          <div role="presentation" id={`${EXAMPLES_ID}-pages`} {...stylex.props(drop.cap, drop.capIcon)}>{m.app_examples_pages()}</div>
          <div role="presentation" {...stylex.props(s.links)}>
            {pages.map((p, j) => {
              const i = rows.length + j;
              return (
                <a key={p.href} id={`${EXAMPLES_ID}-${i}`} role="option" aria-selected={i === active} tabIndex={-1}
                  href={localHref(p.href)} onMouseMove={() => i !== active && onHover(i)}
                  {...stylex.props(part.btn, part.chip, s.page, i === active && part.on)}>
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

const s = stylex.create({
  list: { position: "relative", isolation: "isolate", display: "grid" },
  mark: { position: "absolute", top: 0, left: 0, right: 0, zIndex: -1, height: 0, opacity: 0, pointerEvents: "none", borderRadius: shape.radius, backgroundColor: color.select, transitionProperty: "transform, height", transitionDuration: motion.glide, transitionTimingFunction: motion.easeOut },
  after: { marginTop: space.s1 },
  capClear: { marginBottom: `calc(-1 * ${space.s1})` },
  clear: { flexShrink: 0, minHeight: layout.hit, paddingInline: INSET, marginInlineEnd: { default: `calc(-1 * ${NUDGE})`, [media.noHover]: 0 }, fontSize: t.xs },
  icon: { flexShrink: 0, width: space.s4, height: space.s4, fill: "none", stroke: "currentColor", strokeWidth: 1.25, strokeLinecap: "round", strokeLinejoin: "round" },
  text: { flex: 1, minWidth: 0, display: "flex", flexDirection: { default: "row", [media.phone]: "column" }, flexWrap: "wrap", alignItems: { default: "baseline", [media.phone]: "flex-start" }, justifyContent: "space-between", columnGap: space.s4, rowGap: space.s0 },
  textStacked: { flexDirection: "column", alignItems: "flex-start" },
  q: { fontSize: t.md, color: color.fg, overflowWrap: "anywhere" },
  qRecent: { color: color.fg2 },
  opens: { fontSize: t.sm, color: color.fg3 },
  drop: { appearance: "none", flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", width: { default: layout.rowCompact, [media.noHover]: layout.touch }, height: { default: layout.rowCompact, [media.noHover]: layout.touch }, marginBlock: `calc(-1 * ${NUDGE})`, marginInlineEnd: { default: `calc(-1 * ${space.s1})`, [media.noHover]: `calc(-1 * ${INSET})` }, padding: 0, borderWidth: 0, position: "relative", zIndex: 1, borderRadius: { default: shape.round, [media.noHover]: 0 }, cornerShape: "round", backgroundColor: { default: "transparent", ":hover": color.raise }, color: { default: color.fg3, ":hover": color.fg }, cursor: "pointer" },
  dropIdle: { opacity: { default: 0, [media.noHover]: 1 } },
  pages: { display: { default: "grid", [media.phone]: "none" }, gap: space.s1, marginTop: space.s1, paddingBottom: space.s1 },
  links: { display: "flex", flexWrap: "wrap", gap: NUDGE, paddingInlineStart: `calc(2 * ${INSET} + ${space.s4})` },
  page: { minHeight: { default: layout.rowCompact, [media.noHover]: layout.touch }, paddingInline: space.s3 },
  touchOnly: { display: { default: "none", [media.noHover]: "inline" }, fontWeight: t.w400 },
});
