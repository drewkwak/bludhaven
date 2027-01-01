// The building page at a glance (layout A, Nov 30): six squares, one line each, colored by how much
// it matters, then tabs that show one group's detail at a time. Every group's detail is rendered and
// the others hidden, so a link to a section in another group (a headline's "#subway", a count's
// "#lane-hpdviol") opens that group first and then scrolls to it.
import * as stylex from "@stylexjs/stylex";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useSlide } from "@bludhaven/ui";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import type { Glance, GroupKey } from "./glance";
import type { Tone } from "./headlines";
import { m } from "../../paraglide/messages.js";

export function GlanceTabs({
  groups,
  panels,
  first,
  slot,
}: {
  groups: Glance[];
  panels: Record<GroupKey, ReactNode>;
  first: GroupKey;
  /** Between the squares and the tabs: the 3D stage on a phone. */
  slot?: ReactNode;
}) {
  const [on, setOn] = useState<GroupKey>(first);
  const tabs = useRef<HTMLDivElement>(null);
  const slide = useSlide();
  const pick = useCallback((k: GroupKey, scroll: boolean) => {
    setOn(k);
    if (scroll) requestAnimationFrame(() => tabs.current?.scrollIntoView({ block: "nearest" }));
  }, []);
  // A link to something inside a hidden group opens that group, then scrolls to it.
  useEffect(() => {
    const go = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (!id) return;
      const el = document.getElementById(id);
      const g = el?.closest<HTMLElement>("[data-group]")?.dataset.group as GroupKey | undefined;
      if (!el || !g) return;
      setOn(g);
      requestAnimationFrame(() => el.scrollIntoView({ block: "start" }));
    };
    go();
    addEventListener("hashchange", go);
    return () => removeEventListener("hashchange", go);
  }, []);
  // Left and right arrows move between tabs, as tab lists do.
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = groups.findIndex((g) => g.key === on);
    const n = groups[(i + (e.key === "ArrowRight" ? 1 : groups.length - 1)) % groups.length]!.key;
    setOn(n);
    document.getElementById(`tab-${n}`)?.focus();
    e.preventDefault();
  };
  return (
    <section aria-label={m.bld_at_glance()} {...stylex.props(s.wrap)}>
      <div {...stylex.props(s.grid)}>
        {groups.map((g, i) => (
          <button
            key={g.key}
            type="button"
            aria-controls={`group-${g.key}`}
            aria-pressed={on === g.key}
            onClick={() => pick(g.key, true)}
            {...stylex.props(s.sq, on === g.key && s.sqOn, groups.length % 2 === 1 && i === groups.length - 1 && s.sqWide)}
          >
            <span {...stylex.props(s.k)}>
              <i aria-hidden="true" {...stylex.props(s.dot, g.tone && DOT[g.tone])} />
              {g.label}
            </span>
            <span {...stylex.props(s.v, g.tone == null && s.vQuiet)}>{g.line}</span>
          </button>
        ))}
      </div>
      {slot}
      <div ref={(el) => { tabs.current = el; slide.ref(el); }} role="tablist" aria-label={m.bld_details()} onKeyDown={onKey} {...stylex.props(slide.box, s.tabs)}>
        {slide.mark}
        {groups.map((g) => (
          <button
            key={g.key}
            id={`tab-${g.key}`}
            type="button"
            role="tab"
            aria-selected={on === g.key}
            aria-controls={`group-${g.key}`}
            tabIndex={on === g.key ? 0 : -1}
            onClick={() => pick(g.key, false)}
            {...stylex.props(s.tab, on === g.key && s.tabOn)}
          >
            {g.label}
          </button>
        ))}
      </div>
      {groups.map((g) => (
        <div
          key={g.key}
          id={`group-${g.key}`}
          data-group={g.key}
          role="tabpanel"
          aria-labelledby={`tab-${g.key}`}
          hidden={on !== g.key}
          {...stylex.props(s.panel, on !== g.key && s.shut)}
        >
          {panels[g.key]}
        </div>
      ))}
    </section>
  );
}

const s = stylex.create({
  wrap: { display: "flex", flexDirection: "column" },
  // Two cards a row in the dossier column, each a small raised tile with its status dot.
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0,1fr))",
    gap: "6px",
    paddingInline: space.s4,
    paddingBlock: space.s2,
  },
  sq: {
    display: "flex",
    flexDirection: "column",
    gap: space.s0,
    minWidth: 0,
    minHeight: layout.touch,
    paddingBlock: space.s2,
    paddingInline: space.s3,
    borderRadius: shape.radiusMd,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge,
    boxShadow: depth.card,
    backgroundColor: { default: color.well, [media.hover]: { default: color.well, ":hover": color.raise } },
    transitionProperty: "background-color, border-color, scale",
    transitionDuration: motion.press,
    color: color.fg,
    font: "inherit",
    textAlign: "left",
    cursor: "pointer",
    outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` },
    outlineOffset: "-2px",
  },
  // An odd square out (a lot with no homes has no Rent square) spans the row, not beside an empty cell.
  sqWide: { gridColumn: "1 / -1" },
  sqOn: { backgroundColor: color.select, borderColor: color.edge2, boxShadow: depth.lift },
  k: {
    display: "flex",
    alignItems: "center",
    fontSize: t.xs,
    fontWeight: t.w600,
    "::first-letter": { textTransform: "uppercase" },
    color: color.fg,
    gap: "7px",
  },
  dot: { flex: "none", width: "7px", height: "7px", borderRadius: "50%", cornerShape: "round", backgroundColor: color.fg3 },
  v: { fontSize: t.sm, lineHeight: t.lh, color: color.fg, overflowWrap: "anywhere" },
  vQuiet: { color: color.fg2 },
  // The tabs wrap to a second row on a narrow phone rather than scroll sideways.
  tabs: {
    display: "flex",
    flexWrap: "wrap",
    gap: 0,
    paddingInline: space.s3,
    paddingBlock: space.s2,
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    backgroundColor: color.panel,
    position: "sticky",
    // Where the whole page scrolls (a laptop, a phone), under the top bar rather than behind it.
    top: { default: 0, [media.narrow]: layout.cmd },
    zIndex: 1,
  },
  tab: {
    flex: "none",
    minHeight: { default: "30px", [media.noHover]: "36px" },
    paddingInline: "9px",
    borderWidth: 0,
    borderRadius: shape.round, cornerShape: "round",
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    font: "inherit",
    fontSize: t.sm,
    color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg } },
    whiteSpace: "nowrap",
    cursor: "pointer",
    outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` },
    outlineOffset: "-2px",
  },
  // The chosen tab's fill is the slide mark (useSlide), which travels from tab to tab.
  tabOn: { color: color.fg, backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": "transparent" } }, fontWeight: t.w500 },
  panel: { display: "flex", flexDirection: "column" },
  // The class would otherwise outrank the hidden attribute.
  shut: { display: "none" },
});

const DOT: Record<Tone, ReturnType<typeof stylex.create>[string]> = stylex.create({
  worse: { backgroundColor: color.worse, boxShadow: `0 0 0 3px ${color.worseTint}` },
  typical: { backgroundColor: color.typical, boxShadow: `0 0 0 3px ${color.typicalTint}` },
  better: { backgroundColor: color.better, boxShadow: `0 0 0 3px ${color.betterTint}` },
});
