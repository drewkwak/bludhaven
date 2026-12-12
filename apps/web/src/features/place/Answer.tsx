// Shared frame and kit for every answer Ask gives on its own (design canvas B, "Instrument"):
// kicker, headline, lede, rows with distribution Rail, notes, next chips, WorthKnowing, and loaders.
import { useContext, useEffect, useState, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { NO_VALUE, type Cube, type EntityRef, type LayerId, type StandoutLevel } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import { groupName } from "../../lib/ntaName";
import { pubJson } from "../../lib/pub";
import { railAt, type RailScale } from "../../lib/rail";
import { mark311 } from "../../lib/pill311";
import { intlLocale, localHref } from "../../lib/i18n";
import { AnswerMarks } from "../../lib/answerMap";
import { useMarkRow, useRowHover } from "../../lib/answerPaint";
import { loadStandouts, shownOf, standoutFacts, standoutSentence } from "../../lib/standouts";
import { track } from "../analytics/lazy";
import type { Nav } from "../shell/Workspace";
import { m } from "../../paraglide/messages.js";

export interface Next { label: string; go: () => void }
export const BORO_NAMES = ["", "Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"] as const;
export const BIG = { big: (c: ReactNode) => <span {...stylex.props(s.bigV)}>{c}</span> };

export function Answer({ label, kick, headline, lede, note, next, children }: { label: string; kick: string; headline?: ReactNode; lede?: ReactNode; note?: ReactNode; next?: Next[]; children?: ReactNode }) {
  return (
    <section aria-label={label} {...stylex.props(s.panel)}>
      <p {...stylex.props(s.kick)}>{mark311(kick)}</p>
      {headline ? <h2 {...stylex.props(s.headline)}>{mark311(headline)}</h2> : null}
      {lede ? <p {...stylex.props(s.lede)}>{mark311(lede)}</p> : null}
      {mark311(children)}
      {note ? <p {...stylex.props(s.note)}>{mark311(note)}</p> : null}
      {next?.length ? (
        <div role="group" aria-label={m.pl_next_questions()} {...stylex.props(s.next)}>
          {next.map((n) => <button key={n.label} type="button" onClick={n.go} {...stylex.props(s.chip)}>{n.label}</button>)}
        </div>
      ) : null}
    </section>
  );
}

/** One value against every place: faint ticks at even quantiles, the median's notch, this place's mark. */
export function Rail({ scale, value, strong, title }: { scale: RailScale; value: number; strong?: boolean; title: string }) {
  const at = railAt(scale.max, value);
  return (
    <svg viewBox="0 0 100 16" preserveAspectRatio="none" role="img" aria-label={title} {...stylex.props(s.rail)}>
      <title>{title}</title>
      <path d="M0 8H100" {...stylex.props(s.axis)} />
      <path d={scale.path} {...stylex.props(s.tick)} />
      <path d={`M${scale.median} 3V13`} {...stylex.props(s.median)} />
      <path d={`M${at} 2V14`} {...stylex.props(s.mark, strong && s.markStrong)} />
    </svg>
  );
}

export const num = (v: number) => (v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString(intlLocale()));
export const rateFmt = (v: number | null) => (v == null ? "–" : v === 0 ? "0" : v < 1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString(intlLocale()));
export const ntaName = (places: Places | undefined, id: string) => places?.nta[id]?.[0] ?? id;
export const goNta = (nav: Nav, dataset: LayerId, id: string, extra?: Partial<Parameters<Nav>[0]>) =>
  nav({ layers: [dataset, "boro"], sel: [`nta:${id}`], level: "nta", rank: undefined, steps: [], query: undefined, ...extra }, { push: true });

export const cellAt = (c: Cube, year: number, i: number, scale = 1) => {
  const v = c.years.find((y) => y.year === year)?.value[i];
  return v == null || v === NO_VALUE ? null : v * scale;
};

export function sumCube(c: Cube, year: number, pos: number[] | null, scale: number) {
  const v = c.years.find((y) => y.year === year)?.value;
  if (!v) return 0;
  let n = 0;
  if (pos) for (const i of pos) { const x = v[i]; if (x != null && x !== NO_VALUE) n += x; }
  else for (const x of v) if (x !== NO_VALUE) n += x;
  return n * scale;
}

/** Shared mark-list state: expands full list when a map mark past `initial` is picked. */
export function useMarkExpand(initial: number) {
  const [all, setAll] = useState(false);
  const mk = useMarkRow();
  const picked = useContext(AnswerMarks).picked;
  useEffect(() => { if (picked && picked.i >= initial) setAll(true); }, [picked, initial]);
  return { mk, all, setAll };
}

export interface StatCell { val: ReactNode; sub?: ReactNode; strong?: boolean }
export interface RankItem {
  key: string; name: ReactNode; sub?: ReactNode; sub2?: ReactNode;
  val?: ReactNode; rail?: { scale: RailScale; value: number; title: string };
  cells?: StatCell[]; extra?: ReactNode; strong?: boolean; wrapSub?: boolean;
  onClick?: () => void; href?: string; hoverId?: string; lit?: boolean; detail?: ReactNode; rowProps?: Record<string, unknown>;
}

export function RankedList({ items, cols, numbered = true, heading, headers, ariaLabel, hoverable = false }: {
  items: RankItem[]; cols?: string; numbered?: boolean; heading?: ReactNode; headers?: { label?: ReactNode; end?: boolean }[]; ariaLabel?: string; hoverable?: boolean;
}) {
  const hover = useRowHover();
  if (!items.length) return null;
  const tpl = cols ?? (numbered ? "20px minmax(0,1fr) 112px" : "minmax(0,1fr) 112px");
  return (
    <>
      {heading ? <p {...stylex.props(s.kick, s.listHead)}>{heading}</p> : null}
      {headers ? (
        <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: tpl }}>
          {headers.map((h, idx) => <span key={idx} {...stylex.props(h.label ? s.hcol : undefined, h.end && s.end)}>{h.label ?? null}</span>)}
        </div>
      ) : null}
      <ol {...stylex.props(s.rows)} aria-label={ariaLabel}>
        {items.map((r, i) => {
          const inner = (
            <>
              {numbered ? <span {...stylex.props(s.n, r.lit && s.nLit)}>{i + 1}</span> : null}
              <span {...stylex.props(s.who)}>
                <span {...stylex.props(s.name, r.strong && s.strong)}>{r.name}</span>
                {r.sub ? <span {...stylex.props(s.sub, r.wrapSub && s.subWrap)}>{r.sub}</span> : null}
                {r.sub2 ? <span {...stylex.props(s.sub, r.wrapSub && s.subWrap)}>{r.sub2}</span> : null}
              </span>
              {r.extra ?? null}
              {r.rail ? (
                <span {...stylex.props(s.cell)}>
                  {r.val != null ? <span {...stylex.props(s.val, r.strong && s.strong)}>{r.val}</span> : null}
                  <Rail scale={r.rail.scale} value={r.rail.value} strong={r.strong} title={r.rail.title} />
                </span>
              ) : r.cells ? r.cells.map((c, ci) => (
                <span key={ci} {...stylex.props(s.cell)}>
                  <span {...stylex.props(s.val, c.strong && s.strong)}>{c.val}</span>
                  {c.sub ? <span {...stylex.props(s.sub, s.end)}>{c.sub}</span> : null}
                </span>
              )) : r.val != null ? <span {...stylex.props(s.val, r.strong && s.strong)}>{r.val}</span> : null}
            </>
          );
          const hv = hoverable && r.hoverId ? hover(r.hoverId) : undefined;
          const rowEl = r.href
            ? <a href={localHref(r.href)} {...hv} {...r.rowProps} {...stylex.props(s.row, s.anchor, r.lit && s.lit)} style={{ gridTemplateColumns: tpl }}>{inner}</a>
            : r.onClick || r.rowProps
              ? <button type="button" onClick={r.onClick} {...hv} {...r.rowProps} {...stylex.props(s.row, s.button, r.lit && s.lit)} style={{ gridTemplateColumns: tpl }}>{inner}</button>
              : <div {...hv} {...stylex.props(s.row, r.lit && s.lit)} style={{ gridTemplateColumns: tpl }}>{inner}</div>;
          return <li key={r.key}>{rowEl}{r.detail ?? null}</li>;
        })}
      </ol>
    </>
  );
}

