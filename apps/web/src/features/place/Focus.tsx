// The dossier for a focused place (a neighborhood or a borough): plain-language takeaways, the
// typical tract's rent against the borough and the city, the spread of its tracts (brush it to
// light those tracts on the map), its rank among neighborhoods, and the tracts themselves.
import * as stylex from "@stylexjs/stylex";
import { useMemo, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Histogram, RankStrip, Segmented, TrendChart } from "@bludhaven/charts";
import { count, NO_VALUE, pct, span, usd, type DatasetManifest, type ViewSearch } from "@bludhaven/schema";
import { loadCube, loadIds, useAsync, type Places } from "../../lib/data";
import { median, metricOf, rankNtas, trend, type Focus } from "../../lib/stats";
import { versusCity } from "../../lib/rentChange";
import { isResidentialNta, type Frame, type Resolved } from "../../lib/view";
import type { Nav } from "../shell/Workspace";
import { Spark } from "./Spark";
import { People } from "./People";
import type { Boot } from "../../lib/boot";
import { useEventLanes } from "../timeline/events";
import { onActivate } from "../../lib/activate";
import { StudyLinks } from "../studies/StudyLinks";
import { studiesFor } from "../studies/cards";
import { m as msg } from "../../paraglide/messages.js";
import { ComparePlace } from "../compare/ComparePlace";
import { RUN_EVENT } from "../brief/Brief";

export interface Linked {
  setHighlight: (ids: Set<string> | null) => void;
  setListHover: (id: string | null) => void;
}

