// The dossier workspace: the dossier on the left, the map as the stage in the middle with the
// month-by-month strip under it, and the connected things on the right. Each column scrolls on its
// own, so the stage never moves while you read. On a narrower screen the right column moves under
// the stage and the page scrolls as one; on a phone everything stacks, dossier first. The compare page uses the same frame with a dossier on each side.
import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { TopBar, type Crumb } from "../Page";

export function Workspace({ trail, dossier, stage, below, side, label }: {
  trail: Crumb[];
  /** Left column: identity, lede, the report card. */
  dossier: ReactNode;
  /** The picture at the top of the middle column (a map). */
  stage: ReactNode;
  /** Under the stage: the strip, then charts. */
  below: ReactNode;
  /** Right column. */
  side: ReactNode;
  /** What the side column holds, for its landmark. */
  label: string;
}) {
  return (
    <div {...stylex.props(s.page)}>
      <TopBar trail={trail} />
      <main {...stylex.props(s.grid)}>
        <div {...stylex.props(s.dossier)}>{dossier}</div>
        <div {...stylex.props(s.mid)}>
          <div {...stylex.props(s.stage)}>{stage}</div>
          <div {...stylex.props(s.below)}>{below}</div>
        </div>
        <aside aria-label={label} {...stylex.props(s.side)}>{side}</aside>
      </main>
    </div>
  );
}

/** A block inside a workspace column: the same header line as a page section, tighter padding. */
export function Panel({ title, aside, caption, children, id }: { title: string; aside?: ReactNode; caption?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section {...stylex.props(s.blk)} aria-labelledby={id}>
      <h2 id={id} {...stylex.props(s.h2)}><span {...stylex.props(s.h2L)}>{title}</span>{aside ? <span>{aside}</span> : null}</h2>
      {children}
      {caption ? <p {...stylex.props(s.cap)}>{caption}</p> : null}
    </section>
  );
}

const col = { minWidth: 0, overflowY: { default: "auto", [media.narrow]: "visible" }, overscrollBehavior: "contain" } as const;

const s = stylex.create({
  page: { height: "100%", display: "grid", gridTemplateRows: { default: `${layout.cmd} minmax(0,1fr)`, [media.narrow]: "auto" },
    overflow: { default: "hidden", [media.narrow]: "auto" }, backgroundColor: color.panel, color: color.fg },
  grid: { display: "grid", minHeight: 0,
    gridTemplateColumns: { default: `${layout.dossier} minmax(0,1fr) ${layout.dossierNarrow}`, [media.narrow]: `${layout.dossierNarrow} minmax(0,1fr)`, [media.phone]: "minmax(0,1fr)" },
    gridTemplateRows: { default: "minmax(0,1fr)", [media.narrow]: "auto 1fr", [media.phone]: "auto" },
    gridTemplateAreas: { default: '"dossier mid side"', [media.narrow]: '"dossier mid" "dossier side"', [media.phone]: '"dossier" "mid" "side"' } },
  dossier: { ...col, gridArea: "dossier", borderRight: { default: `1px solid ${color.rule}`, [media.phone]: "none" }, display: "flex", flexDirection: "column" },
  mid: { ...col, gridArea: "mid", backgroundColor: color.void },
  side: { ...col, gridArea: "side", borderLeft: { default: `1px solid ${color.rule}`, [media.narrow]: "none" }, backgroundColor: color.panel },
  stage: { position: "relative", overflow: "hidden", height: { default: "clamp(320px, 52vh, 640px)", [media.phone]: "300px" }, borderBottom: `1px solid ${color.rule}` },
  below: { backgroundColor: color.panel, minHeight: "100%" },
  blk: { paddingBlock: "16px", paddingInline: "20px", borderBottom: `1px solid ${color.rule}` },
  h2: { marginTop: 0, marginBottom: "10px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3, display: "flex", justifyContent: "space-between", gap: "12px",
    fontVariantNumeric: "tabular-nums" },
  h2L: { color: color.fg, fontWeight: t.w500 },
  cap: { marginTop: "10px", marginBottom: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
