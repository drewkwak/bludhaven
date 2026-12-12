// Ranked rail answer panels unified on AnswerKit (<RankedList>, <MultiRailList>, loadCubeSlice).
import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as ty } from "@bludhaven/ui/tokens/type.stylex";
import { acsValue, count, CubeFlag, NO_VALUE, type Cube, type EntityRef, type LayerId, type MeasureRef } from "@bludhaven/schema";
import { blockOf, monthOf, type BlockFile, type Lot } from "@bludhaven/schema/building";
import type { NetworkFile } from "@bludhaven/schema/owners";
import type { Boot } from "../../../lib/boot";
import { affordable, radiusKm, type AffordIn } from "../../../lib/affordable";
import { useAnswerMap, useRowHover, type PaintInput } from "../../../lib/answerPaint";
import { MIN_KM2, perKm2, type AreaSet } from "../../../lib/area";
import { laneEffect, type LaneRows } from "../../../lib/bikelanes";
import { networkOfLot } from "../../../lib/building";
import { byCountAsked, grainFor, topCategory, type Grain } from "../../../lib/categoryRank";
import { cityCount, cuisineOf, MIN_RESTAURANTS, placeCounts, rankCuisines, readCuisineCat, type CuisineAsk, type CuisinesFile } from "../../../lib/cuisines";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../../lib/data";
import { airRank, envPaint, heatGroups, type EnvSet } from "../../../lib/environment";
import { eventFrame, type EventFrame } from "../../../lib/eventFrame";
import { gentrifying, typicalBy, type GentrifyIn } from "../../../lib/gentrify";
import { latest, type EhdpData, type EhdpIndex } from "../../../lib/health";
import { getLocale, intlLocale, localHref } from "../../../lib/i18n";
import { bikeAt, bikeTally, boroughIn, rankIntersections, X, xName, type XBy, type XIndex } from "../../../lib/intersections";
import { standingOf } from "../../../lib/landlords";
import { worstLots } from "../../../lib/lotLane";
import { lowerName } from "../../../lib/lowerName";
import { multiRank } from "../../../lib/multiRank";
import { signedPct, usd } from "../../../lib/num";
import { parseQuestion } from "../../../lib/parse";
import { BUSY_RATIO } from "../../../lib/per";
import { latestYear, precinctName, rankPrecincts, setApartBusy, tractValues, type PrecinctSet } from "../../../lib/precincts";
import { projectName, projectStage, signed16, type HousingFile, type HousingRow } from "../../../lib/projects";
import { pubJson } from "../../../lib/pub";
import { railScale, type RailScale } from "../../../lib/rail";
import { APART_RATIO, isResidentialNta, loadAcs, ratesPer, setApart } from "../../../lib/rates";
import { cityDays, responseTimes } from "../../../lib/response";
import { schoolsByNta, type SchoolsSet } from "../../../lib/schools";
import { pct, SHARE_WORDS, shareKey, shareRows } from "../../../lib/share";
import { stabLosses, stabScope } from "../../../lib/stabilized";
import { rankSubwayCrime, readCat, systemRate, type Ranked as SubRanked, type SubwayCrimeSet } from "../../../lib/subwayCrime";
import { LINE_WALK_MIN, lineAsked, lineStations, walkToLine } from "../../../lib/subwayLine";
import { upperFirst } from "../../../lib/titleCase";
import { boroughOfBbl, toLot, type TopLots as TopLotsFile } from "../../../lib/topLots";
import { commuteMinutes, decodeTransit, nearestStations, tripMinutes, type TransitFile } from "../../../lib/transit";
import { subwayMapHref } from "../../../lib/tripAsk";
import { rankablePlace } from "../../../lib/view";
import { Rich } from "../../../lib/rich";
import { prettyOwner } from "../../dossier/format";
import { laneHref } from "../../dossier/links";
import { networkTitle } from "../../owners/words";
import type { Nav } from "../../shell/Workspace";
import { Answer, BIG, BORO_NAMES, cellAt, goNta, loadCubeSlice, ntaName, num, placeName, Rail, RankedList, s, useManifestFile, useMarkExpand, WorthKnowing } from "../Answer";
import { day, lotName, titleCase } from "../failing";
import { m as msg } from "../../../paraglide/messages.js";

