// /t/{geoid}, /n/{nta}, /z/{zip}: area dossier with rent band, standing, yearly strip, and busiest lots.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { count, moeUsd, pct, usd } from "@bludhaven/schema/format";
import { formatBbl } from "@bludhaven/schema/building";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Empty, LinkList, pageStyles as ps } from "./Page";
import { MapColumn, Panel, ReportCard, Workspace, type CardRow } from "./stage/Workspace";
import { Worth } from "./stage/Worth";
import { EventStrip, type StripLane } from "./EventStrip";
import { RentBand } from "./RentBand";
import { Standing } from "./Standing";
import { shareText } from "./stand";
import { laneGroup, listOf, NY_DATE, prettyAddress, rentChange } from "./format";
import type { PlaceEvents, PlaceView } from "./types";
import { placeTitle, tractLabel } from "./meta";
import { busiestHref } from "./links";
import { ComparePlace } from "../compare/ComparePlace";
import { trackArea } from "../analytics/lazy";
import { themedSrc, useThemePick } from "../../lib/theme";
import { getLocale, localHref, type Locale } from "../../lib/i18n";
import { handoffHref } from "../../lib/handoff";
import { Rich } from "../../lib/rich";
import { upperFirst } from "../../lib/titleCase";
import { m } from "../../paraglide/messages.js";

type Kind = PlaceView["kind"];
const KIND: Record<Locale, Record<Kind, [string, string, string]>> = {
  en: { tract: ["Census tract", "tract", "tracts"], nta: ["Neighborhood", "neighborhood", "neighborhoods"], zip: ["ZIP code", "ZIP code", "ZIP codes"] },
  es: { tract: ["Sector censal", "sector censal", "sectores censales"], nta: ["Barrio", "barrio", "barrios"], zip: ["Código postal", "código postal", "códigos postales"] },
};
const LANE_ES: Record<string, string> = {
  hpd: "Infracciones de HPD", hpdcomplaints: "Problemas reportados a HPD", litigations: "Casos en la corte de vivienda",
  evictions: "Desalojos", dobviol: "Infracciones del DOB", ecb: "Infracciones de ECB", dob: "Permisos emitidos (DOB NOW)",
  sales: "Ventas", "311x": "Solicitudes al 311", nypd: "Denuncias de delitos", collisions: "Choques",
};
const laneLabel = (ds: string, label: string) => (getLocale() === "es" ? LANE_ES[ds] ?? label : label);
const linkWords = (x: string | undefined) =>
  x == null || getLocale() === "en" ? x
    : x === "neighborhood" ? m.bld_pl_neighborhood()
      : x === "same neighborhood" ? m.bld_pl_same_neighborhood()
        : x.replace(/^Tract /, `${m.bld_tract_word()} `).replace(/^ZIP (\d)/, `${m.bld_pl_zip_short()} $1`);
const NEUTRAL = new Set(["sales", "dob"]);
const GROUP_OF: Record<string, string> = {
  hpd: "Housing code", hpdcomplaints: "Housing code", litigations: "Housing code", evictions: "Housing code",
  dobviol: "Buildings", ecb: "Buildings", dob: "Buildings", sales: "Ownership", "311x": "Street", nypd: "Street", collisions: "Street",
};
const GROUP_KEYS = Object.keys(GROUP_OF);

