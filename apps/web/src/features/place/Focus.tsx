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
  const whose = own ? "the neighborhood's median rent" : "the typical tract's rent";
  const cityNow = yi >= 0 ? series!.city[yi] : null;
  const tractNow = yi >= 0 ? series!.area[yi] : null;
  const cityThen = y0 >= 0 ? series!.city[y0] : null;
  const areaGrowth = areaNow && areaThen ? (areaNow / areaThen - 1) * 100 : null;
  const cityGrowth = cityNow && cityThen ? (cityNow / cityThen - 1) * 100 : null;
  const dollars = r.basis === "nominal" ? "in each year's dollars" : `in ${rent.base_year} dollars`;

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
    const vsCity = (lead / cNta - 1) * 100;
    const vs = Math.abs(vsCity) < 3 ? "about the same as" : `${pct(vsCity, 0).replace(/^[+−]/, "")} ${vsCity > 0 ? "more than" : "less than"}`;
    const boro = bNta == null ? "" : ` and ${Math.abs((lead / bNta - 1) * 100) < 3 ? "in line with" : lead > bNta ? "above" : "below"} ${focus.borough}'s`;
    takeaways.push(`The neighborhood's median rent is ${usd(lead)} a month (${per(r.year)}), ${vs} the typical neighborhood's${boro}.`);
  } else if (!own && lead != null && cMed != null && amount) {
    const vsCity = (lead / cMed - 1) * 100;
    takeaways.push(`The typical tract here pays ${usd(lead)}${leadCapped ? " or more" : ""} a month (${per(r.year)}), ${leadCapped ? "at the census cap, above" : Math.abs(vsCity) < 3 ? "about the same as" : `${pct(vsCity, 0).replace(/^[+−]/, "")} ${vsCity > 0 ? "more than" : "less than"}`} the city's typical tract${bMed != null && focus.kind === "nta" && !leadCapped ? ` and ${Math.abs((lead / bMed - 1) * 100) < 3 ? "in line with" : (lead > bMed ? "above" : "below")} ${focus.borough}'s` : ""}.`);
  }
  // One rent change, said the same way in either lens and on the rent panel: the change of the
  // typical tract's rent. "Rose 26.7%" beside "changed +16.4%" (the median of each tract's own
  // change) read as two answers, and St. George's even had opposite signs (place audit, cause L).
  if (areaGrowth != null && cityGrowth != null)
    takeaways.push(`From ${per(r.from)} to ${per(r.year)} ${whose} ${areaGrowth >= 0 ? "rose" : "fell"} ${pct(areaGrowth).replace(/^[+−]/, "")}${!own && (capped || (areaNow != null && capV != null && areaNow >= capV - 0.5)) ? " or more" : ""} ${dollars}, ${versusCity(areaGrowth, cityGrowth)}.`);
  // The neighborhood page quotes the latest five years (2016–20 on, its own lines' first estimate);
  // say that span here too, so "fell 7.9% since 2006–10" and "+5.2% since 2016–20" read as two
  // spans of one story, not two answers (QA-223).
  const y5 = series ? series.years.indexOf(r.year - 4) : -1;
  const area5 = r.from !== r.year - 4 ? areaAt(r.year - 4, y5) : null;
  if (areaNow && area5 && focus.kind === "nta") {
    const g5 = (areaNow / area5 - 1) * 100;
    takeaways.push(`Over the latest span, ${per(r.year - 4)} to ${per(r.year)}, ${whose} ${g5 >= 0 ? "rose" : "fell"} ${pct(g5).replace(/^[+−]/, "")} ${dollars}.`);
  }
  if (withChange) takeaways.push(`${clear} of ${withChange} tracts changed by more than their margin of error; ${withChange - clear} are within it, so their change can't be told apart from none.`);
  const ownRank = peerVals && peerVals.has(focus.id) ? (() => {
    const mine0 = peerVals.get(focus.id)!;
    const vs = [...peerVals.values()];
    return { at: vs.filter((v) => v > mine0 + (amount ? 0.5 : 0.05)).length + 1, of: vs.length };
  })() : null;
  if (ownRank) takeaways.push(`By each neighborhood's own median, it ranks ${ordinal(ownRank.at)} of ${ownRank.of} on ${amount ? "rent" : "rent change"}.`);
  else if (rank?.rank) {
    const mine0 = rank.rows[rank.rank - 1]!.v;
    const tied = rank.rows.filter((x) => Math.abs(x.v - mine0) < 0.5).length - 1;
    const at = rank.rows.filter((x) => x.v > mine0 + 0.5).length + 1;
    takeaways.push(`Its typical tract ranks ${ordinal(at)} of ${rank.of} neighborhoods on ${amount ? "rent" : "rent change"}${tied > 0 ? `, tied with ${tied} other${tied > 1 ? "s" : ""}${capped ? " at the census cap" : ""}` : ""}.`);
  }

  return (
    <div>
      <div {...stylex.props(d.dh)}>
        <div {...stylex.props(d.ty)}><span>{focus.kind === "nta" ? (focus.ids.length > 1 ? `Neighborhood, ${focus.ids.length} parts` : "Neighborhood (NTA 2020)") : "Borough"}</span>{focus.ids.length > 1 ? null : <span {...stylex.props(d.id)}>{focus.ids[0]}</span>}</div>
        <h2 {...stylex.props(d.h2)}>{focus.name}</h2>
        <div {...stylex.props(d.where)}>{focus.kind === "nta" ? `${focus.borough} · ` : ""}{inside.size} tracts · {per(r.year)}</div>
        {focus.kind === "nta" ? <ComparePlace name={focus.name.replace(/\s*\(.*\)$/, "")} onCompare={(q) => dispatchEvent(new CustomEvent(RUN_EVENT, { detail: q }))} /> : null}
      </div>
      <ul {...stylex.props(d.takeaways)}>
        {takeaways.map((x) => <li key={x} {...stylex.props(d.tk)}>{x}</li>)}
      </ul>
      {focus.kind === "nta" ? <StudyLinks nta={focus.ids.find((id) => studiesFor({ nta: id }).length > 0)} /> : null}

      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{own ? "Rent here" : "Typical tract's rent"}</span>
          <Segmented label="Dollars" value={r.basis === "nominal" ? "nominal" : "real"} onChange={(v) => nav({ dollars: v }, { push: true })}
            options={[["real", "After inflation"], ["nominal", "Nominal"]]} />
        </h3>
        {series ? (
          <TrendChart
            years={series.years}
            series={[
              // A single neighborhood has two honest lines: its own census median (what the takeaways'
              // change sentences quote) and its typical tract (what the first takeaway quotes). Both
              // are drawn and named, so "rose 5.2%" and a falling line aren't one line telling two
              // stories (QA-259).
              ...(own ? [{ key: "n", label: "Neighborhood median", values: series.years.map((y) => own.get(y) ?? null), style: "solid" as const, strong: true }] : []),
              { key: "a", label: own ? "Typical tract here" : focus.kind === "nta" ? "Here" : focus.name, values: series.area, style: "solid", strong: !own },
              ...(focus.kind === "nta" ? [{ key: "b", label: focus.borough, values: series.borough, style: "dashed" as const }] : []),
              { key: "c", label: "City", values: series.city, style: "dotted" },
            ]}
            band={{ lo: series.lo, hi: series.hi, label: "middle half of tracts here" }}
            current={r.year}
            baseline={r.lens === "change" ? r.from : undefined}
            format={(v) => usd(v)}
            gaps={[[2000, 2009]]}
            onPick={(y) => nav({ year: y })}
            // The line drawn is the typical tract (series.area), so the note quotes that, not the
            // neighborhood-wide median the takeaways use for change (QA-248: "$1,418" above, "Here $1,572" here).
            summary={`Median gross rent ${dollars}. ${own && areaNow ? `Neighborhood median ${usd(areaNow)}, ` : ""}${tractNow ? `${own ? "typical tract here" : "Here"} ${usd(tractNow)} in ${per(r.year)}` : ""}${cityNow ? `, city ${usd(cityNow)}` : ""}.`}
          />
        ) : <div {...stylex.props(d.sk)} />}
        <p {...stylex.props(d.note)}>{r.basis === "nominal" ? "" : `${rent.base_year} dollars (CPI-U NY). `}No tract data 2001–08.</p>
      </div>

      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{amount ? "Rent across its tracts" : "Change across its tracts"}</span><span>{per(r.year)}</span></h3>
        <Histogram values={mine} cityValues={city} breaks={fr.breaks} format={fmt} brush={brush}
          onBrush={(b) => { setBrush(b); linked.setHighlight(brushIds(b)); }}
          onHoverBin={(b) => { if (!brush) linked.setHighlight(brushIds(b)); }}
          summary={!mine.length && rows.some((x) => x.a.top)
            ? "Every tract here is at the census rent cap, so its change can't be measured."
            : `${mine.length} tracts here; the typical one is ${med != null ? `${fmt(med)}${capped ? " or more" : ""}` : "unknown"}, against ${cMed != null ? fmt(cMed) : "unknown"} citywide.`} />
        <p {...stylex.props(d.note)}>
          {brush && lit ? <>{lit.size} of {rows.length} tracts between {fmt(brush[0])} and {fmt(brush[1])}, outlined on the map. <button type="button" onClick={() => { setBrush(null); linked.setHighlight(null); }} {...stylex.props(d.inline)}>Clear</button></>
            : <>Solid: this {focus.kind === "nta" ? "neighborhood" : "borough"}. Outline: city. Drag to select tracts.</>}
        </p>
      </div>

      {events.length ? (
        <div {...stylex.props(d.blk)}>
          <h3 {...stylex.props(d.h3)}><span>Across datasets, here</span><span>yearly counts</span></h3>
          <table {...stylex.props(d.table)}>
            <tbody>
              {events.map((e, i) => {
                const last = e.years.filter((y) => y < (e.partialYear ?? 9999)).at(-1);
                const j = last != null ? e.years.indexOf(last) : -1;
                const v = j >= 0 ? e.values[j] : null;
                const p0 = j > 0 ? e.values[j - 1] : null;
                return (
                  <tr key={e.id} {...stylex.props(i > 0 && d.ruled)}>
                    <td {...stylex.props(d.td)}>{e.name}<div {...stylex.props(d.muted)}>{last}{v != null && p0 ? `, ${pct((v / p0 - 1) * 100, 0)} on ${last! - 1}` : ""}</div></td>
                    <td {...stylex.props(d.td, d.v)}>{v != null ? count(v) : "–"}</td>
                    <td {...stylex.props(d.td, d.spk)}><Spark values={e.values.slice(0, j + 1)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p {...stylex.props(d.note)}>Summed over its tracts. 311 is by ZIP, so not split here.</p>
        </div>
      ) : null}

      {rank && rank.rank ? (
        <div {...stylex.props(d.blk)}>
          <h3 {...stylex.props(d.h3)}><span>Among {rank.of} neighborhoods</span><span>{ordinal(rank.rank)}</span></h3>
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
        <h3 {...stylex.props(d.h3)}><span>Tracts</span><span>{amount ? "rent" : "change"}, {per(r.year)}</span></h3>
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
        {rows.length > 40 ? <p {...stylex.props(d.note)}>Top 40 of {rows.length} shown.</p> : null}
        {!amount ? <p {...stylex.props(d.note)}>A dot marks a change within its margin of error.</p> : null}
      </div>
    </div>
  );
}

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]!);
};

export { Spark };

export const d = stylex.create({
  dh: { paddingTop: "18px", paddingInline: "20px", paddingBottom: "12px" },
  ty: { fontSize: t.sm, color: color.fg3, display: "flex", justifyContent: "space-between" },
  id: { fontSize: t.xs, fontVariantNumeric: "tabular-nums" },
  h2: { marginTop: "6px", marginBottom: "2px", fontSize: t.xl, lineHeight: t.lhTight, fontWeight: t.w600, letterSpacing: t.trackTitle, textWrap: "balance" },
  where: { color: color.fg2 },
  takeaways: { listStyle: "none", margin: 0, paddingInline: "20px", paddingBottom: "16px", borderBottom: `1px solid ${color.rule}`, display: "grid", gap: "8px" },
  tk: { fontSize: t.lg, lineHeight: t.lhLede, color: color.fg2, paddingLeft: "12px", borderLeft: `1px solid ${color.rule2}` },
  blk: { paddingTop: "14px", paddingInline: "20px", paddingBottom: "12px", borderBottom: `1px solid ${color.rule}` },
  h3: { marginTop: 0, marginBottom: "8px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3, display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" },
  note: { marginTop: "6px", marginBottom: 0, fontSize: t.sm, color: color.fg3, lineHeight: 1.45 },
  sk: { height: "170px", backgroundColor: color.raise },
  table: { width: "100%", borderCollapse: "collapse", fontSize: "inherit", color: "inherit" },
  td: { paddingBlock: { default: "6px", [media.phone]: "11px" }, paddingInline: 0, textAlign: "left", verticalAlign: "middle" },
  n: { width: "32px", color: color.fg3, fontVariantNumeric: "tabular-nums" },
  v: { textAlign: "right", fontVariantNumeric: "tabular-nums", paddingLeft: "12px" },
  ruled: { borderTop: `1px solid ${color.rule}` },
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
  pad: { paddingInline: "20px", paddingBlock: "12px", borderBottom: `1px solid ${color.rule}` },
  inline: { borderWidth: 0, backgroundColor: "transparent", padding: 0, color: color.fg2, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", cursor: "pointer" },
});

