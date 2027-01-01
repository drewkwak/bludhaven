// The workspace every dossier page stands in: a column on the left, the map as the stage in the
// middle, a column on the right. Each column scrolls on its own, so the stage never moves while you
// read. Two layouts:
//   "dossier" (a building or a place): the dossier left, connected records right; the middle column
//     scrolls, map first and the strip and charts under it. Narrower, the right column moves under the
//     stage and the page scrolls as one; on a phone everything stacks, dossier first.
//   "simple" (an answer on its own, ADR 0029): the answer left and the stage beside it, nothing right.
//   "pair" (compare): a dossier on each side, equal widths, and the middle fills the height (the map
//     takes what the strip leaves). On a phone everything stacks.
import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { Caption } from "./Caption";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { TopBar, type Crumb } from "../Page";
import { mark311 } from "../../../lib/pill311";
import { m } from "../../../paraglide/messages.js";

export function Workspace({ header, trail, left, leftLabel, mid, midLabel, right, rightLabel, layout: kind = "dossier", midFirst = false }: {
  /** The bar across the top; the dossier trail when absent. */
  header?: ReactNode;
  trail?: Crumb[];
  left: ReactNode;
  leftLabel?: string;
  mid: ReactNode;
  midLabel?: string;
  right: ReactNode;
  rightLabel: string;
  layout?: "dossier" | "pair" | "simple";
  /** A pair page with one home waiting for the second: on a phone the map and its add box come first. */
  midFirst?: boolean;
}) {
  const pair = kind === "pair";
  const simple = kind === "simple";
  // A pair page with nothing on the right (one home's answer, QA-208): two columns, no empty third.
  const one = pair && right == null;
  return (
    <div data-scroll="page" {...stylex.props(s.page, pair && s.pagePair)}>
      {header ?? <TopBar trail={trail ?? []} {...(trail?.length ? { about: trail.at(-1)!.label } : {})} />}
      <main {...stylex.props(s.grid, pair && s.gridPair, one && s.gridPairOne, one && midFirst && s.gridPairOneMid, simple && s.gridSimple)}>
        {leftLabel
          ? <aside aria-label={leftLabel} {...stylex.props(s.col, s.left, pair && s.colPair)}>{left}</aside>
          : <div {...stylex.props(s.col, s.left, pair && s.colPair)}>{left}</div>}
        <section aria-label={midLabel ?? m.bld_map()} {...stylex.props(s.col, s.mid, pair && s.midPair)}>{mid}</section>
        {simple || one ? null : <aside aria-label={rightLabel} {...stylex.props(s.col, s.right, pair && s.colPair, pair && s.rightPair)}>{right}</aside>}
      </main>
    </div>
  );
}

/** The middle column of a dossier: the map stage, then everything under it. */
export function MapColumn({ stage, children, phoneElsewhere }: { stage: ReactNode; children: ReactNode; phoneElsewhere?: boolean }) {
  return (
    <>
      {stage ? <div {...stylex.props(s.stage, phoneElsewhere && s.deskOnly)}>{stage}</div> : null}
      <div {...stylex.props(s.below)}>{children}</div>
    </>
  );
}

/**
 * The stage where a page puts it on a phone (higher up, inside the left column) instead of the middle
 * column; the page passes `phoneElsewhere` to MapColumn so only one shows at each width.
 */
export function PhoneStage({ children }: { children: ReactNode }) {
  return <div {...stylex.props(s.stage, s.phoneOnly)}>{children}</div>;
}

/** A block inside a workspace column: the same header line as a page section, tighter padding. */
export function Panel({ title, aside, caption, children, id }: { title: string; aside?: ReactNode; caption?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section {...stylex.props(s.blk)} aria-labelledby={id}>
      <h2 id={id} {...stylex.props(s.h2)}><span {...stylex.props(s.h2L)}>{mark311(title)}</span>{aside ? <span>{mark311(aside)}</span> : null}</h2>
      {mark311(children)}
      {caption ? <Caption>{mark311(caption)}</Caption> : null}
    </section>
  );
}

