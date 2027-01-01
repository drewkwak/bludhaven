// /t/{geoid}, /n/{nta}, /z/{zip}: the building page's template for an area. Rent with its margin,
// a yearly strip of the same record types against the typical area of the same kind, the busiest
// buildings, and the places it contains or sits inside.
import * as stylex from "@stylexjs/stylex";
import { themedSrc, useThemePick } from "../../lib/theme";
import { count, moeUsd, pct, usd } from "@bludhaven/schema/format";
import { formatBbl } from "@bludhaven/schema/building";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Empty, LinkList, pageStyles as ps } from "./Page";
import { MapColumn, Panel, Workspace } from "./stage/Workspace";
import { ReportCard, type CardRow } from "./stage/ReportCard";
import { Worth } from "./stage/Worth";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { EventStrip, type StripLane } from "./EventStrip";
import { RentBand } from "./RentBand";
import { Standing } from "./Standing";
import { shareText } from "./stand";
import { laneGroup, NY_DATE, prettyAddress, rentChange } from "./format";
import type { PlaceEvents, PlaceView } from "./types";
import { placeTitle, tractLabel } from "./meta";
import { busiestHref } from "./links";
import { trackArea } from "../analytics/lazy";
import { getLocale, localHref, type Locale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { Rich } from "../../lib/rich";
import { listOf } from "./i18n";
import { ComparePlace } from "../compare/ComparePlace";
import { handoffHref } from "../../lib/handoff";
import { upperFirst } from "../../lib/titleCase";
import { clauseSep, sentenceGap } from "../../lib/andList";

// Loaded beside the page rather than in its first bundle: it carries every story's card.
const RelatedStories = lazy(() => import("../stories/RelatedStories").then((x) => ({ default: x.RelatedStories })));


type Kind = PlaceView["kind"];
const KIND: Record<Locale, Record<Kind, string>> = {
  en: { tract: "Census tract", nta: "Neighborhood", zip: "ZIP code" },
  es: { tract: "Sector censal", nta: "Barrio", zip: "Código postal" },
  "zh-hans": { tract: "人口普查区", nta: "社区", zip: "邮编" },
  "zh-hant": { tract: "人口普查區", nta: "社區", zip: "郵編" },
};
const OF_: Record<Locale, Record<Kind, string>> = {
  en: { tract: "tract", nta: "neighborhood", zip: "ZIP code" },
  es: { tract: "sector censal", nta: "barrio", zip: "código postal" },
  "zh-hans": { tract: "人口普查区", nta: "社区", zip: "邮编区" },
  "zh-hant": { tract: "人口普查區", nta: "社區", zip: "郵編區" },
};
const OFS_: Record<Locale, Record<Kind, string>> = {
  en: { tract: "tracts", nta: "neighborhoods", zip: "ZIP codes" },
  es: { tract: "sectores censales", nta: "barrios", zip: "códigos postales" },
  "zh-hans": { tract: "人口普查区", nta: "社区", zip: "邮编区" },
  "zh-hant": { tract: "人口普查區", nta: "社區", zip: "郵編區" },
};
/** "tract" in a sentence ("this tract", "the typical tract"), in the page's language. */
const ofWord = (k: Kind) => OF_[getLocale()][k];
const ofsWord = (k: Kind) => OFS_[getLocale()][k];
/** A record type's name, as the place views (built nightly, in English) carry it, in the page's language. */
const LANE: Record<Locale, Record<string, string>> = {
  en: {},
  es: {
    hpd: "Infracciones de HPD", hpdcomplaints: "Problemas reportados a HPD", litigations: "Casos en la corte de vivienda",
    evictions: "Desalojos", dobviol: "Infracciones del DOB", ecb: "Infracciones de ECB", dob: "Permisos emitidos (DOB NOW)",
    sales: "Ventas", "311x": "Solicitudes al 311", nypd: "Denuncias de delitos", collisions: "Choques",
  },
  "zh-hans": {
    hpd: "HPD违规", hpdcomplaints: "向HPD报告的问题", litigations: "房屋法庭案件",
    evictions: "驱逐", dobviol: "DOB违规", ecb: "ECB违规", dob: "已发出的许可证（DOB NOW）",
    sales: "出售", "311x": "311服务请求", nypd: "犯罪报案", collisions: "交通事故",
  },
  "zh-hant": {
    hpd: "HPD違規", hpdcomplaints: "向HPD報告的問題", litigations: "房屋法庭案件",
    evictions: "驅逐", dobviol: "DOB違規", ecb: "ECB違規", dob: "已發出的許可證（DOB NOW）",
    sales: "出售", "311x": "311服務請求", nypd: "犯罪報案", collisions: "交通事故",
  },
};
const laneLabel = (ds: string, label: string) => LANE[getLocale()][ds] ?? label;
/** The few English words the nightly place views carry in their links ("same neighborhood", "Tract 76", "ZIP 10001"). */
const linkWords = (x: string | undefined) =>
  x == null || getLocale() === "en"
    ? x
    : x === "neighborhood"
      ? m.bld_pl_neighborhood()
      : x === "same neighborhood"
        ? m.bld_pl_same_neighborhood()
        : x.replace(/^Tract /, `${m.bld_tract_word()} `).replace(/^ZIP (\d)/, `${m.bld_pl_zip_short()} $1`);
/** Activity, not trouble: many sales or permits aren't a warning, so they aren't drawn as one. */
const NEUTRAL = new Set(["sales", "dob"]);
const GROUP_OF: Record<string, string> = {
  hpd: "Housing code", hpdcomplaints: "Housing code", litigations: "Housing code", evictions: "Housing code",
  dobviol: "Buildings", ecb: "Buildings", dob: "Buildings", sales: "Ownership", "311x": "Street", nypd: "Street", collisions: "Street",
};


/** The rent panel's source, built nightly in English (data.server), in the page's language. */
const rentSource = (s: string) => (s === "ACS 5-year, median gross rent" ? m.bld_pl_rent_source() : s);

/** A place page's address prefix, as its key among the related stories. */
const PREFIX: Record<Kind, string> = { tract: "t", nta: "n", zip: "z" };

export function PlacePage({ v }: { v: PlaceView }) {
  // Visits counted by neighborhood (ADR 0030): a neighborhood page, or the neighborhood a tract sits in.
  const nta = v.kind === "nta" ? v.id : v.kind === "tract" ? v.parents.find((p) => p.kind === "nta")?.id : undefined;
  useEffect(() => { if (nta) trackArea(nta); }, [nta]);
  const years = v.events.flatMap((e) => e.years);
  const start = Math.max(2010, Math.min(...years, 2010));
  const end = Math.max(...years, start + 1);
  const lanes = useMemo<StripLane[]>(() => v.events.map((e) => {
    const cells = new Map<number, number>();
    const ref = new Map<number, number>();
    e.years.forEach((y, i) => {
      if (e.values[i] != null) cells.set(y, e.values[i]);
      if (e.typical[i] != null && y !== e.partialYear) ref.set(y, e.typical[i]);
    });
    const last = e.partialYear != null && e.years.includes(e.partialYear) ? e.partialYear - 1 : e.years[e.years.length - 1]!;
    const li = e.years.indexOf(last);
    return {
      key: e.ds, label: laneLabel(e.ds, e.label), group: laneGroup(GROUP_OF[e.ds] ?? "Other"), cells, ref, from: e.years[0] ?? null,
      recent: li >= 0 ? e.values[li] ?? 0 : null,
      total: li >= 0 ? (e.typical[li] ?? null) : null,
    };
  }).sort((a, b) => Object.keys(GROUP_OF).indexOf(a.key) - Object.keys(GROUP_OF).indexOf(b.key)), [v]);
  const lastFull = Math.max(...v.events.map((e) => (e.partialYear != null ? e.partialYear - 1 : e.years[e.years.length - 1]!)), 0);

  const pts = v.rent?.points.filter((p) => p.v != null) ?? [];
  const latest = pts[pts.length - 1];
  // The map's own baseline (2006–10) where the series has it, so a tract, a ZIP and the home page
  // quote rent change over the same span (QA-51); a neighborhood's estimates start later.
  const base = pts.find((p) => p.year === 2010) ?? pts.find((p) => p.year === 2014) ?? pts.find((p) => p.year >= 2010);
  const ch = latest && base && base !== latest ? rentChange(base, latest) : null;
  // Largest first, in the lede and the glance alike (the lede took the first three in group order and
  // left out Midtown's 7.5× crime complaints, place audit cause C).
  const above = lanes
    .filter((l) => l.recent != null && l.total != null && l.total > 0 && l.recent >= 2 * l.total)
    .sort((a, b) => b.recent! / b.total! - a.recent! / a.total!);

  const B = { b: (c: ReactNode) => <b {...stylex.props(ps.b)}>{c}</b> };
  const of = ofWord(v.kind), ofs = ofsWord(v.kind);
  const rentWords = (val: number, moe: number | null | undefined, top: boolean | undefined) =>
    top ? m.bld_pl_or_more({ v: usd(val, moe) }) : usd(val, moe);
  const ledeRent = latest
    ? (() => {
        // The figure is inflation-adjusted, so say which dollars (spot-check, Nov 30).
        const say = {
          rent: rentWords(latest.v!, latest.m, latest.top),
          detail: [latest.m != null ? moeUsd(latest.m, latest.v!) : null, latest.period, v.rent?.baseYear ? m.bld_pl_in_dollars({ year: v.rent.baseYear }) : null]
            .filter(Boolean)
            .join(clauseSep()),
          pct: ch ? pct(ch.pct) : "",
          since: base?.period ?? "",
        };
        if (!ch) return m.bld_pl_lede_rent.parts(say);
        if (!ch.clear) return m.bld_pl_lede_rent_unclear.parts(say);
        return v.kind === "nta" && base!.year > 2010 ? m.bld_pl_lede_rent_change_nta.parts(say) : m.bld_pl_lede_rent_change.parts(say);
      })()
    : m.bld_pl_lede_no_rent({ of });
  const lede = (
    <>
      <Rich parts={ledeRent} tags={B} />{" "}
      {v.lots ? <>{m.bld_pl_lede_lots({ lots: count(v.lots.lots), homes: count(v.lots.units) })} </> : null}
      {above.length
        ? m.bld_pl_lede_above({
            year: lastFull,
            list: listOf(above.slice(0, 3).map((l) => l.label.replace(/^(?!HPD|DOB|ECB)./, (c) => c.toLowerCase()))),
            of,
          })
        : null}
    </>
  );

  const trail = [
    ...v.parents.slice().reverse().map((p) => (p.kind === "nta" ? { href: `/n/${p.id}`, label: p.name } : { label: p.name })),
    { label: placeTitle(v) },
  ];
  const ticks: [number, string][] = [];
  for (let y = start; y <= end; y += 4) ticks.push([y, String(y)]);
  const title = placeTitle(v);
  const glance: CardRow[] = [];
  const am = v.rent?.stand?.amount, cm = v.rent?.stand?.change;
  if (latest) glance.push({ q: m.bld_pl_median_rent(), a: rentWords(latest.v!, latest.m, latest.top),
    sub: am ? (latest.top ? m.bld_pl_at_cap({ ofs }) : shareText(am.pct, am.of, ofs)) : latest.m != null ? moeUsd(latest.m, latest.v!) : undefined });
  if (ch && base) glance.push({ q: m.bld_pl_since({ period: base.period }), a: pct(ch.pct), dim: !ch.clear,
    sub: !ch.clear ? m.bld_pl_within_moe() : cm ? m.bld_pl_after_inflation_vs({ share: shareText(cm.pct, cm.of, ofs, "Faster", "Slower") }) : m.bld_pl_after_inflation() });
  if (v.lots) glance.push({ q: m.bld_pl_homes(), a: count(v.lots.units), sub: m.bld_pl_on_lots({ count: v.lots.lots, n: count(v.lots.lots) }) });
  // The drill-down rule: a count opens the records behind it. A place's records are on the map, that
  // dataset drawn and this place selected, where the panel names the buildings behind the count.
  const placeParam = v.kind === "tract" ? `sel=tract:${v.id}` : `focus=${v.kind}:${v.id}`;
  const laneHref = (ds: string) => `/?layers=${encodeURIComponent(ds)},boro&${placeParam}`;
  for (const l of above.slice(0, 3))
    glance.push({ q: l.label, a: <a href={localHref(laneHref(l.key))} {...stylex.props(s.glanceA)}>{m.bld_pl_x_typical({ x: (l.recent! / l.total!).toFixed(1) })}</a>, bad: !NEUTRAL.has(l.key), sub: m.bld_pl_typical_had({ n: count(l.recent!), year: lastFull, of, t: count(l.total!) }) });
  const mapHref = `/?${placeParam}`;
  return (
    <Workspace
      trail={trail} rightLabel={m.bld_pl_right()}
      left={
        <>
          <header {...stylex.props(s.hd)}>
            <div {...stylex.props(s.ty)}><span>{KIND[getLocale()][v.kind]}</span><span {...stylex.props(s.id)}>{v.id}</span></div>
            <h1 {...stylex.props(s.h1)}>{title}</h1>
            {v.parents.length ? <div {...stylex.props(s.where)}>{v.parents.map((p) => p.name).join(", ")}</div> : null}
            {/* Answered on the map, as the same words typed in the search box are. */}
            {v.kind === "nta" ? <ComparePlace name={title.replace(/\s*\(.*\)$/, "")} onCompare={(q) => location.assign(localHref(handoffHref(q)))} /> : null}
          </header>
          <p {...stylex.props(s.lede)}>{lede}</p>
          <ReportCard title={m.bld_at_glance()} aside={latest ? latest.period : undefined} rows={glance} id="glance" />
          <Worth w={v.worth} name={title} />
          <div {...stylex.props(s.actions)}><a href={localHref(mapHref)} {...stylex.props(ps.action)}>{m.bld_pl_open_map()}</a></div>
        </>
      }
      mid={
        <MapColumn stage={<PlaceStage v={v} title={title} />}>
          {lanes.length ? (
            <div {...stylex.props(s.strip)} id="strip">
              <EventStrip
                lanes={lanes} start={start} end={end} label={m.bld_pl_strip_label({ of })}
                recentLabel={String(lastFull)} totalLabel={m.bld_pl_typical()} unitWord="year" ratio laneHref={laneHref}
                ticks={ticks} fmt={(y) => String(y)}
                caption={<>
                  {m.bld_pl_strip_cap_marks()}{sentenceGap()}{m.bld_pl_strip_cap_line({ of })}{sentenceGap()}
                  {(v.kind === "nta" ? m.bld_pl_strip_cap_cols_nta : m.bld_pl_strip_cap_cols)({ year: lastFull, of })}{sentenceGap()}{m.bld_pl_strip_cap_hatch({ end })}
                  {v.events.some((e) => e.crosswalked) ? `${sentenceGap()}${m.bld_pl_strip_cap_moved()}` : ""}
                  {cappedNote(v.events, lastFull)}
                  {sentenceGap()}{m.bld_pl_source({ date: NY_DATE(v.events.map((e) => e.refreshed).sort().pop()!) })}
                </>}
              />
            </div>
          ) : null}
          {v.rent?.stand && latest ? (
            <Panel title={m.bld_pl_stands()} aside={m.bld_pl_among({ n: count(v.rent.stand.amount?.of ?? 0), ofs })} id="stand"
              caption={<>{m.bld_pl_stand_cap_ticks({ of })} {m.bld_pl_stand_cap_bracket({ of })} {m.bld_pl_stand_cap_colors()}
                {v.rent.stand.change ? ` ${m.bld_pl_stand_cap_change({ a: v.rent.stand.basePeriod ?? "", b: latest.period, year: v.rent.baseYear ?? "" })}` : ""}</>}>
              <Standing stand={v.rent.stand} period={latest.period} of={ofs} name={m.bld_pl_this({ of })} />
            </Panel>
          ) : null}
          {v.rent && latest ? (
            <Panel title={m.bld_pl_rent()} aside={m.bld_pl_dollars({ year: v.rent.baseYear ?? "" })} id="rent"
              caption={(v.kind === "tract" ? m.bld_pl_rent_cap_tract : m.bld_pl_rent_cap)({ of, source: rentSource(v.rent.source) })}>
              <RentBand rent={v.rent} label={m.bld_pl_this({ of })} typical={upperFirst(m.bld_pl_typical_of({ of }))} />
            </Panel>
          ) : null}
        </MapColumn>
      }
      right={
        <>
          {v.children.length ? (
            <Panel title={m.bld_pl_tracts_here()} aside={m.bld_pl_tracts_aside({ n: v.children.length, period: pts.length ? latest!.period : "" })} id="tracts"
              caption={m.bld_pl_tracts_cap()}>
              <LinkList rows={v.children.slice().sort((a, b) => (b.rent?.v ?? -1) - (a.rent?.v ?? -1)).map((c) => ({
                href: `/t/${c.id}`, label: tractLabel(c.name),
                value: c.rent?.v != null ? <>{rentWords(c.rent.v, c.rent.m, c.rent.top)}<span {...stylex.props(ps.dim)}>{c.rent.m != null && !c.rent.top ? ` ${moeUsd(c.rent.m, c.rent.v)}` : c.rent.top ? ` ${m.bld_pl_top_coded()}` : ""}</span></> : <span {...stylex.props(ps.dim)}>{m.bld_pl_no_estimate()}</span>,
              }))} />
            </Panel>
          ) : null}
          {v.lots ? (
            <Panel title={m.bld_pl_most_active()} aside={m.bld_pl_36_months()} id="buildings"
              caption={m.bld_pl_most_active_cap()}>
              {v.lots.top.length ? (
                <LinkList rows={v.lots.top.map(([b, a, u, h, all]) => ({ href: busiestHref(b, h), label: prettyAddress(a) ?? formatBbl(b), sub: u ? m.bld_pl_n_homes({ count: u, n: count(u) }) : undefined, value: h ? m.bld_pl_n_hpd({ n: count(h) }) : count(all) }))} />
              ) : <Empty>{m.bld_pl_no_records()}</Empty>}
            </Panel>
          ) : null}
          <Suspense fallback={null}><RelatedStories ask={{ kind: "place", key: `/${PREFIX[v.kind]}/${v.id}`, nta, boroName: v.parents.find((p) => p.kind === "borough")?.name }}
            frame={(title, list) => <Panel title={title} id="stories">{list}</Panel>} /></Suspense>
          {v.parents.length ? <Panel title={m.bld_inside()} id="inside">
            <LinkList rows={v.parents.filter((p) => p.kind === "nta").map((p) => ({ href: `/n/${p.id}`, label: p.name, sub: m.bld_pl_neighborhood() }))} />
            {v.parents.some((p) => p.kind === "borough") ? <p {...stylex.props(s.boro)}>{v.parents.find((p) => p.kind === "borough")!.name}</p> : null}
          </Panel> : null}
          {v.nearby?.length ? (
            <Panel title={m.bld_pl_nearby()} id="nearby">
              <LinkList rows={v.nearby.map((x) => ({ href: `/${x.kind === "tract" ? "t" : x.kind === "nta" ? "n" : "z"}/${x.id}`, label: linkWords(x.name)!, sub: linkWords(x.sub) }))} />
            </Panel>
          ) : null}
          {v.streets != null && v.streets.length > 0 ? <EveryBuilding rows={v.streets} /> : null}
          {/* Last in the rail: the cameras come from DOT after the page is up, so a card placed above
              Inside and Nearby pushed them down when it arrived (a layout shift on tract pages). */}
        </>
      }
    />
  );
}

/**
 * Every building in the tract, by street: house numbers link to their pages. A directory for readers
 * looking for their own block, and the path by which crawlers reach every building page.
 */
function EveryBuilding({ rows }: { rows: NonNullable<PlaceView["streets"]> }) {
  const n = rows.reduce((a, [, lots]) => a + lots.length, 0);
  return (
    <Panel title={m.bld_pl_every()} aside={m.bld_pl_every_aside({ count: n, n: count(n) })} id="every">
      {rows.map(([street, lots]) => (
        <p key={street} {...stylex.props(s.street)}>
          <span {...stylex.props(s.streetName)}>{street}</span>{" "}
          {lots.map(([b, num], i) => (
            <span key={b}>{i > 0 ? " " : null}<a href={localHref(`/b/${b}`)} {...stylex.props(ps.a, s.num)}>{num !== "" ? num : m.bld_pl_every_lot({ lot: String(Number(b.slice(6))) })}</a></span>
          ))}
        </p>
      ))}
    </Panel>
  );
}

/** The stage: the place cut out of the city, its streets inside, and a key. */
function PlaceStage({ v, title }: { v: PlaceView; title: string }) {
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => { const el = img.current; if (el?.complete && !el.naturalWidth) setFailed(true); }, []);
  // Drawn in the theme the reader picked; with no pick the picture follows the device itself.
  const pick = useThemePick();
  const map = failed || !v.map ? null : themedSrc(v.map, pick);
  return map ? (
    <>
      <img ref={img} src={map} onError={() => setFailed(true)} alt={m.bld_pl_map_alt({ title })} {...stylex.props(s.map)} decoding="async" fetchPriority="high" />
      <div {...stylex.props(s.legend)} aria-hidden="true"><span><i {...stylex.props(s.sw)} />{title}</span><span {...stylex.props(s.attr)}>© OpenStreetMap</span></div>
    </>
  ) : <div {...stylex.props(s.noMap)}>{v.map ? m.bld_pl_map_failed() : m.bld_pl_map_pending()}</div>;
}