export function FocusDossier({ boot, rent, r, fr, places, focus, inside, nav, onSelect, onFocus, linked }: {
  boot: Boot; rent: DatasetManifest; r: Resolved; fr: Frame; places: Places; focus: Focus; inside: Set<string>;
  search: ViewSearch; nav: Nav; onSelect: (id: string) => void; onFocus: (f: string) => void; linked: Linked;
}) {
  const per = (y: number) => r.info.entry.periods[y] ?? span(y);
  const amount = r.lens === "amount";
  const fmt = (v: number) => (amount ? usd(v) : pct(v, 0));
  const series = useAsync(async () => {
    const [ids, cube] = await Promise.all([loadIds(r.info.entry.ids), loadCube(r.info.entry.series[r.basis]!)]);
    return trend(cube, ids, inside, focus.boroughId);
  }, [r.info.entry.ids, r.basis, focus.kind, focus.id]).data;
  // A single neighborhood's rent change comes from the census's own estimate for it, the number its
  // page quotes, so the two never disagree on a span (QA-223: St. George "fell 15.8%" here, "+5.2%"
  // on /n/, for the same years). Several NTAs together fall back to the typical tract.
  const own = useAsync(async () => {
    const e = focus.kind === "nta" && focus.ids.length === 1 ? Object.values(rent.cubes).find((x) => x.level === "nta") : undefined;
    const path = e?.series[r.basis];
    if (!e || !path) return null;
    const [ids, cube] = await Promise.all([loadIds(e.ids), loadCube(path)]);
    const j = ids.indexOf(focus.id);
    if (j < 0) return null;
    const at = new Map(cube.years.map((y) => [y.year, y.value[j] === NO_VALUE ? null : y.value[j]!] as const));
    // Every neighborhood's own median by year, to compare and rank like with like (QA-265 follow-up:
    // "the city's typical tract" and "its typical tract ranks" beside the neighborhood's median).
    const peers = (year: number) => {
      const row = cube.years.find((y) => y.year === year);
      const m = new Map<string, number>();
      if (row) ids.forEach((id, k) => { const v = row.value[k]; if (v != null && v !== NO_VALUE && isResidentialNta(id)) m.set(id, v); });
      return m;
    };
    return { get: (y: number) => at.get(y), peers };
  }, [rent, r.basis, focus.kind, focus.id]).data;

  // This place's tracts on the current lens, and the city's, for the distribution.
  const { mine, city, rows } = useMemo(() => {
    const mine: number[] = [], city: number[] = [];
    const rows: { id: string; v: number | null; a: Frame["areas"][number] }[] = [];
    fr.ids.forEach((id, i) => {
      const v = metricOf(r, fr, i);
      if (v != null) city.push(v);
      if (inside.has(id)) {
        if (v != null) mine.push(v);
        rows.push({ id, v, a: fr.areas[i]! });
      }
    });
    rows.sort((a, b) => (b.v ?? -Infinity) - (a.v ?? -Infinity));
    return { mine, city, rows };
  }, [fr, r.lens, inside]);
  const rank = useMemo(() => (focus.kind === "nta" && focus.ids.length === 1 ? rankNtas(r, fr, places, focus.id) : undefined), [fr, r.lens, focus.id]);
  const boroughVals = useMemo(() => {
    const vs: number[] = [];
    fr.ids.forEach((id, i) => {
      const v = metricOf(r, fr, i);
      if (v != null && id.startsWith(focus.boroughId)) vs.push(v);
    });
    return vs;
  }, [fr, r.lens, focus.boroughId]);

  const events = useEventLanes({ layers: [] } as unknown as ViewSearch, undefined, inside).filter((e) => e.scope === "here");
  const [brush, setBrush] = useState<[number, number] | null>(null);
  const brushIds = (b: [number, number] | null) => {
    if (!b) return null;
    return new Set(rows.filter((x) => x.v != null && x.v >= b[0] && x.v < b[1]).map((x) => x.id));
  };
  const lit = brushIds(brush);

  const med = median(mine);
  const bMed = median(boroughVals);
  const cMed = median(city);
  const clear = rows.filter((x) => x.a.change != null && x.a.clear).length;
  const withChange = rows.filter((x) => x.a.change != null).length;
  const yi = series ? series.years.indexOf(r.year) : -1;
  const y0 = series ? series.years.indexOf(r.from) : -1;
  const areaAt = (y: number, i: number) => (own ? (own.get(y) ?? null) : i >= 0 ? series!.area[i]! : null);
  const areaNow = areaAt(r.year, yi);
  const areaThen = areaAt(r.from, y0);
  const whose = own ? msg.pl_fc_whose_nta() : msg.pl_fc_whose_tract();
  const cityNow = yi >= 0 ? series!.city[yi] : null;
  const tractNow = yi >= 0 ? series!.area[yi] : null;
  const cityThen = y0 >= 0 ? series!.city[y0] : null;
  const areaGrowth = areaNow && areaThen ? (areaNow / areaThen - 1) * 100 : null;
  const cityGrowth = cityNow && cityThen ? (cityNow / cityThen - 1) * 100 : null;
  const dollars = r.basis === "nominal" ? msg.pl_fc_dollars_nominal() : msg.pl_fc_dollars_real({ year: String(rent.base_year) });
  // "12% more than", "about the same as": the comparison inside a takeaway sentence.
  const versus = (v: number) => {
    const by = pct(v, 0).replace(/^[+−]/, "");
    return Math.abs(v) < 3 ? msg.pl_fc_cmp_same() : v > 0 ? msg.pl_fc_cmp_more({ pct: by }) : msg.pl_fc_cmp_less({ pct: by });
  };

  // The census caps rent ($3,500 a month, in its year's dollars): a typical tract at the cap pays
  // "that or more", and places tied at it share a rank (place audit, cause K).
  const capVals = rows.filter((x) => x.a.top && x.v != null).map((x) => x.v!);
  const capV = capVals.length ? Math.min(...capVals) : null;
  const capped = amount && med != null && capV != null && med >= capV - 0.5;
  const takeaways: string[] = [];
  // A single neighborhood against the others, each by its own median: the level (amount) or its
  // change over the lens's span.
  const peerVals = (() => {
    if (!own) return null;
    const now = own.peers(r.year);
    if (amount) return now;
    const then = own.peers(r.from);
    const m = new Map<string, number>();
    for (const [id, v] of now) { const t0 = then.get(id); if (t0) m.set(id, (v / t0 - 1) * 100); }
    return m;
  })();
  const peerOf = (borough?: string) => (peerVals ? median([...peerVals].filter(([id]) => !borough || places.nta[id]?.[1] === borough).map(([, v]) => v)) : null);
  const cNta = peerOf();
  const bNta = focus.kind === "nta" ? peerOf(focus.borough) : null;
  // One statistic through the takeaways (place audit #364, QA-265): a single neighborhood speaks of
  // its own census median, which the change sentences below quote, not its typical tract.
  const lead = own && areaNow != null ? areaNow : med;
  const leadCapped = own ? false : capped;
  if (own && lead != null && cNta != null && amount) {
    const x = { rent: usd(lead), period: per(r.year), vs: versus((lead / cNta - 1) * 100), borough: focus.borough };
    takeaways.push(
      bNta == null
        ? msg.pl_fc_nta_rent(x)
        : (Math.abs((lead / bNta - 1) * 100) < 3 ? msg.pl_fc_nta_rent_line : lead > bNta ? msg.pl_fc_nta_rent_above : msg.pl_fc_nta_rent_below)(x),
    );
  } else if (!own && lead != null && cMed != null && amount) {
    const x = { rent: usd(lead), period: per(r.year), vs: versus((lead / cMed - 1) * 100), borough: focus.borough };
    takeaways.push(
      leadCapped
        ? msg.pl_fc_tract_rent_cap(x)
        : bMed != null && focus.kind === "nta"
          ? (Math.abs((lead / bMed - 1) * 100) < 3 ? msg.pl_fc_tract_rent_line : lead > bMed ? msg.pl_fc_tract_rent_above : msg.pl_fc_tract_rent_below)(x)
          : msg.pl_fc_tract_rent(x),
    );
  }
  // One rent change, said the same way in either lens and on the rent panel: the change of the
  // typical tract's rent. "Rose 26.7%" beside "changed +16.4%" (the median of each tract's own
  // change) read as two answers, and St. George's even had opposite signs (place audit, cause L).
  if (areaGrowth != null && cityGrowth != null)
    takeaways.push(
      (!own && (capped || (areaNow != null && capV != null && areaNow >= capV - 0.5))
        ? areaGrowth >= 0 ? msg.pl_fc_rose_more : msg.pl_fc_fell_more
        : areaGrowth >= 0 ? msg.pl_fc_rose : msg.pl_fc_fell)({
        from: per(r.from), to: per(r.year), whose, pct: pct(areaGrowth).replace(/^[+−]/, ""), dollars, city: versusCity(areaGrowth, cityGrowth),
      }),
    );
  // The neighborhood page quotes the latest five years (2016–20 on, its own lines' first estimate);
  // say that span here too, so "fell 7.9% since 2006–10" and "+5.2% since 2016–20" read as two
  // spans of one story, not two answers (QA-223).
  const y5 = series ? series.years.indexOf(r.year - 4) : -1;
  const area5 = r.from !== r.year - 4 ? areaAt(r.year - 4, y5) : null;
  if (areaNow && area5 && focus.kind === "nta") {
    const g5 = (areaNow / area5 - 1) * 100;
    takeaways.push((g5 >= 0 ? msg.pl_fc_latest_rose : msg.pl_fc_latest_fell)({ from: per(r.year - 4), to: per(r.year), whose, pct: pct(g5).replace(/^[+−]/, ""), dollars }));
  }
  if (withChange) takeaways.push(msg.pl_fc_clear({ clear: String(clear), n: String(withChange), count: withChange - clear, rest: String(withChange - clear) }));
  const ownRank = peerVals && peerVals.has(focus.id) ? (() => {
    const mine0 = peerVals.get(focus.id)!;
    const vs = [...peerVals.values()];
    return { at: vs.filter((v) => v > mine0 + (amount ? 0.5 : 0.05)).length + 1, of: vs.length };
  })() : null;
  if (ownRank) takeaways.push((amount ? msg.pl_fc_own_rank_rent : msg.pl_fc_own_rank_change)({ ord: msg.pl_ordinal({ n: ownRank.at }), of: String(ownRank.of) }));
  else if (rank?.rank) {
    const mine0 = rank.rows[rank.rank - 1]!.v;
    const tied = rank.rows.filter((x) => Math.abs(x.v - mine0) < 0.5).length - 1;
    const at = rank.rows.filter((x) => x.v > mine0 + 0.5).length + 1;
    const x = { ord: msg.pl_ordinal({ n: at }), of: String(rank.of), count: tied, tied: String(tied) };
    takeaways.push(
      (tied > 0
        ? capped
          ? amount ? msg.pl_fc_rank_rent_tied_cap : msg.pl_fc_rank_change_tied_cap
          : amount ? msg.pl_fc_rank_rent_tied : msg.pl_fc_rank_change_tied
        : amount ? msg.pl_fc_rank_rent : msg.pl_fc_rank_change)(x),
    );
  }

  return (
    <div>
      <div {...stylex.props(d.dh)}>
        <div {...stylex.props(d.ty)}><span>{focus.kind === "nta" ? (focus.ids.length > 1 ? msg.pl_fc_parts({ n: String(focus.ids.length) }) : msg.pl_fc_nta()) : msg.pl_ev_borough()}</span>{focus.ids.length > 1 ? null : <span {...stylex.props(d.id)}>{focus.ids[0]}</span>}</div>
        <h2 {...stylex.props(d.h2)}>{focus.name}</h2>
        <div {...stylex.props(d.where)}>{focus.kind === "nta" ? `${focus.borough} · ` : ""}{msg.pl_fc_tracts_n({ n: String(inside.size) })} · {per(r.year)}</div>
        {focus.kind === "nta" ? <ComparePlace name={focus.name.replace(/\s*\(.*\)$/, "")} onCompare={(q) => dispatchEvent(new CustomEvent(RUN_EVENT, { detail: q }))} /> : null}
      </div>
      <ul {...stylex.props(d.takeaways)}>
        {takeaways.map((x) => <li key={x} {...stylex.props(d.tk)}>{x}</li>)}
      </ul>
      {focus.kind === "nta" ? <StudyLinks nta={focus.ids.find((id) => studiesFor({ nta: id }).length > 0)} /> : null}

      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{own ? msg.pl_fc_rent_here() : msg.pl_fc_tract_rent_title()}</span>
          <Segmented label={msg.pl_fc_dollars()} value={r.basis === "nominal" ? "nominal" : "real"} onChange={(v) => nav({ dollars: v }, { push: true })}
            options={[["real", msg.pl_fc_after_inflation()], ["nominal", msg.pl_fc_nominal()]]} />
        </h3>
        {series ? (
          <TrendChart
            years={series.years}
            series={[
              // A single neighborhood has two honest lines: its own census median (what the takeaways'
              // change sentences quote) and its typical tract (what the first takeaway quotes). Both
              // are drawn and named, so "rose 5.2%" and a falling line aren't one line telling two
              // stories (QA-259).
              ...(own ? [{ key: "n", label: msg.pl_fc_nta_median(), values: series.years.map((y) => own.get(y) ?? null), style: "solid" as const, strong: true }] : []),
              { key: "a", label: own ? msg.pl_fc_tract_here() : focus.kind === "nta" ? msg.pl_col_here() : focus.name, values: series.area, style: "solid", strong: !own },
              ...(focus.kind === "nta" ? [{ key: "b", label: focus.borough, values: series.borough, style: "dashed" as const }] : []),
              { key: "c", label: msg.pl_col_city(), values: series.city, style: "dotted" },
            ]}
            band={{ lo: series.lo, hi: series.hi, label: msg.pl_fc_band() }}
            current={r.year}
            baseline={r.lens === "change" ? r.from : undefined}
            format={(v) => usd(v)}
            gaps={[[2000, 2009]]}
            onPick={(y) => nav({ year: y })}
            // The line drawn is the typical tract (series.area), so the note quotes that, not the
            // neighborhood-wide median the takeaways use for change (QA-248: "$1,418" above, "Here $1,572" here).
            summary={[
              msg.pl_fc_sum({ dollars }),
              tractNow
                ? own && areaNow
                  ? (cityNow ? msg.pl_fc_sum_own_city : msg.pl_fc_sum_own)({ nta: usd(areaNow), here: usd(tractNow), period: per(r.year), city: cityNow ? usd(cityNow) : "" })
                  : (cityNow ? msg.pl_fc_sum_here_city : msg.pl_fc_sum_here)({ here: usd(tractNow), period: per(r.year), city: cityNow ? usd(cityNow) : "" })
                : own && areaNow ? msg.pl_fc_sum_own_only({ nta: usd(areaNow) }) : "",
            ].filter(Boolean).join(" ")}
          />
        ) : <div {...stylex.props(d.sk)} />}
        <p {...stylex.props(d.note)}>{r.basis === "nominal" ? "" : `${msg.pl_fc_cpi({ year: String(rent.base_year) })} `}{msg.pl_fc_no_tract_data()}</p>
      </div>

      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{amount ? msg.pl_fc_hist_rent() : msg.pl_fc_hist_change()}</span><span>{per(r.year)}</span></h3>
        <Histogram values={mine} cityValues={city} breaks={fr.breaks} format={fmt} brush={brush}
          onBrush={(b) => { setBrush(b); linked.setHighlight(brushIds(b)); }}
          onHoverBin={(b) => { if (!brush) linked.setHighlight(brushIds(b)); }}
          summary={!mine.length && rows.some((x) => x.a.top)
            ? msg.pl_fc_hist_cap()
            : (med != null && capped ? msg.pl_fc_hist_sum_more : msg.pl_fc_hist_sum)({ n: String(mine.length), typical: med != null ? fmt(med) : msg.pl_fc_unknown(), city: cMed != null ? fmt(cMed) : msg.pl_fc_unknown() })} />
        <p {...stylex.props(d.note)}>
          {brush && lit ? <>{msg.pl_fc_brushed({ lit: String(lit.size), n: String(rows.length), lo: fmt(brush[0]), hi: fmt(brush[1]) })} <button type="button" onClick={() => { setBrush(null); linked.setHighlight(null); }} {...stylex.props(d.inline)}>{msg.pl_cmp_clear()}</button></>
            : (focus.kind === "nta" ? msg.pl_fc_legend_nta : msg.pl_fc_legend_boro)()}
        </p>
      </div>

      {events.length ? (
        <div {...stylex.props(d.blk)}>
          <h3 {...stylex.props(d.h3)}><span>{msg.pl_fc_across()}</span><span>{msg.pl_fc_yearly()}</span></h3>
          <table {...stylex.props(d.table)}>
            <tbody>
              {events.map((e, i) => {
                const last = e.years.filter((y) => y < (e.partialYear ?? 9999)).at(-1);
                const j = last != null ? e.years.indexOf(last) : -1;
                const v = j >= 0 ? e.values[j] : null;
                const p0 = j > 0 ? e.values[j - 1] : null;
                return (
                  <tr key={e.id} {...stylex.props(i > 0 && d.ruled)}>
                    <td {...stylex.props(d.td)}>{e.name}<div {...stylex.props(d.muted)}>{v != null && p0 ? msg.pl_fc_on({ year: String(last), pct: pct((v / p0 - 1) * 100, 0), prev: String(last! - 1) }) : last}</div></td>
                    <td {...stylex.props(d.td, d.v)}>{v != null ? count(v) : "–"}</td>
                    <td {...stylex.props(d.td, d.spk)}><Spark values={e.values.slice(0, j + 1)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p {...stylex.props(d.note)}>{msg.pl_fc_summed()}</p>
        </div>
      ) : null}

      {rank && rank.rank ? (
        <div {...stylex.props(d.blk)}>
          <h3 {...stylex.props(d.h3)}><span>{msg.pl_fc_among({ n: String(rank.of) })}</span><span>{msg.pl_ordinal({ n: rank.rank })}</span></h3>
          <RankStrip values={rank.rows} mine={focus.id} format={fmt} onPick={(id) => onFocus(`nta:${id}`)} />
          <table {...stylex.props(d.table)}>
            <tbody>
              {rank.rows.slice(Math.max(0, rank.rank - 3), rank.rank + 2).map((x, i) => (
                <tr key={x.id} {...stylex.props(d.go, i > 0 && d.ruled, x.id === focus.id && d.me)} tabIndex={0}
                  onClick={() => onFocus(`nta:${x.id}`)} onKeyDown={onActivate(() => onFocus(`nta:${x.id}`))}>
                  <td {...stylex.props(d.td, d.n)}>{rank.rows.indexOf(x) + 1}</td>
                  <td {...stylex.props(d.td)}>{x.name}</td>
                  <td {...stylex.props(d.td, d.v)}>{fmt(x.v)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {focus.kind === "nta" ? <People boot={boot} level="nta" id={focus.ids.join("+")} /> : null}

      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{msg.pl_fc_tracts()}</span><span>{(amount ? msg.pl_fc_tracts_rent : msg.pl_fc_tracts_change)({ period: per(r.year) })}</span></h3>
        <table {...stylex.props(d.table)}>
          <tbody>
            {rows.slice(0, 40).map((x, i) => (
              <tr key={x.id} tabIndex={0} {...stylex.props(d.go, i > 0 && d.ruled, lit?.has(x.id) && d.me)}
                onMouseEnter={() => linked.setListHover(x.id)} onMouseLeave={() => linked.setListHover(null)}
                onFocus={() => linked.setListHover(x.id)} onBlur={() => linked.setListHover(null)}
                onClick={() => onSelect(x.id)} onKeyDown={onActivate(() => onSelect(x.id))}>
                <td {...stylex.props(d.td)}>{places.tract[x.id]?.[0].replace("Census tract", "Tract") ?? x.id}</td>
                <td {...stylex.props(d.td, d.v)}>
                  {x.v == null ? "–" : fmt(x.v)}
                  {!amount && x.a.change != null && !x.a.clear ? <span {...stylex.props(d.muted)}> ·</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length > 40 ? <p {...stylex.props(d.note)}>{msg.pl_fc_top40({ n: String(rows.length) })}</p> : null}
        {!amount ? <p {...stylex.props(d.note)}>{msg.pl_fc_dot()}</p> : null}
      </div>
    </div>
  );
}

export { Spark };

export const d = stylex.create({
  dh: { paddingTop: "18px", paddingInline: "20px", paddingBottom: "12px" },
  ty: { fontSize: t.sm, color: color.fg3, display: "flex", justifyContent: "space-between" },
  id: { fontSize: t.xs, fontVariantNumeric: "tabular-nums" },
  h2: { marginTop: "6px", marginBottom: "2px", fontSize: t.xl, lineHeight: t.lhTight, fontWeight: t.w600, letterSpacing: t.trackTitle, textWrap: "balance" },
  where: { color: color.fg2 },
  takeaways: { listStyle: "none", margin: 0, paddingInline: "20px", paddingBottom: "16px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, display: "grid", gap: "8px" },
  tk: { fontSize: t.lg, lineHeight: t.lhLede, color: color.fg2, paddingLeft: "12px", borderLeftWidth: "1px", borderLeftStyle: "solid", borderLeftColor: color.rule2 },
  blk: { paddingTop: "14px", paddingInline: "20px", paddingBottom: "12px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  h3: { marginTop: 0, marginBottom: "8px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3, display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" },
  note: { marginTop: "6px", marginBottom: 0, fontSize: t.sm, color: color.fg3, lineHeight: 1.45 },
  sk: { height: "170px", backgroundColor: color.raise },
  table: { width: "100%", borderCollapse: "collapse", fontSize: "inherit", color: "inherit" },
  td: { paddingBlock: { default: "6px", [media.phone]: "11px" }, paddingInline: 0, textAlign: "left", verticalAlign: "middle" },
  n: { width: "32px", color: color.fg3, fontVariantNumeric: "tabular-nums" },
  v: { textAlign: "right", fontVariantNumeric: "tabular-nums", paddingLeft: "12px" },
  ruled: { borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  go: { cursor: "pointer", color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "-1px" },
  me: { color: { default: color.fg, ":hover": color.fg } },
  muted: { color: color.fg3, fontSize: t.sm },
  spk: { width: "64px", paddingLeft: "12px" },
  barCell: { width: "40%", paddingLeft: "12px" },
  bar: { display: "block", height: "8px", backgroundColor: color.fg3 },
  barOn: { backgroundColor: color.fg },
  gapR: { marginRight: "14px" },
  pad: { paddingInline: "20px", paddingBlock: "12px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  inline: { borderWidth: 0, backgroundColor: "transparent", padding: 0, color: color.fg2, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", cursor: "pointer" },
});

