// Lazy-loaded Dossier sub-views sharing one unified dossier stylesheet:
// FocusDossier, SetOnly, SetMeasure, DevDossier, AreaDetail, DistrictRent, Breakdown, and EventPlace.
import * as stylex from "@stylexjs/stylex";
import { useContext, useMemo, useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Histogram, RankStrip, Segmented, TrendChart } from "@bludhaven/charts";
import { count, NO_VALUE, pct, span, usd, type CubeEntry, type DatasetManifest, type Step, type ViewSearch } from "@bludhaven/schema";
import type { PlaceLots } from "@bludhaven/schema/building";
import { DATASET_INDEX, LAYER_INFO } from "@bludhaven/catalog";
import { onActivate } from "../../lib/activate";
import type { Boot } from "../../lib/boot";
import { countNoun } from "../../lib/countNoun";
import { headlineCube, loadCube, loadIds, loadManifest, useAsync, useDetails, type Places } from "../../lib/data";
import { countChange, type EventFrame } from "../../lib/eventFrame";
import { BORO_FIPS } from "../../lib/geo";
import { localHref } from "../../lib/i18n";
import { lastFullYear } from "../../lib/lastFullYear";
import { perFor, perThousand, rateText, type Per } from "../../lib/per";
import { pubJson } from "../../lib/pub";
import { loadAcs } from "../../lib/rates";
import { versusCity } from "../../lib/rentChange";
import { Rich } from "../../lib/rich";
import { AROUND_M, INSIDE_SHARE, OUTSIDE_M, tractsFor, type SetFile } from "../../lib/sets";
import { median, metricOf, rankNtas, tractsIn, trend, type Focus } from "../../lib/stats";
import { title } from "../../lib/titleCase";
import { isResidentialNta, placeUse, type Frame, type Resolved } from "../../lib/view";
import { RUN_EVENT } from "../brief/Brief";
import { ComparePlace } from "../compare/ComparePlace";
import { ratioText } from "../dossier/format";
import { LAYER_LANE, layerLaneHref } from "../dossier/links";
import { stand } from "../dossier/stand";
import { StandRow } from "../dossier/Standing";
import type { Nav } from "../shell/Workspace";
import { BootContext, useEventLanes, type EventHeadline } from "../timeline/events";
import { People, Spark } from "./Dossier";
import { titleCase } from "./failing";
import { districtRent, type PumsCell, type PumsMeasure, type PumsRentSet } from "./pumsRent";
import { Restaurants } from "./specs/topics";
import { m as msg } from "../../paraglide/messages.js";

export interface Linked {
  setHighlight: (ids: Set<string> | null) => void;
  setListHover: (id: string | null) => void;
}

const NONE = "\u0000";
const PINNED_ONLY = { layers: [], sel: [] } as unknown as ViewSearch;
const BOLD = { b: (c: ReactNode) => <b {...stylex.props(d.b)}>{c}</b> };

