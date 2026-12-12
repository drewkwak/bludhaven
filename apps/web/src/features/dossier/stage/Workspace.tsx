// Workspace layout + shared stage chrome: Caption, ReportCard, Worth, PanMap, Panel, MapColumn, PhoneStage.
import * as stylex from "@stylexjs/stylex";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { TopBar, type Crumb } from "../Page";
import { mark311 } from "../../../lib/pill311";
import { m } from "../../../paraglide/messages.js";

export function Workspace({ header, trail, left, leftLabel, mid, midLabel, right, rightLabel, layout: kind = "dossier", midFirst = false }: {
  header?: ReactNode; trail?: Crumb[]; left: ReactNode; leftLabel?: string; mid: ReactNode; midLabel?: string;
  right: ReactNode; rightLabel: string; layout?: "dossier" | "pair" | "simple"; midFirst?: boolean;
}) {
  const pair = kind === "pair", simple = kind === "simple", one = pair && right == null;
  return (
    <div {...stylex.props(s.page, pair && s.pagePair)}>
      {header ?? <TopBar trail={trail ?? []} {...(trail?.length ? { about: trail.at(-1)!.label } : {})} />}
      <main {...stylex.props(s.grid, pair && s.gridPair, one && s.gridPairOne, one && midFirst && s.gridPairOneMid, simple && s.gridSimple)}>
        {leftLabel
          ? <aside aria-label={leftLabel} {...stylex.props(s.col, s.left, pair && s.colPair)}>{left}</aside>
          : <div {...stylex.props(s.col, s.left, pair && s.colPair)}>{left}</div>}
        <section aria-label={midLabel ?? m.bld_map()} {...stylex.props(s.col, s.mid, pair && s.midPair)}>{mid}</section>
        {simple || one ? null : <aside aria-label={rightLabel} {...stylex.props(s.col, s.right, pair && s.colPair)}>{right}</aside>}
      </main>
    </div>
  );
}

export function MapColumn({ stage, children, phoneElsewhere }: { stage: ReactNode; children: ReactNode; phoneElsewhere?: boolean }) {
  return (
    <>
      {stage ? <div {...stylex.props(s.stage, phoneElsewhere && s.deskOnly)}>{stage}</div> : null}
      <div {...stylex.props(s.below)}>{children}</div>
    </>
  );
}

export const PhoneStage = ({ children }: { children: ReactNode }) => <div {...stylex.props(s.stage, s.phoneOnly)}>{children}</div>;

export function Caption({ children }: { children: ReactNode }) {
  const p = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false), [long, setLong] = useState(false);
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
      <p ref={p} {...stylex.props(s.cap, !open && s.capShut)}>{children}</p>
      {long || open ? (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} {...stylex.props(s.capBtn)}>
          {open ? m.bld_cap_less() : m.bld_cap_more()}
        </button>
      ) : null}
    </div>
  );
}

export function Panel({ title, aside, caption, children, id }: { title: string; aside?: ReactNode; caption?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section {...stylex.props(s.blk)} aria-labelledby={id}>
      <h2 id={id} {...stylex.props(s.h2)}><span {...stylex.props(s.h2L)}>{mark311(title)}</span>{aside ? <span>{mark311(aside)}</span> : null}</h2>
      {mark311(children)}
      {caption ? <Caption>{mark311(caption)}</Caption> : null}
    </section>
  );
}

export interface CardRow { q: string; a: ReactNode; sub?: ReactNode; bad?: boolean; dim?: boolean }

export function ReportCard({ title, aside, rows, id }: { title: string; aside?: ReactNode; rows: CardRow[]; id: string }) {
  if (!rows.length) return null;
  return (
    <section aria-labelledby={id} {...stylex.props(s.card)}>
      <h2 id={id} {...stylex.props(s.h)}><span {...stylex.props(s.h2L)}>{title}</span>{aside ? <span>{aside}</span> : null}</h2>
      <dl {...stylex.props(s.qs)}>
        {rows.map((q) => (
          <div key={q.q} {...stylex.props(s.q)}>
            <dt {...stylex.props(s.ql)}>{q.q}</dt>
            <dd {...stylex.props(s.qa, q.bad && s.bad, q.dim && s.dim)}>{q.a}</dd>
            {q.sub ? <dd {...stylex.props(s.sub)}>{q.sub}</dd> : null}
          </div>
        ))}
      </dl>
    </section>
  );
}