const s = stylex.create({
  // One column that can shrink: an implicit auto column grows to its widest child and pushes the page off a phone.
  // Wide, exactly the window: each column scrolls on its own. Narrower, the page is as tall as what it
  // holds and the document scrolls (data-scroll="page", app.css), so Back on a phone lands where you
  // were and the browser's toolbar tucks away as you read.
  page: { height: { default: "100%", [media.narrow]: "auto" }, minHeight: "100%", display: "grid", gridTemplateColumns: "minmax(0,1fr)", gridTemplateRows: { default: `${layout.cmd} auto minmax(0,1fr)`, [media.narrow]: "auto" },
    // Narrower, nothing here clips: the document clips sideways (app.css). A clipping box around the
    // sticky top bar and tab strip made them shake while an iPhone scrolled the page.
    overflowY: { default: "hidden", [media.narrow]: "visible" }, overflowX: { default: "hidden", [media.narrow]: "visible" }, backgroundColor: color.window, color: color.fg, fontSize: t.md, lineHeight: t.lh },
  // Below the wide layout the rows pack to the top: stretched to the window, a short page (compare
  // with no homes picked yet) gave its bar a third of the screen as empty space.
  pagePair: { gridTemplateRows: { default: `${layout.cmd} auto minmax(0,1fr)`, [media.narrow]: "auto", [media.phone]: "auto" }, overflowY: { default: "hidden", [media.narrow]: "visible", [media.phone]: "visible" }, overflowX: { default: "hidden", [media.narrow]: "visible", [media.phone]: "visible" },
    alignContent: { default: null, [media.narrow]: "start", [media.phone]: "start" } },
  // Below the wide layout the page scrolls as one column, so the grid and its columns take their
  // content's height: a 0 minimum let the rows shrink to the window and the columns drew over each other.
  // The columns are panes on the window, a gutter apart (edge to edge on a phone).
  // The last of the page's rows: the trail's line under the bar is empty (0 tall) when a page brings
  // its own bar (compare).
  grid: { display: "grid", minHeight: { default: 0, [media.narrow]: "auto" }, gridRow: { default: "3", [media.narrow]: "auto" },
    gap: { default: shape.gutter, [media.phone]: 0 }, paddingInline: { default: shape.gutter, [media.phone]: 0 }, paddingTop: { default: shape.gutter, [media.phone]: 0 }, paddingBottom: { default: shape.gutter, [media.phone]: 0 },
    gridTemplateColumns: { default: `${layout.dossier} minmax(0,1fr) ${layout.dossierNarrow}`, [media.narrow]: `${layout.dossierNarrow} minmax(0,1fr)`, [media.phone]: "minmax(0,1fr)" },
    gridTemplateRows: { default: "minmax(0,1fr)", [media.narrow]: "auto 1fr", [media.phone]: "auto" },
    gridTemplateAreas: { default: '"left mid right"', [media.narrow]: '"left mid" "left right"', [media.phone]: '"left" "mid" "right"' } },
  // Below the wide layout (a 1024 px laptop, a tablet) the map and verdict span the top and the two dossiers
  // sit side by side under them: three columns left the map 280 px wide and the month strip unreadable (Nov 30).
  gridPair: { minHeight: { default: 0, [media.narrow]: "auto", [media.phone]: "auto" },
    gridTemplateColumns: { default: `${layout.dossier} minmax(0,1fr) ${layout.dossier}`, [media.narrow]: "minmax(0,1fr) minmax(0,1fr)", [media.phone]: "minmax(0,1fr)" },
    gridTemplateRows: { default: "minmax(0,1fr)", [media.narrow]: "auto", [media.phone]: "auto" },
    // On a phone the verdict and the map come first, then each home's dossier (Nov 30: the verdict sat
    // under all of A's dossier, 2,400 px down).
    gridTemplateAreas: { default: '"left mid right"', [media.narrow]: '"mid mid" "left right"', [media.phone]: '"mid" "left" "right"' } },
  gridPairOne: { gridTemplateColumns: { default: `${layout.dossier} minmax(0,1fr)`, [media.phone]: "minmax(0,1fr)" },
    gridTemplateAreas: { default: '"left mid"', [media.phone]: '"left" "mid"' } },
  gridPairOneMid: { gridTemplateAreas: { default: '"left mid"', [media.phone]: '"mid" "left"' } },
  gridSimple: { gridTemplateColumns: { default: `minmax(${layout.dossier}, 32rem) minmax(0,1fr)`, [media.narrow]: `${layout.dossierNarrow} minmax(0,1fr)`, [media.phone]: "minmax(0,1fr)" },
    gridTemplateRows: { default: "minmax(0,1fr)", [media.narrow]: "auto", [media.phone]: "auto" },
    gridTemplateAreas: { default: '"left mid"', [media.phone]: '"left" "mid"' } },
  col: { minWidth: 0, minHeight: { default: 0, [media.narrow]: "auto" }, overflowY: { default: "auto", [media.narrow]: "visible" },
    // A column scrolls up and down only: overflow-y auto alone made overflow-x auto too, so one wide line
    // let the whole panel slide sideways and cut off its left edge. Narrower, the document scrolls and
    // clips sideways itself (app.css); a clip here shook the sticky tab strip on an iPhone.
    overflowX: { default: "hidden", [media.narrow]: "visible" }, overscrollBehaviorY: "contain", scrollbarWidth: "thin" },
  colPair: { minHeight: { default: 0, [media.narrow]: "auto", [media.phone]: "auto" }, overflowY: { default: "auto", [media.narrow]: "visible", [media.phone]: "visible" },
    overflowX: { default: "hidden", [media.narrow]: "visible", [media.phone]: "visible" } },
  left: { gridArea: "left", display: "flex", flexDirection: "column", backgroundColor: color.panel, borderRadius: { default: shape.radiusLg, [media.phone]: 0 }, boxShadow: { default: depth.pane, [media.phone]: null } },
  mid: { gridArea: "mid", backgroundColor: color.void, borderRadius: { default: shape.radiusLg, [media.phone]: 0 }, boxShadow: { default: depth.pane, [media.phone]: null } },
  // 1fr, not minmax(0, 1fr): the map and the verdict above it keep their height and the column scrolls,
  // rather than the map sliding over the month strip.
  midPair: { position: "relative", display: "grid", gridTemplateRows: "1fr auto", overflowY: { default: "auto", [media.narrow]: "visible", [media.phone]: "visible" },
    minHeight: { default: 0, [media.narrow]: "auto", [media.phone]: "auto" } },
  right: { gridArea: "right", backgroundColor: color.panel, borderRadius: { default: shape.radiusLg, [media.phone]: 0 }, boxShadow: { default: depth.pane, [media.phone]: null } },
  rightPair: {},
  deskOnly: { display: { default: null, [media.phone]: "none" } },
  phoneOnly: { display: { default: "none", [media.phone]: "block" } },
  stage: { position: "relative", overflow: "hidden", height: { default: "clamp(320px, 52vh, 640px)", [media.phone]: "clamp(300px, 52vh, 440px)" }, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  below: { backgroundColor: color.panel },
  blk: { paddingBlock: "16px", paddingInline: "20px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  h2: { marginTop: 0, marginBottom: "10px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3, display: "flex", justifyContent: "space-between", gap: "12px",
    fontVariantNumeric: "tabular-nums",
    // A link to a section (#stabilized) lands with its heading clear of the sticky top bar (QA-281).
    scrollMarginTop: { default: space.s5, [media.narrow]: `calc(${layout.cmd} + ${space.s5})` } },
  h2L: { color: color.fg, fontWeight: t.w500 },
});