// 1. FocusDossier
export function FocusDossier({ boot, rent, r, fr, places, focus, inside, nav, onSelect, onFocus, linked }: {
  boot: Boot; rent: DatasetManifest; r: Resolved; fr: Frame; places: Places; focus: Focus; inside: Set<string>;
  search: ViewSearch; nav: Nav; onSelect: (id: string) => void; onFocus: (f: string) => void; linked: Linked;
}) {
  const per = (y: number) => r.info.entry.periods[y] ?? span(y);
  const amount = r.lens === "amount", fmt = (v: number) => (amount ? usd(v) : pct(v, 0));
  const series = useAsync(async () => {
    const [ids, cube] = await Promise.all([loadIds(r.info.entry.ids), loadCube(r.info.entry.series[r.basis]!)]);
    return trend(cube, ids, inside, focus.boroughId);
  }, [r.info.entry.ids, r.basis, focus.kind, focus.id]).data;
  const own = useAsync(async () => {
    const e = focus.kind === "nta" && focus.ids.length === 1 ? Object.values(rent.cubes).find((x) => x.level === "nta") : undefined;
    const path = e?.series[r.basis];
    if (!e || !path) return null;
    const [ids, cube] = await Promise.all([loadIds(e.ids), loadCube(path)]);
    const j = ids.indexOf(focus.id);
    if (j < 0) return null;
    const at = new Map(cube.years.map((y) => [y.year, y.value[j] === NO_VALUE ? null : y.value[j]!] as const));
    const peers = (year: number) => {
      const row = cube.years.find((y) => y.year === year), m = new Map<string, number>();
      if (row) ids.forEach((id, k) => { const v = row.value[k]; if (v != null && v !== NO_VALUE && isResidentialNta(id)) m.set(id, v); });
      return m;
    };
    return { get: (y: number) => at.get(y), peers };
  }, [rent, r.basis, focus.kind, focus.id]).data;

  const { mine, city, rows } = useMemo(() => {
    const mine0: number[] = [], city0: number[] = [], rows0: { id: string; v: number | null; a: Frame["areas"][number] }[] = [];
    fr.ids.forEach((id, i) => {
      const v = metricOf(r, fr, i);
      if (v != null) city0.push(v);
      if (inside.has(id)) { if (v != null) mine0.push(v); rows0.push({ id, v, a: fr.areas[i]! }); }
    });
    rows0.sort((a, b) => (b.v ?? -Infinity) - (a.v ?? -Infinity));
    return { mine: mine0, city: city0, rows: rows0 };
  }, [fr, r.lens, inside]);
  const rank = useMemo(() => (focus.kind === "nta" && focus.ids.length === 1 ? rankNtas(r, fr, places, focus.id) : undefined), [fr, r.lens, focus.id]);
  const boroughVals = useMemo(() => fr.ids.flatMap((id, i) => { const v = metricOf(r, fr, i); return v != null && id.startsWith(focus.boroughId) ? [v] : []; }), [fr, r.lens, focus.boroughId]);
  const events = useEventLanes(PINNED_ONLY, undefined, inside).filter((e) => e.scope === "here");
  const [brush, setBrush] = useState<[number, number] | null>(null);
  const brushIds = (b: [number, number] | null) => (b ? new Set(rows.filter((x) => x.v != null && x.v >= b[0] && x.v < b[1]).map((x) => x.id)) : null);
  const lit = brushIds(brush);

  const med = median(mine), bMed = median(boroughVals), cMed = median(city);
  const clear = rows.filter((x) => x.a.change != null && x.a.clear).length, withChange = rows.filter((x) => x.a.change != null).length;
  const yi = series ? series.years.indexOf(r.year) : -1, y0 = series ? series.years.indexOf(r.from) : -1;
  const areaAt = (y: number, i: number) => (own ? (own.get(y) ?? null) : i >= 0 ? series!.area[i]! : null);
  const areaNow = areaAt(r.year, yi), areaThen = areaAt(r.from, y0), whose = own ? msg.pl_fc_whose_nta() : msg.pl_fc_whose_tract();
  const cityNow = yi >= 0 ? series!.city[yi] : null, tractNow = yi >= 0 ? series!.area[yi] : null, cityThen = y0 >= 0 ? series!.city[y0] : null;
  const areaGrowth = areaNow && areaThen ? (areaNow / areaThen - 1) * 100 : null, cityGrowth = cityNow && cityThen ? (cityNow / cityThen - 1) * 100 : null;
  const dollars = r.basis === "nominal" ? msg.pl_fc_dollars_nominal() : msg.pl_fc_dollars_real({ year: String(rent.base_year) });
  const versus = (v: number) => { const by = pct(v, 0).replace(/^[+−]/, ""); return Math.abs(v) < 3 ? msg.pl_fc_cmp_same() : v > 0 ? msg.pl_fc_cmp_more({ pct: by }) : msg.pl_fc_cmp_less({ pct: by }); };
  const capVals = rows.filter((x) => x.a.top && x.v != null).map((x) => x.v!), capV = capVals.length ? Math.min(...capVals) : null;
  const capped = amount && med != null && capV != null && med >= capV - 0.5;
  const takeaways: string[] = [];
  const peerVals = (() => {
    if (!own) return null;
    const now = own.peers(r.year);
    if (amount) return now;
    const then = own.peers(r.from), m = new Map<string, number>();
    for (const [id, v] of now) { const t0 = then.get(id); if (t0) m.set(id, (v / t0 - 1) * 100); }
    return m;
  })();
  const peerOf = (borough?: string) => (peerVals ? median([...peerVals].filter(([id]) => !borough || places.nta[id]?.[1] === borough).map(([, v]) => v)) : null);
  const cNta = peerOf(), bNta = focus.kind === "nta" ? peerOf(focus.borough) : null;
  const lead = own && areaNow != null ? areaNow : med;
  if (own && lead != null && cNta != null && amount) {
    const x = { rent: usd(lead), period: per(r.year), vs: versus((lead / cNta - 1) * 100), borough: focus.borough };
    takeaways.push(bNta == null ? msg.pl_fc_nta_rent(x) : (Math.abs((lead / bNta - 1) * 100) < 3 ? msg.pl_fc_nta_rent_line : lead > bNta ? msg.pl_fc_nta_rent_above : msg.pl_fc_nta_rent_below)(x));
  } else if (!own && lead != null && cMed != null && amount) {
    const x = { rent: usd(lead), period: per(r.year), vs: versus((lead / cMed - 1) * 100), borough: focus.borough };
    takeaways.push(capped ? msg.pl_fc_tract_rent_cap(x) : bMed != null && focus.kind === "nta" ? (Math.abs((lead / bMed - 1) * 100) < 3 ? msg.pl_fc_tract_rent_line : lead > bMed ? msg.pl_fc_tract_rent_above : msg.pl_fc_tract_rent_below)(x) : msg.pl_fc_tract_rent(x));
  }
  if (areaGrowth != null && cityGrowth != null) {
    takeaways.push((!own && (capped || (areaNow != null && capV != null && areaNow >= capV - 0.5)) ? (areaGrowth >= 0 ? msg.pl_fc_rose_more : msg.pl_fc_fell_more) : areaGrowth >= 0 ? msg.pl_fc_rose : msg.pl_fc_fell)({ from: per(r.from), to: per(r.year), whose, pct: pct(areaGrowth).replace(/^[+−]/, ""), dollars, city: versusCity(areaGrowth, cityGrowth) }));
  }
  const y5 = series ? series.years.indexOf(r.year - 4) : -1, area5 = r.from !== r.year - 4 ? areaAt(r.year - 4, y5) : null;
  if (areaNow && area5 && focus.kind === "nta") {
    const g5 = (areaNow / area5 - 1) * 100;
    takeaways.push((g5 >= 0 ? msg.pl_fc_latest_rose : msg.pl_fc_latest_fell)({ from: per(r.year - 4), to: per(r.year), whose, pct: pct(g5).replace(/^[+−]/, ""), dollars }));
  }
  if (withChange) takeaways.push(msg.pl_fc_clear({ clear: String(clear), n: String(withChange), count: withChange - clear, rest: String(withChange - clear) }));
  const ownRank = peerVals && peerVals.has(focus.id) ? (() => { const m0 = peerVals.get(focus.id)!, vs = [...peerVals.values()]; return { at: vs.filter((v) => v > m0 + (amount ? 0.5 : 0.05)).length + 1, of: vs.length }; })() : null;
  if (ownRank) takeaways.push((amount ? msg.pl_fc_own_rank_rent : msg.pl_fc_own_rank_change)({ ord: msg.pl_ordinal({ n: ownRank.at }), of: String(ownRank.of) }));
  else if (rank?.rank) {
    const m0 = rank.rows[rank.rank - 1]!.v, tied = rank.rows.filter((x) => Math.abs(x.v - m0) < 0.5).length - 1, at = rank.rows.filter((x) => x.v > m0 + 0.5).length + 1;
    takeaways.push((tied > 0 ? (capped ? (amount ? msg.pl_fc_rank_rent_tied_cap : msg.pl_fc_rank_change_tied_cap) : amount ? msg.pl_fc_rank_rent_tied : msg.pl_fc_rank_change_tied) : amount ? msg.pl_fc_rank_rent : msg.pl_fc_rank_change)({ ord: msg.pl_ordinal({ n: at }), of: String(rank.of), count: tied, tied: String(tied) }));
  }
  return (
    <div>
      <div {...stylex.props(d.dh)}>
        <div {...stylex.props(d.ty)}><span>{focus.kind === "nta" ? (focus.ids.length > 1 ? msg.pl_fc_parts({ n: String(focus.ids.length) }) : msg.pl_fc_nta()) : msg.pl_ev_borough()}</span>{focus.ids.length > 1 ? null : <span {...stylex.props(d.id)}>{focus.ids[0]}</span>}</div>
        <h2 {...stylex.props(d.h2)}>{focus.name}</h2>
        <div {...stylex.props(d.where)}>{focus.kind === "nta" ? `${focus.borough} · ` : ""}{msg.pl_fc_tracts_n({ n: String(inside.size) })} · {per(r.year)}</div>
        {focus.kind === "nta" ? <ComparePlace name={focus.name.replace(/\s*\(.*\)$/, "")} onCompare={(q) => dispatchEvent(new CustomEvent(RUN_EVENT, { detail: q }))} /> : null}
      </div>
      <ul {...stylex.props(d.takeaways)}>{takeaways.map((x) => <li key={x} {...stylex.props(d.tk)}>{x}</li>)}</ul>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{own ? msg.pl_fc_rent_here() : msg.pl_fc_tract_rent_title()}</span><Segmented label={msg.pl_fc_dollars()} value={r.basis === "nominal" ? "nominal" : "real"} onChange={(v) => nav({ dollars: v }, { push: true })} options={[["real", msg.pl_fc_after_inflation()], ["nominal", msg.pl_fc_nominal()]]} /></h3>
        {series ? (
          <TrendChart
            years={series.years}
            series={[...(own ? [{ key: "n", label: msg.pl_fc_nta_median(), values: series.years.map((y) => own.get(y) ?? null), style: "solid" as const, strong: true }] : []), { key: "a", label: own ? msg.pl_fc_tract_here() : focus.kind === "nta" ? msg.pl_col_here() : focus.name, values: series.area, style: "solid", strong: !own }, ...(focus.kind === "nta" ? [{ key: "b", label: focus.borough, values: series.borough, style: "dashed" as const }] : []), { key: "c", label: msg.pl_col_city(), values: series.city, style: "dotted" }]}
            band={{ lo: series.lo, hi: series.hi, label: msg.pl_fc_band() }} current={r.year} baseline={r.lens === "change" ? r.from : undefined} format={(v) => usd(v)} gaps={[[2000, 2009]]} onPick={(y) => nav({ year: y })}
            summary={[msg.pl_fc_sum({ dollars }), tractNow ? own && areaNow ? (cityNow ? msg.pl_fc_sum_own_city : msg.pl_fc_sum_own)({ nta: usd(areaNow), here: usd(tractNow), period: per(r.year), city: cityNow ? usd(cityNow) : "" }) : (cityNow ? msg.pl_fc_sum_here_city : msg.pl_fc_sum_here)({ here: usd(tractNow), period: per(r.year), city: cityNow ? usd(cityNow) : "" }) : own && areaNow ? msg.pl_fc_sum_own_only({ nta: usd(areaNow) }) : ""].filter(Boolean).join(" ")}
          />
        ) : <div {...stylex.props(d.sk)} />}
        <p {...stylex.props(d.note)}>{r.basis === "nominal" ? "" : `${msg.pl_fc_cpi({ year: String(rent.base_year) })} `}{msg.pl_fc_no_tract_data()}</p>
      </div>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{amount ? msg.pl_fc_hist_rent() : msg.pl_fc_hist_change()}</span><span>{per(r.year)}</span></h3>
        <Histogram values={mine} cityValues={city} breaks={fr.breaks} format={fmt} brush={brush} onBrush={(b) => { setBrush(b); linked.setHighlight(brushIds(b)); }} onHoverBin={(b) => { if (!brush) linked.setHighlight(brushIds(b)); }}
          summary={!mine.length && rows.some((x) => x.a.top) ? msg.pl_fc_hist_cap() : (med != null && capped ? msg.pl_fc_hist_sum_more : msg.pl_fc_hist_sum)({ n: String(mine.length), typical: med != null ? fmt(med) : msg.pl_fc_unknown(), city: cMed != null ? fmt(cMed) : msg.pl_fc_unknown() })} />
        <p {...stylex.props(d.note)}>{brush && lit ? <>{msg.pl_fc_brushed({ lit: String(lit.size), n: String(rows.length), lo: fmt(brush[0]), hi: fmt(brush[1]) })} <button type="button" onClick={() => { setBrush(null); linked.setHighlight(null); }} {...stylex.props(d.inline)}>{msg.pl_cmp_clear()}</button></> : (focus.kind === "nta" ? msg.pl_fc_legend_nta : msg.pl_fc_legend_boro)()}</p>
      </div>
      {events.length ? (
        <div {...stylex.props(d.blk)}>
          <h3 {...stylex.props(d.h3)}><span>{msg.pl_fc_across()}</span><span>{msg.pl_fc_yearly()}</span></h3>
          <table {...stylex.props(d.table)}><tbody>{events.map((e, i) => {
            const last = e.years.filter((y) => y < (e.partialYear ?? 9999)).at(-1), j = last != null ? e.years.indexOf(last) : -1, v = j >= 0 ? e.values[j] : null, p0 = j > 0 ? e.values[j - 1] : null;
            return (<tr key={e.id} {...stylex.props(i > 0 && d.ruled)}><td {...stylex.props(d.td)}>{e.name}<div {...stylex.props(d.muted)}>{v != null && p0 ? msg.pl_fc_on({ year: String(last), pct: pct((v / p0 - 1) * 100, 0), prev: String(last! - 1) }) : last}</div></td><td {...stylex.props(d.td, d.v)}>{v != null ? count(v) : "–"}</td><td {...stylex.props(d.td, d.spk)}><Spark values={e.values.slice(0, j + 1)} /></td></tr>);
          })}</tbody></table>
          <p {...stylex.props(d.note)}>{msg.pl_fc_summed()}</p>
        </div>
      ) : null}
      {rank && rank.rank ? (
        <div {...stylex.props(d.blk)}>
          <h3 {...stylex.props(d.h3)}><span>{msg.pl_fc_among({ n: String(rank.of) })}</span><span>{msg.pl_ordinal({ n: rank.rank })}</span></h3>
          <RankStrip values={rank.rows} mine={focus.id} format={fmt} onPick={(id) => onFocus(`nta:${id}`)} />
          <table {...stylex.props(d.table)}><tbody>{rank.rows.slice(Math.max(0, rank.rank - 3), rank.rank + 2).map((x, i) => (
            <tr key={x.id} {...stylex.props(d.go, i > 0 && d.ruled, x.id === focus.id && d.me)} tabIndex={0} onClick={() => onFocus(`nta:${x.id}`)} onKeyDown={onActivate(() => onFocus(`nta:${x.id}`))}>
              <td {...stylex.props(d.td, d.n)}>{rank.rows.indexOf(x) + 1}</td><td {...stylex.props(d.td)}>{x.name}</td><td {...stylex.props(d.td, d.v)}>{fmt(x.v)}</td>
            </tr>
          ))}</tbody></table>
        </div>
      ) : null}
      {focus.kind === "nta" ? <People boot={boot} level="nta" id={focus.ids.join("+")} /> : null}
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{msg.pl_fc_tracts()}</span><span>{(amount ? msg.pl_fc_tracts_rent : msg.pl_fc_tracts_change)({ period: per(r.year) })}</span></h3>
        <table {...stylex.props(d.table)}><tbody>{rows.slice(0, 40).map((x, i) => (
          <tr key={x.id} tabIndex={0} {...stylex.props(d.go, i > 0 && d.ruled, lit?.has(x.id) && d.me)}
            onMouseEnter={() => linked.setListHover(x.id)} onMouseLeave={() => linked.setListHover(null)}
            onFocus={() => linked.setListHover(x.id)} onBlur={() => linked.setListHover(null)}
            onClick={() => onSelect(x.id)} onKeyDown={onActivate(() => onSelect(x.id))}>
            <td {...stylex.props(d.td)}>{places.tract[x.id]?.[0].replace("Census tract", "Tract") ?? x.id}</td>
            <td {...stylex.props(d.td, d.v)}>{x.v == null ? "–" : fmt(x.v)}{!amount && x.a.change != null && !x.a.clear ? <span {...stylex.props(d.muted)}> ·</span> : null}</td>
          </tr>
        ))}</tbody></table>
        {rows.length > 40 ? <p {...stylex.props(d.note)}>{msg.pl_fc_top40({ n: String(rows.length) })}</p> : null}
        {!amount ? <p {...stylex.props(d.note)}>{msg.pl_fc_dot()}</p> : null}
      </div>
    </div>
  );
}

