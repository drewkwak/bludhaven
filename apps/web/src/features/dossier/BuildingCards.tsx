// Building & place card components: GlanceTabs, SunRow, HeadlineList, BetterNearby, LifeOfBuilding, RentBand, Stabilized, SaleWatch, Utilities.
import * as stylex from "@stylexjs/stylex";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useSlide } from "@bludhaven/ui";
import { count } from "@bludhaven/schema/format";
import { monthIndex } from "@bludhaven/schema/building";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import type { Headline, Tone } from "./headlines";
import type { Better, BetterVs } from "./betterNearby";
import type { Life } from "./life";
import type { Glance, GroupKey } from "./glance";
import { monthShort } from "./format";
import { rich, slot } from "./Page";
import { RouteBullets } from "../subway/RouteBullet";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

export interface Basics {
  station?: { name: string; routes: string; m: number; panel?: boolean; trip?: boolean } | null;
  school?: { name: string; above: boolean | null } | null;
  landlord?: { name: string; href: string; sub: string } | null;
  sun?: { top: number; ground: number; floors: number; buildings?: number } | null;
  internet?: { v: string; sub: string } | null;
  energy?: { v: string; sub: string } | null;
}

const TAG_WORD: Record<string, () => string> = {
  rent: m.bld_hl_tag_rent, landlord: m.bld_hl_tag_landlord, "vacate orders": m.bld_hl_tag_vacate, "right now": m.bld_hl_tag_now,
  "worst buildings": m.bld_hl_tag_worst, facade: m.bld_hl_tag_facade, water: m.bld_hl_tag_water, "winter heat": m.bld_hl_tag_heat,
  "leaks and mold": m.bld_hl_tag_leaks, "new owner": m.bld_hl_tag_new_owner, "sidewalk shed": m.bld_hl_tag_shed, history: m.bld_hl_tag_history,
  "this lot": m.bld_hl_tag_lot, "public housing": m.bld_hl_tag_public, ownership: m.bld_hl_tag_ownership, "old records": m.bld_hl_tag_old,
  "still open": m.bld_hl_tag_still_open, evictions: m.bld_hl_tag_evict, pests: m.bld_hl_tag_pests, "next door": m.bld_hl_tag_next,
  flood: m.bld_hl_tag_flood, school: m.bld_hl_tag_school, record: m.bld_hl_tag_record, owner: m.bld_hl_tag_owner,
  sun: m.bld_hl_tag_sun, trains: m.bld_hl_tag_trains, subway: m.bld_hl_tag_subway, commute: m.bld_hl_tag_commute, "late nights": m.bld_hl_tag_late,
};

const keepParts = (line: string) => line.split(" · ").map((p) => p.replace(/ /g, "\u00a0")).join(" · ");

export function SunRow({ line, onSun }: { line: string; onSun?: () => void }) {
  return (
    <p {...stylex.props(s.sun)}>
      <span aria-hidden="true" {...stylex.props(s.sunMark)}>☀</span>
      <span>
        <b {...stylex.props(s.sunB)}>{m.bld_winter_sun()}</b> {keepParts(line)}{" "}
        {onSun ? <button type="button" onClick={onSun} {...stylex.props(s.sunGo)}>{m.bld_sun_by_floor()} →</button> : null}
      </span>
    </p>
  );
}