export function StatRow({ item, cols }: { item: RankItem; cols: string }) {
  return <RankedList items={[item]} cols={cols} numbered={false} />;
}

export function ntasOf(at: readonly EntityRef[], places: Places | undefined): string[] | undefined {
  const e = at[0];
  if (!e || e.kind === "city") return undefined;
  if (e.kind === "nta") return at.map((x) => x.id);
  if (e.kind === "borough" && places) {
    const name = places.borough[e.id]?.[0];
    return Object.entries(places.nta).filter(([, v]) => v[1] === name).map(([k]) => k);
  }
  return undefined;
}

export function placeName(at: readonly EntityRef[], places: Places | undefined): string {
  const e = at[0];
  if (!e || e.kind === "city") return "the city";
  if (e.kind === "borough") return places?.borough[e.id]?.[0] ?? e.id;
  return groupName(at.map((x) => ntaName(places, x.id)));
}

export function useManifestFile<T>(boot: Boot, dataset: string, fileKey: string, deps: readonly unknown[] = []): T | null | undefined {
  return useAsync(async () => {
    const path = (await loadManifest(boot.root, boot.datasets, dataset))?.files?.[fileKey];
    return path ? pubJson<T>(path).catch(() => null) : null;
  }, [dataset, fileKey, ...deps]).data;
}