// 2. SetOnly, SetMeasure, DevDossier (NYCHA sets)
export function SetOnly({ set, rent, r, fr, nav, onSelect }: { set: SetFile; rent: DatasetManifest; r: Resolved; fr: Frame; nav: Nav; onSelect: (id: string) => void }) {
  const items = Object.entries(set.items);
  const byBoro = new Map<string, { n: number; apts: number; rents: number[]; w: number[] }>();
  for (const [, it] of items) {
    const b = byBoro.get(it[1]) ?? byBoro.set(it[1], { n: 0, apts: 0, rents: [], w: [] }).get(it[1])!;
    b.n++; b.apts += it[2] ?? 0; if (it[4] != null && it[2]) { b.rents.push(it[4]); b.w.push(it[2]); }
  }
  const apts = items.reduce((a, [, it]) => a + (it[2] ?? 0), 0), pop = items.reduce((a, [, it]) => a + (it[3] ?? 0), 0);
  const wavg = (vs: number[], ws: number[]) => vs.reduce((a, v, i) => a + v * ws[i]!, 0) / Math.max(1, ws.reduce((a, b) => a + b, 0));
  const allR = items.filter(([, it]) => it[4] != null && it[2]);
  const nychaRent = wavg(allR.map(([, it]) => it[4]!), allR.map(([, it]) => it[2]!));
  const cityTypical = median(fr.areas.map((a) => a.value).filter((v): v is number => v != null));
  const around = tractsFor(set, "around", fr.ids);
  const aroundTypical = median(fr.ids.map((id, i) => (around.has(id) ? fr.areas[i]!.value : null)).filter((v): v is number => v != null));
  const [sort, setSort] = useState<"apts" | "rent" | "name">("apts");
  const list = [...items].sort((a, b) => (sort === "name" ? a[1][0].localeCompare(b[1][0]) : sort === "rent" ? (b[1][4] ?? -1) - (a[1][4] ?? -1) : (b[1][2] ?? 0) - (a[1][2] ?? 0)));
  return (
    <div>
      <div {...stylex.props(d.dh)}>
        <div {...stylex.props(d.ty)}><span>{msg.pl2_sd_set()}</span><span {...stylex.props(d.id)}>{msg.pl2_sd_book({ date: set.as_of ?? "" })}</span></div>
        <h2 {...stylex.props(d.h2)}>{msg.pl2_sd_title()}</h2>
        <div {...stylex.props(d.where)}>{msg.pl2_sd_where({ c: items.length, n: count(items.length), apts: count(apts), pop: count(pop) })}</div>
      </div>
      <ul {...stylex.props(d.takeaways)}>
        <li {...stylex.props(d.tk)}>{msg.pl2_sd_rent({ rent: usd(nychaRent), city: cityTypical ? usd(cityTypical) : "–", per: span(r.year), nominal: r.basis === "nominal" ? "yes" : "no", base: String(rent.base_year) })}</li>
        {set.book ? <li {...stylex.props(d.tk)}>{msg.pl2_sd_book_note({ n: count(set.book.n), apts: count(set.book.apts), missing: count(set.book.apts - apts) })}</li> : null}
        {aroundTypical ? <li {...stylex.props(d.tk)}>{msg.pl2_sd_around({ m: String(AROUND_M), rent: usd(aroundTypical) })}</li> : null}
      </ul>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{msg.pl2_sd_by_borough()}</span><span>{msg.pl2_sd_by_borough_cols()}</span></h3>
        <table {...stylex.props(d.table)}><tbody>{[...byBoro.entries()].sort((a, b) => b[1].apts - a[1].apts).map(([b, x], i) => (
          <tr key={b} {...stylex.props(i > 0 && d.ruled)}><td {...stylex.props(d.td)}>{b}<div {...stylex.props(d.muted)}>{msg.pl2_sd_devs({ c: x.n, n: count(x.n) })}</div></td><td {...stylex.props(d.td, d.v)}>{count(x.apts)}</td><td {...stylex.props(d.td, d.v)}>{x.rents.length ? usd(wavg(x.rents, x.w)) : "–"}</td></tr>
        ))}</tbody></table>
      </div>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{msg.pl2_sd_developments()}</span><Segmented label={msg.pl2_sd_sort()} value={sort} onChange={setSort} options={[["apts", msg.pl2_sd_largest()], ["rent", msg.pl2_sd_rent_col()], ["name", "A–Z"]]} /></h3>
        <table {...stylex.props(d.table)}><tbody>{list.slice(0, 30).map(([id, it], i) => (
          <tr key={id} tabIndex={0} {...stylex.props(d.go, i > 0 && d.ruled)} onClick={() => onSelect(`nycha:${id}`)} onKeyDown={onActivate(() => onSelect(`nycha:${id}`))}>
            <td {...stylex.props(d.td)}>{title(it[0])}<div {...stylex.props(d.muted)}>{it[1]}{it[5] ? `, ${msg.pl2_sd_built({ year: String(it[5]) })}` : ""}</div></td>
            <td {...stylex.props(d.td, d.v)}>{it[2] != null ? count(it[2]) : "–"}</td><td {...stylex.props(d.td, d.v)}>{it[4] != null ? usd(it[4]) : "–"}</td>
          </tr>
        ))}</tbody></table>
        <p {...stylex.props(d.note)}>{[msg.pl2_sd_list_note(), ...(items.length > 30 ? [msg.pl2_sd_top({ n: count(items.length) })] : [])].join(" ")}</p>
      </div>
      <div {...stylex.props(d.blk)}><button type="button" {...stylex.props(d.inline)} onClick={() => nav({ steps: [{ kind: "set", set: "nycha" }, { kind: "measure", measure: "rent", rel: "around", ref: 0 }], q: "rent around nycha" }, { push: true })}>{msg.pl2_sd_next()}</button></div>
    </div>
  );
}