export function HeadlineList({ items }: { items: Headline[] }) {
  if (!items.length) return null;
  return (
    <ul {...stylex.props(s.hlList)}>
      {items.map((h) => (
        <li key={h.key + h.title} {...stylex.props(s.hlItem)}>
          <div {...stylex.props(s.body)}>
            <span {...stylex.props(s.tag, TAG[h.tone])}>{TAG_WORD[h.tag]?.() ?? h.tag}</span>
            {h.routes?.length ? <> <RouteBullets routes={h.routes} /></> : null}
            <h3 {...stylex.props(s.hlTitle)}>{h.title}</h3>
            <p {...stylex.props(s.p)}>{h.body}</p>
            <a href={localHref(h.href)} {...(h.href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})} {...stylex.props(s.go)}>{h.go} →</a>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function BetterNearby({ better }: { better: { here: number; list: Better[]; vs?: BetterVs } }) {
  return (
    <div {...stylex.props(s.better)}>
      <h3 {...stylex.props(s.h)}>{m.bld_better()}</h3>
      <p {...stylex.props(s.p)}>
        {better.vs ? `${(better.vs.kind === "hazards" ? m.bld_better_vs_hazards : m.bld_better_vs_rate)({ pct: better.vs.pct, peers: better.vs.peers })} ` : ""}
        {m.bld_better_below({ here: better.here })}
      </p>
      <ul {...stylex.props(s.subList)}>
        {better.list.map((b) => (
          <li key={b.bbl} {...stylex.props(s.betterRow)}>
            <a href={localHref(`/b/${b.bbl}#home-report`)} {...stylex.props(s.cellA)}>{b.address}</a>
            <span {...stylex.props(s.cellSub)}>{m.bld_better_row({ min: b.walkMin, per100: b.per100 })}{b.stabilized ? ` · ${m.bld_better_stab()}` : ""}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LifeOfBuilding({ life }: { life: Life }) {
  return (
    <div id="life" {...stylex.props(s.better)}>
      <h3 {...stylex.props(s.h)}>{m.bld_life()}</h3>
      <ol {...stylex.props(s.subList)}>
        {life.events.map((e, i) => (
          <li key={i} {...stylex.props(s.lifeRow)}>
            <span {...stylex.props(s.cellSub, e.tone === "worse" && s.worseYear)}>
              {e.ahead ? m.bld_life_ahead({ year: e.y }) : e.m ? monthShort(monthIndex(e.y, e.m)) : e.y}
            </span>
            <span>{e.text}</span>
          </li>
        ))}
      </ol>
      <p {...stylex.props(s.p)}>
        {(life.through ? (life.loans ? m.bld_life_cap_through_loans : m.bld_life_cap_through) : life.loans ? m.bld_life_cap_loans : m.bld_life_cap)({
          through: life.through ? monthShort(monthIndex(Number(life.through.slice(0, 4)), Number(life.through.slice(5, 7)))) : "",
          loans: life.loans ?? 0,
        })}{" "}
        <a href="https://data.cityofnewyork.us/d/bnx9-e6tj" target="_blank" rel="noreferrer" {...stylex.props(s.go)}>{m.bld_life_see()}</a>
      </p>
    </div>
  );
}

export function GlanceTabs({ groups, panels, first, slot: between }: { groups: Glance[]; panels: Record<GroupKey, ReactNode>; first: GroupKey; slot?: ReactNode }) {
  const [on, setOn] = useState<GroupKey>(first);
  const tabs = useRef<HTMLDivElement>(null), slide = useSlide();
  const pick = useCallback((k: GroupKey, scroll: boolean) => {
    setOn(k);
    if (scroll) requestAnimationFrame(() => tabs.current?.scrollIntoView({ block: "nearest" }));
  }, []);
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
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = groups.findIndex((g) => g.key === on);
    const next = groups[(i + (e.key === "ArrowRight" ? 1 : groups.length - 1)) % groups.length]!.key;
    setOn(next);
    document.getElementById(`tab-${next}`)?.focus();
    e.preventDefault();
  };
  return (
    <section aria-label={m.bld_at_glance()} {...stylex.props(s.col)}>
      <div {...stylex.props(s.gGrid)}>
        {groups.map((g, i) => (
          <button key={g.key} type="button" aria-controls={`group-${g.key}`} aria-pressed={on === g.key} onClick={() => pick(g.key, true)}
            {...stylex.props(s.sq, on === g.key && s.sqOn, groups.length % 2 === 1 && i === groups.length - 1 && s.sqWide)}>
            <span {...stylex.props(s.gk)}><i aria-hidden="true" {...stylex.props(s.dot, g.tone && DOT[g.tone])} />{g.label}</span>
            <span {...stylex.props(s.gv, g.tone == null && s.gvQuiet)}>{g.line}</span>
          </button>
        ))}
      </div>
      {between}
      <div ref={(el) => { tabs.current = el; slide.ref(el); }} role="tablist" aria-label={m.bld_details()} onKeyDown={onKey} {...stylex.props(slide.box, s.tabs)}>
        {slide.mark}
        {groups.map((g) => (
          <button key={g.key} id={`tab-${g.key}`} type="button" role="tab" aria-selected={on === g.key} aria-controls={`group-${g.key}`} tabIndex={on === g.key ? 0 : -1}
            onClick={() => pick(g.key, false)} {...stylex.props(s.tab, on === g.key && s.tabOn)}>{g.label}</button>
        ))}
      </div>
      {groups.map((g) => (
        <div key={g.key} id={`group-${g.key}`} data-group={g.key} role="tabpanel" aria-labelledby={`tab-${g.key}`} hidden={on !== g.key} {...stylex.props(s.col, on !== g.key && s.shut)}>
          {panels[g.key]}
        </div>
      ))}
    </section>
  );
}

export function Stabilized({ years, homes }: { years: { year: number; units: number }[]; homes: number | null }) {
  const [cur, setCur] = useState<number | null>(null);
  const y0 = years[0]!.year, y1 = years.at(-1)!.year, by = new Map(years.map((y) => [y.year, y.units]));
  const max = Math.max(1, homes ?? 0, ...years.map((y) => y.units)), span = y1 - y0 + 1, at = cur ?? y1, v = by.get(at);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    setCur(Math.min(y1, Math.max(y0, y0 + Math.floor(((e.clientX - b.left) / b.width) * span))));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") setCur(Math.max(y0, at - 1));
    else if (e.key === "ArrowRight") setCur(Math.min(y1, at + 1));
    else if (e.key === "Home") setCur(y0);
    else if (e.key === "End") setCur(y1);
    else if (e.key === "Escape") setCur(null);
    else return;
    e.preventDefault();
  };
  return (
    <figure {...stylex.props(s.fig)}>
      <div {...stylex.props(s.stKey)} aria-live="polite">
        <span {...stylex.props(s.val)}>{m.bld_stab_key_bill({ year: at })}</span>
        <span>{v != null ? homes && v >= homes
          ? <>{rich(m.bld_stab_key_all({ all: slot(0) }), <b {...stylex.props(s.val)}>{m.bld_stab_key_all_n({ n: count(homes) })}</b>)}{v > homes ? <span {...stylex.props(s.dim)}> {m.bld_stab_key_lists({ n: count(v) })}</span> : null}</>
          : <>{rich(m.bld_stab_key_some({ n: slot(0) }), <b {...stylex.props(s.val)}>{count(v)}</b>)}{homes ? <span {...stylex.props(s.dim)}> {m.bld_stab_key_of({ n: count(homes) })}</span> : null}</>
          : <span {...stylex.props(s.dim)}>{m.bld_stab_key_none()}</span>}</span>
      </div>
      <div {...stylex.props(s.stPlot)}>
        {homes ? <i {...stylex.props(s.stHomes)} style={{ bottom: `${(homes / max) * 100}%` }} aria-hidden="true" /> : null}
        {Array.from({ length: span }, (_, i) => {
          const yr = y0 + i, u = by.get(yr);
          return <span key={yr} {...stylex.props(s.stCol)} aria-hidden="true">{u != null ? <i {...stylex.props(s.stBar, yr === at && s.stBarOn, u === 0 && s.stZero)} style={{ height: u ? `${Math.max(3, (u / max) * 100)}%` : undefined }} /> : null}</span>;
        })}
        <div {...stylex.props(s.stHit)} tabIndex={0} role="slider" aria-label={m.bld_stab_slider()} aria-valuemin={y0} aria-valuemax={y1} aria-valuenow={at}
          aria-valuetext={`${at}: ${v != null ? m.bld_stab_units({ count: v, n: v }) : m.bld_stab_key_none()}`}
          onPointerMove={move} onPointerDown={move} onPointerLeave={() => setCur(null)} onKeyDown={onKey} onBlur={() => setCur(null)} />
      </div>
      <div {...stylex.props(s.stAxis)} aria-hidden="true"><span>{y0}</span><span>{y1}</span></div>
    </figure>
  );
}

const s = stylex.create({
  col: { display: "flex", flexDirection: "column" },
  shut: { display: "none" },
  fig: { margin: 0 },
  plainList: { listStyle: "none", margin: 0, padding: 0 },
  sun: { display: "grid", gridTemplateColumns: `${space.s5} minmax(0,1fr)`, columnGap: space.s2, margin: 0, marginBottom: space.s3, paddingBlock: space.s2, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, fontSize: t.sm, lineHeight: t.lh, color: color.fg2 },
  sunMark: { color: color.sun },
  sunB: { color: color.fg, fontWeight: t.w600 },
  sunGo: { position: "relative", "::after": { content: '""', position: "absolute", inset: `calc(-1 * ${space.s3}) calc(-1 * ${space.s2})` }, display: "block", padding: 0, borderWidth: 0, backgroundColor: "transparent", font: "inherit", color: color.sun, textAlign: "left", cursor: "pointer", textDecoration: { default: "none", ":hover": "underline" }, outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  h: { margin: 0, fontSize: t.xs, fontWeight: t.w500, "::first-letter": { textTransform: "uppercase" }, color: color.fg3 },
  hlList: { listStyle: "none", margin: 0, padding: 0, paddingInline: space.s6 },
  hlItem: { display: "grid", gridTemplateColumns: "minmax(0,1fr)", paddingBlock: space.s3, borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  body: { minWidth: 0 },
  tag: { display: "inline-block", fontSize: t.xs, fontWeight: t.w600, paddingInline: space.s2, "::first-letter": { textTransform: "uppercase" }, paddingBlock: "1px", borderRadius: shape.round, cornerShape: "round" },
  hlTitle: { margin: 0, marginTop: space.s1, fontSize: t.md, fontWeight: t.w600, lineHeight: t.lh, color: color.fg },
  p: { margin: 0, marginTop: space.s0, fontSize: t.sm, lineHeight: t.lh, color: color.fg3 },
  go: { display: "inline-block", marginTop: space.s1, fontSize: t.sm, color: color.ice, textDecoration: { default: "none", ":hover": "underline" }, position: "relative", "::after": { content: '""', position: "absolute", insetInline: 0, insetBlock: `calc((100% - ${layout.touch}) / 2)` } },
  cellA: { color: color.fg, textDecoration: { default: "none", ":hover": "underline" } },
  cellSub: { fontSize: t.xs, color: color.fg3, lineHeight: t.lh },
  better: { marginTop: space.s3 },
  subList: { listStyle: "none", margin: 0, marginTop: space.s1, padding: 0, borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  lifeRow: { display: "grid", gridTemplateColumns: "4.5rem minmax(0,1fr)", columnGap: space.s2, paddingBlock: space.s1, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, fontSize: t.sm, lineHeight: t.lh, color: color.fg2 },
  worseYear: { color: color.worse },
  betterRow: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: space.s2, flexWrap: "wrap", paddingBlock: space.s1, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, fontSize: t.sm },
  gGrid: { display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: "6px", paddingInline: space.s4, paddingBlock: space.s2 },
  sq: { display: "flex", flexDirection: "column", gap: space.s0, minWidth: 0, minHeight: layout.touch, paddingBlock: space.s2, paddingInline: space.s3, borderRadius: shape.radiusMd, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge, boxShadow: depth.card, backgroundColor: { default: color.well, ":hover": color.raise }, transitionProperty: "background-color, border-color", transitionDuration: motion.press, color: color.fg, font: "inherit", textAlign: "left", cursor: "pointer", outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` }, outlineOffset: "-2px" },
  sqWide: { gridColumn: "1 / -1" },
  sqOn: { backgroundColor: color.select, borderColor: color.edge2, boxShadow: depth.lift },
  gk: { display: "flex", alignItems: "center", fontSize: t.xs, fontWeight: t.w600, "::first-letter": { textTransform: "uppercase" }, color: color.fg, gap: "7px" },
  dot: { flex: "none", width: "7px", height: "7px", borderRadius: "50%", cornerShape: "round", backgroundColor: color.fg3 },
  gv: { fontSize: t.sm, lineHeight: t.lh, color: color.fg, overflowWrap: "anywhere" },
  gvQuiet: { color: color.fg2 },
  tabs: { display: "flex", flexWrap: "wrap", gap: 0, paddingInline: space.s3, paddingBlock: space.s2, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, backgroundColor: color.panel, position: "sticky", top: { default: 0, [media.narrow]: layout.cmd }, zIndex: 1 },
  tab: { flex: "none", minHeight: "30px", paddingInline: "9px", borderWidth: 0, borderRadius: shape.round, cornerShape: "round", backgroundColor: { default: "transparent", ":hover": color.raise }, font: "inherit", fontSize: t.sm, color: { default: color.fg3, ":hover": color.fg }, whiteSpace: "nowrap", cursor: "pointer", outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` }, outlineOffset: "-2px" },
  tabOn: { color: color.fg, backgroundColor: { default: "transparent", ":hover": "transparent" }, fontWeight: t.w500 },
  when: { color: color.fg, fontWeight: t.w500, minWidth: "56px" },
  val: { color: color.fg, fontWeight: t.w500, whiteSpace: "nowrap" },
  dim: { color: color.fg3, whiteSpace: "nowrap" },
  stKey: { display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: "16px", minHeight: "22px", marginBottom: "8px", fontSize: t.sm, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  stPlot: { position: "relative", display: "flex", alignItems: "flex-end", gap: "2px", height: "64px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2 },
  stCol: { flex: 1, height: "100%", display: "flex", alignItems: "flex-end" },
  stBar: { display: "block", width: "100%", backgroundColor: color.fg3 },
  stBarOn: { backgroundColor: color.fg },
  stZero: { height: "1px", backgroundColor: color.fg3 },
  stHomes: { position: "absolute", left: 0, right: 0, height: 0, borderTopWidth: "1px", borderTopStyle: "dashed", borderTopColor: color.fg3, pointerEvents: "none" },
  stHit: { position: "absolute", inset: 0, cursor: "crosshair", touchAction: "pan-y", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "4px" },
  stAxis: { display: "flex", justifyContent: "space-between", marginTop: "4px", fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  swBox: { marginBlock: space.s4, marginInline: space.s5, padding: space.s4, borderRadius: shape.radiusMd, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, backgroundColor: color.raise, boxShadow: depth.card },
  swKick: { margin: 0, fontSize: t.sm, fontWeight: t.w500, "::first-letter": { textTransform: "uppercase" }, color: color.ice },
  swKick2: { marginTop: space.s4, marginBottom: 0, fontSize: t.sm, fontWeight: t.w500, "::first-letter": { textTransform: "uppercase" }, color: color.fg3 },
  swLead: { marginBlock: space.s2, fontSize: t.lg, fontWeight: t.w500, lineHeight: t.lh, color: color.fg, textWrap: "pretty" },
  swP: { margin: 0, fontSize: t.md, lineHeight: t.lh, color: color.fg2, textWrap: "pretty" },
  swItem: { display: "grid", gridTemplateColumns: `${space.s4} minmax(0, 1fr)`, columnGap: space.s2, paddingBlock: space.s2, borderBottomWidth: { default: "1px", ":last-child": 0 }, borderBottomStyle: "solid", borderBottomColor: color.rule },
  swN: { color: color.ice, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  swT: { display: "block", fontWeight: t.w500, color: color.fg },
  swD: { display: "block", marginTop: space.s0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  cap: { marginTop: space.s2, marginBottom: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});

const TAG: Record<Tone, ReturnType<typeof stylex.create>[string]> = stylex.create({
  worse: { color: color.worse, backgroundColor: color.worseTint },
  typical: { color: color.typical, backgroundColor: color.typicalTint },
  better: { color: color.better, backgroundColor: color.betterTint },
});
const DOT: Record<Tone, ReturnType<typeof stylex.create>[string]> = stylex.create({
  worse: { backgroundColor: color.worse, boxShadow: `0 0 0 3px ${color.worseTint}` },
  typical: { backgroundColor: color.typical, boxShadow: `0 0 0 3px ${color.typicalTint}` },
  better: { backgroundColor: color.better, boxShadow: `0 0 0 3px ${color.betterTint}` },
});