export async function loadCubeSlice(boot: Boot, dataset: string, cubeKey: string) {
  const man = await loadManifest(boot.root, boot.datasets, dataset);
  const entry = man?.cubes[cubeKey], path = entry && (entry.series.nominal ?? Object.values(entry.series)[0]);
  if (!man || !entry || !path) return null;
  const [ids, cube] = await Promise.all([loadIds(entry.ids), loadCube(path)]);
  const scale = entry.scale ?? 1;
  return { man, entry, ids, cube, scale, vals: (yi: number) => Array.from(cube.years[yi]?.value ?? [], (v) => (v === NO_VALUE ? null : v * scale)) };
}

/** Worth knowing (ADR 0018): up to three unexpected standouts about a place, shown after an answer. */
export function WorthKnowing({ level, id, name, boot, nav, skip, lead }: { level: StandoutLevel; id: string; name?: string; boot: Boot; nav: Nav; skip?: ReadonlySet<string>; lead?: string }) {
  const a = useAsync(() => loadStandouts(boot.root, boot.datasets, level, id), [level, id]).data;
  const items = shownOf(a, skip);
  const key = items.map((x) => x.m).join(",");
  useEffect(() => { for (const x of items) track("worth", `shown:${x.m}`); }, [key]);
  if (!items.length) return null;
  const open = (measure: string) => {
    track("worth", `open:${measure}`);
    const [dataset, cat] = measure.split(".");
    nav({ layers: [dataset as LayerId, "boro"], ...(cat ? { cat } : { cat: undefined }), sel: [`${level}:${id}`], level, rank: undefined, steps: [], query: undefined }, { push: true });
  };
  return (
    <aside aria-label={name ? m.pl2_wk_about({ name }) : m.pl2_wk_about_here()} {...stylex.props(wk.box)}>
      <p {...stylex.props(wk.kick)}>{m.pl2_wk_kick()}</p>
      {lead ? <p {...stylex.props(wk.lead)}>{lead}</p> : null}
      <ul {...stylex.props(wk.list)}>
        {items.map((x) => (
          <li key={x.m}>
            <button type="button" onClick={() => open(x.m)} {...stylex.props(wk.item)}>
              <span {...stylex.props(wk.text)}>{standoutSentence(x, level)}</span>
              <span {...stylex.props(wk.facts)}>{standoutFacts(x)}</span>
            </button>
          </li>
        ))}
      </ul>
      <p {...stylex.props(wk.note)}>{m.pl2_wk_note({ one: m.pl2_level_one({ level }) })}</p>
    </aside>
  );
}

const fadeIn = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