export function SetMeasure({ set, step, steps, r, fr, nav, linked }: {
  set: SetFile; step: Extract<Step, { kind: "measure" }>; steps: Step[]; rent: DatasetManifest; r: Resolved; fr: Frame;
  places: Places; search: ViewSearch; nav: Nav; onSelect: (id: string) => void; linked: Linked;
}) {
  const amount = r.lens === "amount", fmt = (v: number) => (amount ? usd(v) : pct(v, 0)), per = (y: number) => r.info.entry.periods[y] ?? span(y);
  const groups = useMemo(() => ({ around: tractsFor(set, "around", fr.ids), inside: tractsFor(set, "inside", fr.ids), outside: tractsFor(set, "outside", fr.ids) }), [set, fr]);
  const main = step.rel === "compare" ? groups.around : groups[step.rel];
  const metric = (ids: Set<string>) => fr.ids.map((id, i) => (ids.has(id) ? (amount ? fr.areas[i]!.value : fr.areas[i]!.change) : null)).filter((v): v is number => v != null);
  const vals = { around: metric(groups.around), inside: metric(groups.inside), outside: metric(groups.outside) };
  const city = fr.areas.map((a) => (amount ? a.value : a.change)).filter((v): v is number => v != null);
  const med = { around: median(vals.around), inside: median(vals.inside), outside: median(vals.outside), city: median(city) };
  const mainVals = step.rel === "compare" ? vals.around : vals[step.rel], mainMed = median(mainVals);
  const series = useAsync(async () => {
    const [ids, cube] = await Promise.all([loadIds(r.info.entry.ids), loadCube(r.info.entry.series[r.basis]!)]);
    const a = trend(cube, ids, groups.around, ""), o = trend(cube, ids, groups.outside, "");
    return { years: a.years, around: a.area, outside: o.area, city: a.city };
  }, [r.basis, groups]).data;
  const byBoro = Object.entries(BORO_FIPS).map(([name, fips]) => {
    const inB = (ids: Set<string>) => new Set([...ids].filter((id) => id.startsWith(fips)));
    return { name, around: median(metric(inB(groups.around))), outside: median(metric(inB(groups.outside))), n: inB(groups.around).size };
  });
  const [brush, setBrush] = useState<[number, number] | null>(null);
  const lit = (b: [number, number] | null) => (b ? new Set(fr.ids.filter((id, i) => main.has(id) && ((amount ? fr.areas[i]!.value : fr.areas[i]!.change) ?? NaN) >= b[0] && ((amount ? fr.areas[i]!.value : fr.areas[i]!.change) ?? NaN) < b[1])) : null);
  const dist = { around: String(AROUND_M), out: String(OUTSIDE_M) }, yn = amount ? "yes" : "no";
  const diff = (a: number | null, b: number | null): { diff: "unlike" | "points" | "same" | "more" | "less"; d: string } => {
    if (a == null || b == null) return { diff: "unlike", d: "" };
    if (!amount) return { diff: "points", d: `${a - b >= 0 ? "+" : "−"}${Math.abs(a - b).toFixed(1)}` };
    const p = (a / b - 1) * 100;
    return Math.abs(p) < 1.5 ? { diff: "same", d: "" } : { diff: p > 0 ? "more" : "less", d: Math.abs(p).toFixed(0) };
  };
  const rows: [string, number | null, number][] = [
    [msg.pl2_sd_row_around({ m: dist.around }), med.around, groups.around.size],
    [msg.pl2_sd_row_inside(), med.inside, groups.inside.size],
    [msg.pl2_sd_row_outside({ m: dist.out }), med.outside, groups.outside.size],
    [msg.pl2_sd_row_city(), med.city, city.length],
  ];
  const maxR = Math.max(...rows.map((x) => x[1] ?? 0));
  return (
    <div>
      <div {...stylex.props(d.dh)}>
        <div {...stylex.props(d.ty)}><span>{msg.pl2_sd_step({ n: String(steps.length), amount: yn, rel: step.rel, ref: String(step.ref + 1) })}</span><span {...stylex.props(d.id)}>{msg.pl2_sd_tracts({ c: main.size, n: count(main.size) })}</span></div>
        <h2 {...stylex.props(d.h2)}>{msg.pl2_sd_h2({ amount: yn, rel: step.rel })}</h2>
        <div {...stylex.props(d.where)}>{msg.pl2_sd_label({ rel: step.rel, ...dist })} · {per(r.year)}</div>
      </div>
      <ul {...stylex.props(d.takeaways)}>
        {mainMed != null && med.city != null ? <li {...stylex.props(d.tk)}>{msg.pl2_sd_main({ rel: step.rel, amount: yn, value: fmt(mainMed), ...diff(mainMed, med.city), ...dist })}</li> : null}
        {step.rel !== "outside" && med.around != null && med.outside != null ? <li {...stylex.props(d.tk)}>{msg.pl2_sd_near({ amount: yn, value: fmt(med.outside), ...diff(med.around, med.outside), out: dist.out })}</li> : null}
        <li {...stylex.props(d.tk)}>{msg.pl2_sd_excluded()}</li>
      </ul>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{msg.pl2_sd_by_distance()}</span><span>{per(r.year)}</span></h3>
        <table {...stylex.props(d.table)}><tbody>{rows.map(([name, v, n], i) => (
          <tr key={name} {...stylex.props(i > 0 && d.ruled)}>
            <td {...stylex.props(d.td)}>{name}<div {...stylex.props(d.muted)}>{msg.pl2_sd_tracts({ c: n, n: count(n) })}</div></td>
            <td {...stylex.props(d.td, d.barCell)}><span {...stylex.props(d.bar, i === 0 && d.barOn)} style={{ width: `${v != null && maxR ? Math.max(2, (Math.abs(v) / Math.abs(maxR)) * 100) : 0}%` }} /></td>
            <td {...stylex.props(d.td, d.v)}>{v != null ? fmt(v) : "–"}</td>
          </tr>
        ))}</tbody></table>
      </div>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{msg.pl2_sd_over_time()}</span><Segmented label={msg.pl2_sd_dollars()} value={r.basis === "nominal" ? "nominal" : "real"} onChange={(v) => nav({ dollars: v }, { push: true })} options={[["real", msg.pl2_sd_real()], ["nominal", msg.pl2_sd_nominal()]]} /></h3>
        {series ? <TrendChart years={series.years} format={(v) => usd(v)} current={r.year} gaps={[[2000, 2009]]} onPick={(y) => nav({ year: y })} series={[{ key: "a", label: msg.pl2_sd_within({ m: dist.around }), values: series.around, style: "solid", strong: true }, { key: "o", label: msg.pl2_sd_over({ m: dist.out }), values: series.outside, style: "dashed" }, { key: "c", label: msg.pl2_pe_city(), values: series.city, style: "dotted" }]} summary={msg.pl2_sd_chart()} /> : <div {...stylex.props(d.sk)} />}
      </div>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{msg.pl2_sd_by_borough()}</span><span>{msg.pl2_sd_near_away()}</span></h3>
        <table {...stylex.props(d.table)}><tbody>{byBoro.map((b, i) => (
          <tr key={b.name} {...stylex.props(i > 0 && d.ruled)}><td {...stylex.props(d.td)}>{b.name}<div {...stylex.props(d.muted)}>{msg.pl2_sd_tracts_near({ c: b.n, n: count(b.n) })}</div></td><td {...stylex.props(d.td, d.v)}>{b.around != null ? fmt(b.around) : "–"}</td><td {...stylex.props(d.td, d.v, d.muted)}>{b.outside != null ? fmt(b.outside) : "–"}</td></tr>
        ))}</tbody></table>
      </div>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{msg.pl2_sd_across()}</span><span>{msg.pl2_sd_outlines()}</span></h3>
        <Histogram values={mainVals} cityValues={city} breaks={fr.breaks} format={fmt} brush={brush} onBrush={(b) => { setBrush(b); linked.setHighlight(lit(b)); }} summary={msg.pl2_sd_tracts({ c: mainVals.length, n: count(mainVals.length) })} />
        <p {...stylex.props(d.note)}>{msg.pl2_sd_drag()}</p>
      </div>
      <p {...stylex.props(d.note, d.pad)}>{msg.pl2_sd_method({ share: String(INSIDE_SHARE * 100), ...dist })}</p>
      <div {...stylex.props(d.blk)}>
        <span {...stylex.props(d.muted)}>{msg.pl2_sd_try()}</span>
        {(["inside", "outside", "compare"] as const).filter((x) => x !== step.rel).map((x) => (
          <button key={x} type="button" {...stylex.props(d.inline, d.gapR)} onClick={() => nav({ steps: [...steps.slice(0, step.ref + 1), { kind: "measure", measure: "rent", rel: x, ref: step.ref }] }, { push: true })}>
            {x === "inside" ? msg.pl2_sd_try_inside() : x === "outside" ? msg.pl2_sd_try_outside() : msg.pl2_sd_try_compare()}
          </button>
        ))}
      </div>
    </div>
  );
}

export function DevDossier({ id, set, fr, places, r, onSelect }: { id: string; set: SetFile; fr: Frame; places: Places; r: Resolved; onSelect: (id: string) => void }) {
  const it = set.items[id];
  if (!it) return null;
  const near = fr.ids.map((tid, i) => ({ tid, t: set.tracts[tid], a: fr.areas[i]! })).filter((x) => x.t && x.t[2] === id && x.t[1] <= AROUND_M);
  const m = median(near.filter((x) => x.t![0] < INSIDE_SHARE && x.a.value != null).map((x) => x.a.value!));
  return (
    <div>
      <div {...stylex.props(d.dh)}>
        <div {...stylex.props(d.ty)}><span>{msg.pl2_sd_dev()}</span><span {...stylex.props(d.id)}>TDS {id}</span></div>
        <h2 {...stylex.props(d.h2)}>{title(it[0])}</h2>
        <div {...stylex.props(d.where)}>{it[1]}{it[5] ? ` · ${msg.pl2_sd_built({ year: String(it[5]) })}` : ""}</div>
      </div>
      <ul {...stylex.props(d.takeaways)}>
        {it[4] != null ? <li {...stylex.props(d.tk)}>{msg.pl2_sd_dev_rent({ rent: usd(it[4]) })}</li> : null}
        {m != null ? <li {...stylex.props(d.tk)}>{msg.pl2_sd_dev_near({ m: String(AROUND_M), rent: usd(m), per: span(r.year), more: it[4] != null ? "yes" : "no", diff: it[4] != null ? usd(m - it[4]) : "" })}</li> : null}
      </ul>
      <div {...stylex.props(d.blk)}>
        <table {...stylex.props(d.table)}><tbody>
          <tr><td {...stylex.props(d.td)}>{msg.pl2_sd_apartments()}</td><td {...stylex.props(d.td, d.v)}>{it[2] != null ? count(it[2]) : "–"}</td></tr>
          <tr {...stylex.props(d.ruled)}><td {...stylex.props(d.td)}>{msg.pl2_pe_residents()}</td><td {...stylex.props(d.td, d.v)}>{it[3] != null ? count(it[3]) : "–"}</td></tr>
          <tr {...stylex.props(d.ruled)}><td {...stylex.props(d.td)}>{msg.pl2_sd_avg_rent()}</td><td {...stylex.props(d.td, d.v)}>{it[4] != null ? usd(it[4]) : "–"}</td></tr>
        </tbody></table>
      </div>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{msg.pl2_sd_nearest()}</span><span>{msg.pl2_sd_rent_per({ per: span(r.year) })}</span></h3>
        <table {...stylex.props(d.table)}><tbody>{near.sort((a, b) => a.t![1] - b.t![1]).slice(0, 12).map((x, i) => (
          <tr key={x.tid} tabIndex={0} {...stylex.props(d.go, i > 0 && d.ruled)} onClick={() => onSelect(x.tid)} onKeyDown={onActivate(() => onSelect(x.tid))}>
            <td {...stylex.props(d.td)}>{places.tract[x.tid]?.[0].replace("Census tract", msg.pl2_tract_word()) ?? x.tid}<div {...stylex.props(d.muted)}>{x.t![0] >= INSIDE_SHARE ? msg.pl2_sd_mostly() : x.t![1] === 0 ? msg.pl2_sd_touches() : msg.pl2_sd_away({ m: String(x.t![1]) })}</div></td>
            <td {...stylex.props(d.td, d.v)}>{x.a.value != null ? usd(x.a.value, x.a.moe) : "–"}</td>
          </tr>
        ))}</tbody></table>
      </div>
    </div>
  );
}