const s = stylex.create({
  glanceA: { color: "inherit", textDecorationLine: "underline", textDecorationColor: { default: color.rule2, [media.hover]: { default: color.rule2, ":hover": "currentColor" } }, textUnderlineOffset: "3px" },
  hd: { paddingTop: "20px", paddingBottom: "16px", paddingInline: "24px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  ty: { display: "flex", justifyContent: "space-between", gap: "12px", fontSize: t.sm, color: color.fg3 },
  id: { fontVariantNumeric: "tabular-nums", letterSpacing: "0.02em", flexShrink: 0 },
  h1: { marginTop: "10px", marginBottom: "4px", fontSize: t.xl, lineHeight: t.lhTight, fontWeight: t.w600, letterSpacing: t.trackTitle, textWrap: "balance" },
  where: { color: color.fg2 },
  lede: { margin: 0, paddingBlock: "16px", paddingInline: "24px", fontSize: "0.9375rem", lineHeight: t.lhLede, color: color.fg2, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, textWrap: "pretty" },
  actions: { display: "flex", flexWrap: "wrap", columnGap: "20px", paddingBlock: "8px", paddingInline: "24px" },
  strip: { paddingTop: "12px", paddingBottom: "14px", paddingInline: "20px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  map: { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block", color: "transparent" },
  noMap: { position: "absolute", inset: 0, display: "grid", placeContent: "center", color: color.fg3, fontSize: t.sm },
  // On the panel color, so the map's own street names under it don't run through its words.
  legend: { position: "absolute", right: "14px", bottom: "10px", display: "flex", gap: "16px", alignItems: "center", fontSize: t.sm, color: color.fg2,
    backgroundColor: color.panel, paddingBlock: "2px", paddingInline: "8px" },
  sw: { display: "inline-block", width: "10px", height: "10px", marginRight: "6px", verticalAlign: "-1px", borderWidth: "1.5px", borderStyle: "solid", borderColor: color.ice },
  attr: { color: color.fg3 },
  boro: { margin: 0, paddingTop: "6px", color: color.fg3, fontSize: t.sm },
  // Numbers a finger can pick out: wider apart, and taller lines, than running text.
  street: { margin: 0, paddingBlock: "4px", fontSize: t.sm, lineHeight: "2", color: color.fg2, fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere" },
  streetName: { color: color.fg, fontWeight: t.w600, marginRight: "4px" },
  num: { marginRight: "6px" },
});

/**
 * Where one spot's records were capped in the year compared ("311 requests: one spot had 4,834 in 2025,
 * counted as 3,365"), so a count below the city's own isn't a mystery (neighborhood check, Nov 30).
 */
function cappedNote(events: readonly PlaceEvents[], year: number) {
  const parts = events.flatMap((e) => {
    const cs = (e.capped ?? []).filter((c) => c.year === year);
    if (!cs.length) return [];
    const had = cs.reduce((a, c) => a + c.count, 0), kept = cs.reduce((a, c) => a + c.counted, 0);
    return [m.bld_pl_capped_one({ count: cs.length, n: cs.length, label: laneLabel(e.ds, e.label), had: count(had), year, kept: count(kept) })];
  });
  return parts.length ? `${sentenceGap()}${m.bld_pl_capped({ list: parts.join(clauseSep() === ", " ? "; " : "；") })}` : "";
}