const s = stylex.create({
  page: { height: "100%", display: "grid", gridTemplateColumns: "minmax(0,1fr)", gridTemplateRows: { default: `${layout.cmd} auto minmax(0,1fr)`, [media.narrow]: "auto" }, overflowY: { default: "hidden", [media.narrow]: "auto" }, overflowX: "hidden", backgroundColor: color.window, color: color.fg, fontSize: t.md, lineHeight: t.lh },
  pagePair: { gridTemplateRows: { default: `${layout.cmd} auto minmax(0,1fr)`, [media.narrow]: "auto", [media.phone]: "auto" }, overflowY: { default: "hidden", [media.narrow]: "auto", [media.phone]: "auto" }, overflowX: "hidden", alignContent: { default: null, [media.narrow]: "start", [media.phone]: "start" } },
  grid: { display: "grid", minHeight: { default: 0, [media.narrow]: "auto" }, gridRow: { default: "3", [media.narrow]: "auto" }, gap: { default: shape.gutter, [media.phone]: 0 }, paddingInline: { default: shape.gutter, [media.phone]: 0 }, paddingBlock: { default: shape.gutter, [media.phone]: 0 }, gridTemplateColumns: { default: `${layout.dossier} minmax(0,1fr) ${layout.dossierNarrow}`, [media.narrow]: `${layout.dossierNarrow} minmax(0,1fr)`, [media.phone]: "minmax(0,1fr)" }, gridTemplateRows: { default: "minmax(0,1fr)", [media.narrow]: "auto 1fr", [media.phone]: "auto" }, gridTemplateAreas: { default: '"left mid right"', [media.narrow]: '"left mid" "left right"', [media.phone]: '"left" "mid" "right"' } },
  gridPair: { minHeight: { default: 0, [media.narrow]: "auto", [media.phone]: "auto" }, gridTemplateColumns: { default: `${layout.dossier} minmax(0,1fr) ${layout.dossier}`, [media.narrow]: "minmax(0,1fr) minmax(0,1fr)", [media.phone]: "minmax(0,1fr)" }, gridTemplateRows: { default: "minmax(0,1fr)", [media.narrow]: "auto", [media.phone]: "auto" }, gridTemplateAreas: { default: '"left mid right"', [media.narrow]: '"mid mid" "left right"', [media.phone]: '"mid" "left" "right"' } },
  gridPairOne: { gridTemplateColumns: { default: `${layout.dossier} minmax(0,1fr)`, [media.phone]: "minmax(0,1fr)" }, gridTemplateAreas: { default: '"left mid"', [media.phone]: '"left" "mid"' } },
  gridPairOneMid: { gridTemplateAreas: { default: '"left mid"', [media.phone]: '"mid" "left"' } },
  gridSimple: { gridTemplateColumns: { default: `minmax(${layout.dossier}, 32rem) minmax(0,1fr)`, [media.narrow]: `${layout.dossierNarrow} minmax(0,1fr)`, [media.phone]: "minmax(0,1fr)" }, gridTemplateRows: { default: "minmax(0,1fr)", [media.narrow]: "auto", [media.phone]: "auto" }, gridTemplateAreas: { default: '"left mid"', [media.phone]: '"left" "mid"' } },
  col: { minWidth: 0, minHeight: { default: 0, [media.narrow]: "auto" }, overflowY: { default: "auto", [media.narrow]: "visible" }, overflowX: { default: "hidden", [media.narrow]: "clip" }, overscrollBehaviorY: "contain", scrollbarWidth: "thin" },
  colPair: { minHeight: { default: 0, [media.narrow]: "auto", [media.phone]: "auto" }, overflowY: { default: "auto", [media.narrow]: "visible", [media.phone]: "visible" }, overflowX: { default: "hidden", [media.narrow]: "clip", [media.phone]: "clip" } },
  left: { gridArea: "left", display: "flex", flexDirection: "column", backgroundColor: color.panel, borderRadius: { default: shape.radiusLg, [media.phone]: 0 }, boxShadow: { default: depth.pane, [media.phone]: null } },
  mid: { gridArea: "mid", backgroundColor: color.void, borderRadius: { default: shape.radiusLg, [media.phone]: 0 }, boxShadow: { default: depth.pane, [media.phone]: null } },
  midPair: { position: "relative", display: "grid", gridTemplateRows: "1fr auto", overflowY: { default: "auto", [media.narrow]: "visible", [media.phone]: "visible" }, minHeight: { default: 0, [media.narrow]: "auto", [media.phone]: "auto" } },
  right: { gridArea: "right", backgroundColor: color.panel, borderRadius: { default: shape.radiusLg, [media.phone]: 0 }, boxShadow: { default: depth.pane, [media.phone]: null } },
  deskOnly: { display: { default: null, [media.phone]: "none" } },
  phoneOnly: { display: { default: "none", [media.phone]: "block" } },
  stage: { position: "relative", overflow: "hidden", height: { default: "clamp(320px, 52vh, 640px)", [media.phone]: "clamp(300px, 52vh, 440px)" }, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  below: { backgroundColor: color.panel },
  blk: { paddingBlock: "16px", paddingInline: "20px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  h2: { marginTop: 0, marginBottom: "10px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3, display: "flex", justifyContent: "space-between", gap: "12px", fontVariantNumeric: "tabular-nums", scrollMarginTop: { default: space.s5, [media.narrow]: `calc(${layout.cmd} + ${space.s5})` } },
  h2L: { color: color.fg, fontWeight: t.w500 },
  capRow: { display: "flex", alignItems: "baseline", gap: "8px", marginTop: "10px" },
  cap: { flex: "1 1 0", minWidth: 0, margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  capShut: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  capBtn: { flexShrink: 0, padding: 0, borderWidth: 0, borderStyle: "none", backgroundColor: "transparent", color: color.fg2, fontSize: t.sm, cursor: "pointer", textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  card: { paddingTop: "12px", paddingBottom: "4px", paddingInline: "24px" },
  h: { margin: 0, display: "flex", justifyContent: "space-between", gap: "12px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3 },
  qs: { margin: 0 },
  q: { display: "grid", gridTemplateColumns: "auto minmax(0,1fr)", alignItems: "baseline", columnGap: "12px", rowGap: "2px", paddingBlock: "9px", borderBottomWidth: { default: "1px", ":last-child": 0 }, borderBottomStyle: "solid", borderBottomColor: color.rule },
  ql: { color: color.fg3, fontSize: t.sm },
  qa: { margin: 0, textAlign: "right", fontSize: t.md, fontWeight: t.w500, color: color.fg, fontVariantNumeric: "tabular-nums" },
  bad: { color: color.danger, fontWeight: t.w600 },
  dim: { color: color.fg2, fontWeight: t.w400 },
  sub: { margin: 0, gridColumn: "1 / -1", fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