const st = stylex.create({
  span: { gridColumn: "1 / -1" },
  wrap: { whiteSpace: "normal", overflowWrap: "anywhere" },
  none: { color: color.fg2 },
  parts: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", columnGap: "12px", marginTop: "4px" },
  cap: { textAlign: "start" },
  group: { marginBottom: "10px" },
  gh: { margin: "0 0 6px", fontSize: ty.sm, color: color.fg, fontWeight: ty.w500 },
  chips: { margin: "0 0 6px", display: "flex", flexWrap: "wrap", gap: "4px", alignItems: "baseline" },
  boro: { fontSize: ty.sm, color: color.fg3, minInlineSize: "96px" },
  chip: {
    font: "inherit", fontSize: ty.sm, fontVariantNumeric: "tabular-nums", cursor: "pointer", color: color.fg2, paddingBlock: "2px", paddingInline: "6px",
    borderWidth: "1px", borderStyle: "solid", borderColor: color.rule, borderRadius: "3px", backgroundColor: { default: "transparent", ":hover": color.raise },
    transitionProperty: "background-color", transitionDuration: motion.press, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  chipHot: { color: color.fg, borderColor: color.fg3 },
});

const pcWhole = (v: number) => `${Math.round(v * 100)}%`;
const pcFinite = (v: number) => (Number.isFinite(v) ? `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%` : "–");
const pcCat = (v: number) => `${v < 0.1 ? (v * 100).toFixed(1) : Math.round(v * 100)}%`;
const cap = (t: string) => t.charAt(0).toLocaleUpperCase() + t.slice(1);
const listFmt = (xs: string[]) => new Intl.ListFormat(intlLocale(), { type: "conjunction" }).format(xs);
const signedCellAt = (c: Cube, year: number, i: number, scale = 1, signed = false) => { const v = cellAt(c, year, i, 1); return v == null ? null : (signed ? signed16(v) : v) * scale; };
const efRows = (ef: EventFrame, keep?: (id: string) => boolean) =>
  ef.frame.ids.flatMap((id, i) => { const v = ef.frame.areas[i]!.value; return v == null || (keep && !keep(id)) ? [] : [{ id, v }]; });
const efCounts = (ef: EventFrame) => new Map(efRows(ef).map((r) => [r.id, r.v] as const));
const ledeOf = <T,>(d: T | null | undefined, loading: () => string, missing: () => string, ready: (x: T) => string) =>
  d === undefined ? loading() : d === null ? missing() : ready(d);
const areaName = (places: Places | undefined, level: Grain, id: string, tractWord = msg.pl2_tract_word()) =>
  (level === "nta" ? places?.nta[id]?.[0] : level === "zip" ? msg.pl2_zip({ id }) : places?.tract[id]?.[0].replace("Census tract", tractWord)) ?? id;
const BORO_DIGIT: Record<string, string> = { "36061": "1", "36005": "2", "36047": "3", "36081": "4", "36085": "5" };
const IN_BORO = [msg.pl_ll_in_1, msg.pl_ll_in_2, msg.pl_ll_in_3, msg.pl_ll_in_4, msg.pl_ll_in_5];
const NTA_OF: Record<string, string> = { "36005": "BX", "36047": "BK", "36061": "MN", "36081": "QN", "36085": "SI" };

function MultiRailList({ cols, headers, rows, hoverable = false }: {
  cols: string; headers: ReactNode[]; hoverable?: boolean;
  rows: { key: string; name: ReactNode; sub: ReactNode; strong?: boolean; hoverId?: string; onClick: () => void; rails: { scale: RailScale; value: number; display: ReactNode; title: string }[]; extras?: { val: ReactNode; title?: string }[] }[];
}) {
  const hover = useRowHover();
  if (!rows.length) return null;
  return (
    <>
      <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: cols }}>
        <span />{headers.map((h, i) => <span key={i} {...stylex.props(s.hcol)}>{h}</span>)}
      </div>
      <ol {...stylex.props(s.rows)}>
        {rows.map((r, i) => (
          <li key={r.key}>
            <button type="button" onClick={r.onClick} {...(hoverable && r.hoverId ? hover(r.hoverId) : undefined)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: cols }}>
              <span {...stylex.props(s.who, st.span)}><span {...stylex.props(s.name, st.wrap, r.strong && s.strong)}>{i + 1}. {r.name}</span><span {...stylex.props(s.sub)}>{r.sub}</span></span>
              <span />
              {r.rails.map((x, k) => <span key={k} {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>{x.display}</span><Rail scale={x.scale} value={x.value} strong={r.strong} title={x.title} /></span>)}
              {r.extras?.map((e, k) => <span key={k} {...stylex.props(s.val)} title={e.title}>{e.val}</span>)}
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}

// 1. AffordableRank
export function AffordableRank({ q = "", boot, places, nav, ask }: { q?: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const BOROUGHS = ["Manhattan", "Brooklyn", "Queens", "Bronx", "Staten Island"];
  const parsed = places ? parseQuestion(q, places).place : undefined;
  const borough = parsed?.kind === "borough" ? BOROUGHS.find((b) => parsed.name.toLowerCase().includes(b.toLowerCase())) : undefined;
  const line = lineAsked(q), size = /\b(\d) ?(?:-? ?bed(?:room)?s?|br)\b|\bstudios?\b/i.exec(q);
  const near = !line && parsed && parsed.kind !== "borough" && /\b(near|close to|around|by|within|commute|walk)\b/i.test(q) ? parsed : undefined;
  const asked = radiusKm(q), radius = asked ?? 6, within = commuteMinutes(q) ?? 30;
  const safe = /\b(crime|safe\w*|dangerous|felon\w*)\b/i.test(q), still = /\b(still|anymore|any more|left|remain\w*)\b/i.test(q);
  const d = useAsync(async () => {
    const rent = await loadManifest(boot.root, boot.datasets, "rent");
    const e = rent?.cubes["acs5_nta.nta.2020"], path = e?.series["real-all"] ?? e?.series.nominal;
    if (!e || !path || !places) return null;
    const [ids, cube] = await Promise.all([loadIds(e.ids), loadCube(path)]);
    const y = cube.years[cube.years.length - 1]!, sc = e.scale ?? 1;
    const rows: AffordIn[] = ids.flatMap((id, i) => { const p = places.nta[id], v = y.value[i]!; return p && v !== NO_VALUE ? [{ id, rent: v * sc, capped: !!(y.flags[i]! & CubeFlag.topCoded), x: p[2], y: p[3], borough: p[1] }] : []; });
    const [acs, nypd] = await Promise.all([loadAcs(boot), loadManifest(boot.root, boot.datasets, "nypd")]);
    const ef = acs && nypd ? await eventFrame(nypd, 9999, "felony", undefined, "nta") : undefined;
    const crime = acs && ef?.level === "nta" ? new Map(ratesPer(acs, "nta", "residents", efRows(ef)).map((r) => [r.id, r.v])) : new Map<string, number>();
    const y0 = cube.years.find((x) => x.year === y.year - 5) ?? (cube.years[0]!.year < y.year ? cube.years[0] : undefined);
    const change = new Map<string, number>();
    if (y0) ids.forEach((id, i) => { const a = y0.value[i]!, b = y.value[i]!; if (a !== NO_VALUE && b !== NO_VALUE && a > 0) change.set(id, (b / a - 1) * 100); });
    const ch = [...change.values()].sort((a, b) => a - b);
    let minutes: Map<string, number> | undefined, lineFound = false;
    if (line || (near && asked == null)) {
      const tm = await loadManifest(boot.root, boot.datasets, "transit");
      const tf = tm?.files?.matrix ? await pubJson<TransitFile>(tm.files.matrix).catch(() => null) : null;
      if (tf && line) {
        const stops = lineStations(tf.stations, line);
        if (stops.length) {
          lineFound = true;
          const m = new Map<string, number>();
          for (const [, tr] of Object.entries(places.tract)) { const w = walkToLine(stops, [tr[3], tr[4]], tf.walk_m_per_min); if (w && w.minutes < (m.get(tr[1]) ?? Infinity)) m.set(tr[1], w.minutes); }
          for (const r of rows) if (!m.has(r.id)) { const w = walkToLine(stops, [r.x, r.y], tf.walk_m_per_min); if (w) m.set(r.id, w.minutes); }
          minutes = m;
        }
      } else if (tf && near) { const t = decodeTransit(tf), ends = nearestStations(t, near.center); minutes = new Map(rows.map((r) => [r.id, tripMinutes(t, [r.x, r.y], near.center, ends).minutes])); }
    }
    const out = affordable(rows, crime.size ? crime : new Map(rows.map((r) => [r.id, 0])), { near: near?.center, radius, minutes, within: line ? LINE_WALK_MIN : within, borough, safe: safe && crime.size > 0 });
    return { ...out, byTransit: !!minutes && !line, byLine: line && lineFound ? line : undefined, change, typicalChange: ch.length ? ch[ch.length >> 1] : undefined, period0: y0 ? e.periods?.[String(y0.year)] ?? String(y0.year) : undefined, shared: y0 ? Math.max(0, 5 - (y.year - y0.year)) : 0, hasCrime: crime.size > 0, period: e.periods?.[String(y.year)] ?? String(y.year), crimePeriod: ef?.period, scale: railScale([...crime.values()]) };
  }, [q, !!places]).data;
  const name = (id: string) => ntaName(places, id), go = (id: string) => goNta(nav, "rent", id), shown = d?.rows.slice(0, 12) ?? [], top = shown[0];
  useAnswerMap(d?.rows.length ? { kind: "areas", level: "nta", values: Object.fromEntries(d.rows.map((r) => [r.id, Math.round(r.rent)])), title: borough ? msg.pl_aff_map_title_in({ borough }) : msg.pl_aff_map_title(), unit: msg.pl_aff_map_unit({ period: d.period }), high: msg.pl_aff_map_high(), low: msg.pl_aff_map_low() } : null, [d, borough]);
  const scope = d?.byLine ? (/^[AEFLMNRS]/.test(d.byLine) ? msg.pl_aff_scope_line_an : msg.pl_aff_scope_line_a)({ min: String(LINE_WALK_MIN), line: d.byLine })
    : line && d ? msg.pl_aff_scope_no_stations({ line }) : near && d?.byTransit ? msg.pl_aff_scope_transit({ min: String(within), place: near.name })
    : near ? msg.pl_aff_scope_km({ km: String(radius % 1 ? radius.toFixed(1) : radius), place: near.name })
    : borough ? (borough === "Bronx" ? msg.pl_aff_scope_bronx() : msg.pl_aff_scope_in({ borough })) : msg.pl_aff_scope_city();
  const headline = top && d ? (() => {
    const facts = [msg.pl_aff_fact_rent({ rent: usd(top.rent) }), top.min != null ? (d.byLine ? msg.pl_aff_fact_walk : msg.pl_aff_fact_away)({ min: String(Math.round(top.min)) }) : "", d.hasCrime ? msg.pl_aff_fact_felonies({ n: num(top.crime) }) : ""].filter(Boolean).join(", ");
    const ch = still && d.change.has(top.id) && d.period0 ? msg.pl_aff_fact_still({ pc: signedPct(d.change.get(top.id)!), since: d.period0, typical: signedPct(d.typicalChange ?? 0) }) : "";
    return (safe && d.hasCrime ? msg.pl_aff_headline_safe : msg.pl_aff_headline)({ name: name(top.id), scope, facts: ch ? `${facts}; ${ch}` : facts });
  })() : undefined;
  return (
    <Answer
      label={msg.pl_aff_label()}
      kick={(d?.hasCrime ? (d ? msg.pl_aff_kick_crime_period : msg.pl_aff_kick_crime) : d ? msg.pl_aff_kick_period : msg.pl_aff_kick)({ period: d?.period ?? "" })}
      headline={headline ?? msg.pl_aff_cheapest({ scope })}
      lede={ledeOf(d, msg.pl_aff_loading, msg.pl_aff_missing, (x) => !x.rows.length ? `${msg.pl_aff_none({ scope })} ${x.byLine ? msg.pl_aff_try_line() : x.byTransit ? msg.pl_aff_try_trip({ min: String(within + 15) }) : msg.pl_aff_try_radius()}` : [safe && x.hasCrime ? msg.pl_aff_lede_safe({ n: String(x.rows.length), of: String(x.considered), scope, crime: num(x.cityCrime) }) : msg.pl_aff_lede({ n: String(x.rows.length), of: String(x.considered), scope }), x.byTransit ? msg.pl_aff_lede_time() : x.byLine ? msg.pl_aff_lede_walk({ line: x.byLine }) : near ? msg.pl_aff_lede_straight() : "", size ? (size[1] ? msg.pl_aff_lede_size_beds({ n: size[1] }) : msg.pl_aff_lede_size_studios()) : ""].filter(Boolean).join(" "))}
      note={d ? [d.period0 ? (d.shared ? msg.pl_aff_note_change_shared({ count: d.shared, since: d.period0, n: String(d.shared) }) : msg.pl_aff_note_change({ since: d.period0 })) : "", d.hasCrime ? msg.pl_aff_note_felonies({ period: d.crimePeriod ?? msg.pl_aff_latest_year() }) : msg.pl_aff_note_no_crime(), d.byTransit || d.byLine ? msg.pl_aff_note_walk() : "", msg.pl_aff_note_median()].filter(Boolean).join(" ") : undefined}
      next={top && ask ? [{ label: msg.pl_next_map({ name: name(top.id) }), go: () => go(top.id) }, { label: msg.pl_aff_next_safest(), go: () => ask("safest neighborhoods for families") }, near && d?.byTransit ? { label: msg.pl_aff_next_wider_min({ min: String(within + 15) }), go: () => ask(`cheapest neighborhoods within ${within + 15} minutes of ${near.name} with low crime`) } : near ? { label: msg.pl_aff_next_wider_km(), go: () => ask(`cheapest neighborhoods within 10 km of ${near.name} with low crime`) } : { label: msg.pl_aff_next_midtown(), go: () => ask("cheapest neighborhoods near Midtown with low crime") }] : undefined}
    >
      {shown.length && d ? (
        <>
          <RankedList hoverable cols={d.hasCrime ? "20px minmax(0,1fr) 72px 88px" : "20px minmax(0,1fr) 72px"} headers={d.hasCrime ? [{}, {}, { label: msg.pl_aff_col_rent(), end: true }, { label: msg.pl_aff_col_felonies(), end: true }] : undefined} items={shown.map((r, i) => ({
            key: r.id, hoverId: r.id, name: name(r.id), strong: i === 0, onClick: () => go(r.id),
            sub: [r.borough, r.min != null ? (d.byLine ? msg.pl_aff_row_walk({ min: String(Math.round(r.min)), line: d.byLine }) : msg.pl_aff_row_subway({ min: String(Math.round(r.min)) })) : r.km != null ? `${num(r.km)} km` : null, d.change.has(r.id) && d.period0 ? msg.pl_aff_row_since({ pc: signedPct(d.change.get(r.id)!), since: d.period0 }) : null].filter(Boolean).join(" · "),
            extra: d.hasCrime ? <span {...stylex.props(s.val, i === 0 && s.strong)}>{usd(r.rent)}{r.capped ? "+" : ""}</span> : undefined,
            val: d.hasCrime ? num(r.crime) : `${usd(r.rent)}${r.capped ? "+" : ""}`,
            rail: d.hasCrime ? { scale: d.scale, value: r.crime, title: msg.pl_aff_rail({ n: num(r.crime), pct: String(r.crimePct) }) } : undefined,
          }))} />
          {top ? <WorthKnowing level="nta" id={top.id} name={name(top.id)} boot={boot} nav={nav} skip={new Set(["rent", "nypd", "nypd.felony"])} lead={msg.pl_aff_before({ name: name(top.id) })} /> : null}
        </>
      ) : null}
    </Answer>
  );
}

// 2. BikeLaneEffect
export function BikeLaneEffect({ boot, places, nav, ask }: { boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const W = 3;
  const pts = (v: number) => { const n = Math.abs(Math.round(v)); return (v < 0 ? msg.pl_bike_points_better : msg.pl_bike_points_worse)({ count: n, n: String(n) }); };
  const d = useAsync(async () => {
    const [bm, sl] = await Promise.all([loadManifest(boot.root, boot.datasets, "bikelanes"), loadCubeSlice(boot, "collisions", "collisions.nta.2020.cyclists_injured")]);
    if (!bm?.files?.set || !sl) return null;
    const set = await pubJson<{ nta: Record<string, LaneRows> }>(bm.files.set);
    const injured = new Map(sl.ids.map((id, i) => [id, new Map(sl.cube.years.map((y) => [y.year, y.value[i] === NO_VALUE ? 0 : y.value[i]! * sl.scale]))]));
    const full = sl.cube.years.map((y) => y.year).filter((y) => y < new Date().getFullYear()), first = full[0]! + W, last = full[full.length - 1]! - W;
    const out = laneEffect(set.nta, injured, { first, last, w: W, keep: isResidentialNta });
    return { ...out, first, last, scale: railScale(out.rows.map((r) => r.diff)) };
  }, []).data;
  useAnswerMap(d?.rows.length ? { kind: "areas", level: "nta", values: Object.fromEntries(d.rows.map((r) => [r.id, Math.round(r.diff)])), title: msg.pl_bike_map_title(), unit: msg.pl_bike_map_unit({ first: String(d.first), last: String(d.last) }), high: msg.pl_bike_map_high(), low: msg.pl_bike_map_low() } : null, [d]);
  const name = (id: string) => ntaName(places, id), go = (id: string) => goNta(nav, "collisions", id, { cat: "cyclists_injured" }), shown = d?.rows.slice(0, 12) ?? [], n = d?.rows.length ?? 0;
  return (
    <Answer
      label={msg.pl_bike_label()} kick={d ? msg.pl_bike_kick_years({ first: String(d.first), last: String(d.last) }) : msg.pl_bike_kick()}
      headline={d && n && Number.isFinite(d.median) ? (() => { const v = { n: String(n), first: String(d.first), last: String(d.last), w: String(W), pts: String(Math.abs(Math.round(d.median))), better: String(d.better) }; return d.median < 0 ? (d.least ? msg.pl_bike_headline_down_least(v) : msg.pl_bike_headline_down_none(v)) : d.least ? msg.pl_bike_headline_up_least(v) : msg.pl_bike_headline_up_none(v); })() : msg.pl_bike_question()}
      lede={ledeOf(d, msg.pl_bike_loading, msg.pl_bike_missing, (x) => !n ? msg.pl_bike_no_comparison() : (x.least ? msg.pl_bike_lede_least : msg.pl_bike_lede_none)({ w: String(W), control: String(x.control) }))}
      note={d ? msg.pl_bike_note() : undefined}
      next={ask ? [{ label: msg.pl_bike_next_hit(), go: () => ask("where do cyclists get hit most") }] : undefined}
    >
      {shown.length && d ? <RankedList hoverable items={shown.map((r, i) => ({ key: r.id, hoverId: r.id, name: name(r.id), strong: i === 0, onClick: () => go(r.id), sub: msg.pl_bike_row_sub({ km: String(r.km), year: String(r.year), pre: String(r.pre), post: String(r.post), chg: pcFinite(r.chg), ctrl: pcFinite(r.ctrlChg) }), val: pts(r.diff), rail: { scale: d.scale, value: r.diff, title: msg.pl_bike_rail_title({ chg: pcFinite(r.chg), ctrl: pcFinite(r.ctrlChg) }) } }))} /> : null}
    </Answer>
  );
}

// 3. CategoryRank
export function CategoryRank({ dataset, cat, q = "", boot, places, nav, ask }: { dataset: string; cat?: string; q?: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const WORD = { nta: msg.pl_cat_word_nta, tract: msg.pl_cat_word_tract, zip: msg.pl_cat_word_zip } as const;
  const WORD_CAP = { nta: msg.pl_cat_cap_nta, tract: msg.pl_cat_cap_tract, zip: msg.pl_cat_cap_zip } as const;
  const ONE = { nta: msg.pl_cat_one_nta, tract: msg.pl_cat_one_tract, zip: msg.pl_cat_one_zip } as const;
  const d = useAsync(async () => {
    const [man, acs] = await Promise.all([loadManifest(boot.root, boot.datasets, dataset), loadAcs(boot)]);
    if (!man || !acs) return null;
    const level = grainFor(q, (["tract", "nta", "zip"] as const).filter((g) => man.cubes[`${dataset}.${g}.2020`]));
    if (!level) return null;
    const [ef, all] = await Promise.all([eventFrame(man, 9999, cat, undefined, level), cat ? eventFrame(man, 9999, undefined, undefined, level) : undefined]);
    if (!ef || ef.level !== level || (cat && ef.cat !== cat)) return null;
    const mine = efCounts(ef), total = all ? efCounts(all) : mine, byCount = byCountAsked(q);
    const ratedAll = ratesPer(acs, level, "residents", [...mine].map(([id, v]) => ({ id, v })));
    const { kept: rated, apart } = byCount ? { kept: ratedAll, apart: [] } : setApart(ratedAll);
    const rateOf = new Map(rated.map((r) => [r.id, r.v]));
    const rows = byCount
      ? [...mine].filter(([, n]) => n > 0).map(([id, n]) => ({ id, n, v: n, rate: rateOf.get(id) })).sort((a, b) => b.n - a.n || a.id.localeCompare(b.id))
      : rated.sort((a, b) => b.v - a.v || b.n - a.n).map((r) => ({ id: r.id, n: r.n, v: r.v, rate: r.v as number | undefined }));
    const byCat = !cat && ef.categories.length ? (await Promise.all(ef.categories.map(async (c) => { const f = await eventFrame(man, 9999, c.key, undefined, level); return f?.cat === c.key ? { key: c.key, label: c.label, v: efCounts(f) } : null; }))).filter((x): x is NonNullable<typeof x> => !!x) : [];
    const values = rows.map((r) => r.v), rates = rated.map((r) => r.v).sort((a, b) => a - b);
    const sumMap = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
    return { level, rows, byCount, apart, typicalRate: rates.length ? rates[rates.length >> 1]! : 0, total, byCat, period: ef.period, label: ef.catLabel, noun: ef.unit.split(".")[0] || "records", cityShare: cat ? sumMap(mine) / Math.max(1, sumMap(total)) : undefined, typical: values.length ? values.slice().sort((a, b) => a - b)[values.length >> 1]! : 0, scale: railScale(values) };
  }, [dataset, cat, q]).data;
  const level: Grain = d?.level ?? "nta";
  const name = (id: string) => (level === "nta" ? places?.nta[id]?.[0] : level === "zip" ? msg.pl_zip({ id }) : places?.tract[id] ? `${places.tract[id][0].replace("Census tract", "Tract")} · ${places.nta[places.tract[id][1]]?.[0] ?? ""}` : undefined) ?? id;
  const what = d ? (d.label ? `${lowerName(d.label)} ${d.noun}` : d.noun) : msg.pl_cat_records();
  const go = (id: string) => nav({ layers: [dataset, "boro"], sel: [`${level}:${id}`], level, cat, rank: "top", steps: [], query: undefined }, { push: true });
  const share = (id: string) => (d && cat ? (d.rows.find((r) => r.id === id)?.n ?? 0) / Math.max(1, d.total.get(id) ?? 0) : undefined);
  const sub = (id: string) => !d ? "" : cat ? (() => { const v = share(id); return v != null && d.cityShare != null ? msg.pl_cat_share({ share: pcCat(v), city: pcCat(d.cityShare) }) : ""; })() : (() => { const t = topCategory(id, d.byCat, d.total.get(id) ?? 0); return t ? msg.pl_cat_most_kind({ kind: lowerName(t.label), share: pcCat(t.share) }) : ""; })();
  useAnswerMap(d?.rows.length && !d.byCount ? { kind: "areas", level, digits: d.typicalRate < 10 ? 1 : 0, over: true, values: Object.fromEntries([...d.rows, ...d.apart].map((r) => [r.id, d.typicalRate < 10 ? Math.round(r.v * 10) / 10 : Math.round(r.v)])), title: msg.pl_cat_map_title({ what: cap(what) }), unit: msg.pl_cat_map_unit({ period: d.period, one: ONE[level]() }), high: msg.pl_cat_map_high(), low: msg.pl_cat_map_low() } : null, [d, what]);
  const hover = useRowHover(), top = d?.rows[0], topShare = top ? share(top.id) : undefined;
  return (
    <Answer
      label={msg.pl_cat_most({ what })}
      kick={(d?.byCount ? (d ? msg.pl_cat_kick_count_period : msg.pl_cat_kick_count) : d ? msg.pl_cat_kick_rate_period : msg.pl_cat_kick_rate)({ what, places: WORD[level](), period: d?.period ?? "" })}
      headline={top && d ? (() => {
        const they = topShare != null && d.cityShare ? msg.pl_cat_they_are({ share: pcCat(topShare), noun: d.noun, city: pcCat(d.cityShare) }) : "";
        const first = d.byCount
          ? top.rate != null && d.typicalRate ? msg.pl_cat_headline_count_rate({ top: name(top.id), what, n: count(top.n), period: d.period, rate: num(top.rate), typical: num(d.typicalRate), one: ONE[level]() }) : msg.pl_cat_headline_count({ top: name(top.id), what, n: count(top.n), period: d.period })
          : d.typical ? msg.pl_cat_headline_rate_times({ top: name(top.id), what, rate: num(top.v), period: d.period, n: count(top.n), times: num(top.v / d.typical), one: ONE[level]() }) : msg.pl_cat_headline_rate({ top: name(top.id), what, rate: num(top.v), period: d.period, n: count(top.n) });
        return they ? `${first} ${they}` : first;
      })() : msg.pl_cat_most({ what })}
      lede={ledeOf(d, msg.pl_cat_loading, () => (cat ? msg.pl_cat_missing_cat : msg.pl_cat_missing)({ one: ONE[level]() }), (x) => x.byCount ? msg.pl_cat_lede_count({ places: WORD_CAP[level](), what, period: x.period }) : [msg.pl_cat_lede_rate({ places: WORD_CAP[level](), what, period: x.period, n: count(x.rows.length) }), cat ? msg.pl_cat_lede_share() : msg.pl_cat_lede_top(), msg.pl_cat_lede_notch()].join(" "))}
      note={d?.rows.length ? [d.apart.length ? msg.pl_cat_apart({ list: d.apart.map((a) => msg.pl_cat_apart_item({ name: name(a.id), rate: num(a.v), n: count(a.n) })).join("; "), ratio: String(APART_RATIO), one: ONE[level]() }) : "", d.byCount ? msg.pl_cat_note_count() : "", msg.pl_cat_note()].filter(Boolean).join(" ") : undefined}
      next={ask && top ? [{ label: msg.pl_cat_next_rising({ name: name(top.id).split(" · ").pop() ?? "" }), go: () => ask(`is ${what} going up in ${level === "tract" ? places?.nta[places.tract[top.id]?.[1] ?? ""]?.[0] ?? name(top.id) : name(top.id)}`) }, ...(level !== "zip" ? [{ label: level === "nta" ? msg.pl_cat_next_tract() : msg.pl_cat_next_nta(), go: () => ask(`${level === "nta" ? "hotspots of" : "neighborhoods with the most"} ${what}`) }] : [])] : undefined}
    >
      {d?.rows.length ? (
        <>
          <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: "minmax(0,1fr) 112px" }}><span /><span {...stylex.props(s.hcol)}>{d.byCount ? msg.pl_cat_col_count() : msg.pl_cat_col_rate()}</span></div>
          <ol {...stylex.props(s.rows)}>
            {d.rows.slice(0, 12).map((r, i) => (
              <li key={r.id}>
                <button type="button" onClick={() => go(r.id)} {...hover(r.id)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: "minmax(0,1fr) 112px" }}>
                  <span {...stylex.props(s.who, st.span)}><span {...stylex.props(s.name, i === 0 && s.strong)}>{i + 1}. {name(r.id)}</span></span>
                  <span {...stylex.props(s.sub)}>{[d.byCount ? (r.rate != null ? msg.pl_cat_row_rate({ rate: num(r.rate) }) : msg.pl_cat_row_few()) : count(r.n), sub(r.id)].filter(Boolean).join(" · ")}</span>
                  <span {...stylex.props(s.cell)}><span {...stylex.props(s.val, i === 0 && s.strong)}>{d.byCount ? count(r.n) : num(r.v)}</span><Rail scale={d.scale} value={r.v} strong={i === 0} title={d.byCount ? msg.pl_cat_rail_count({ n: count(r.n), what, one: ONE[level](), typical: count(d.typical) }) : msg.pl_cat_rail_rate({ rate: num(r.v), one: ONE[level](), typical: num(d.typical) })} /></span>
                </button>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </Answer>
  );
}

// 4. CuisineRank
function cuisinePaint(file: CuisinesFile, x: CuisineAsk, w: { a: string; b: string }, borough?: string): PaintInput | null {
  if (x.grain === "borough") return null;
  const one = x.grain === "zip" ? msg.cu_one_zip() : msg.cu_one_nta(), rows = placeCounts(file, x, borough);
  return x.order === "vs"
    ? { kind: "areas", level: x.grain, over: true, values: Object.fromEntries(rows.filter((r) => r.a + r.b > 0).map((r) => [r.id, Math.round((r.a / (r.a + r.b)) * 100)])), title: cap(msg.cu_map_title_vs({ a: w.a, b: w.b })), unit: msg.cu_map_unit_vs({ one }), high: msg.cu_map_high_vs({ a: w.a }), low: msg.cu_map_low_vs({ b: w.b }) }
    : { kind: "areas", level: x.grain, over: true, values: Object.fromEntries(rows.filter((r) => r.a > 0).map((r) => [r.id, r.a])), title: cap(msg.cu_map_title({ a: w.a })), unit: msg.cu_map_unit({ one }), high: msg.cu_map_high(), low: msg.cu_map_low() };
}

export function CuisineRank({ cat, borough, boot, places, nav, ask }: { cat: string | undefined; borough?: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const x = readCuisineCat(cat), file = useManifestFile<CuisinesFile>(boot, "restaurantlists", "cuisines"), ranked = file && x ? rankCuisines(file, x, borough) : undefined;
  const cLabel = (k: string | undefined) => { const c = cuisineOf(k); return c ? (getLocale() === "es" ? c.es : c.en) : ""; };
  const words = x ? { a: cLabel(x.a), b: cLabel(x.b), units: { zip: msg.cu_units_zip, nta: msg.cu_units_nta, borough: msg.cu_units_borough }[x.grain]() } : undefined;
  const name = (id: string) => (x?.grain === "zip" ? msg.cu_zip({ zip: id }) : x?.grain === "borough" ? places?.borough[id]?.[0] ?? id : places?.nta[id]?.[0] ?? id);
  const sub = (id: string) => (x?.grain === "zip" ? places?.nta[file?.zip_nta?.[id] ?? ""]?.[0] : undefined);
  useAnswerMap(file && x && words ? cuisinePaint(file, x, words, borough) : null, [file, cat, borough]);
  const go = (id: string) => x?.grain === "borough" ? nav({ focus: `borough:${id}`, query: undefined }, { push: true }) : nav({ sel: [`${x?.grain ?? "nta"}:${id}`], level: x?.grain === "zip" ? "zip" : "nta", query: undefined }, { push: true });
  const top = ranked?.rows[0], vs = x?.order === "vs";
  const headline = !x || !words || !ranked ? msg.cu_label()
    : vs ? (top ? cap(msg.cu_headline_vs({ a: words.a, b: words.b, n: String(ranked.rows.length), m: String(ranked.places), units: words.units, name: name(top.id), x: top.a.toLocaleString(), y: top.b.toLocaleString() })) : cap(msg.cu_headline_vs_none({ a: words.a, b: words.b, m: String(ranked.places), units: words.units })))
    : !top ? msg.cu_label() : (x.order === "fewest" ? msg.cu_headline_fewest : msg.cu_headline_most)({ name: name(top.id), cuisine: words.a, n: top.a.toLocaleString() });
  return (
    <Answer
      label={msg.cu_label()} kick={msg.cu_kick()} headline={headline}
      lede={file === undefined ? msg.cu_reading() : file === null || !x || !words ? msg.cu_unpublished() : vs ? msg.cu_lede_vs({ a: words.a, b: words.b, x: cityCount(file, x.a).toLocaleString(), y: cityCount(file, x.b).toLocaleString() }) : msg.cu_lede({ cuisine: words.a, n: cityCount(file, x.a).toLocaleString() })}
      note={file && ranked && ranked.rows.length > 0 ? msg.cu_note({ since: file.since, min: String(MIN_RESTAURANTS) }) : undefined}
      next={x && words && ask && vs && cuisineOf(x.b) ? (() => { const units = { zip: "zip codes", nta: "neighborhoods", borough: "boroughs" }[x.grain], a = cuisineOf(x.a)?.en ?? x.a, b = cuisineOf(x.b)!.en; return [{ label: msg.cu_next_flip({ a: words.a, b: words.b }), go: () => ask(`${units} with more ${b} restaurants than ${a} restaurants`) }, { label: msg.cu_next_most({ a: words.a }), go: () => ask(`${units} with the most ${a} restaurants`) }]; })() : undefined}
    >
      {x && ranked && ranked.rows.length > 0 ? <RankedList numbered={false} hoverable cols="minmax(0,1fr) auto auto" headers={[{}, { label: vs ? cap(words?.a ?? "") : msg.cu_col_n() }, { label: vs ? cap(words?.b ?? "") : msg.cu_col_all() }]} items={ranked.rows.slice(0, 15).map((r, i) => ({ key: r.id, hoverId: r.id, name: `${i + 1}. ${name(r.id)}`, strong: i === 0, sub: sub(r.id), onClick: () => go(r.id), cells: [{ val: r.a.toLocaleString() }, { val: (vs ? r.b : r.all).toLocaleString() }] }))} /> : null}
    </Answer>
  );
}

// 5. EnvironmentRank
export function EnvironmentRank({ cat, boot, places, nav, ask }: { cat: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const set = useManifestFile<EnvSet>(boot, "environment", "set");
  useAnswerMap(set ? envPaint(set, cat) : null, [set, cat]);
  const pick = (sel: string[], level: "nta" | "zip") => nav({ sel, level, rank: undefined, steps: [], query: undefined }, { push: true });
  const next = (skip: string) => (ask ? [["pm25", msg.pl_env_next_pm25(), "where is pm2.5 worst"], ["no2", msg.pl_env_next_no2(), "where is no2 worst"], ["hvi", msg.pl_env_next_hvi(), "hottest neighborhoods in summer"]].filter(([k]) => k !== skip).map(([, label, q]) => ({ label: label!, go: () => ask(q!) })) : undefined);
  if (!set) return <Answer label={msg.pl_env_label()} kick={msg.pl_env_label()} lede={set === undefined ? msg.pl_env_loading() : msg.pl_env_missing()} />;
  if (cat === "hvi") {
    const g = heatGroups(set), five = g.find((x) => x.level === 5), n5 = five?.boroughs.reduce((a, [, zs]) => a + zs.length, 0) ?? 0;
    return (
      <Answer label={msg.pl_env_heat_label()} kick={msg.pl_env_heat_kick()} headline={five ? msg.pl_env_heat_headline({ n: String(n5), boro: five.boroughs[0]![0] }) : msg.pl_env_heat_question()} lede={msg.pl_env_heat_lede()} note={msg.pl_env_heat_note()} next={next("hvi")}>
        {g.filter((x) => x.level >= 4).map((x) => (
          <div key={x.level} {...stylex.props(st.group)}>
            <p {...stylex.props(st.gh)}>{(x.level === 5 ? msg.pl_env_level_most : msg.pl_env_level)({ level: String(x.level), n: String(x.boroughs.reduce((a, [, zs]) => a + zs.length, 0)) })}</p>
            {x.boroughs.map(([b, zs]) => <p key={b} {...stylex.props(st.chips)}><span {...stylex.props(st.boro)}>{b}</span>{zs.map((z) => <button key={z} type="button" onClick={() => pick([`zip:${z}`], "zip")} {...stylex.props(st.chip, x.level === 5 && st.chipHot)}>{z}</button>)}</p>)}
          </div>
        ))}
      </Answer>
    );
  }
  const key = set.air[cat] ? cat : "pm25", otherKey = key === "no2" ? "pm25" : "no2", r = airRank(set, key), r2 = airRank(set, otherKey);
  const [name, kind, unit] = set.measures[key] ?? [key, "", ""];
  if (!r) return <Answer label={msg.pl_env_air()} kick={msg.pl_env_air()} lede={msg.pl_env_air_none()} />;
  const other = new Map(r2?.rows.map((x) => [x.cd, x.v])), scale = railScale(r.rows.map((x) => x.v)), top = r.rows[0], short = name.split(" (")[0]!, fmt = (v: number) => v.toFixed(1);
  return (
    <Answer
      label={msg.pl_env_air_label()} kick={msg.pl_env_air_kick({ what: short, year: String(r.year) })}
      headline={top ? (r.city != null ? msg.pl_env_air_headline_city({ what: short, top: top.name, value: fmt(top.v), unit, city: fmt(r.city) }) : msg.pl_env_air_headline({ what: short, top: top.name, value: fmt(top.v), unit })) : msg.pl_env_air_worst({ name })}
      lede={[msg.pl_env_air_lede({ kind, year: String(r.year), unit }), r2 ? msg.pl_env_air_beside({ other: String(set.measures[otherKey]?.[0]) }) : "", msg.pl_rail_note(), msg.pl_env_air_choose()].filter(Boolean).join(" ")}
      note={msg.pl_env_air_note()} next={next(key)}
    >
      <RankedList items={r.rows.slice(0, 12).map((x, i) => ({
        key: x.cd, name: x.name, strong: i === 0, onClick: () => x.ntas.length && pick(x.ntas.map((n) => `nta:${n}`), "nta"),
        sub: `${x.ntas.length > 3 ? msg.pl_env_and_more({ list: x.ntas.slice(0, 3).map((n) => places?.nta[n]?.[0] ?? n).join(", "), n: String(x.ntas.length - 3) }) : x.ntas.slice(0, 3).map((n) => places?.nta[n]?.[0] ?? n).join(", ")}${other.get(x.cd) != null ? ` · ${set.measures[otherKey]?.[0].split(" (")[0]} ${fmt(other.get(x.cd)!)}` : ""}`,
        val: fmt(x.v), rail: { scale, value: x.v, title: `${short} ${fmt(x.v)} ${unit}` },
      }))} />
    </Answer>
  );
}

// 6. GentrifyRank
export function GentrifyRank({ boot, places, nav, ask }: { boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const BUILD = [2010, 2019] as const, pc = (v: number) => `${v >= 0 ? "+" : ""}${Math.round(v)}%`;
  const d = useAsync(async () => {
    if (!places) return undefined;
    const rent = await loadManifest(boot.root, boot.datasets, "rent"), re = rent?.cubes["acs5.tract.2020"], rp = re?.series["real-all"];
    if (!re || !rp) return null;
    const [tids, rc, nb, homes, price, scnt] = await Promise.all([loadIds(re.ids), loadCube(rp), loadCubeSlice(boot, "dobbisjobs", "dobbisjobs.nta.2020.new-building"), loadCubeSlice(boot, "pluto", "pluto.nta.2020.units_res"), loadCubeSlice(boot, "sales", "sales.nta.2020.median_price"), loadCubeSlice(boot, "sales", "sales.nta.2020")]);
    const ys = rc.years.map((y) => y.year), y0 = ys.includes(2010) ? 2010 : ys[0]!, y1 = ys[ys.length - 1]!;
    const start: { nta: string; v: number }[] = [], chg: { nta: string; v: number }[] = [];
    tids.forEach((id, i) => { const nta = places.tract[id]?.[1], a = cellAt(rc, y0, i), b = cellAt(rc, y1, i); if (nta && a != null && b != null && a > 0) { start.push({ nta, v: a }); chg.push({ nta, v: (b / a - 1) * 100 }); } });
    const s0 = typicalBy(start), ch = typicalBy(chg), build = new Map<string, number>(), pchg = new Map<string, number>();
    let pYears: [number, number] | undefined;
    if (nb && homes) {
      const hy = homes.cube.years[homes.cube.years.length - 1]!.year;
      nb.ids.forEach((id, i) => {
        const h = cellAt(homes.cube, hy, homes.ids.indexOf(id), homes.scale);
        let n = 0; for (let y = BUILD[0]; y <= BUILD[1]; y++) n += cellAt(nb.cube, y, i, nb.scale) ?? 0;
        if (h && h >= 500) build.set(id, (n * 1000) / h);
      });
    }
    if (price && scnt) {
      const full = price.cube.years.map((y) => y.year).filter((y) => y < new Date().getFullYear());
      if (full.length >= 4) {
        const a = full.slice(0, 2), b = full.slice(-2); pYears = [a[0]!, b[1]!];
        price.ids.forEach((id, i) => {
          const ci = scnt.ids.indexOf(id), mean = (ys2: number[]) => { const v = ys2.map((y) => cellAt(price.cube, y, i, price.scale)).filter((x): x is number => x != null); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null; };
          const nA = a.reduce((p, y) => p + (cellAt(scnt.cube, y, ci, scnt.scale) ?? 0), 0), nB = b.reduce((p, y) => p + (cellAt(scnt.cube, y, ci, scnt.scale) ?? 0), 0), pa = mean(a), pb = mean(b);
          if (pa && pb && nA >= 20 && nB >= 20) pchg.set(id, (pb / pa - 1) * 100);
        });
      }
    }
    const xs: GentrifyIn[] = [...ch].flatMap(([id, rent2]) => (s0.has(id) && places.nta[id] ? [{ id, start: s0.get(id)!, rent: rent2, build: build.get(id) ?? null, price: pchg.get(id) ?? null }] : []));
    const periods = re.periods ?? {};
    return { ...gentrifying(xs), from: periods[String(y0)] ?? String(y0), to: periods[String(y1)] ?? String(y1), pYears, scales: [railScale(xs.map((x) => x.rent)), railScale(xs.flatMap((x) => (x.build == null ? [] : [x.build]))), railScale(xs.flatMap((x) => (x.price == null ? [] : [x.price])))] };
  }, [!!places]).data;
  const name = (id: string) => ntaName(places, id), go = (id: string) => goNta(nav, "rent", id, { lens: "change" }), shown = d?.rows.slice(0, 12) ?? [], top = shown[0];
  return (
    <Answer
      label={msg.pl_gent_label()} kick={d ? msg.pl_gent_kick_years({ from: d.from, to: d.to }) : msg.pl_gent_kick()}
      headline={top && d ? (() => { const v = { name: name(top.id), rent: pc(top.rent), price: top.price != null ? pc(top.price) : "", build: top.build != null ? num(top.build) : "", y0: String(BUILD[0]), y1: String(BUILD[1]) }; return top.price != null ? (top.build != null ? msg.pl_gent_headline_price_build(v) : msg.pl_gent_headline_price(v)) : top.build != null ? msg.pl_gent_headline_build(v) : msg.pl_gent_headline(v); })() : msg.pl_gent_question()}
      lede={ledeOf(d, msg.pl_gent_loading, msg.pl_gent_missing, (x) => (x.pYears ? msg.pl_gent_lede_years : msg.pl_gent_lede)({ start: usd(x.cityStart), from: x.from, n: String(x.rows.length), of: String(x.considered), to: x.to, y0: String(BUILD[0]), y1: String(BUILD[1]), p0: String(x.pYears?.[0] ?? ""), p1: String(x.pYears?.[1] ?? "") }))}
      note={d ? msg.pl_gent_note() : undefined}
      next={top && ask ? [{ label: msg.pl_next_map({ name: name(top.id) }), go: () => go(top.id) }, { label: msg.pl_gent_next_rent(), go: () => ask("where is rent rising fastest") }, { label: msg.pl_gent_next_new(), go: () => ask("where are new apartments being built") }] : undefined}
    >
      {shown.length && d ? (
        <>
          <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: "20px minmax(0,1fr)" }}><span /><span {...stylex.props(st.parts)}>{[msg.pl_gent_col_rent(), msg.pl_gent_col_build(), msg.pl_gent_col_sales()].map((h, k) => <span key={k} {...stylex.props(s.hcol)}>{h}</span>)}</span></div>
          <ol {...stylex.props(s.rows)}>
            {shown.map((r, i) => (
              <li key={r.id}>
                <button type="button" onClick={() => go(r.id)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: "20px minmax(0,1fr)" }}>
                  <span {...stylex.props(s.n)}>{i + 1}</span>
                  <span {...stylex.props(s.who)}>
                    <span {...stylex.props(s.name, i === 0 && s.strong)}>{name(r.id)}</span>
                    <span {...stylex.props(s.sub)}>{msg.pl_gent_sub({ start: usd(r.start), n: r.score })}</span>
                    <span {...stylex.props(st.parts)}>
                      {([[r.rent, pc(r.rent)], [r.build, r.build == null ? "–" : num(r.build)], [r.price, r.price == null ? "–" : pc(r.price)]] as [number | null, string][]).map(([v, label], k) => (
                        <span key={k} {...stylex.props(s.cell)}><span {...stylex.props(s.val, st.cap)}>{label}</span>{v != null ? <Rail scale={d.scales[k]!} value={v} strong={i === 0} title={msg.pl_gent_rail({ value: label, pct: String(r.pcts[k]) })} /> : null}</span>
                      ))}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {top ? <WorthKnowing level="nta" id={top.id} name={name(top.id)} boot={boot} nav={nav} skip={new Set(["rent", "sales", "dobbisjobs", "dobbisjobs.new-building"])} lead={msg.pl_also_true({ name: name(top.id) })} /> : null}
        </>
      ) : null}
    </Answer>
  );
}

// 7. HealthRank
export function HealthRank({ ind, measure, low = false, boro, boot, nav, ask }: { ind: number; measure: number; low?: boolean; boro?: string; boot: Boot; nav: Nav; ask?: (q: string) => void }) {
  const GEO_WORD = { CD: msg.pl_health_geo_cd, UHF42: msg.pl_health_geo_uhf } as const, digit = boro ? BORO_DIGIT[boro] : undefined;
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "ehdp");
    if (!m?.files?.index || !m.files.ind) return null;
    const [idx, data] = await Promise.all([pubJson<EhdpIndex>(m.files.index), pubJson<EhdpData>(`${m.files.ind}${ind}.json`)]);
    const indicator = idx.indicators.find((i) => i.id === ind), meas = indicator?.measures.find((x) => x.id === measure);
    if (!indicator || !meas) return null;
    const geo = meas.geos.includes("CD") ? ("CD" as const) : ("UHF42" as const), l = latest(data[String(measure)]?.[geo]);
    if (!l) return null;
    if (low) l.rows.reverse();
    const inBoro = digit && geo === "CD" ? IN_BORO[Number(digit) - 1] : undefined;
    if (inBoro) l.rows = l.rows.filter((r) => r.id.startsWith(digit ?? ""));
    const city = Object.values(data[String(measure)]?.Citywide ?? {})[0]?.find(([p]) => p === l.period)?.[1] ?? null;
    const siblings = idx.indicators.filter((i) => i.id !== ind && i.name.split(/[ (,:]/)[0] === indicator.name.split(/[ (,:]/)[0]).slice(0, 2);
    return { idx, indicator, meas, geo, ...l, city, siblings, inBoro, scale: railScale(l.rows.map((r) => r.v)) };
  }, [ind, measure, low, digit]).data;
  const name = (id: string) => (d ? (d.idx.names[d.geo]?.[id] ?? id).replace(/\s*\(CD\d+\)$/, "") : id);
  const where = (id: string) => (d?.geo === "CD" ? msg.pl_health_district({ boro: BORO_NAMES[Number(id[0])] ?? "", n: String(Number(id.slice(1))) }) : "");
  const unit = /percent/i.test(`${d?.meas.type ?? ""} ${d?.meas.display ?? ""}`) ? "%" : d?.meas.display ? ` ${d.meas.display}` : "";
  const fmt = (v: number) => (unit === "%" ? `${num(v)}%` : /degrees fahrenheit/i.test(d?.meas.type ?? "") ? `${Math.round(v)}°F` : num(v)), level = unit === "%" || !d?.meas.display;
  const go = (id: string) => {
    if (!d) return;
    const sel = d.geo === "CD" ? Object.entries(d.idx.nta_cd).filter(([, cd]) => cd === id).map(([nta]) => `nta:${nta}`) : Object.entries(d.idx.zip_uhf).filter(([, u]) => u === id).map(([zip]) => `zip:${zip}`);
    if (sel.length) nav({ layers: ["boro"], sel, level: d.geo === "CD" ? "nta" : "zip", rank: undefined, steps: [], query: undefined }, { push: true });
  };
  useAnswerMap(d ? (() => {
    const by = new Map(d.rows.map((r) => [r.id, r.v])), values = Object.fromEntries((d.geo === "CD" ? Object.entries(d.idx.nta_cd) : Object.entries(d.idx.zip_uhf)).flatMap(([place, g]) => (by.has(g) ? [[place, by.get(g)!]] : [])));
    return Object.keys(values).length ? { kind: "areas" as const, level: d.geo === "CD" ? ("nta" as const) : ("zip" as const), values, digits: 1, title: d.indicator.name.split(" (")[0]!, unit: (d.geo === "CD" ? msg.pl_health_map_unit_cd : msg.pl_health_map_unit_uhf)({ measure: d.meas.display || d.meas.type, period: d.period }), high: low ? msg.pl_map_worse() : msg.pl_map_higher(), low: msg.pl_map_lower() } : null;
  })() : null, [d, low]);
  const shown = d?.rows.slice(0, 12) ?? [], top = shown[0], what = d ? lowerName(d.indicator.name.replace(/\s*\(([^)]+)\)/, " among $1")) : "";
  const times = top && d?.city ? top.v / d.city : undefined, tied = top && d ? d.rows.filter((r) => r.v === top.v).length : 0;
  return (
    <Answer
      label={d?.indicator.name ?? msg.pl_health_label()}
      kick={d ? msg.pl_health_kick({ measure: `${d.meas.type.toLowerCase()}${unit === "%" ? "" : unit}`, geo: GEO_WORD[d.geo](), period: d.period }) : msg.pl_health_kick_loading()}
      headline={top && d ? (() => {
        const city = d.city != null ? fmt(d.city) : undefined;
        if (tied > 1) { const v = { n: String(tied), geo: GEO_WORD[d.geo](), name: lowerName(d.indicator.name), value: `${fmt(top.v)}${unit === "%" ? "" : unit}`, top: name(top.id), city: city ?? "" }; return low ? (city ? msg.pl_health_tied_low_city(v) : msg.pl_health_tied_low(v)) : city ? msg.pl_health_tied_high_city(v) : msg.pl_health_tied_high(v); }
        if (d.inBoro && city) { const v = { top: name(top.id), what: level ? lowerName(d.indicator.name) : what, value: `${fmt(top.v)}${level ? "" : unit}`, city, in: d.inBoro(), times: !level && times !== undefined && times >= 1.5 ? ` (${times.toFixed(1)}×)` : "" }; return (low ? msg.pl_health_in_low : msg.pl_health_in_high)(v); }
        if (level) { const v = { top: name(top.id), name: lowerName(d.indicator.name), value: fmt(top.v), city: city ?? "" }; return low ? (city ? msg.pl_health_level_low_city(v) : msg.pl_health_level_low(v)) : city ? msg.pl_health_level_high_city(v) : msg.pl_health_level_high(v); }
        const v = { top: name(top.id), what, value: `${fmt(top.v)}${unit}`, city: city ?? "", times: city && times && times >= 1.5 ? ` (${times.toFixed(1)}×)` : "" };
        return low ? (city ? msg.pl_health_rate_low_city(v) : msg.pl_health_rate_low(v)) : city ? msg.pl_health_rate_high_city(v) : msg.pl_health_rate_high(v);
      })() : msg.pl_health_label()}
      lede={ledeOf(d, msg.pl_health_loading, msg.pl_health_missing, (x) => [x.indicator.about ?? "", (low ? msg.pl_health_lede_low : msg.pl_health_lede_high)({ measure: `${x.meas.type}${unit && unit !== "%" ? unit : ""}`, period: x.period, n: String(x.rows.length), geo: GEO_WORD[x.geo]() }), /age-adjusted/i.test(x.meas.type) ? msg.pl_health_age_adjusted() : "", msg.pl_rail_note()].filter(Boolean).join(" "))}
      note={d ? (d.meas.geos.includes("CD") ? msg.pl_health_note() : msg.pl_health_note_uhf()) : undefined}
      next={top && d && ask ? [{ label: msg.pl_next_map({ name: name(top.id) }), go: () => go(top.id) }, ...d.siblings.map((x) => ({ label: x.name, go: () => ask(`${x.name} by neighborhood`) }))] : undefined}
    >
      {shown.length && d ? <RankedList items={shown.map((r, i) => ({ key: r.id, name: name(r.id), strong: i === 0, onClick: () => go(r.id), sub: [where(r.id), r.prev != null ? (r.v > r.prev ? msg.pl_health_up_from : r.v < r.prev ? msg.pl_health_down_from : msg.pl_health_level_from)({ prev: fmt(r.prev) }) : null].filter(Boolean).join(" · "), val: fmt(r.v), rail: { scale: d.scale, value: r.v, title: `${fmt(r.v)}${unit === "%" ? "" : unit}` } }))} /> : null}
    </Answer>
  );
}

// 8. IntersectionRank
export function IntersectionRank({ by, q, at = [], boot, places, ask }: { by: XBy; q?: string; at?: EntityRef[]; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const SHOWN = 15, TITLE: Record<XBy, () => string> = { severity: msg.pl_x_title_severity, ped: msg.pl_x_title_ped, cyc: msg.pl_x_title_cyc };
  const HEADLINE: Record<XBy, typeof msg.pl_x_headline_severity> = { severity: msg.pl_x_headline_severity, ped: msg.pl_x_headline_ped, cyc: msg.pl_x_headline_cyc };
  const crashes = (n: number) => msg.pl_x_crashes({ count: n, n: count(n) }), ix = useManifestFile<XIndex>(boot, "intersections", "index");
  const hood = at.length && at.every((e) => e.kind === "nta") ? at : undefined, ntas = hood ? new Set(hood.map((e) => e.id)) : undefined, boro = ntas ? undefined : boroughIn(q ?? "");
  const ranked = ix ? rankIntersections(ix.top, ix.ranked_from, by, boro, ntas) : [], rows = ranked.slice(0, SHOWN), all = ranked.slice(0, 100);
  const head = by === "cyc" ? X.cyc : by === "ped" ? X.ped : undefined;
  const placeLabel = hood ? placeName(hood, places) : boro ? boro.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : undefined;
  const { mk, all: showAll, setAll: setShowAll } = useMarkExpand(SHOWN), listed = showAll ? all : rows;
  useAnswerMap(ix && all.length ? { kind: "marks", marks: all.map(({ row }) => (row[3] != null && row[4] != null ? { lon: row[3], lat: row[4] } : null)), title: placeLabel ? msg.pl_x_title_in({ title: TITLE[by](), place: placeLabel }) : TITLE[by](), unit: (head === X.cyc ? msg.pl_x_unit_cyc : head === X.ped ? msg.pl_x_unit_ped : msg.pl_x_unit_hurt)({ n: count(all.length), year: String(ix.ranked_from) }) } : null, [ix, by, boro, placeLabel]);
  const near = ix?.bike_near_m ?? 25, bikes = by === "cyc" ? bikeTally(rows.map((r) => r.row)) : undefined;
  const bikeLine = bikes ? msg.pl_x_bike_line({ count: bikes.protected, rows: count(rows.length), protected: count(bikes.protected), m: String(near), other: count(bikes.other), none: count(bikes.none) }) : "";
  const where = placeLabel ? msg.pl_x_where({ place: placeLabel }) : "", among = hood && ix ? msg.pl_x_among({ count: ranked.length, top: count(ix.top.length), n: count(ranked.length), where }) : "", top = rows[0];
  const worst = top ? (head != null ? (by === "cyc" ? msg.pl_x_worst_cyc : msg.pl_x_worst_ped)({ n: count(top.t[head]!) }) : top.t[X.killed]! ? msg.pl_x_worst_killed({ count: top.t[X.killed]!, killed: count(top.t[X.killed]!), n: count(top.t[X.injured]!) }) : msg.pl_x_worst_injured({ n: count(top.t[X.injured]!) })) : "";
  return (
    <Answer
      label={msg.pl_x_label()} kick={ix ? msg.pl_x_kick_years({ place: placeLabel ?? msg.pl_x_nyc(), year: String(ix.ranked_from) }) : msg.pl_x_kick({ place: placeLabel ?? msg.pl_x_nyc() })}
      headline={top ? HEADLINE[by]({ name: xName(top.row), where, worst, year: String(ix!.ranked_from) }) : ix && hood ? msg.pl_x_none_here({ n: count(ix.top.length), where }) : placeLabel ? msg.pl_x_title_in({ title: TITLE[by](), place: placeLabel }) : TITLE[by]()}
      lede={ledeOf(ix, msg.pl_x_loading, msg.pl_x_missing, () => [among, (head === X.cyc ? msg.pl_x_lede_cyc : head === X.ped ? msg.pl_x_lede_ped : msg.pl_x_lede_severity)(), bikeLine].filter(Boolean).join(" "))}
      note={ix ? (bikes ? `${msg.pl_x_note()} ${msg.pl_x_note_protected()}` : msg.pl_x_note()) : undefined}
      next={ix && ask ? [...(by !== "ped" ? [{ label: msg.pl_x_next_ped(), go: () => ask(`where are pedestrians hit most${placeLabel ? ` in ${placeLabel}` : ""}`) }] : []), ...(by !== "cyc" ? [{ label: msg.pl_x_next_cyc(), go: () => ask(`where do cyclists get hit most${placeLabel ? ` in ${placeLabel}` : ""}`) }] : []), ...(by !== "severity" ? [{ label: msg.pl_x_next_severity(), go: () => ask(`most dangerous intersections${placeLabel ? ` in ${placeLabel}` : ""}`) }] : []), ...(hood ? [{ label: msg.pl_x_next_citywide(), go: () => ask(by === "cyc" ? "where do cyclists get hit most" : by === "ped" ? "where are pedestrians hit most" : "most dangerous intersections") }] : [])] : undefined}
    >
      {rows.length ? (
        <RankedList cols="20px minmax(0,1fr) auto" items={listed.map(({ row, t: v }, i) => ({
          key: `${row[0]}|${row[1]}|${row[2]}`, name: xName(row), strong: i === 0, lit: mk.lit === i, rowProps: mk.row(i),
          sub: `${row[5] ? `${places?.nta[row[5]]?.[0] ?? row[5]} · ` : ""}${msg.pl_x_row({ crashes: crashes(v[X.crashes]!), ped: count(v[X.ped]!), cyc: count(v[X.cyc]!) })}`,
          sub2: by === "cyc" && bikeAt(row, near) ? <span {...stylex.props(!row[7] && st.none)}>{upperFirst(bikeAt(row, near)!)}</span> : undefined,
          val: head != null ? count(v[head]!) : v[X.killed]! > 0 ? msg.pl_x_killed({ n: count(v[X.killed]!) }) : msg.pl_x_hurt({ n: count(v[X.injured]!) }),
          detail: mk.open === i && ix ? (
            <div {...stylex.props(s.record)}>
              <p {...stylex.props(s.recordLine)}>{(v[X.killed]! ? msg.pl_x_record_killed : msg.pl_x_record)({ year: String(ix.ranked_from), crashes: crashes(v[X.crashes]!), hurt: count(v[X.injured]!), killed: count(v[X.killed]!), ped: count(v[X.ped]!), cyc: count(v[X.cyc]!) })}</p>
              {bikeAt(row, near) ? <p {...stylex.props(s.recordLine)}>{upperFirst(bikeAt(row, near)!)}.</p> : null}
              <ol aria-label={msg.pl_lane_by_year()} {...stylex.props(s.rows)}>{row[6].filter((y) => y[0]! >= ix.ranked_from).toReversed().map((y) => <li key={y[0]} {...stylex.props(s.recordLine)}>{(y[1 + X.killed]! ? msg.pl_x_year_killed : msg.pl_x_year)({ year: String(y[0]), crashes: crashes(y[1 + X.crashes]!), hurt: count(y[1 + X.injured]!), killed: count(y[1 + X.killed]!) })}</li>)}</ol>
            </div>
          ) : undefined,
        }))} />
      ) : null}
      {all.length > SHOWN ? <button type="button" onClick={() => setShowAll(!showAll)} {...stylex.props(s.more)}>{showAll ? msg.pl_show_fewer() : msg.pl_show_all({ n: count(all.length) })}</button> : null}
    </Answer>
  );
}

// 9. LandlordRank + LandlordStanding
type LLRow = [id: string, name: string, lots: number, homes: number, count: number, per100: number, office?: 1];
interface LLTopFile { measures: string[]; min_homes: number; window_months: number; from: number; to: number; top: Record<string, LLRow[]> }
type LLDist = { dist: Record<string, number[]> };
const LL_WHAT: Record<string, [() => string, () => string, string, () => string]> = {
  hpdviol: [msg.pl_ll_hpdviol, msg.pl_ll_unit_violations, "worst landlords by hpd violations", msg.pl_ll_hpdviol],
  hpdcomp: [msg.pl_ll_hpdcomp, msg.pl_ll_unit_complaints, "which landlords have the most tenant complaints", msg.pl_ll_hpdcomp_short],
  litig: [msg.pl_ll_litig, msg.pl_ll_unit_cases, "which landlords have the most housing court cases", msg.pl_ll_litig_short],
  evict: [msg.pl_ll_evict, msg.pl_ll_unit_evictions, "which landlords have the most evictions", msg.pl_ll_evict],
  dobviol: [msg.pl_ll_dobviol, msg.pl_ll_unit_violations, "which landlords have the most dob violations", msg.pl_ll_dobviol],
  ecb: [msg.pl_ll_ecb, msg.pl_ll_unit_violations, "which landlords have the most ecb violations", msg.pl_ll_ecb],
  heat: [msg.pl_ll_heat, msg.pl_ll_unit_heat, "which landlords have the most heat complaints", msg.pl_ll_heat_short],
};
const llWhat = (measure: string): [string, string] => { const w = LL_WHAT[measure]; return w ? [w[0](), w[1]()] : [measure, msg.pl_cat_records()]; };
const llMon = (m: number) => { const x = monthOf(m); return new Date(Date.UTC(x.year, x.month - 1, 15)).toLocaleString(intlLocale(), { month: "short", year: "numeric", timeZone: "UTC" }); };
const llPer = (v: number) => (v >= 10 ? count(Math.round(v)) : v.toFixed(1));

export function LandlordRank({ measure, boro, boot, ask }: { measure: string; boro?: string; boot: Boot; ask?: (q: string) => void }) {
  const digit = boro !== undefined ? BORO_DIGIT[boro] : undefined;
  const f = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "landlords");
    if (!m?.files?.top) return null;
    const [top, dist, own] = await Promise.all([pubJson<LLTopFile>(m.files.top), m.files.dist ? pubJson<LLDist>(m.files.dist).catch(() => null) : null, digit && m.files.boros ? pubJson<Pick<LLTopFile, "top">>(`${m.files.boros}${digit}.json`).catch(() => null) : null]);
    return { ...top, top: own?.top ?? top.top, inBoro: !!own, q: dist?.dist[measure] };
  }, [measure, digit]).data;
  const scope = f?.inBoro && digit ? IN_BORO[Number(digit) - 1]!() : undefined, rows = f?.top[measure] ?? [], scale = railScale(f?.q ?? rows.map((r) => r[5])), [title, unit] = llWhat(measure), top = rows[0];
  return (
    <Answer
      label={msg.pl_ll_label()} kick={f ? msg.pl_ll_kick_period({ from: llMon(f.from), to: llMon(f.to) }) : msg.pl_ll_kick()}
      headline={top && f ? (() => { const v = { name: networkTitle(top[1], top[6] === 1), unit, rate: llPer(top[5]), home: count(Math.round(top[5] / 100)) }, perHome = top[5] >= 200; return scope ? (perHome ? msg.pl_ll_headline_home_in : msg.pl_ll_headline_in)({ ...v, scope }) : (perHome ? msg.pl_ll_headline_home : msg.pl_ll_headline)(v); })() : msg.pl_ll_per100({ title })}
      lede={ledeOf(f, msg.pl_ll_loading, msg.pl_ll_missing, (x) => scope ? msg.pl_ll_lede_in({ title, n: count(x.min_homes), scope }) : msg.pl_ll_lede({ title, n: count(x.min_homes) }))}
      note={f ? (digit && !scope ? `${msg.pl_ll_no_boro()} ${msg.pl_ll_note()}` : msg.pl_ll_note()) : undefined}
      next={f && ask ? Object.entries(LL_WHAT).filter(([k]) => k !== measure && f.measures.includes(k)).slice(0, 3).map(([, [, , q, short]]) => ({ label: short(), go: () => ask(q) })) : undefined}
    >
      <RankedList items={rows.slice(0, 15).map((r, i) => ({ key: r[0], href: `/o/${r[0]}`, name: networkTitle(r[1], r[6] === 1), strong: i === 0, sub: msg.pl_ll_row({ count: r[2], n: count(r[4]), unit, homes: count(r[3]), buildings: count(r[2]) }), val: llPer(r[5]), rail: { scale, value: r[5], title: msg.pl_ll_rail({ rate: llPer(r[5]), unit }) } }))} />
    </Answer>
  );
}

export function LandlordStanding({ id, measure, boot }: { id: string; measure: string; boot: Boot }) {
  const d = useAsync(async () => {
    const [m, o] = await Promise.all([loadManifest(boot.root, boot.datasets, "landlords"), loadManifest(boot.root, boot.datasets, "owners")]);
    if (!m?.files?.top || !m.files.dist || !m.files.stats) return null;
    const [top, dist, stats, net] = await Promise.all([pubJson<LLTopFile>(m.files.top), pubJson<LLDist>(m.files.dist), pubJson<Record<string, number[]>>(`${m.files.stats}${id.slice(0, 2)}.json`).catch(() => null), o?.files?.networks ? pubJson<NetworkFile>(`${o.files.networks}${id}.json`).catch(() => null) : null]);
    const q = dist.dist[measure];
    return { top, st: standingOf(stats?.[id], top.measures, measure, q, top.min_homes), net, scale: q ? railScale(q) : null };
  }, [id, measure]).data;
  const worst = useAsync(d?.net?.lots?.length ? async () => {
    const bm = await loadManifest(boot.root, boot.datasets, "buildings");
    if (!bm?.files?.lots) return null;
    const mine = d.net!.lots.slice(0, 60).map((l) => l[0]);
    const blocks = await Promise.all([...new Set(mine.map(blockOf))].map((b) => pubJson<BlockFile>(`${bm.files!.lots}${b}.json`).catch(() => null)));
    const lots: Record<string, Lot> = {};
    for (const b of blocks) for (const k of mine) if (b?.lots[k]) lots[k] = b.lots[k]!;
    return { rows: worstLots(lots, measure, d.top.from, d.top.to), read: Object.keys(lots).length, of: d.net!.n };
  } : null, [id, measure, d?.net?.id]).data;
  const [title, unit] = llWhat(measure), name = d?.net ? networkTitle(d.net.name, d.net.office === true) : msg.pl_ll_this(), stg = d?.st;
  const rank = d ? (d.top.top[measure] ?? []).findIndex((r) => r[0] === id) : -1, link = { a: (c: ReactNode) => <a href={localHref(`/o/${id}`)} {...stylex.props(s.link)}>{c}</a> };
  const standing = stg?.pct == null ? undefined : stg.pct >= 90 ? msg.pl_ll_stand_worst : stg.pct >= 75 ? msg.pl_ll_stand_worse : stg.pct <= 25 ? msg.pl_ll_stand_better : msg.pl_ll_stand_typical;
  return (
    <Answer
      label={msg.pl_ll_standing()} kick={msg.pl_ll_standing_kick()}
      headline={stg?.ranked && standing ? <Rich parts={standing.parts({ name, unit })} tags={link} /> : <a href={localHref(`/o/${id}`)} {...stylex.props(s.link)}>{name}</a>}
      lede={d === undefined ? msg.pl_ll_loading() : !stg ? (d === null ? msg.pl_ll_missing() : msg.pl_ll_no_record()) : msg.pl_ll_standing_lede({ count: stg.lots, homes: count(stg.homes), lots: count(stg.lots), title, from: llMon(d.top.from), to: llMon(d.top.to) })}
      note={stg ? <Rich parts={msg.pl_ll_standing_note.parts({ page: msg.pl_ll_its_page() })} tags={link} /> : undefined}
    >
      {stg && d ? (
        <>
          <p {...stylex.props(s.big)}><Rich parts={msg.pl_lane_big.parts({ rate: llPer(stg.per100) })} tags={BIG} /><span {...stylex.props(s.sub)}> · {count(stg.count)} {unit}</span></p>
          {stg.ranked && stg.pct != null ? (
            <>
              {d.scale ? <span {...stylex.props(s.railWide)}><Rail scale={d.scale} value={stg.per100} strong title={msg.pl_ll_stand_rail({ rate: llPer(stg.per100), pct: String(stg.pct) })} /></span> : null}
              <p {...stylex.props(s.lede)}>{msg.pl_ll_higher_than({ pct: String(stg.pct), n: count(d.top.min_homes), median: stg.median != null ? stg.median.toFixed(1) : "–" })}{rank >= 0 ? ` ${msg.pl_ll_number({ rank: String(rank + 1) })}` : ""}</p>
            </>
          ) : <p {...stylex.props(s.lede)}>{msg.pl_ll_not_ranked({ n: count(d.top.min_homes) })}</p>}
          {worst?.rows.length ? <RankedList numbered={false} cols="minmax(0,1fr) 64px" heading={worst.read < worst.of ? msg.pl_ll_worst_of({ n: count(worst.read) }) : msg.pl_ll_worst()} items={worst.rows.slice(0, 5).map((r) => ({ key: r.bbl, href: laneHref(r.bbl, measure), name: r.a ? titleCase(r.a) : msg.pl_lot_title({ bbl: r.bbl }), sub: msg.pl_ll_worst_row({ n: count(r.n), unit, homes: count(r.units) }), val: llPer(r.per100) }))} /> : null}
        </>
      ) : null}
    </Answer>
  );
}

// 10. MultiRank
export function MultiRank({ measures, dir, level, within, boot, places, nav, ask: run }: { measures: MeasureRef[]; dir: "low" | "high"; level: "nta" | "tract" | "zip"; within?: string; boot: Boot; places: Places | undefined; nav: Nav; ask: (q: string) => void }) {
  const LABEL: Record<string, () => string> = { "nypd.felony": msg.pl2_mr_felonies, nypd: msg.pl2_mr_crime, shootings: msg.pl2_mr_shootings, collisions: msg.pl2_mr_crashes, "collisions.pedestrians_injured": msg.pl2_mr_peds, "collisions.killed": msg.pl2_mr_deaths, "311x.noise": msg.pl2_mr_noise };
  const BESIDE = new Set(["area", "schools"]), WORD = { nta: "neighborhoods", tract: "tracts", zip: "ZIP codes" } as const;
  const keyOf = (m: MeasureRef) => (m.cat ? `${m.dataset}.${m.cat}` : m.dataset);
  const here = (id: string) => !within || (level === "nta" ? id.startsWith(NTA_OF[within] ?? "--") : level === "tract" ? id.startsWith(within) : true);
  const boroName = within ? places?.borough[within]?.[0] : undefined;
  const d = useAsync(async () => {
    const acs = await loadAcs(boot);
    if (!acs) return null;
    const series = (await Promise.all(measures.filter((m) => !BESIDE.has(m.dataset)).map(async (m) => {
      const man = await loadManifest(boot.root, boot.datasets, m.dataset), ef = man ? await eventFrame(man, 9999, m.cat, undefined, level) : undefined;
      return ef?.level === level ? { key: keyOf(m), label: LABEL[keyOf(m)]?.() ?? ef.catLabel ?? ef.unit, period: ef.period, rows: ratesPer(acs, level, "residents", efRows(ef, here)) } : null;
    }))).filter((x): x is NonNullable<typeof x> => !!x);
    const rows = multiRank(series, dir), kept = new Set(rows.map((r) => r.id)), want = new Set(measures.filter((m) => BESIDE.has(m.dataset)).map((m) => m.dataset));
    const [area, schools] = level !== "nta" ? [null, null] : await Promise.all([
      want.has("area") ? loadManifest(boot.root, boot.datasets, "area").then((am) => (am?.files?.area ? pubJson<AreaSet>(am.files.area) : null)).catch(() => null) : null,
      want.has("schools") ? loadManifest(boot.root, boot.datasets, "schools").then((sm) => { const f = sm?.files && Object.values(sm.files)[0]; return f ? pubJson<SchoolsSet>(f) : null; }).catch(() => null) : null,
    ]);
    return { series, rows, scales: series.map((x) => railScale(x.rows.filter((r) => kept.has(r.id)).map((r) => r.v))), park: area?.areas.nta, bySchool: schools?.nta ? schoolsByNta(schools) : undefined };
  }, [measures.map(keyOf).join(","), dir, level, within]).data;
  useAnswerMap(d?.rows.length ? { kind: "areas", level, values: Object.fromEntries(d.rows.map((r) => [r.id, r.score])), title: msg.pl2_mr_map_title({ list: listFmt(d.series.map((x) => lowerName(x.label))) }), unit: msg.pl2_mr_map_unit({ one: msg.pl2_level_one({ level }) }), high: msg.pl2_mr_less_safe(), low: msg.pl2_mr_safer() } : null, [d, level]);
  const besides = d ? [d.park ? msg.pl2_mr_park() : null, d.bySchool ? msg.pl2_mr_schools() : null].filter((x): x is NonNullable<typeof x> => !!x) : [];
  const name = (id: string) => areaName(places, level, id), go = (id: string) => d?.series[0] && nav({ layers: [d.series[0].key.split(".")[0] as LayerId, "boro"], sel: [`${level}:${id}`], level, rank: undefined, steps: [], cat: d.series[0].key.split(".")[1], query: undefined }, { push: true });
  const top = d?.rows[0], words = d?.series.map((x) => lowerName(x.label)) ?? [], one = msg.pl2_level_one({ level }), many = msg.pl2_level_many({ level }), safe = dir === "low" ? "safest" : "least safe";
  return (
    <Answer
      label={msg.pl2_mr_label()}
      kick={d?.series[0] ? msg.pl2_mr_kick_period({ k: String(measures.filter((m) => !BESIDE.has(m.dataset)).length), period: d.series[0].period }) : msg.pl2_mr_kick({ k: String(measures.filter((m) => !BESIDE.has(m.dataset)).length) })}
      headline={top && d ? msg.pl2_mr_headline({ name: name(top.id), dir, one, inBoro: boroName ? "yes" : "no", boro: boroName ?? "", list: listFmt(words), tenth: top.pcts.every((p) => (dir === "low" ? p <= 10 : p >= 90)) ? "yes" : "no" }) : upperFirst(msg.pl2_mr_title({ dir, many, inBoro: boroName ? "yes" : "no", boro: boroName ?? "" }))}
      lede={ledeOf(d, () => msg.pl2_mr_reading({ n: String(measures.length) }), msg.pl2_mr_unpublished, (x) => !x.rows.length ? msg.pl2_mr_empty() : msg.pl2_mr_lede({ k: String(words.length), n: String(x.rows.length), many }))}
      note={d?.rows.length ? [msg.pl2_mr_note(), ...(besides.length ? [msg.pl2_mr_beside({ count: besides.length, list: listFmt(besides) }), ...(d.park ? [msg.pl2_mr_park_note()] : []), ...(d.bySchool ? [msg.pl2_mr_schools_note()] : [])] : [])].join(" ") : undefined}
      next={top ? [{ label: msg.pl2_map_place({ name: name(top.id) }), go: () => go(top.id) }, { label: dir === "low" ? msg.pl2_mr_least_instead() : msg.pl2_mr_safest_instead(), go: () => run(`${dir === "low" ? "least safe" : "safest"} ${WORD[level]}`) }, { label: level === "zip" ? msg.pl2_by_nta() : msg.pl2_by_zip(), go: () => run(`${safe} ${level === "zip" ? "neighborhoods" : "ZIP codes"}`) }] : undefined}
    >
      {d?.rows.length ? (
        <>
          <MultiRailList hoverable cols={`20px repeat(${d.series.length}, minmax(0,1fr)) repeat(${besides.length}, 48px)`} headers={[...d.series.map((x) => x.label), ...besides]} rows={d.rows.slice(0, 12).map((r, i) => ({
            key: r.id, hoverId: r.id, name: name(r.id), sub: msg.pl2_pctile_avg({ n: r.score }), strong: i === 0, onClick: () => go(r.id),
            rails: r.vals.map((v, k) => ({ scale: d.scales[k]!, value: v, display: num(v), title: msg.pl2_mr_rail({ label: d.series[k]!.label, value: num(v), p: String(r.pcts[k]), many }) })),
            extras: [...(d.park ? [{ val: d.park[r.id] ? pcWhole(d.park[r.id]![2]) : "–", title: msg.pl2_mr_park_title() }] : []), ...(d.bySchool ? [{ val: d.bySchool.get(r.id) ? msg.pl2_n_of({ n: String(d.bySchool.get(r.id)!.above), total: String(d.bySchool.get(r.id)!.schools) }) : "–", title: msg.pl2_mr_schools_title() }] : [])],
          }))} />
          {top ? <WorthKnowing level={level} id={top.id} name={name(top.id)} boot={boot} nav={nav} skip={new Set(measures.map(keyOf))} lead={msg.pl2_mr_lead({ name: name(top.id) })} /> : null}
        </>
      ) : null}
    </Answer>
  );
}

// 11. NewHomes
export function NewHomes({ boot, places, nav, ask }: { boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const DS = "housing-database-project-level";
  const d = useAsync(async () => {
    const [m, homes] = await Promise.all([loadManifest(boot.root, boot.datasets, DS), loadCubeSlice(boot, "pluto", "pluto.nta.2020.units_res")]);
    const add = m?.cubes[`${DS}.nta.2020.units_added`], rem = m?.cubes[`${DS}.nta.2020.units_removed`];
    const units = add ?? m?.cubes[`${DS}.nta.2020.net_units`], e = units ?? m?.cubes[`${DS}.nta.2020.new-building`], path = e && (e.series.nominal ?? Object.values(e.series)[0]);
    if (!e || !path) return null;
    const rp = add && rem ? rem.series.nominal ?? Object.values(rem.series)[0] : undefined;
    const [ids, c, rc] = await Promise.all([loadIds(e.ids), loadCube(path), rp ? loadCube(rp) : null]);
    const win = c.years.map((y) => y.year).filter((y) => y < new Date().getFullYear()).slice(-5), hy = homes?.cube.years[homes.cube.years.length - 1]?.year;
    const rows = ids.flatMap((id, i) => {
      if (!places?.nta[id]) return [];
      const n = win.reduce((a, y) => a + (signedCellAt(c, y, i, e.scale ?? 1, !add && !!units) ?? 0) - (rc && rem ? cellAt(rc, y, i, rem.scale ?? 1) ?? 0 : 0), 0);
      const h = homes && hy != null ? cellAt(homes.cube, hy, homes.ids.indexOf(id), homes.scale) ?? 0 : 0;
      return n > 0 ? [{ id, n, per: h >= 500 ? (n * 1000) / h : null }] : [];
    }).sort((a, b) => b.n - a.n || a.id.localeCompare(b.id));
    return { rows, units: !!units, from: win[0]!, to: win[win.length - 1]!, city: rows.reduce((a, r) => a + r.n, 0), scale: railScale(rows.map((r) => r.n)) };
  }, [!!places]).data;
  const hf = useManifestFile<HousingFile>(boot, "projects", "housing", [!!d]);
  const biggest = (id: string): HousingRow | undefined => hf?.nta[id]?.top.find((p) => (p[5] ?? 0) > 0);
  const name = (id: string) => ntaName(places, id), go = (id: string) => goNta(nav, DS, id), shown = d?.rows.slice(0, 12) ?? [], top = shown[0], what = msg.pl2_nh_what({ units: d?.units ? "yes" : "no" });
  return (
    <Answer
      label={msg.pl2_nh_label()} kick={d ? msg.pl2_nh_kick_years({ what, from: String(d.from), to: String(d.to) }) : msg.pl2_nh_kick({ what })}
      headline={top && d ? msg.pl2_nh_headline({ name: name(top.id), what, from: String(d.from), to: String(d.to), n: count(Math.round(top.n)), ofCity: d.city ? "yes" : "no", share: String(d.city ? Math.round((top.n / d.city) * 100) : 0), city: count(Math.round(d.city)), perHome: top.per != null ? "yes" : "no", per: top.per != null ? num(top.per) : "" }) : msg.pl2_nh_title()}
      lede={ledeOf(d, msg.pl2_nh_reading, msg.pl2_nh_unpublished, (x) => (x.units ? msg.pl2_nh_lede_units : msg.pl2_nh_lede_jobs)({ from: String(x.from), to: String(x.to) }))}
      note={d ? [msg.pl2_nh_note(), ...(hf ? [msg.pl2_nh_note_hpd()] : [])].join(" ") : undefined}
      next={top && ask ? [{ label: msg.pl2_map_place({ name: name(top.id) }), go: () => go(top.id) }, { label: msg.pl2_nh_gentrifying(), go: () => ask("which neighborhoods are gentrifying") }] : undefined}
    >
      {shown.length && d ? (
        <>
          <RankedList items={shown.map((r, i) => { const bg = biggest(r.id); return { key: r.id, name: name(r.id), strong: i === 0, wrapSub: true, onClick: () => go(r.id), sub: `${places?.nta[r.id]?.[1] ?? ""}${r.per != null ? ` · ${msg.pl2_nh_per({ per: num(r.per) })}` : ""}`, sub2: bg ? msg.pl2_nh_largest({ name: titleCase(projectName(bg)), homes: msg.pl2_homes({ count: bg[5]!, n: count(bg[5]!) }) }) : undefined, val: count(Math.round(r.n)), rail: { scale: d.scale, value: r.n, title: msg.pl2_nh_rail({ n: count(Math.round(r.n)), what }) } }; })} />
          {hf?.city.length ? <RankedList numbered={false} cols="minmax(0,1fr) 72px" heading={msg.pl2_nh_projects({ since: String(hf.since) })} items={hf.city.filter((p) => (p[5] ?? 0) > 0).slice(0, 8).map((p, i) => ({ key: `${p[2]}|${p[7]}|${i}`, href: p[2] ? `/b/${p[2]}` : undefined, name: titleCase(projectName(p)), strong: i === 0, wrapSub: true, sub: [p[0] && p[1] ? titleCase(p[1]) : null, p[9] ? name(p[9]) : undefined, projectStage(p), p[10] ? msg.pl2_nh_affordable({ n: count(p[10]) }) : null].filter(Boolean).join(" · "), val: count(p[5] ?? 0) }))} /> : null}
          {top ? <WorthKnowing level="nta" id={top.id} name={name(top.id)} boot={boot} nav={nav} skip={new Set([DS, `${DS}.new-building`])} lead={msg.pl2_also_true_of({ name: name(top.id) })} /> : null}
        </>
      ) : null}
    </Answer>
  );
}

// 12. PrecinctRank
export function PrecinctRank({ measure, cat, q, boot, ask }: { measure: string; cat?: string; q?: string; boot: Boot; ask?: (q: string) => void }) {
  const KIND: Record<string, string> = { complaints: "complaints", "complaints.F": "felony", arrests: "arrests", shootings: "shootings" };
  const dir = /\b(fewest|least|lowest|safest)\b/i.test(q ?? "") ? "low" : "high";
  const d = useAsync(async () => {
    const [m, acs] = await Promise.all([loadManifest(boot.root, boot.datasets, "precincts"), loadAcs(boot)]);
    if (!m?.files?.set || !acs) return null;
    const set = await pubJson<PrecinctSet>(m.files.set), year = latestYear(set, measure);
    if (year == null) return null;
    const { kept: rows, busy } = setApartBusy(rankPrecincts(set, (g) => acsValue(acs, acs.tract[g], "population").e, measure, year, cat), set, (g) => acs.jobs?.tract?.[g], BUSY_RATIO);
    return { year, rows: dir === "low" ? rows.slice().reverse() : rows, busy, tracts: tractValues(set, rows), scale: railScale(rows.map((r) => r.per1000)) };
  }, [measure, cat, dir]).data;
  const k = KIND[cat ? `${measure}.${cat}` : measure] ?? "other", title = msg.pl2_prec_title({ k, measure }), unit = msg.pl2_prec_unit({ k });
  useAnswerMap(d?.rows.length ? { kind: "areas", level: "tract", values: d.tracts, over: true, title: msg.pl2_prec_map_title({ title }), unit: msg.pl2_prec_map_unit({ year: String(d.year) }), high: msg.pl2_prec_map_high(), low: msg.pl2_fewer() } : null, [d, title]);
  const top = d?.rows[0], other = (x: string) => (x === "complaints.F" ? "felonies" : x);
  return (
    <Answer
      label={msg.pl2_prec_label()} kick={d ? msg.pl2_prec_kick_year({ year: String(d.year) }) : msg.pl2_prec_kick()}
      headline={top && d ? msg.pl2_prec_headline({ precinct: precinctName(top.id), dir, unit, rate: num(top.per1000), year: String(d.year) }) : msg.pl2_prec_fallback({ title })}
      lede={ledeOf(d, msg.pl2_prec_reading, msg.pl2_prec_unpublished, (x) => msg.pl2_prec_lede({ n: String(x.rows.length), dir }))}
      note={d ? [...(d.busy.length ? [msg.pl2_prec_busy({ list: d.busy.map((b) => msg.pl2_prec_busy_item({ precinct: precinctName(b.id), jobs: String(Math.round(b.jobs)), rate: num(b.per1000) })).join("; ") }), msg.pl2_prec_busy_why({ count: d.busy.length })] : [msg.pl2_prec_busy_none()]), msg.pl2_prec_note()].join(" ") : undefined}
      next={d && ask ? [{ label: dir === "low" ? msg.pl2_prec_most() : msg.pl2_prec_fewest(), go: () => ask(`${dir === "low" ? "which precincts have the most" : "which precincts have the fewest"} ${other(cat ? `${measure}.${cat}` : measure)}`) }, ...(measure !== "shootings" ? [{ label: msg.pl2_prec_shootings(), go: () => ask("which precincts have the most shootings") }] : []), ...(measure !== "arrests" ? [{ label: msg.pl2_prec_arrests(), go: () => ask("which precincts have the most arrests") }] : [])] : undefined}
    >
      {d?.rows.length ? <RankedList items={d.rows.slice(0, 15).map((r, i) => ({ key: r.id, name: precinctName(r.id), strong: i === 0, sub: msg.pl2_prec_row({ n: count(r.n), unit, residents: count(r.residents) }), val: num(r.per1000), rail: { scale: d.scale, value: r.per1000, title: msg.pl2_prec_rail({ rate: num(r.per1000), unit }) } }))} /> : null}
    </Answer>
  );
}

// 13. Response311
export function Response311({ cat, boot, places, nav, ask }: { cat?: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const suf = cat ? `.${cat}` : "", [cc, dc] = await Promise.all([loadCubeSlice(boot, "311x", `311x.nta.2020.closed${suf}`), loadCubeSlice(boot, "311x", `311x.nta.2020.days_open${suf}`)]);
    if (!cc || !dc) return null;
    const year = cc.cube.years.map((y) => y.year).filter((y) => y < new Date().getFullYear()).pop() ?? cc.cube.years[cc.cube.years.length - 1]!.year;
    const val = (c: Cube, scale: number) => Array.from(c.years.find((y) => y.year === year)?.value ?? [], (v) => (v === NO_VALUE ? null : v * scale));
    const all = responseTimes(cc.ids, val(cc.cube, cc.scale), val(dc.cube, dc.scale)), rows = all.filter((r) => isResidentialNta(r.id));
    const cats = (cc.man.headline as { categories?: { key: string; label: string }[] } | undefined)?.categories ?? [], label = cats.find((x) => x.key === cat)?.label;
    const kinds = cat ? [] : (await Promise.all(cats.map(async (k) => {
      const kc = cc.man.cubes[`311x.nta.2020.closed.${k.key}`], kd = cc.man.cubes[`311x.nta.2020.days_open.${k.key}`];
      if (!kc || !kd) return null;
      const [c1, d1] = await Promise.all([loadCube(kc.series.nominal ?? Object.values(kc.series)[0]!), loadCube(kd.series.nominal ?? Object.values(kd.series)[0]!)]);
      const r = responseTimes(cc.ids, val(c1, kc.scale ?? 1), val(d1, kd.scale ?? 1), 1), days = cityDays(r);
      return days == null ? null : { key: k.key, label: k.label, days, closed: r.reduce((a, x) => a + x.closed, 0) };
    }))).filter((x): x is NonNullable<typeof x> => !!x && !/^other\b/i.test(x.label)).sort((a, b) => b.days - a.days);
    return { year, rows, city: cityDays(all), label, kinds, scale: railScale(rows.map((r) => r.days)) };
  }, [cat]).data;
  const shown = d?.rows.slice(0, 12) ?? [], name = (id: string) => ntaName(places, id), go = (id: string) => goNta(nav, "311x", id, { cat });
  const what = d?.label ? msg.pl2_r311_what_cat({ label: lowerName(d.label) }) : msg.pl2_r311_what(), top = shown[0];
  return (
    <Answer
      label={msg.pl2_r311_label()} kick={d ? msg.pl2_r311_kick_year({ year: String(d.year) }) : msg.pl2_r311_kick()}
      headline={top && d ? upperFirst(msg.pl2_r311_headline({ what, name: name(top.id), days: top.days.toFixed(1), vsCity: d.city != null ? "yes" : "no", city: String(d.city ?? "") })) : msg.pl2_r311_title({ what })}
      lede={ledeOf(d, msg.pl2_r311_reading, msg.pl2_r311_unpublished, (x) => msg.pl2_r311_lede({ year: String(x.year) }))}
      note={d ? msg.pl2_r311_note() : undefined}
      next={d && ask ? (cat ? [{ label: msg.pl2_r311_every(), go: () => ask("where do 311 complaints go unanswered longest") }] : d.kinds.slice(0, 3).map((k) => ({ label: msg.pl2_r311_only({ label: k.label }), go: () => ask(`where do ${lowerName(k.label)} requests take longest to close`) }))) : undefined}
    >
      {shown.length && d ? (
        <>
          <RankedList items={shown.map((r, i) => ({ key: r.id, name: name(r.id), strong: i === 0, onClick: () => go(r.id), sub: msg.pl2_r311_closed_requests({ count: r.closed, n: count(r.closed) }), val: msg.pl2_r311_days({ days: r.days.toFixed(1) }), rail: { scale: d.scale, value: r.days, title: msg.pl2_r311_rail({ days: r.days.toFixed(1) }) } }))} />
          {d.kinds.length ? <RankedList numbered={false} cols="minmax(0,1fr) 88px" heading={msg.pl2_r311_kinds()} items={d.kinds.slice(0, 5).map((k) => ({ key: k.key, name: k.label, sub: msg.pl2_r311_closed({ count: k.closed, n: count(k.closed) }), val: msg.pl2_r311_days({ days: k.days.toFixed(1) }), onClick: () => ask?.(`where do ${lowerName(k.label)} requests take longest to close`) }))} /> : null}
          {top ? <WorthKnowing level="nta" id={top.id} name={name(top.id)} boot={boot} nav={nav} lead={msg.pl2_also_true_of({ name: name(top.id) })} /> : null}
        </>
      ) : null}
    </Answer>
  );
}

// 14. ShareRank
export function ShareRank({ dataset, cats, q = "", boot, places, nav, ask }: { dataset: string; cats: string[]; q?: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const MIN = { nta: 300, tract: 50, zip: 300 } as const, level: keyof typeof MIN = /\btracts?\b/i.test(q) ? "tract" : /\bzip/i.test(q) ? "zip" : "nta";
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, dataset);
    if (!m) return null;
    const [all, ...parts] = await Promise.all([undefined, ...cats].map((c) => eventFrame(m, 9999, c, undefined, level)));
    if (!all || all.level !== level || parts.some((p) => !p || p.level !== level)) return null;
    const val = (f: NonNullable<typeof all>) => f.frame.areas.map((a) => a.value);
    const rows = shareRows(all.frame.ids, val(all), parts.map((p) => val(p!)), MIN[level]).filter((r) => rankablePlace(level, r.id, (t) => places?.tract[t]?.[1]));
    const h = m.headline as { city?: { values?: number[] }; cityByCategory?: Record<string, number[]> } | undefined;
    const cityAll = h?.city?.values?.at(-1), cityPart = cats.reduce((a, c) => a + (h?.cityByCategory?.[c]?.at(-1) ?? 0), 0);
    return { rows, period: all.period, city: cityAll ? cityPart / cityAll : undefined, labels: cats.map((c) => all.categories.find((x) => x.key === c)?.label ?? c), scale: railScale(rows.map((r) => r.share)) };
  }, [dataset, cats.join(","), level, !!places]).data;
  const words = SHARE_WORDS[shareKey(dataset, cats)] ?? { what: msg.pl2_sr_what({ dataset }), part: d ? msg.pl2_sr_part({ labels: lowerName(new Intl.ListFormat(intlLocale(), { type: "disjunction" }).format(d.labels)) }) : "" };
  const name = (id: string) => areaName(places, level, id), one = msg.pl2_level_one({ level }), many = msg.pl2_level_many({ level });
  const go = (id: string) => nav({ layers: [dataset, "boro"], sel: [`${level}:${id}`], level, rank: undefined, steps: [], cat: cats[0], query: undefined }, { push: true });
  const shown = d?.rows.slice(0, 12) ?? [], top = shown[0], times = top && d?.city ? top.share / d.city : undefined, dying = cats.includes("poor");
  useAnswerMap(d?.rows.length ? { kind: "areas", level, values: Object.fromEntries(d.rows.map((r) => [r.id, Math.round(r.share * 1000) / 10])), digits: 1, title: msg.pl2_sr_map_title({ what: words.what, part: words.part }), unit: msg.pl2_sr_map_unit({ level: one, what: words.what, period: d.period }), high: msg.pl2_sr_high(), low: msg.pl2_sr_low() } : null, [d, words.what, words.part]);
  return (
    <Answer
      label={msg.pl2_sr_label({ what: words.what })} kick={d ? msg.pl2_sr_kick_period({ part: words.part, levels: many, period: d.period }) : msg.pl2_sr_kick({ part: words.part, levels: many })}
      headline={top && d ? msg.pl2_sr_headline({ name: name(top.id), what: words.what, part: words.part, pct: pct(top.share), n: count(top.n), total: count(top.total), vsCity: d.city != null ? "yes" : "no", city: d.city != null ? pct(d.city) : "", times: times && times >= 1.5 ? "yes" : "no", ratio: times ? times.toFixed(1) : "" }) : msg.pl2_sr_fallback({ what: words.what, part: words.part })}
      lede={ledeOf(d, () => msg.pl2_sr_reading({ what: words.what }), () => msg.pl2_sr_unpublished({ what: cap(words.what) }), (x) => msg.pl2_sr_lede({ level: one, what: words.what, part: words.part, n: String(x.rows.length), levels: many, min: String(MIN[level]) }))}
      note={words.note ?? (d ? msg.pl2_sr_note() : undefined)}
      next={top && ask ? [{ label: msg.pl2_map_place({ name: name(top.id) }), go: () => go(top.id) }, dying ? { label: msg.pl2_sr_healthiest(), go: () => ask("where are street trees healthiest") } : { label: msg.pl2_sr_dying(), go: () => ask("where are street trees dying") }, { label: level === "tract" ? msg.pl2_by_nta() : msg.pl2_by_tract(), go: () => ask(`where are street trees ${dying ? "dying" : "healthiest"}${level === "tract" ? "" : " by tract"}`) }] : undefined}
    >
      {shown.length && d ? (
        <>
          <RankedList hoverable items={shown.map((r, i) => ({ key: r.id, hoverId: r.id, name: name(r.id), strong: i === 0, onClick: () => go(r.id), sub: msg.pl2_n_of({ n: count(r.n), total: count(r.total) }), val: pct(r.share), rail: { scale: d.scale, value: r.share, title: msg.pl2_sr_rail({ pct: pct(r.share), what: words.what, part: words.part }) } }))} />
          {top ? <WorthKnowing level={level} id={top.id} name={name(top.id)} boot={boot} nav={nav} skip={new Set(cats.map((c) => `${dataset}.${c}`).concat(dataset))} lead={msg.pl2_also_true_of({ name: name(top.id) })} /> : null}
        </>
      ) : null}
    </Answer>
  );
}

// 15. StabCount + 16. StabLoss
export function StabCount({ at, boot, places, nav, ask }: { at: EntityRef[]; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const sl = await loadCubeSlice(boot, "rentstab", "rentstab.nta.2020"), a = sl?.cube.years[0], b = sl?.cube.years[sl.cube.years.length - 1];
    if (!sl || !a || !b) return null;
    const v = (y: typeof a, i: number) => (y.value[i] === NO_VALUE ? 0 : (y.value[i] ?? 0) * sl.scale);
    const all = sl.ids.map((id, i) => ({ id, first: v(a, i), last: v(b, i) })), keep = new Set(stabScope(sl.ids, at));
    const rows = all.filter((r) => keep.has(r.id)).sort((x, y) => y.last - x.last);
    return { rows, from: a.year, to: b.year, city: all.reduce((s0, r) => s0 + r.last, 0), caveat: (sl.man.headline as { caveat?: string } | undefined)?.caveat, scale: railScale(rows.map((r) => r.last)) };
  }, [at.map((x) => `${x.kind}:${x.id}`).join()]).data;
  const name = (id: string) => ntaName(places, id), go = (id: string) => goNta(nav, "rentstab", id), total = d ? d.rows.reduce((a, r) => a + r.last, 0) : 0;
  const scopePlace = () => {
    const e = at[0];
    if (e?.kind === "borough") return e.id === "36005" ? msg.pl2_sc_the_bronx() : places?.borough[e.id]?.[0] ?? e.id;
    if (e?.kind === "nta") { const ns = at.map((x) => places?.nta[x.id]?.[0] ?? x.id), base = new Set(ns.map((n) => n.replace(/\s*\(.*\)$/, ""))); return base.size === 1 && ns.length > 1 ? [...base][0]! : ns.join(", "); }
    return msg.pl2_sc_city();
  };
  const change = d ? total - d.rows.reduce((a, r) => a + r.first, 0) : 0, shown = d?.rows.filter((r) => r.last > 0).slice(0, 10) ?? [], top = shown.length > 1 ? shown[0] : undefined;
  return (
    <Answer
      label={msg.pl2_sc_label()} kick={d ? msg.pl2_sc_kick({ year: String(d.to) }) : msg.pl2_sc_label()}
      headline={d && total > 0 ? msg.pl2_sc_headline({ place: scopePlace(), n: count(total), year: String(d.to) }) : msg.pl2_sc_label()}
      lede={d === undefined ? msg.pl2_sl_reading() : d === null || total <= 0 ? msg.pl2_sl_unpublished() : msg.pl2_sc_lede({ dir: change < 0 ? "down" : change > 0 ? "up" : "same", change: count(Math.abs(change)), from: String(d.from), city: !at.length || at[0]?.kind === "city" ? "yes" : "no", share: pcWhole(total / (d.city || 1)), all: count(d.city) })}
      note={d ? (d.caveat ?? msg.pl2_sl_note()) : undefined}
      next={ask ? [...(top ? [{ label: msg.pl2_map_place({ name: name(top.id) }), go: () => go(top.id) }] : []), { label: msg.pl2_sl_label(), go: () => ask("where are rent stabilized apartments disappearing") }] : undefined}
    >
      {top && d ? <RankedList heading={msg.pl2_sc_most()} items={shown.map((r, i) => ({ key: r.id, name: name(r.id), strong: i === 0, onClick: () => go(r.id), sub: msg.pl2_sc_row({ from: String(d.from), first: count(r.first) }), val: count(r.last), rail: { scale: d.scale, value: r.last, title: msg.pl2_sc_rail({ n: count(r.last), year: String(d.to) }) } }))} /> : null}
    </Answer>
  );
}

export function StabLoss({ boot, places, nav, ask }: { boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const sl = await loadCubeSlice(boot, "rentstab", "rentstab.nta.2020");
    if (!sl) return null;
    const a = sl.cube.years[0]!, b = sl.cube.years[sl.cube.years.length - 1]!, rows = stabLosses(sl.ids, sl.vals(0), sl.vals(sl.cube.years.length - 1));
    const bm = await loadManifest(boot.root, boot.datasets, "buildings"), top = bm?.files?.top ? await pubJson<TopLotsFile>(bm.files.top).catch(() => undefined) : undefined;
    const h = sl.man.headline as { city?: { years: number[]; values: number[] }; caveat?: string } | undefined, cv = h?.city?.values;
    return { rows, from: a.year, to: b.year, cityFrom: cv?.[0], cityTo: cv?.[cv.length - 1], caveat: h?.caveat, lots: top?.stabLost?.slice(0, 5) ?? [], scale: railScale(rows.map((r) => r.lost)) };
  }, []).data;
  const name = (id: string) => ntaName(places, id), go = (id: string) => goNta(nav, "rentstab", id), shown = d?.rows.filter((r) => r.lost > 0).slice(0, 12) ?? [], top = shown[0];
  const cityLost = d?.cityFrom != null && d.cityTo != null ? d.cityFrom - d.cityTo : undefined;
  return (
    <Answer
      label={msg.pl2_sl_label()} kick={d ? msg.pl2_sl_kick_years({ from: String(d.from), to: String(d.to) }) : msg.pl2_sl_kick()}
      headline={top && d ? msg.pl2_sl_headline({ name: name(top.id), from: String(d.from), to: String(d.to), lost: count(top.lost), share: pcWhole(top.share), first: count(top.first), cityLost: cityLost != null && cityLost > 0 ? "yes" : "no", city: count(cityLost ?? 0) }) : msg.pl2_sl_title()}
      lede={ledeOf(d, msg.pl2_sl_reading, msg.pl2_sl_unpublished, (x) => msg.pl2_sl_lede({ from: String(x.from), to: String(x.to) }))}
      note={d ? (d.caveat ?? msg.pl2_sl_note()) : undefined}
      next={top && ask ? [{ label: msg.pl2_map_place({ name: name(top.id) }), go: () => go(top.id) }, { label: msg.pl2_nh_label(), go: () => ask("where are new apartments being built") }] : undefined}
    >
      {shown.length && d ? (
        <>
          <RankedList items={shown.map((r, i) => ({ key: r.id, name: name(r.id), strong: i === 0, onClick: () => go(r.id), sub: msg.pl2_sl_row({ first: count(r.first), last: count(r.last), share: pcWhole(r.share) }), val: `−${count(r.lost)}`, rail: { scale: d.scale, value: r.lost, title: msg.pl2_sl_rail({ lost: count(r.lost), share: pcWhole(r.share), first: count(r.first) }) } }))} />
          {d.lots.length ? <RankedList heading={msg.pl2_sl_buildings()} items={d.lots.map(([bbl, addr, a, b]) => ({ key: bbl, href: `/b/${bbl}#stabilized`, name: addr ? titleCase(addr) : msg.pl2_lot({ bbl }), sub: `${boroughOfBbl(bbl).replace(/^the /, "")} · ${count(a)} → ${count(b)}`, val: `−${count(a - b)}` }))} /> : null}
        </>
      ) : null}
    </Answer>
  );
}

// 17. SubwayCrime
export function SubwayCrime({ cat, boot, ask }: { cat: string | undefined; boot: Boot; ask?: (q: string) => void }) {
  const { grain, order, kind } = readCat(cat), set = useManifestFile<SubwayCrimeSet>(boot, "subwaycrime", "index"), rows = set ? rankSubwayCrime(set, { grain, order, kind }) : [];
  const what = kind === "violent" ? msg.sc_violent() : msg.sc_major(), any = grain === "line" ? msg.sc_any_line() : msg.sc_any_station();
  const nameOf = (r: SubRanked) => (grain === "line" ? msg.sc_line_name({ route: r.name }) : r.name), top = rows[0], year = String(set?.year ?? "");
  return (
    <Answer
      label={msg.sc_label()} kick={msg.sc_kick({ year })}
      headline={!top ? msg.sc_label() : order === "count" ? msg.sc_headline_count({ name: nameOf(top), n: top.n.toLocaleString(), what, year, any }) : (order === "low" ? msg.sc_headline_low : msg.sc_headline_rate)({ name: nameOf(top), rate: num(top.rate), what, year, any })}
      lede={ledeOf(set, msg.sc_reading, msg.sc_unpublished, (x) => msg.sc_lede({ rate: num(systemRate(x, kind)) }))}
      note={rows.length ? msg.sc_note() : undefined}
      next={ask && top ? [order === "count" ? { label: msg.sc_next_rate(), go: () => ask(`most dangerous subway ${grain}s per rider`) } : { label: msg.sc_next_count(), go: () => ask(`which subway ${grain} has the most crimes`) }, order === "low" ? { label: msg.sc_next_rate(), go: () => ask(`most dangerous subway ${grain}s per rider`) } : { label: msg.sc_next_safest(), go: () => ask(`safest subway ${grain}s`) }, grain === "line" ? { label: msg.sc_next_stations(), go: () => ask("which subway station has the most crimes") } : { label: msg.sc_next_lines(), go: () => ask("safest subway line") }] : undefined}
    >
      <RankedList numbered={false} cols="minmax(0,1fr) auto auto" headers={[{}, { label: msg.sc_col_n() }, { label: msg.sc_col_rate() }]} items={rows.map((r, i) => ({ key: r.key, href: r.at ? subwayMapHref(r.at[0], r.at[1], 16) : undefined, name: `${i + 1}. ${nameOf(r)}`, strong: i === 0, sub: grain === "line" ? undefined : r.routes, cells: [{ val: r.n.toLocaleString() }, { val: num(r.rate) }] }))} />
    </Answer>
  );
}

// 18. TopLots
export function TopLots({ perHome, boot, ask }: { perHome: boolean; boot: Boot; ask?: (q: string) => void }) {
  const MARK = "\u0001";
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "buildings");
    if (!m?.files?.top) return null;
    const file = await pubJson<TopLotsFile>(m.files.top), rows = (perHome ? file.perHome : file.most).map(toLot);
    const h = m.headline as { measures?: { key: string; asOf?: string | null }[] } | undefined;
    return { rows, minUnits: file.minUnits, asOf: h?.measures?.find((x) => x.key === "hpdviol.open")?.asOf ?? null, scale: railScale(rows.map((r) => (perHome ? r.perHome ?? 0 : r.open))) };
  }, [perHome]).data;
  const shown = d?.rows.slice(0, 15) ?? [], top = shown[0];
  const owners = useAsync(shown.length ? async () => {
    const bm = await loadManifest(boot.root, boot.datasets, "buildings"), blocks = new Map<string, Promise<BlockFile | null>>();
    const block = (bbl: string) => { const k = blockOf(bbl); if (!blocks.has(k)) blocks.set(k, bm?.files?.lots ? pubJson<BlockFile>(`${bm.files.lots}${k}.json`).catch(() => null) : Promise.resolve(null)); return blocks.get(k)!; };
    return new Map(await Promise.all(shown.map(async (r) => { const net = await networkOfLot(boot, r.bbl).catch(() => undefined), o = net ? undefined : (await block(r.bbl))?.lots[r.bbl]?.o; return [r.bbl, net ? { id: net.id, name: prettyOwner(net.name) } : o ? { name: prettyOwner(o) } : undefined] as const; })));
  } : null, [shown.map((r) => r.bbl).join()]).data;
  const repeat = owners ? [...owners.values()].reduce((m, o) => (o && "id" in o ? m.set(o.id!, { name: o.name, n: (m.get(o.id!)?.n ?? 0) + 1 }) : m), new Map<string, { name: string; n: number }>()) : undefined;
  const most = repeat ? [...repeat.entries()].sort((a, b) => b[1].n - a[1].n)[0] : undefined;
  const v = (r: (typeof shown)[number]) => (perHome ? r.perHome ?? 0 : r.open), addr = (r: (typeof shown)[number]) => lotName(r.address, r.bbl);
  return (
    <Answer
      label={msg.pl2_tl_title()} kick={msg.pl2_tl_kick({ per: perHome ? "yes" : "no", dated: d?.asOf ? "yes" : "no", date: d?.asOf ? day(d.asOf.slice(0, 10)) : "" })}
      headline={top && d ? (perHome ? msg.pl2_tl_headline_per({ address: addr(top), borough: boroughOfBbl(top.bbl), rate: num(top.perHome ?? 0), open: count(top.open), units: count(top.units ?? 0) }) : msg.pl2_tl_headline({ address: addr(top), borough: boroughOfBbl(top.bbl), open: count(top.open), openC: count(top.openC) })) : msg.pl2_tl_title()}
      lede={ledeOf(d, msg.pl2_tl_reading, msg.pl2_tl_unpublished, (x) => msg.pl2_tl_lede({ per: perHome ? "yes" : "no", min: String(x.minUnits) }))}
      note={d ? msg.pl2_tl_note() : undefined}
      next={ask ? [perHome ? { label: msg.pl2_tl_by_count(), go: () => ask("buildings with the most open violations") } : { label: msg.pl2_tl_per_home(), go: () => ask("buildings with the most open violations per home") }, { label: msg.pl2_tl_worst(), go: () => ask("which landlords have the most violations") }] : undefined}
    >
      {shown.length && d ? <RankedList items={shown.map((r, i) => { const own = owners?.get(r.bbl); return { key: r.bbl, href: laneHref(r.bbl, "hpdviol"), name: addr(r), strong: i === 0, sub: [boroughOfBbl(r.bbl).replace(/^the /, ""), r.units ? msg.pl2_homes({ count: r.units, n: count(r.units) }) : null, msg.pl2_tl_class_c({ n: count(r.openC) })].filter(Boolean).join(" · "), sub2: own ? ("id" in own ? msg.pl2_tl_network({ name: own.name }) : msg.pl2_tl_owner({ name: own.name })) : undefined, val: perHome ? msg.pl2_tl_per_val({ rate: num(v(r)) }) : msg.pl2_tl_open_val({ n: count(r.open) }), rail: { scale: d.scale, value: v(r), title: msg.pl2_tl_rail({ open: count(r.open), dwell: r.units ? "yes" : "no", units: count(r.units ?? 0) }) } }; })} /> : null}
      {most && most[1].n > 1 ? <p {...stylex.props(s.note)}>{(([a, b]) => <>{a}<a href={localHref(`/o/${most[0]}`)} {...stylex.props(s.link)}>{most[1].name}</a>{b}</>)(msg.pl2_tl_network_note({ n: String(most[1].n), total: String(shown.length), name: MARK }).split(MARK))}</p> : null}
    </Answer>
  );
}