// 3. AreaDetail
export function AreaDetail({ r, fr, places, id, selIndex, nav, period, fromPeriod, baseYear, tractEntry }: {
  r: Resolved; fr: Frame; places: Places | undefined; id: string; selIndex: number; nav: Nav; tractEntry?: CubeEntry; period: string; fromPeriod: string; baseYear?: number;
}) {
  const nta = r.info.level === "nta", of = nta ? msg.pl_cat_word_nta() : msg.pl_cat_word_zip();
  const nm = nta ? places?.nta[id]?.[0] : undefined, name = nm && nm.length <= 16 ? nm : nta ? msg.pl_area_this_nta() : msg.pl_area_this_zip();
  const a = fr.areas[selIndex]!;
  const st = useMemo(() => {
    if (r.lens === "change") return a.change == null ? null : stand("change", fr.areas.flatMap((x) => (x.change == null ? [] : [x.change])), a.change, a.changeMoe, fr.breaks, false, a.clear);
    return a.value == null ? null : stand("amount", fr.areas.flatMap((x) => (x.value == null ? [] : [x.value])), a.value, a.moe, fr.breaks, a.top);
  }, [fr, a, r.lens]);
  const long = nta && places && tractEntry ? tractEntry : undefined;
  const tr = useAsync(async () => {
    const [ids, cube, tIds, tCube] = await Promise.all([loadIds(r.info.entry.ids), loadCube(r.info.entry.series[r.basis]!), long ? loadIds(long.ids) : undefined, long?.series[r.basis] ? loadCube(long.series[r.basis]!) : undefined]);
    const i = ids.indexOf(id);
    if (i < 0) return null;
    const own = new Map(cube.years.map((y) => [y.year, y.value[i] === NO_VALUE ? null : [y.value[i]!, y.moe[i] === NO_VALUE ? null : y.moe[i]!] as const]));
    if (tIds && tCube && places) {
      const x = trend(tCube, tIds, tractsIn({ kind: "nta", id }, places), NONE);
      const keep = x.years.map((y, k) => (y >= 2009 ? k : -1)).filter((k) => k >= 0), years = keep.map((k) => x.years[k]!);
      return { years, v: years.map((y) => own.get(y)?.[0] ?? null), m: years.map((y) => own.get(y)?.[1] ?? null), area: keep.map((k) => x.area[k] ?? null), city: keep.map((k) => x.city[k] ?? null), long: true };
    }
    const x = trend(cube, ids, new Set(), NONE);
    return { years: x.years, v: x.years.map((y) => own.get(y)?.[0] ?? null), m: x.years.map((y) => own.get(y)?.[1] ?? null), area: null, city: x.city, long: false };
  }, [id, r.basis, r.info.entry.ids, long?.ids]).data;
  const inside = useMemo(() => (nta && places ? tractsIn({ kind: "nta", id }, places) : undefined), [nta, id, places]);
  const peers = useMemo(() => (nta && places ? Object.fromEntries(Object.entries(places.tract).map(([tid, x]) => [tid, x[1]])) : undefined), [nta, places]);
  const events = useEventLanes(PINNED_ONLY, undefined, inside, undefined, peers);
  const countYear = lastFullYear(events) ?? r.year;
  const perFmt = (y: number) => (long?.periods[y] ?? r.info.entry.periods[y] ?? String(y)).replace("-", "–");
  return (
    <>
      {st ? (
        <div {...stylex.props(d.blk)}>
          <h3 {...stylex.props(d.h3)}><span>{msg.pl_area_stands()}</span><span>{msg.pl_area_among({ n: count(st.of), of })}</span></h3>
          <StandRow s={st} stack name={name} of={of} title={st.kind === "amount" ? msg.pl_area_median_rent({ period }) : msg.pl_area_change_since({ from: fromPeriod })} />
        </div>
      ) : null}
      {tr === undefined ? <div {...stylex.props(d.blk)}><div {...stylex.props(d.sk)} /></div> : tr ? (
        <div {...stylex.props(d.blk)}>
          <h3 {...stylex.props(d.h3)}><span>{msg.pl_area_rent_over_time()}</span><span>{r.basis === "nominal" ? msg.pl_area_nominal() : msg.pl_area_dollars({ year: String(baseYear ?? "") })}</span></h3>
          <TrendChart years={tr.years} series={[{ key: "a", label: nta ? msg.pl_area_this_nta() : msg.pl_area_this_zip(), values: tr.v, style: "solid", strong: true }, ...(tr.area ? [{ key: "t", label: msg.pl_area_typical_tract(), values: tr.area, style: "dashed" as const }] : []), { key: "c", label: msg.pl_col_city(), values: tr.city, style: "dotted" }]}
            band={{ lo: tr.v.map((v, i) => (v != null && tr.m[i] != null ? v - tr.m[i] : null)), hi: tr.v.map((v, i) => (v != null && tr.m[i] != null ? v + tr.m[i] : null)), label: msg.pl_area_margin() }}
            current={r.year} baseline={r.lens === "change" ? r.from : undefined} format={(v) => usd(v)} onPick={(y) => nav({ year: y })}
            summary={tr.long ? msg.pl_area_summary_long() : msg.pl_area_summary_zip()} />
          <p {...stylex.props(d.note)}>{tr.long ? msg.pl_area_method_long({ from: perFmt(tr.years[tr.v.findIndex((v) => v != null)] ?? r.year) }) : nta ? msg.pl_area_method_nta() : msg.pl_area_method_zip()} {msg.pl_area_click_year()}</p>
        </div>
      ) : null}
      {nta && places && events.length ? (
        <div {...stylex.props(d.blk)}>
          <h3 {...stylex.props(d.h3)}><span>{msg.pl_area_across()}</span><span>{msg.pl_area_counts({ year: String(countYear) })}</span></h3>
          <table {...stylex.props(d.table)}><tbody>{events.map((e, n) => {
            const j = e.years.indexOf(countYear), x = j >= 0 ? e.values[j] ?? null : null, ty = j >= 0 ? e.typical?.[j] ?? null : null, rt = ratioText(x, ty), shown = rt ? Number.parseFloat(rt) : Number.NaN;
            return (<tr key={e.id} {...stylex.props(n > 0 && d.ruled)}><td {...stylex.props(d.td)}>{e.name}</td><td {...stylex.props(d.td, d.v)}>{x != null ? count(x) : "–"}</td><td {...stylex.props(d.td, d.ratio, (shown >= 2 || shown <= 0.5) && d.ratioOn)} title={ty != null ? msg.pl_area_typical({ n: count(Math.round(ty)) }) : undefined}>{rt ?? ""}</td><td {...stylex.props(d.td, d.spk)}><Spark values={e.values} typical={e.typical} at={j} /></td></tr>);
          })}</tbody></table>
          <p {...stylex.props(d.note)}>{msg.pl_area_counts_method()}</p>
        </div>
      ) : null}
    </>
  );
}

// 4. DistrictRent
const BEDS: [PumsMeasure, () => string][] = [["br0", msg.pl_rent_br0], ["br1", msg.pl_rent_br1], ["br2", msg.pl_rent_br2], ["br3", msg.pl_rent_br3]];
const cellLo = (c: PumsCell | null) => (c?.[0] == null ? 0 : Math.max(0, c[0] - (c[1] ?? 0)));
const cellHi = (c: PumsCell | null) => (c?.[0] == null ? 0 : c[0] + (c[1] ?? 0));