export function PlacePage({ v }: { v: PlaceView }) {
  const nta = v.kind === "nta" ? v.id : v.kind === "tract" ? v.parents.find((p) => p.kind === "nta")?.id : undefined;
  useEffect(() => { if (nta) trackArea(nta); }, [nta]);

  const years = v.events.flatMap((e) => e.years);
  const start = Math.max(2010, Math.min(...years, 2010)), end = Math.max(...years, start + 1);
  const lanes = useMemo<StripLane[]>(() => v.events.map((e) => {
    const cells = new Map<number, number>(), ref = new Map<number, number>();
    e.years.forEach((y, i) => {
      if (e.values[i] != null) cells.set(y, e.values[i]);
      if (e.typical[i] != null && y !== e.partialYear) ref.set(y, e.typical[i]);
    });
    const last = e.partialYear != null && e.years.includes(e.partialYear) ? e.partialYear - 1 : e.years.at(-1)!;
    const li = e.years.indexOf(last);
    return {
      key: e.ds, label: laneLabel(e.ds, e.label), group: laneGroup(GROUP_OF[e.ds] ?? "Other"), cells, ref, from: e.years[0] ?? null,
      recent: li >= 0 ? e.values[li] ?? 0 : null, total: li >= 0 ? (e.typical[li] ?? null) : null,
    };
  }).sort((a, b) => GROUP_KEYS.indexOf(a.key) - GROUP_KEYS.indexOf(b.key)), [v]);
  const lastFull = Math.max(...v.events.map((e) => (e.partialYear != null ? e.partialYear - 1 : e.years.at(-1)!)), 0);

  const pts = v.rent?.points.filter((p) => p.v != null) ?? [], latest = pts.at(-1);
  const base = pts.find((p) => p.year === 2010) ?? pts.find((p) => p.year === 2014) ?? pts.find((p) => p.year >= 2010);
  const ch = latest && base && base !== latest ? rentChange(base, latest) : null;
  const above = lanes.filter((l) => l.recent != null && l.total != null && l.total > 0 && l.recent >= 2 * l.total).sort((a, b) => b.recent! / b.total! - a.recent! / a.total!);

  const B = { b: (c: ReactNode) => <b {...stylex.props(ps.b)}>{c}</b> };
  const [kindTitle, of, ofs] = KIND[getLocale()][v.kind];
  const rentWords = (val: number, moe: number | null | undefined, top: boolean | undefined) => (top ? m.bld_pl_or_more({ v: usd(val, moe) }) : usd(val, moe));
  const ledeRent = latest ? (() => {
    const say = {
      rent: rentWords(latest.v!, latest.m, latest.top),
      detail: [latest.m != null ? moeUsd(latest.m, latest.v!) : null, latest.period, v.rent?.baseYear ? m.bld_pl_in_dollars({ year: v.rent.baseYear }) : null].filter(Boolean).join(", "),
      pct: ch ? pct(ch.pct) : "", since: base?.period ?? "",
    };
    return !ch ? m.bld_pl_lede_rent.parts(say) : !ch.clear ? m.bld_pl_lede_rent_unclear.parts(say) : (v.kind === "nta" && base!.year > 2010 ? m.bld_pl_lede_rent_change_nta : m.bld_pl_lede_rent_change).parts(say);
  })() : m.bld_pl_lede_no_rent({ of });
  const lede = (
    <>
      <Rich parts={ledeRent} tags={B} />{" "}
      {v.lots ? <>{m.bld_pl_lede_lots({ lots: count(v.lots.lots), homes: count(v.lots.units) })} </> : null}
      {above.length ? m.bld_pl_lede_above({ year: lastFull, list: listOf(above.slice(0, 3).map((l) => l.label.replace(/^(?!HPD|DOB|ECB)./, (c) => c.toLowerCase()))), of }) : null}
    </>
  );

  const title = placeTitle(v);
  const trail = [...v.parents.slice().reverse().map((p) => (p.kind === "nta" ? { href: `/n/${p.id}`, label: p.name } : { label: p.name })), { label: title }];
  const ticks: [number, string][] = [];
  for (let y = start; y <= end; y += 4) ticks.push([y, String(y)]);
  const placeParam = v.kind === "tract" ? `sel=tract:${v.id}` : `focus=${v.kind}:${v.id}`;
  const laneHref = (ds: string) => `/?layers=${encodeURIComponent(ds)},boro&${placeParam}`;
  const am = v.rent?.stand?.amount, cm = v.rent?.stand?.change;
  const glance: CardRow[] = [
    ...(latest ? [{ q: m.bld_pl_median_rent(), a: rentWords(latest.v!, latest.m, latest.top), sub: am ? (latest.top ? m.bld_pl_at_cap({ ofs }) : shareText(am.pct, am.of, ofs)) : latest.m != null ? moeUsd(latest.m, latest.v!) : undefined }] : []),
    ...(ch && base ? [{ q: m.bld_pl_since({ period: base.period }), a: pct(ch.pct), dim: !ch.clear, sub: !ch.clear ? m.bld_pl_within_moe() : cm ? m.bld_pl_after_inflation_vs({ share: shareText(cm.pct, cm.of, ofs, "Faster", "Slower") }) : m.bld_pl_after_inflation() }] : []),
    ...(v.lots ? [{ q: m.bld_pl_homes(), a: count(v.lots.units), sub: m.bld_pl_on_lots({ count: v.lots.lots, n: count(v.lots.lots) }) }] : []),
    ...above.slice(0, 3).map((l) => ({
      q: l.label, a: <a href={localHref(laneHref(l.key))} {...stylex.props(s.glanceA)}>{m.bld_pl_x_typical({ x: (l.recent! / l.total!).toFixed(1) })}</a>,
      bad: !NEUTRAL.has(l.key), sub: m.bld_pl_typical_had({ n: count(l.recent!), year: lastFull, of, t: count(l.total!) }),
    })),
  ];

  return (
    <Workspace
      trail={trail} rightLabel={m.bld_pl_right()}
      left={
        <>
          <header {...stylex.props(s.hd)}>
            <div {...stylex.props(s.ty)}><span>{kindTitle}</span><span {...stylex.props(s.id)}>{v.id}</span></div>
            <h1 {...stylex.props(s.h1)}>{title}</h1>
            {v.parents.length ? <div {...stylex.props(s.where)}>{v.parents.map((p) => p.name).join(", ")}</div> : null}
            {v.kind === "nta" ? <ComparePlace name={title.replace(/\s*\(.*\)$/, "")} onCompare={(q) => location.assign(localHref(handoffHref(q)))} /> : null}
          </header>
          <p {...stylex.props(s.lede)}>{lede}</p>
          <ReportCard title={m.bld_at_glance()} aside={latest?.period} rows={glance} id="glance" />
          <Worth w={v.worth} name={title} />
          <div {...stylex.props(s.actions)}><a href={localHref(`/?${placeParam}`)} {...stylex.props(ps.action)}>{m.bld_pl_open_map()}</a></div>
        </>
      }
      mid={
        <MapColumn stage={<PlaceStage v={v} title={title} />}>
          {lanes.length ? (
            <div {...stylex.props(s.strip)} id="strip">
              <EventStrip lanes={lanes} start={start} end={end} label={m.bld_pl_strip_label({ of })} recentLabel={String(lastFull)} totalLabel={m.bld_pl_typical()}
                unitWord="year" ratio laneHref={laneHref} ticks={ticks} fmt={String}
                caption={<>
                  {m.bld_pl_strip_cap_marks()} {m.bld_pl_strip_cap_line({ of })} {(v.kind === "nta" ? m.bld_pl_strip_cap_cols_nta : m.bld_pl_strip_cap_cols)({ year: lastFull, of })} {m.bld_pl_strip_cap_hatch({ end })}
                  {v.events.some((e) => e.crosswalked) ? ` ${m.bld_pl_strip_cap_moved()}` : ""}{cappedNote(v.events, lastFull)}{" "}
                  {m.bld_pl_source({ date: NY_DATE(v.events.map((e) => e.refreshed).sort().pop()!) })}
                </>} />
            </div>
          ) : null}
          {v.rent?.stand && latest ? (
            <Panel title={m.bld_pl_stands()} aside={m.bld_pl_among({ n: count(v.rent.stand.amount?.of ?? 0), ofs })} id="stand"
              caption={<>{m.bld_pl_stand_cap_ticks({ of })} {m.bld_pl_stand_cap_bracket({ of })} {m.bld_pl_stand_cap_colors()}{v.rent.stand.change ? ` ${m.bld_pl_stand_cap_change({ a: v.rent.stand.basePeriod ?? "", b: latest.period, year: v.rent.baseYear ?? "" })}` : ""}</>}>
              <Standing stand={v.rent.stand} period={latest.period} of={ofs} name={m.bld_pl_this({ of })} />
            </Panel>
          ) : null}
          {v.rent && latest ? (
            <Panel title={m.bld_pl_rent()} aside={m.bld_pl_dollars({ year: v.rent.baseYear ?? "" })} id="rent"
              caption={(v.kind === "tract" ? m.bld_pl_rent_cap_tract : m.bld_pl_rent_cap)({ of, source: v.rent.source })}>
              <RentBand rent={v.rent} label={m.bld_pl_this({ of })} typical={upperFirst(m.bld_pl_typical_of({ of }))} />
            </Panel>
          ) : null}
        </MapColumn>
      }
      right={
        <>
          {v.children.length ? (
            <Panel title={m.bld_pl_tracts_here()} aside={m.bld_pl_tracts_aside({ n: v.children.length, period: pts.length ? latest!.period : "" })} id="tracts" caption={m.bld_pl_tracts_cap()}>
              <LinkList rows={v.children.slice().sort((a, b) => (b.rent?.v ?? -1) - (a.rent?.v ?? -1)).map((c) => ({
                href: `/t/${c.id}`, label: tractLabel(c.name),
                value: c.rent?.v != null ? <>{rentWords(c.rent.v, c.rent.m, c.rent.top)}<span {...stylex.props(ps.dim)}>{c.rent.m != null && !c.rent.top ? ` ${moeUsd(c.rent.m, c.rent.v)}` : c.rent.top ? ` ${m.bld_pl_top_coded()}` : ""}</span></> : <span {...stylex.props(ps.dim)}>{m.bld_pl_no_estimate()}</span>,
              }))} />
            </Panel>
          ) : null}
          {v.lots ? (
            <Panel title={m.bld_pl_most_active()} aside={m.bld_pl_36_months()} id="buildings" caption={m.bld_pl_most_active_cap()}>
              {v.lots.top.length ? (
                <LinkList rows={v.lots.top.map(([b, a, u, h, all]) => ({ href: busiestHref(b, h), label: prettyAddress(a) ?? formatBbl(b), sub: u ? m.bld_pl_n_homes({ count: u, n: count(u) }) : undefined, value: h ? m.bld_pl_n_hpd({ n: count(h) }) : count(all) }))} />
              ) : <Empty>{m.bld_pl_no_records()}</Empty>}
            </Panel>
          ) : null}
          {v.parents.length ? (
            <Panel title={m.bld_inside()} id="inside">
              <LinkList rows={v.parents.filter((p) => p.kind === "nta").map((p) => ({ href: `/n/${p.id}`, label: p.name, sub: m.bld_pl_neighborhood() }))} />
              {v.parents.some((p) => p.kind === "borough") ? <p {...stylex.props(s.boro)}>{v.parents.find((p) => p.kind === "borough")!.name}</p> : null}
            </Panel>
          ) : null}
          {v.nearby?.length ? (
            <Panel title={m.bld_pl_nearby()} id="nearby">
              <LinkList rows={v.nearby.map((x) => ({ href: `/${x.kind === "tract" ? "t" : x.kind === "nta" ? "n" : "z"}/${x.id}`, label: linkWords(x.name)!, sub: linkWords(x.sub) }))} />
            </Panel>
          ) : null}
        </>
      }
    />
  );
}