export const s = stylex.create({
  panel: { paddingTop: "14px", paddingInline: "20px", paddingBottom: "12px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, animationName: fadeIn, animationDuration: motion.fade, animationTimingFunction: motion.easeOut },
  kick: { margin: 0, fontSize: t.sm, color: color.fg3, "::first-letter": { textTransform: "uppercase" } },
  listHead: { margin: "14px 0 4px" },
  headline: { margin: "4px 0 6px", fontSize: t.lg, fontWeight: t.w500, lineHeight: t.lhTight, letterSpacing: t.trackTitle, color: color.fg, textWrap: "balance" },
  lede: { margin: "0 0 10px", fontSize: t.sm, lineHeight: t.lh, color: color.fg2, textWrap: "pretty" },
  note: { margin: "10px 0 0", fontSize: t.sm, color: color.fg3, lineHeight: t.lh, textWrap: "pretty" },
  next: { display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "12px" },
  chip: { font: "inherit", fontSize: t.sm, color: { default: color.fg2, ":hover": color.fg }, cursor: "pointer", backgroundColor: { default: "transparent", ":hover": color.raise }, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, borderRadius: shape.round, cornerShape: "round", paddingBlock: "5px", paddingInline: "10px", minHeight: layout.hit, transitionProperty: "background-color, color, transform", transitionDuration: motion.press, transitionTimingFunction: motion.easeOut, transform: { default: null, ":active": `scale(${motion.pressScale})` }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  head: { display: "grid", columnGap: "10px", paddingInline: "2px", marginBottom: "2px" },
  hcol: { fontSize: t.sm, color: color.fg3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  end: { textAlign: "end" },
  rows: { listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)" },
  row: { display: "grid", columnGap: "10px", alignItems: "center", inlineSize: "100%", textAlign: "start", font: "inherit", color: color.fg2, borderWidth: 0, borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, backgroundColor: { default: "transparent", ":hover": color.raise }, paddingBlock: "7px", paddingInline: "2px", minHeight: layout.hit, transitionProperty: "background-color", transitionDuration: motion.press, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  button: { cursor: "pointer" },
  lit: { backgroundColor: color.raise },
  nLit: { color: color.ice, fontWeight: t.w500 },
  record: { paddingLeft: "30px", paddingTop: "2px", paddingBottom: "10px" },
  recordLine: { margin: "0 0 4px", fontSize: t.sm, lineHeight: t.lh, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  more: { marginTop: "6px", padding: 0, borderWidth: 0, backgroundColor: "transparent", fontFamily: "inherit", fontSize: t.sm, color: { default: color.fg2, ":hover": color.ice }, cursor: "pointer", minHeight: layout.hit },
  anchor: { textDecoration: "none" },
  link: { color: "inherit", textDecorationColor: color.rule2, textUnderlineOffset: "3px", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  big: { margin: "0 0 8px", fontSize: t.md, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  bigV: { fontSize: t.xl, fontWeight: t.w500, color: color.fg },
  railWide: { display: "block", marginBlock: "4px 8px" },
  n: { fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  who: { display: "grid", rowGap: "1px", minWidth: 0 },
  name: { fontSize: t.md, color: color.fg2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  strong: { color: color.fg, fontWeight: t.w500 },
  sub: { fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: { default: "nowrap", [media.phone]: "normal" } },
  subWrap: { whiteSpace: "normal" },
  cell: { display: "grid", rowGap: "1px", minWidth: 0 },
  val: { fontSize: t.sm, color: color.fg2, fontVariantNumeric: "tabular-nums", textAlign: "end" },
  rail: { display: "block", inlineSize: "100%", blockSize: "16px", overflow: "visible" },
  axis: { stroke: color.rule, strokeWidth: 1, vectorEffect: "non-scaling-stroke", fill: "none" },
  tick: { stroke: color.rule2, strokeWidth: 1, vectorEffect: "non-scaling-stroke", fill: "none" },
  median: { stroke: color.fg3, strokeWidth: 1, vectorEffect: "non-scaling-stroke", fill: "none" },
  mark: { stroke: color.fg3, strokeWidth: 3, vectorEffect: "non-scaling-stroke", fill: "none" },
  markStrong: { stroke: color.fg },
});

const wk = stylex.create({
  box: { marginTop: "12px", paddingBlock: "10px", paddingInline: "12px", borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, borderRadius: "4px", display: "grid", rowGap: "6px", animationName: fadeIn, animationDuration: motion.fade, animationTimingFunction: motion.easeOut },
  kick: { margin: 0, fontSize: t.sm, color: color.fg3, "::first-letter": { textTransform: "uppercase" } },
  lead: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
  item: { display: "grid", rowGap: "2px", inlineSize: "100%", textAlign: "start", font: "inherit", cursor: "pointer", color: color.fg, borderWidth: 0, borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, backgroundColor: { default: "transparent", ":hover": color.raise }, paddingBlock: "7px", paddingInline: "2px", minHeight: layout.hit, transitionProperty: "background-color", transitionDuration: motion.press, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  text: { fontSize: t.md, color: color.fg, lineHeight: t.lh, textWrap: "pretty" },
  facts: { margin: 0, fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  note: { margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