// 19. WalkRank
export function WalkRank({ boot, places, nav, ask }: { boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const MEASURES = [{ dataset: "storefronts", cat: "occupied", label: msg.pl2_wr_shops, short: msg.pl2_wr_shops_short }, { dataset: "mta-subway-entrances-and-exits", cat: undefined, label: msg.pl2_wr_subway, short: msg.pl2_wr_subway_short }, { dataset: "trees", cat: undefined, label: msg.pl2_wr_trees, short: msg.pl2_wr_trees_short }] as const;
  const d = useAsync(async () => {
    const am = await loadManifest(boot.root, boot.datasets, "area"), areas = (am?.files?.area ? await pubJson<AreaSet>(am.files.area).catch(() => null) : null)?.areas.nta;
    if (!areas) return null;
    const series = (await Promise.all(MEASURES.map(async (m) => {
      const man = await loadManifest(boot.root, boot.datasets, m.dataset), ef = man ? await eventFrame(man, 9999, m.cat, undefined, "nta") : undefined;
      return ef?.level === "nta" ? { key: m.dataset as string, label: m.label() as string, short: m.short() as string, period: ef.period, rows: perKm2(efRows(ef), areas) } : null;
    }))).filter((x): x is NonNullable<typeof x> => !!x);
    series.push({ key: "park", label: msg.pl2_wr_park(), short: msg.pl2_wr_park_short(), period: "", rows: Object.entries(areas).filter(([, a]) => a[0] >= MIN_KM2).map(([id, a]) => ({ id, v: a[2] })) });
    const rows = multiRank(series, "high"), kept = new Set(rows.map((r) => r.id));
    return { series, rows, scales: series.map((x) => railScale(x.rows.filter((r) => kept.has(r.id)).map((r) => r.v))) };
  }, []).data;
  const name = (id: string) => ntaName(places, id), go = (id: string) => goNta(nav, "storefronts", id, { cat: "occupied" }), top = d?.rows[0], val = (k: number, v: number) => (d?.series[k]!.key === "park" ? pcWhole(v) : num(v));
  return (
    <Answer
      label={msg.pl2_wr_label()} kick={msg.pl2_wr_kick({ n: String(MEASURES.length + 1) })}
      headline={top && d ? msg.pl2_wr_headline({ name: name(top.id), list: d.series.map((x, k) => msg.pl2_wr_item({ value: val(k, top.vals[k]!), label: lowerName(x.label), park: x.key === "park" ? "yes" : "no" })).join(", ") }) : msg.pl2_wr_label()}
      lede={ledeOf(d, msg.pl2_wr_reading, msg.pl2_wr_unpublished, (x) => msg.pl2_wr_lede({ n: String(x.rows.length) }))}
      note={d?.rows.length ? msg.pl2_wr_note() : undefined}
      next={ask && top ? [{ label: msg.pl2_everything_about({ name: name(top.id) }), go: () => nav({ sel: [`nta:${top.id}`], query: { op: "profile", entities: [{ kind: "nta", id: top.id }], measures: [{ preset: "all" }], time: { kind: "latest" }, norm: { kind: "per", denominator: "homes" } } }, { push: true }) }, { label: msg.pl2_wr_fewest_trees(), go: () => ask("where are the fewest trees") }] : undefined}
    >
      {d?.rows.length ? <MultiRailList cols={`20px repeat(${d.series.length}, minmax(0,1fr))`} headers={d.series.map((x) => x.short)} rows={d.rows.slice(0, 12).map((r, i) => ({ key: r.id, name: name(r.id), sub: msg.pl2_pctile_avg({ n: r.score }), strong: i === 0, onClick: () => go(r.id), rails: r.vals.map((v, k) => ({ scale: d.scales[k]!, value: v, display: val(k, v), title: msg.pl2_wr_rail({ label: d.series[k]!.label, value: val(k, v), p: String(r.pcts[k]) }) })) }))} /> : null}
    </Answer>
  );
}