function PlaceStage({ v, title }: { v: PlaceView; title: string }) {
  const [failed, setFailed] = useState(false), img = useRef<HTMLImageElement>(null), pick = useThemePick();
  useEffect(() => { if (img.current?.complete && !img.current.naturalWidth) setFailed(true); }, []);
  const map = failed || !v.map ? null : themedSrc(v.map, pick);
  return map ? (
    <>
      <img ref={img} src={map} onError={() => setFailed(true)} alt={m.bld_pl_map_alt({ title })} {...stylex.props(s.map)} decoding="async" fetchPriority="high" />
      <div {...stylex.props(s.legend)} aria-hidden="true"><span><i {...stylex.props(s.sw)} />{title}</span><span {...stylex.props(s.attr)}>© OpenStreetMap</span></div>
    </>
  ) : <div {...stylex.props(s.noMap)}>{v.map ? m.bld_pl_map_failed() : m.bld_pl_map_pending()}</div>;
}

function cappedNote(events: readonly PlaceEvents[], year: number) {
  const parts = events.flatMap((e) => {
    const cs = (e.capped ?? []).filter((c) => c.year === year);
    if (!cs.length) return [];
    return [m.bld_pl_capped_one({ count: cs.length, n: cs.length, label: laneLabel(e.ds, e.label), had: count(cs.reduce((a, c) => a + c.count, 0)), year, kept: count(cs.reduce((a, c) => a + c.counted, 0)) })];
  });
  return parts.length ? ` ${m.bld_pl_capped({ list: parts.join("; ") })}` : "";
}

const s = stylex.create({
  glanceA: { color: "inherit", textDecorationLine: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", ":hover": { textDecorationColor: "currentColor" } },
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
  legend: { position: "absolute", right: "14px", bottom: "10px", display: "flex", gap: "16px", alignItems: "center", fontSize: t.sm, color: color.fg2, backgroundColor: color.panel, paddingBlock: "2px", paddingInline: "8px" },
  sw: { display: "inline-block", width: "10px", height: "10px", marginRight: "6px", verticalAlign: "-1px", borderWidth: "1.5px", borderStyle: "solid", borderColor: color.ice },
  attr: { color: color.fg3 },
  boro: { margin: 0, paddingTop: "6px", color: color.fg3, fontSize: t.sm },
});