export function DistrictRent({ level, id }: { level: "tract" | "nta"; id: string }) {
  const boot = useContext(BootContext);
  const dr = useAsync(boot && boot.root.datasets.pumsrent ? async () => {
    const m = await loadManifest(boot.root, boot.datasets, "pumsrent");
    return m?.files?.set ? districtRent(await pubJson<PumsRentSet>(m.files.set), level, id) : null;
  } : null, [level, id]).data;
  const lead = dr ? (dr.here.recent ?? dr.here.all) : null;
  if (!dr || !lead) return null;
  const leadKey: PumsMeasure = dr.here.recent ? "recent" : "all", cityLead = dr.city[leadKey];
  const beds = BEDS.filter(([k]) => dr.here[k] || dr.city[k]), max = Math.max(...beds.flatMap(([k]) => [cellHi(dr.here[k]), cellHi(dr.city[k])]), 1);
  const amount = usd(lead[0]!), moe = lead[1] != null ? ` (± ${usd(lead[1])})` : "";
  return (
    <div {...stylex.props(d.blk)}>
      <h3 {...stylex.props(d.h3)}><span {...stylex.props(d.subTitle)}>{msg.pl_rent_district_title()}</span><span>{dr.year}</span></h3>
      <p {...stylex.props(d.evLede)}>
        {cityLead ? <Rich parts={(leadKey === "recent" ? msg.pl_rent_lede_recent_city : msg.pl_rent_lede_all_city).parts({ amount, moe, city: usd(cityLead[0]!) })} tags={BOLD} /> : <Rich parts={(leadKey === "recent" ? msg.pl_rent_lede_recent : msg.pl_rent_lede_all).parts({ amount, moe })} tags={BOLD} />}
        {leadKey === "recent" && dr.here.all ? <> {msg.pl_rent_all_here({ amount: dr.here.all[1] != null ? `${usd(dr.here.all[0]!)} (± ${usd(dr.here.all[1])})` : usd(dr.here.all[0]!) })}</> : null}
      </p>
      {beds.length ? (
        <table {...stylex.props(d.table)}>
          <caption {...stylex.props(d.cap)}>{msg.pl_rent_by_beds()}</caption>
          <tbody>{beds.map(([k, label], n) => {
            const h = dr.here[k], c = dr.city[k];
            return (
              <tr key={k} {...stylex.props(n > 0 && d.ruled)}>
                <td {...stylex.props(d.td)}>{label()}<i aria-hidden="true" {...stylex.props(d.dTrack)}>{h ? <i {...stylex.props(d.dMoe)} style={{ left: `${(cellLo(h) / max) * 100}%`, width: `${((cellHi(h) - cellLo(h)) / max) * 100}%` }} /> : null}{h ? <i {...stylex.props(d.dDot)} style={{ left: `${(h[0]! / max) * 100}%` }} /> : null}{c ? <i {...stylex.props(d.dCity)} style={{ left: `${(c[0]! / max) * 100}%` }} /> : null}</i></td>
                <td {...stylex.props(d.td, d.v, d.strong)}>{h ? usd(h[0]!) : msg.pl_rent_too_few()}</td>
                <td {...stylex.props(d.td, d.v)}>{c ? usd(c[0]!) : "–"}</td>
              </tr>
            );
          })}</tbody>
          <tfoot><tr><td /><td {...stylex.props(d.th, d.v)}>{msg.pl_col_here()}</td><td {...stylex.props(d.th, d.v)}>{msg.pl_col_city()}</td></tr></tfoot>
        </table>
      ) : null}
      <p {...stylex.props(d.note)}>{msg.pl_rent_district_method({ year: String(dr.year) })}</p>
    </div>
  );
}

// 5. Breakdown
export function Breakdown({ boot, ev, inside, place, search, nav }: { boot: Boot; ev: EventFrame; inside?: Set<string>; place: string; search: ViewSearch; nav: Nav }) {
  const MAX = 14;
  const st = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, ev.dataset), head = m && headlineCube(m);
    if (!m || !head) return [];
    const headName = Object.entries(m.cubes).find(([, v]) => v === head)![0];
    const cats = [...ev.categories].sort((a, b) => b.total - a.total).slice(0, MAX), ids = await loadIds(head.ids);
    const pick = inside ? ids.map((id, i) => (inside.has(id) ? i : -1)).filter((i) => i >= 0) : null;
    return Promise.all(cats.map(async (c) => {
      const e = m.cubes[`${headName}.${c.key}`], path = e && (e.series.nominal ?? Object.values(e.series)[0]);
      if (!e || !path) return { ...c, now: null, prev: null };
      const cube = await loadCube(path);
      const sum = (year: number) => {
        const y = cube.years.find((x) => x.year === year);
        if (!y) return null;
        let n = 0;
        const add = (i: number) => { const v = y.value[i]!; if (v !== NO_VALUE) n += v; };
        if (pick) pick.forEach(add); else for (let i = 0; i < y.value.length; i++) add(i);
        return n * (e.scale ?? 1);
      };
      return { ...c, now: sum(ev.year), prev: sum(ev.year - 1) };
    }));
  }, [ev.dataset, ev.year, inside]);
  const rows = (st.data ?? []).filter((r) => r.now).sort((a, b) => (b.now ?? 0) - (a.now ?? 0));
  const max = Math.max(1, ...rows.map((r) => r.now ?? 0)), name = LAYER_INFO[ev.dataset]?.name ?? ev.dataset;
  const titleText = / by \w+$/.test(name) ? name : msg.pl_breakdown_by_kind({ name });
  return (
    <div {...stylex.props(d.blk)}>
      <h3 {...stylex.props(d.h3)}><span>{place === "the city" ? msg.pl_breakdown_heading_city({ title: titleText }) : msg.pl_breakdown_heading({ title: titleText, place })}</span><span>{ev.year}</span></h3>
      {st.loading && !st.data ? <div {...stylex.props(d.sk)} /> : null}
      {st.data && !rows.length ? <p {...stylex.props(d.note)}>{msg.pl_breakdown_none({ year: String(ev.year) })}</p> : null}
      <table {...stylex.props(d.table)}><tbody>{rows.map((r, i) => (
        <tr key={r.key} tabIndex={0} onClick={() => nav({ cat: search.cat === r.key ? undefined : r.key }, { push: true })} onKeyDown={onActivate(() => nav({ cat: search.cat === r.key ? undefined : r.key }, { push: true }))} {...stylex.props(d.go, i > 0 && d.ruled, search.cat === r.key && d.me)}>
          <td {...stylex.props(d.td)}>{r.label}</td>
          <td {...stylex.props(d.td, d.bBarCell)}><span {...stylex.props(d.bar, search.cat === r.key && d.bBarOn)} style={{ width: `${(100 * (r.now ?? 0)) / max}%` }} /></td>
          <td {...stylex.props(d.td, d.v, d.strong)}>{count(r.now!)}</td>
          <td {...stylex.props(d.td, d.v, d.muted)}>{r.prev ? pct(((r.now ?? 0) / r.prev - 1) * 100, 0) : ""}</td>
        </tr>
      ))}</tbody></table>
      <p {...stylex.props(d.note)}>{search.cat ? msg.pl_breakdown_tap_again() : msg.pl_breakdown_tap()} {inside ? msg.pl_breakdown_note_inside({ n: String(Math.min(MAX, ev.categories.length)), place, prev: String(ev.year - 1) }) : msg.pl_breakdown_note_city({ n: String(Math.min(MAX, ev.categories.length)), prev: String(ev.year - 1) })}</p>
    </div>
  );
}

// 6. EventPlace (+ Buildings + Grades)
const BUILDING_RECORDS = new Set(["311", "hpd", "hpdcomplaints", "litigations", "evictions", "dobviol", "dobcomplaints", "ecb", "dob", "dobfilings", "dobbispermits", "dobbisjobs", "cofo", "sales"]);
const SEG_OPACITY = [0.95, 0.6, 0.38, 0.22, 0.14];

function Buildings({ id, level, dataset }: { id: string; level: "tract" | "zip"; dataset: string }) {
  const hpd = dataset === "hpd", boot = useContext(BootContext);
  const st = useAsync(boot && boot.root.datasets.buildings ? async () => {
    const m = await loadManifest(boot.root, boot.datasets, "buildings");
    return m?.files?.places ? pubJson<PlaceLots>(`${m.files.places}${level}/${id}.json`).catch(() => null) : null;
  } : null, [id, level]).data;
  const k = hpd ? 3 : 4, rows = st?.top.length ? [...st.top].filter((r) => r[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, 8) : [];
  if (!rows.length) return null;
  const top = rows[0]![k];
  return (
    <div {...stylex.props(d.grades)}>
      <h3 {...stylex.props(d.h3)}><span {...stylex.props(d.subTitle)}>{hpd ? msg.pl_ev_bldg_hpd() : msg.pl_ev_bldg_busiest()}</span><span>{msg.pl_ev_last36()}</span></h3>
      <table {...stylex.props(d.table)}><tbody>{rows.map((r, n) => (
        <tr key={r[0]} {...stylex.props(n > 0 && d.ruled)}>
          <td {...stylex.props(d.td)}>
            <a href={localHref(layerLaneHref(r[0], dataset))} {...stylex.props(d.bldg)}>{r[1] ? titleCase(r[1]) : msg.pl_lot_title({ bbl: r[0] })}</a>
            <span {...stylex.props(d.units)}>{r[2] ? msg.pl_ev_homes({ n: count(r[2]) }) : ""}</span>
            <i aria-hidden="true" {...stylex.props(d.evBar)}><i {...stylex.props(d.evBarIn)} style={{ width: `${(r[k] / top) * 100}%` }} /></i>
          </td>
          <td {...stylex.props(d.td, d.v, d.strong)}>{count(r[k])}</td>
        </tr>
      ))}</tbody></table>
      <p {...stylex.props(d.note)}>{(hpd ? (LAYER_LANE[dataset] ? msg.pl_ev_bldg_note_hpd_lane : msg.pl_ev_bldg_note_hpd) : LAYER_LANE[dataset] ? msg.pl_ev_bldg_note_all_lane : msg.pl_ev_bldg_note_all)()}</p>
    </div>
  );
}

function Grades({ dataset, id, level, year }: { dataset: string; id: string; level: "tract" | "nta" | "zip"; year: number }) {
  const boot = useContext(BootContext);
  const st = useAsync(boot && boot.root.datasets[dataset] ? async () => {
    const m = await loadManifest(boot.root, boot.datasets, dataset);
    const h = m?.headline as unknown as (EventHeadline & { categories?: { key: string; label: string }[]; cityByCategory?: Record<string, number[]> }) | undefined;
    const head = m?.cubes[`${dataset}.${level}.2020`];
    if (!m || !h?.categories?.length || !head) return null;
    const full = h.city.years.filter((y) => y !== h.partialYear), yr = full.includes(year) ? year : full.find((y) => y >= year) ?? full[full.length - 1];
    if (yr == null) return null;
    const hy = h.city.years.indexOf(yr), ids = await loadIds(head.ids), i = ids.indexOf(id);
    if (i < 0) return null;
    const rows = await Promise.all(h.categories.map(async (c) => {
      const ce = m.cubes[`${dataset}.${level}.2020.${c.key}`], cube = ce ? await loadCube(ce.series.nominal!) : undefined, y = cube?.years.find((x) => x.year === yr);
      return { key: c.key, label: c.label, here: y && y.value[i] !== NO_VALUE ? y.value[i]! * (ce!.scale ?? 1) : 0, city: h.cityByCategory?.[c.key]?.[hy] ?? 0 };
    }));
    return { year: yr, rows };
  } : null, [dataset, id, level, year]).data;
  if (!st) return null;
  const total = st.rows.reduce((a, r) => a + r.here, 0), cityTotal = st.rows.reduce((a, r) => a + r.city, 0);
  const a = st.rows.find((r) => r.label === "A" || r.key.toLowerCase() === "a");
  const shareA = a && total ? (a.here / total) * 100 : null, cityA = a && cityTotal ? (a.city / cityTotal) * 100 : null;
  const bar = (vals: number[], sum: number) => <i aria-hidden="true" {...stylex.props(d.stack)}>{vals.map((v, k) => (sum ? <i key={k} {...stylex.props(d.seg)} style={{ width: `${(v / sum) * 100}%`, opacity: SEG_OPACITY[Math.min(k, SEG_OPACITY.length - 1)] }} /> : null))}</i>;
  return (
    <div {...stylex.props(d.grades)}>
      <h3 {...stylex.props(d.h3)}><span {...stylex.props(d.subTitle)}>{msg.pl_ev_grades()}</span><span>{st.year}</span></h3>
      <p {...stylex.props(d.gradeLede)}>
        {total === 0 ? msg.pl_ev_no_grades({ year: String(st.year) })
          : total < 10 ? msg.pl_ev_thin({ list: st.rows.filter((r) => r.here).map((r) => `${count(r.here)} ${r.label}`).join(", "), year: String(st.year) })
          : cityA != null ? <Rich parts={msg.pl_ev_share_a_city.parts({ share: `${Math.round(shareA ?? 0)}%`, n: count(total), city: `${Math.round(cityA)}%` })} tags={BOLD} />
          : <Rich parts={msg.pl_ev_share_a.parts({ share: `${Math.round(shareA ?? 0)}%`, n: count(total) })} tags={BOLD} />}
      </p>
      {total ? <div {...stylex.props(d.gradeBars)}><span {...stylex.props(d.muted)}>{msg.pl_col_here()}</span>{bar(st.rows.map((r) => r.here), total)}<span {...stylex.props(d.muted)}>{msg.pl_col_city()}</span>{bar(st.rows.map((r) => r.city), cityTotal)}</div> : null}
      <p {...stylex.props(d.note)}>{st.rows.map((r, k) => <span key={r.key} {...stylex.props(d.legendItem)}><i {...stylex.props(d.legendSw)} style={{ opacity: SEG_OPACITY[Math.min(k, SEG_OPACITY.length - 1)] }} />{r.label}</span>)}</p>
    </div>
  );
}

export function EventPlace({ ev, id, level, places, nav }: { ev: EventFrame; id: string; level: "tract" | "nta" | "zip"; places: Places | undefined; nav: Nav }) {
  const OF = { tract: msg.pl_ev_of_tract, nta: msg.pl_cat_word_nta, zip: msg.pl_cat_word_zip } as const;
  const ONE = { tract: msg.pl_ev_one_tract, nta: msg.pl_ev_one_nta, zip: msg.pl_ev_one_zip } as const;
  const THIS = { tract: msg.pl_ev_this_tract, nta: msg.pl_area_this_nta, zip: msg.pl_ev_this_zip } as const;
  const boot = useContext(BootContext), details = useDetails(), name = LAYER_INFO[ev.dataset]?.name ?? ev.dataset;
  const nta = level === "tract" ? places?.tract[id]?.[1] : undefined, ntaName = nta ? places?.nta[nta]?.[0] : undefined;
  const perOf = (den: string | undefined): Per => (den === "homes" || den === "residents" ? den : perFor(DATASET_INDEX.find((x) => x.id === ev.dataset)?.domain ?? ""));
  const st = useAsync(boot ? async () => {
    const [m, acs] = await Promise.all([loadManifest(boot.root, boot.datasets, ev.dataset), boot.root.datasets.acs ? loadAcs(boot).catch(() => null) : null]);
    const head = m?.cubes[`${ev.dataset}.${level}.2020`];
    if (!m || !head) return null;
    const key = `${ev.dataset}.${level}.2020${ev.cat ? `.${ev.cat}` : ""}`, entry = m.cubes[key] ?? head;
    const [ids, cube] = await Promise.all([loadIds(entry.ids), loadCube(entry.series.nominal!)]);
    const i = ids.indexOf(id);
    if (i < 0) return null;
    const k = entry.scale ?? 1;
    const near = level === "tract" && nta && places ? tractsIn({ kind: "nta", id: nta }, places) : level === "nta" ? new Set(ids.filter((x) => x.slice(0, 2) === id.slice(0, 2))) : new Set<string>();
    const tr = trend(cube, ids, near, NONE), years = cube.years.map((y) => y.year), own = cube.years.map((y) => (y.value[i] === NO_VALUE ? 0 : y.value[i]! * k));
    const cur = cube.years.find((y) => y.year === ev.year), all: number[] = [];
    if (cur) for (const x of cur.value) if (x !== NO_VALUE) all.push(x * k);
    const here = cur ? (cur.value[i] === NO_VALUE ? 0 : cur.value[i]! * k) : null;
    const breaks = (m.headline as { cubeBreaks?: Record<string, number[]> } | undefined)?.cubeBreaks?.[key] ?? (level === ev.level ? [...ev.frame.breaks] : []);
    const h = m.headline as unknown as (EventHeadline & { cityByCategory?: Record<string, number[]> }) | undefined, hy = h?.city.years.indexOf(ev.year) ?? -1;
    const mix = await Promise.all((ev.cat ? [] : [...ev.categories].sort((a, b) => b.total - a.total).slice(0, 4)).map(async (c) => {
      const ce = m.cubes[`${ev.dataset}.${level}.2020.${c.key}`];
      if (!ce) return null;
      const yr = (await loadCube(ce.series.nominal!)).years.find((y) => y.year === ev.year);
      return { key: c.key, label: c.label, here: yr && yr.value[i] !== NO_VALUE ? yr.value[i]! * (ce.scale ?? 1) : 0, city: hy >= 0 ? h?.cityByCategory?.[c.key]?.[hy] ?? null : null };
    }));
    let f = 0;
    while (f < years.length - 2 && !own[f] && !tr.city[f]) f++;
    return { here, all, breaks, years: years.slice(f), own: own.slice(f), near: tr.area.slice(f).map((v) => (v == null ? null : v * k)), city: tr.city.slice(f).map((v) => (v == null ? null : v * k)), mix: mix.filter((x): x is NonNullable<typeof x> => !!x), cityTotal: hy >= 0 ? h?.city.values[hy] ?? null : null, rate: acs && here != null ? perThousand(acs, level, id, here, ev.cat ? null : hy >= 0 ? h?.city.values[hy] ?? null : null, perOf(m.measure?.denominator)) : null };
  } : null, [ev.dataset, ev.cat, ev.year, level, id, nta]).data;

  const v = st?.here ?? null, sd = st && v != null && st.all.length ? stand("count", st.all, v, null, st.breaks) : null;
  const yi = st ? st.years.indexOf(ev.year) : -1, prev = st && yi > 0 ? st.own[yi - 1]! : null, typical = st && yi >= 0 ? st.city[yi] ?? null : null;
  const rt = v != null ? ratioText(v, typical) : null, ch = v != null && prev != null ? countChange(prev, v) : null;
  const partial = ev.partial === ev.year, use = placeUse(level, id, places), what = countNoun(name, ev.catLabel);
  return (
    <div {...stylex.props(d.blk, d.evLead)}>
      <h3 {...stylex.props(d.h3)}><span {...stylex.props(d.subTitle)}>{name}{ev.catLabel ? ` · ${ev.catLabel}` : ""}</span><span>{ev.period}</span></h3>
      <p {...stylex.props(d.evLede)}>
        {v == null ? msg.pl_ev_none({ what, period: ev.period }) : (
          <>
            {(() => {
              const n = count(v), year = String(ev.year);
              if (rt && rt !== "same" && rt !== "none") return <Rich parts={(partial ? msg.pl_ev_count_partial_ratio : msg.pl_ev_count_ratio).parts({ n, what, year, ratio: rt, one: ONE[level]() })} tags={BOLD} />;
              if (rt === "same") return <Rich parts={(partial ? msg.pl_ev_count_partial_same : msg.pl_ev_count_same).parts({ n, what, year, one: ONE[level]() })} tags={BOLD} />;
              return <Rich parts={(partial ? msg.pl_ev_count_partial : msg.pl_ev_count).parts({ n, what, year })} tags={BOLD} />;
            })()}
            {ch && !partial ? (() => {
              const was = String(ev.year - 1);
              if (prev === v) return ` ${msg.pl_ev_same_as({ year: was })}`;
              const by = Number.isFinite(ch.pct) ? pct(Math.abs(ch.pct), 0).replace(/^[+−-]/, "") : "";
              return ` ${!Number.isFinite(ch.pct) ? (ch.clear ? msg.pl_ev_from_none_clear : msg.pl_ev_from_none_chance)({ year: was }) : ch.pct >= 0 ? (ch.clear ? msg.pl_ev_up_clear : msg.pl_ev_up_chance)({ by, year: was }) : (ch.clear ? msg.pl_ev_down_clear : msg.pl_ev_down_chance)({ by, year: was })}`;
            })() : null}
            {st?.rate ? <> <Rich parts={(st.rate.per === "homes" ? (st.rate.city != null ? msg.pl_ev_rate_homes_city : msg.pl_ev_rate_homes) : st.rate.city != null ? msg.pl_ev_rate_residents_city : msg.pl_ev_rate_residents).parts({ rate: rateText(st.rate.here), city: st.rate.city != null ? rateText(st.rate.city) : "" })} tags={BOLD} /></> : null}
            {use ? <> {msg.pl_ev_few_live({ use })}</> : null}
          </>
        )}
      </p>
      {sd ? <div {...stylex.props(d.stand)}><StandRow s={sd} stack hideValue name={THIS[level]()} of={OF[level]()} title={msg.pl_ev_among({ n: count(sd.of), of: OF[level]() })} /></div> : null}
      {st ? (
        <>
          <TrendChart years={st.years} height={130} series={[{ key: "h", label: THIS[level](), values: st.own, style: "solid", strong: true }, ...(st.near.some((x) => x != null) && level !== "zip" ? [{ key: "n", label: level === "tract" ? (ntaName && ntaName.length <= 22 ? ntaName : msg.pl_ev_neighborhood()) : msg.pl_ev_borough(), values: st.near, style: "dashed" as const }] : []), { key: "c", label: msg.pl_col_city(), values: st.city, style: "dotted" }]}
            current={ev.year} format={(x) => count(Math.round(x))} onPick={(y) => nav({ year: y })} summary={(level === "tract" ? msg.pl_ev_summary_tract : level === "nta" ? msg.pl_ev_summary_nta : msg.pl_ev_summary_zip)({ name })} />
          <p {...stylex.props(d.note)}>{(level === "tract" ? msg.pl_ev_lines_tract : level === "nta" ? msg.pl_ev_lines_nta : msg.pl_ev_lines_zip)()}{ev.partial ? ` ${msg.pl_ev_to_date({ year: String(ev.partial) })}` : ""}</p>
          {st.mix.length && v ? (
            <>
              <table {...stylex.props(d.table, d.evTable)}>
                <thead><tr><th {...stylex.props(d.th)}>{msg.pl_ev_of_these()}</th><th {...stylex.props(d.th, d.v)}>{msg.pl_col_here()}</th><th {...stylex.props(d.th, d.v)}>{msg.pl_ev_share()}</th><th {...stylex.props(d.th, d.v)}>{msg.pl_col_city()}</th></tr></thead>
                <tbody>{st.mix.map((c) => {
                  const share = (c.here / v) * 100, city = c.city != null && st.cityTotal ? (c.city / st.cityTotal) * 100 : null;
                  return (
                    <tr key={c.key} {...stylex.props(d.ruled)}>
                      <td {...stylex.props(d.td)}><button type="button" onClick={() => nav({ cat: c.key }, { push: true })} {...stylex.props(d.cat)}>{c.label}</button><i aria-hidden="true" {...stylex.props(d.evBar)}><i {...stylex.props(d.evBarIn)} style={{ width: `${Math.min(100, share)}%` }} />{city != null ? <i {...stylex.props(d.evBarCity)} style={{ left: `${Math.min(100, city)}%` }} /> : null}</i></td>
                      <td {...stylex.props(d.td, d.v)}>{count(c.here)}</td><td {...stylex.props(d.td, d.v, d.strong)}>{Math.round(share)}%</td><td {...stylex.props(d.td, d.v)}>{city != null ? `${Math.round(city)}%` : "–"}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
              <p {...stylex.props(d.note)}>{msg.pl_ev_mix_note()}</p>
            </>
          ) : null}
        </>
      ) : <div {...stylex.props(d.sk)} />}
      {details?.[ev.dataset]?.notes ? <p {...stylex.props(d.note)}>{details[ev.dataset]!.notes}</p> : null}
      {ev.dataset === "restaurants" ? <Grades dataset="grades" id={id} level={level} year={ev.year} /> : null}
      {ev.dataset === "restaurants" ? <Restaurants id={id} level={level} places={places} /> : null}
      {BUILDING_RECORDS.has(ev.dataset) && level !== "nta" ? <Buildings id={id} level={level} dataset={ev.dataset} /> : null}
      {!BUILDING_RECORDS.has(ev.dataset) && ev.dataset !== "restaurants" && details?.[ev.dataset]?.sourceUrl ? (
        <p {...stylex.props(d.note)}><a href={localHref(details[ev.dataset]!.sourceUrl)} target="_blank" rel="noreferrer" {...stylex.props(d.bldg)}>{msg.pl_ev_every_record()}</a> {(level === "zip" ? msg.pl_ev_publishes_zip : level === "nta" ? msg.pl_ev_publishes_nta : msg.pl_ev_publishes_tract)({ source: details[ev.dataset]!.source.split(" (")[0]! })}</p>
      ) : null}
    </div>
  );
}

const d = stylex.create({
  dh: { paddingTop: "18px", paddingInline: "20px", paddingBottom: "12px" },
  ty: { fontSize: t.sm, color: color.fg3, display: "flex", justifyContent: "space-between" },
  id: { fontSize: t.xs, fontVariantNumeric: "tabular-nums" },
  h2: { marginTop: "6px", marginBottom: "2px", fontSize: t.xl, lineHeight: t.lhTight, fontWeight: t.w600, letterSpacing: t.trackTitle, textWrap: "balance" },
  where: { color: color.fg2 },
  takeaways: { listStyle: "none", margin: 0, paddingInline: "20px", paddingBottom: "16px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, display: "grid", gap: "8px" },
  tk: { fontSize: t.lg, lineHeight: t.lhLede, color: color.fg2 },
  blk: { paddingTop: "14px", paddingInline: "20px", paddingBottom: "12px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  h3: { marginTop: 0, marginBottom: "8px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3, display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" },
  subTitle: { color: color.fg2 },
  note: { marginTop: "8px", marginBottom: 0, fontSize: t.sm, color: color.fg3, lineHeight: 1.45 },
  sk: { height: "170px", backgroundColor: color.raise },
  table: { width: "100%", borderCollapse: "collapse", fontSize: "inherit", color: "inherit" },
  evTable: { marginTop: "14px" },
  th: { textAlign: "left", fontWeight: t.w400, fontSize: t.sm, color: color.fg3, paddingBottom: "6px" },
  td: { paddingBlock: { default: "6px", [media.phone]: "11px" }, paddingInline: 0, textAlign: "left", verticalAlign: "middle", color: color.fg2 },
  n: { width: "32px", color: color.fg3, fontVariantNumeric: "tabular-nums" },
  v: { textAlign: "right", fontVariantNumeric: "tabular-nums", paddingLeft: "12px", whiteSpace: "nowrap" },
  strong: { color: color.fg },
  b: { color: color.fg, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  ruled: { borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  go: { cursor: "pointer", color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "-1px" },
  me: { color: { default: color.fg, ":hover": color.fg } },
  muted: { color: color.fg3, fontSize: t.sm },
  spk: { width: "64px", paddingLeft: "12px" },
  ratio: { width: "40px", paddingLeft: "6px", fontSize: t.sm, color: color.fg3, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  ratioOn: { color: color.fg2 },
  barCell: { width: "40%", paddingLeft: "12px" },
  bBarCell: { width: "34%", paddingLeft: "10px" },
  bar: { display: "block", height: "8px", backgroundColor: color.fg3 },
  barOn: { backgroundColor: color.fg },
  bBarOn: { backgroundColor: color.ice },
  gapR: { marginRight: "14px" },
  pad: { paddingInline: "20px", paddingBlock: "12px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  inline: { borderWidth: 0, backgroundColor: "transparent", padding: 0, color: color.fg2, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", cursor: "pointer" },
  cap: { captionSide: "top", textAlign: "left", fontSize: t.sm, color: color.fg3, paddingBottom: "4px" },
  dTrack: { position: "relative", display: "block", height: "8px", marginTop: "6px", backgroundColor: color.rule },
  dMoe: { position: "absolute", top: "2px", bottom: "2px", backgroundColor: color.rule2 },
  dDot: { position: "absolute", top: 0, width: "8px", height: "8px", marginLeft: "-4px", borderRadius: "999px", cornerShape: "round", backgroundColor: color.fg },
  dCity: { position: "absolute", top: "-3px", bottom: "-3px", width: "2px", marginLeft: "-1px", backgroundColor: color.fg2 },
  evLead: { backgroundColor: color.raise },
  evLede: { marginTop: 0, marginBottom: "12px", fontSize: t.lg, lineHeight: t.lhLede, color: color.fg2 },
  stand: { marginBottom: "14px" },
  cat: { borderWidth: 0, backgroundColor: "transparent", padding: 0, textAlign: "left", fontSize: "inherit", color: { default: color.fg2, ":hover": color.fg }, cursor: "pointer" },
  evBar: { position: "relative", display: "block", height: "3px", marginTop: "5px", backgroundColor: color.rule },
  evBarIn: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: color.fg2 },
  evBarCity: { position: "absolute", top: "-3px", bottom: "-3px", width: "1px", backgroundColor: color.fg },
  bldg: { color: { default: color.fg, ":hover": color.ice }, textDecoration: "none" },
  units: { marginLeft: "8px", fontSize: t.sm, color: color.fg3 },
  grades: { marginTop: "16px", paddingTop: "14px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  gradeLede: { marginTop: 0, marginBottom: "10px", fontSize: t.md, lineHeight: t.lh, color: color.fg2 },
  gradeBars: { display: "grid", gridTemplateColumns: "40px minmax(0, 1fr)", alignItems: "center", rowGap: "6px" },
  stack: { display: "flex", height: "8px", backgroundColor: color.rule, gap: "1px" },
  seg: { display: "block", height: "100%", backgroundColor: color.fg },
  legendItem: { display: "inline-flex", alignItems: "center", gap: "5px", marginRight: "12px" },
  legendSw: { display: "inline-block", width: "8px", height: "8px", backgroundColor: color.fg },
});
