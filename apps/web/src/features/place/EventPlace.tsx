// When the map shows a dataset (restaurant inspection violations, HPD violations, ...) and one place
// is selected, its panel leads with that dataset, not rent: the count here this year against the
// typical place, the change on the year before tested against chance, where the place stands among
// every place of its kind, the count over time against the typical place nearby and citywide, and
// the categories behind it against the city's mix. Rent follows lower down as context.
import * as stylex from "@stylexjs/stylex";
import { useContext } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count, NO_VALUE, pct } from "@bludhaven/schema";
import type { PlaceLots } from "@bludhaven/schema/building";
import { DATASET_INDEX, LAYER_INFO } from "@bludhaven/catalog";
import { TrendChart } from "@bludhaven/charts";
import { loadCube, loadIds, loadManifest, useAsync, useDetails, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { loadAcs } from "../../lib/rates";
import { perFor, perThousand, rateText, type Per } from "../../lib/per";
import { countChange, TO_DATE_MIN, type EventFrame } from "../../lib/eventFrame";
import { trend, tractsIn } from "../../lib/stats";
import { placeUse } from "../../lib/view";
import type { Nav } from "../shell/Workspace";
import { BootContext, type EventHeadline } from "../timeline/events";
import { ratioText } from "../dossier/format";
import { stand } from "../dossier/stand";
import { StandRow } from "../dossier/Standing";
import { Restaurants } from "./Restaurants";
import { countNoun } from "../../lib/countNoun";
import { LAYER_LANE, layerLaneHref } from "../dossier/links";
import { titleCase } from "./failing";
import { localHref } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";
import { Rich } from "../../lib/rich";
import type { ReactNode } from "react";
import { clauseSep } from "../../lib/andList";

const NONE = "\u0000";
const OF = { tract: msg.pl_ev_of_tract, nta: msg.pl_cat_word_nta, zip: msg.pl_cat_word_zip } as const;
const ONE = { tract: msg.pl_ev_one_tract, nta: msg.pl_ev_one_nta, zip: msg.pl_ev_one_zip } as const;
const THIS = { tract: msg.pl_ev_this_tract, nta: msg.pl_area_this_nta, zip: msg.pl_ev_this_zip } as const;
/** Categories read from their own cubes: the largest few, so a 16-way split doesn't load 16 files. */
const MAX_CATS = 4;

/** `level` is the selected place's kind; it may be coarser than the level the map colors. */
export function EventPlace({ ev, id, level, places, nav }: { ev: EventFrame; id: string; level: "tract" | "nta" | "zip"; places: Places | undefined; nav: Nav }) {
  const boot = useContext(BootContext);
  const details = useDetails();
  const name = LAYER_INFO[ev.dataset]?.name ?? ev.dataset;
  const lvl = level;
  const nta = lvl === "tract" ? places?.tract[id]?.[1] : undefined;
  const ntaName = nta ? places?.nta[nta]?.[0] : undefined;

  const st = useAsync(boot ? async () => {
    const [m, acs] = await Promise.all([loadManifest(boot.root, boot.datasets, ev.dataset), boot.root.datasets.acs ? loadAcs(boot).catch(() => null) : null]);
    const head = m?.cubes[`${ev.dataset}.${lvl}.2020`];
    if (!m || !head) return null;
    const key = `${ev.dataset}.${lvl}.2020${ev.cat ? `.${ev.cat}` : ""}`;
    const entry = m.cubes[key] ?? head;
    const [ids, cube] = await Promise.all([loadIds(entry.ids), loadCube(entry.series.nominal!)]);
    const i = ids.indexOf(id);
    if (i < 0) return null;
    const k = entry.scale ?? 1;
    const near = lvl === "tract" && nta && places ? tractsIn({ kind: "nta", id: nta }, places)
      : lvl === "nta" ? new Set(ids.filter((x) => x.slice(0, 2) === id.slice(0, 2))) : new Set<string>();
    const tr = trend(cube, ids, near, NONE);
    const years = cube.years.map((y) => y.year);
    const own = cube.years.map((y) => (y.value[i] === NO_VALUE ? 0 : y.value[i]! * k));
    const cur = cube.years.find((y) => y.year === ev.year);
    const all: number[] = [];
    if (cur) for (const x of cur.value) if (x !== NO_VALUE) all.push(x * k);
    const here = cur ? (cur.value[i] === NO_VALUE ? 0 : cur.value[i]! * k) : null;
    const hb = (m.headline as { cubeBreaks?: Record<string, number[]> } | undefined)?.cubeBreaks?.[key];
    const breaks = hb ?? (lvl === ev.level ? [...ev.frame.breaks] : []);
    // The mix behind the count: each category here against the city's share, for the frame's year.
    const h = m.headline as unknown as (EventHeadline & { cityByCategory?: Record<string, number[]> }) | undefined;
    const hy = h?.city.years.indexOf(ev.year) ?? -1;
    const cats = ev.cat ? [] : [...ev.categories].sort((a, b) => b.total - a.total).slice(0, MAX_CATS);
    const mix = await Promise.all(cats.map(async (c) => {
      const ce = m.cubes[`${ev.dataset}.${lvl}.2020.${c.key}`];
      if (!ce) return null;
      const cc = await loadCube(ce.series.nominal!);
      const yr = cc.years.find((y) => y.year === ev.year);
      const here = yr && yr.value[i] !== NO_VALUE ? yr.value[i]! * (ce.scale ?? 1) : 0;
      const city = hy >= 0 ? h?.cityByCategory?.[c.key]?.[hy] ?? null : null;
      return { key: c.key, label: c.label, here, city };
    }));
    // Leading years with nothing here and nothing in the typical place are cut: a source that keeps
    // only recent records would otherwise open the chart with a long flat zero.
    let f = 0;
    while (f < years.length - 2 && !own[f] && !tr.city[f]) f++;
    return { here, all, breaks, years: years.slice(f), own: own.slice(f), near: tr.area.slice(f).map((v) => (v == null ? null : v * k)), city: tr.city.slice(f).map((v) => (v == null ? null : v * k)),
      mix: mix.filter((x): x is NonNullable<typeof x> => !!x), cityTotal: hy >= 0 ? h?.city.values[hy] ?? null : null,
      rate: acs && here != null ? perThousand(acs, lvl, id, here, ev.cat ? null : hy >= 0 ? h?.city.values[hy] ?? null : null, perOf(m.measure?.denominator, ev.dataset)) : null };
  } : null, [ev.dataset, ev.cat, ev.year, lvl, id, nta]).data;

  const v = st?.here ?? null;
  const sd = st && v != null && st.all.length ? stand("count", st.all, v, null, st.breaks) : null;
  const yi = st ? st.years.indexOf(ev.year) : -1;
  const prev = st && yi > 0 ? st.own[yi - 1]! : null;
  const typical = st && yi >= 0 ? st.city[yi] ?? null : null;
  const rt = v != null ? ratioText(v, typical) : null;
  const partial = ev.partial === ev.year;
  // A year in progress is set against the year before at the same pace (its count scaled to the share
  // of the year the records cover), so 2026 so far never reads as a drop on all of 2025. Without a
  // known through date there is no fair comparison, and none is made.
  const pace = partial ? (ev.share != null && ev.share >= TO_DATE_MIN ? ev.share : null) : 1;
  const was = prev != null && pace != null ? prev * pace : null;
  const ch = v != null && was != null ? countChange(was, v) : null;
  const use = placeUse(lvl, id, places);
  const what = countNoun(name, ev.catLabel);

  return (
    <div {...stylex.props(s.blk, s.lead)}>
      <h3 {...stylex.props(s.h3)}><span {...stylex.props(s.title)}>{name}{ev.catLabel ? ` · ${ev.catLabel}` : ""}</span><span {...stylex.props(s.when)}>{ev.period}</span></h3>
      <p {...stylex.props(s.lede)}>
        {v == null ? msg.pl_ev_none({ what, period: ev.period }) : (
          <>
            {(() => {
              // The count, then how it sits against the typical place: "2.1×", "about the same", or nothing to say.
              const n = count(v);
              const year = String(ev.year);
              if (rt && rt !== "same" && rt !== "none") {
                const x = { n, what, year, ratio: rt, one: ONE[lvl]() };
                return <Rich parts={(partial ? msg.pl_ev_count_partial_ratio : msg.pl_ev_count_ratio).parts(x)} tags={BOLD} />;
              }
              if (rt === "same") return <Rich parts={(partial ? msg.pl_ev_count_partial_same : msg.pl_ev_count_same).parts({ n, what, year, one: ONE[lvl]() })} tags={BOLD} />;
              return <Rich parts={(partial ? msg.pl_ev_count_partial : msg.pl_ev_count).parts({ n, what, year })} tags={BOLD} />;
            })()}
            {ch ? (() => {
              const year = String(ev.year - 1);
              const by = Number.isFinite(ch.pct) ? pct(Math.abs(ch.pct), 0).replace(/^[+−-]/, "") : "";
              if (partial) {
                // "Up 12% on 2025's pace": rounded to a whole percent, a gap under 1% is the same.
                if (!prev) return v ? ` ${(ch.clear ? msg.pl_ev_from_none_clear : msg.pl_ev_from_none_chance)({ year })}` : "";
                if (by === "0%") return ` ${msg.pl_ev_pace_same({ year })}`;
                return ` ${(ch.pct >= 0 ? ch.clear ? msg.pl_ev_pace_up_clear : msg.pl_ev_pace_up_chance : ch.clear ? msg.pl_ev_pace_down_clear : msg.pl_ev_pace_down_chance)({ by, year })}`;
              }
              if (prev === v) return ` ${msg.pl_ev_same_as({ year })}`;
              const line = !Number.isFinite(ch.pct)
                ? (ch.clear ? msg.pl_ev_from_none_clear : msg.pl_ev_from_none_chance)({ year })
                : ch.pct >= 0
                  ? (ch.clear ? msg.pl_ev_up_clear : msg.pl_ev_up_chance)({ by, year })
                  : (ch.clear ? msg.pl_ev_down_clear : msg.pl_ev_down_chance)({ by, year });
              return ` ${line}`;
            })() : null}
            {st?.rate ? <> {<Rich parts={(st.rate.per === "homes"
                ? st.rate.city != null ? msg.pl_ev_rate_homes_city : msg.pl_ev_rate_homes
                : st.rate.city != null ? msg.pl_ev_rate_residents_city : msg.pl_ev_rate_residents).parts({ rate: rateText(st.rate.here), city: st.rate.city != null ? rateText(st.rate.city) : "" })} tags={BOLD} />}</> : null}
            {use ? <> {msg.pl_ev_few_live({ use })}</> : null}
          </>
        )}
      </p>
      {sd ? <div {...stylex.props(s.stand)}><StandRow s={sd} stack hideValue name={THIS[lvl]()} of={OF[lvl]()} title={msg.pl_ev_among({ n: count(sd.of), of: OF[lvl]() })} /></div> : null}
      {st ? (
        <>
          <TrendChart years={st.years} height={130}
            series={[
              { key: "h", label: THIS[lvl](), values: st.own, style: "solid", strong: true },
              ...(st.near.some((x) => x != null) && lvl !== "zip" ? [{ key: "n", label: lvl === "tract" ? (ntaName && ntaName.length <= 22 ? ntaName : msg.pl_ev_neighborhood()) : msg.pl_ev_borough(), values: st.near, style: "dashed" as const }] : []),
              { key: "c", label: msg.pl_col_city(), values: st.city, style: "dotted" },
            ]}
            current={ev.year} format={(x) => count(Math.round(x))} onPick={(y) => nav({ year: y })}
            summary={(lvl === "tract" ? msg.pl_ev_summary_tract : lvl === "nta" ? msg.pl_ev_summary_nta : msg.pl_ev_summary_zip)({ name })} />
          <p {...stylex.props(s.mth)}>
            {(lvl === "tract" ? msg.pl_ev_lines_tract : lvl === "nta" ? msg.pl_ev_lines_nta : msg.pl_ev_lines_zip)()}
            {ev.partial ? ` ${partial && ch && prev ? msg.pl_ev_pace_note({ year: String(ev.partial), was: String(ev.partial - 1) }) : msg.pl_ev_to_date({ year: String(ev.partial) })}` : ""}
          </p>
          {st.mix.length && v ? (
            <table {...stylex.props(s.table)}>
              <thead>
                <tr><th {...stylex.props(s.th)}>{msg.pl_ev_of_these()}</th><th {...stylex.props(s.th, s.num)}>{msg.pl_col_here()}</th><th {...stylex.props(s.th, s.num)}>{msg.pl_ev_share()}</th><th {...stylex.props(s.th, s.num)}>{msg.pl_col_city()}</th></tr>
              </thead>
              <tbody>
                {st.mix.map((c) => {
                  const share = v ? (c.here / v) * 100 : 0;
                  const city = c.city != null && st.cityTotal ? (c.city / st.cityTotal) * 100 : null;
                  return (
                    <tr key={c.key} {...stylex.props(s.ruled)}>
                      <td {...stylex.props(s.td)}>
                        <button type="button" onClick={() => nav({ cat: c.key }, { push: true })} {...stylex.props(s.cat)}>{c.label}</button>
                        <i aria-hidden="true" {...stylex.props(s.bar)}><i {...stylex.props(s.barIn)} style={{ width: `${Math.min(100, share)}%` }} />{city != null ? <i {...stylex.props(s.barCity)} style={{ left: `${Math.min(100, city)}%` }} /> : null}</i>
                      </td>
                      <td {...stylex.props(s.td, s.num)}>{count(c.here)}</td>
                      <td {...stylex.props(s.td, s.num, s.strong)}>{Math.round(share)}%</td>
                      <td {...stylex.props(s.td, s.num)}>{city != null ? `${Math.round(city)}%` : "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : null}
          {st.mix.length && v ? <p {...stylex.props(s.mth)}>{msg.pl_ev_mix_note()}</p> : null}
        </>
      ) : <div {...stylex.props(s.sk)} />}
      {details?.[ev.dataset]?.notes ? <p {...stylex.props(s.mth)}>{details[ev.dataset]!.notes}</p> : null}
      {GRADED[ev.dataset] ? <Grades dataset={GRADED[ev.dataset]!} id={id} level={lvl} year={ev.year} /> : null}
      {ev.dataset === "restaurants" ? <Restaurants id={id} level={lvl} places={places} /> : null}
      {BUILDING_RECORDS.has(ev.dataset) && lvl !== "nta" ? <Buildings id={id} level={lvl} dataset={ev.dataset} /> : null}
      {/* Counts click through to their records: where no building page holds them, the
          publisher's own table is one click away, rather than a number with nothing behind it. */}
      {!BUILDING_RECORDS.has(ev.dataset) && ev.dataset !== "restaurants" && details?.[ev.dataset]?.sourceUrl ? (
        <p {...stylex.props(s.mth)}>
          <a href={localHref(details[ev.dataset]!.sourceUrl)} target="_blank" rel="noreferrer" {...stylex.props(s.bldg)}>{msg.pl_ev_every_record()}</a>{" "}
          {(lvl === "zip" ? msg.pl_ev_publishes_zip : lvl === "nta" ? msg.pl_ev_publishes_nta : msg.pl_ev_publishes_tract)({ source: details[ev.dataset]!.source.split(" (")[0]! })}
        </p>
      ) : null}
    </div>
  );
}

/** Which denominator a dataset's rate uses: the measure's own (C11), else homes for housing records. */
function perOf(den: string | undefined, dataset: string): Per {
  if (den === "homes" || den === "residents") return den;
  return perFor(DATASET_INDEX.find((d) => d.id === dataset)?.domain ?? "");
}

/** Datasets filed against a building: their panel names the buildings behind the count. */
const BUILDING_RECORDS = new Set(["311", "hpd", "hpdcomplaints", "litigations", "evictions", "dobviol", "dobcomplaints", "ecb", "dob", "dobfilings", "dobbispermits", "dobbisjobs", "cofo", "sales"]);
const BUILDINGS_SHOWN = 8;

/**
 * The buildings behind a count, by name and address, each linking to its building page: for HPD
 * violations the ones with the most in the last 36 months, otherwise the busiest by every record
 * the building pages draw. Addresses are public records; owners are never named here.
 */
function Buildings({ id, level, dataset }: { id: string; level: "tract" | "zip"; dataset: string }) {
  const hpd = dataset === "hpd";
  const boot = useContext(BootContext);
  const st = useAsync(boot && boot.root.datasets.buildings ? async () => {
    const m = await loadManifest(boot.root, boot.datasets, "buildings");
    const dir = m?.files?.places;
    if (!dir) return null;
    return pubJson<PlaceLots>(`${dir}${level}/${id}.json`).catch(() => null);
  } : null, [id, level]).data;
  if (!st?.top.length) return null;
  const k = hpd ? 3 : 4;
  const rows = [...st.top].filter((r) => r[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, BUILDINGS_SHOWN);
  if (!rows.length) return null;
  const top = rows[0]![k];
  return (
    <div {...stylex.props(s.grades)}>
      <h3 {...stylex.props(s.h3)}><span {...stylex.props(s.title)}>{hpd ? msg.pl_ev_bldg_hpd() : msg.pl_ev_bldg_busiest()}</span><span>{msg.pl_ev_last36()}</span></h3>
      <table {...stylex.props(s.table, s.tableTight)}>
        <tbody>
          {rows.map((r, n) => (
            <tr key={r[0]} {...stylex.props(n > 0 && s.ruled)}>
              <td {...stylex.props(s.td)}>
                <a href={localHref(layerLaneHref(r[0], dataset))} {...stylex.props(s.bldg)}>{r[1] ? titleCase(r[1]) : msg.pl_lot_title({ bbl: r[0] })}</a>
                <span {...stylex.props(s.units)}>{r[2] ? msg.pl_ev_homes({ n: count(r[2]) }) : ""}</span>
                <i aria-hidden="true" {...stylex.props(s.bar)}><i {...stylex.props(s.barIn)} style={{ width: `${(r[k] / top) * 100}%` }} /></i>
              </td>
              <td {...stylex.props(s.td, s.num, s.strong)}>{count(r[k])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p {...stylex.props(s.mth)}>{(hpd ? (LAYER_LANE[dataset] ? msg.pl_ev_bldg_note_hpd_lane : msg.pl_ev_bldg_note_hpd) : LAYER_LANE[dataset] ? msg.pl_ev_bldg_note_all_lane : msg.pl_ev_bldg_note_all)()}</p>
    </div>
  );
}

/** Datasets whose question is about food safety: their panel also shows the posted letter grades. */
const GRADED: Record<string, string> = { restaurants: "grades" };

/**
 * Letter grades posted here against the city's: the share graded A (the plain food safety rating),
 * then A, B, C and pending as one bar for here and one for the city. Grades start in 2024, so a
 * year before that reads the first year with grades.
 */
function Grades({ dataset, id, level, year }: { dataset: string; id: string; level: "tract" | "nta" | "zip"; year: number }) {
  const boot = useContext(BootContext);
  const st = useAsync(boot && boot.root.datasets[dataset] ? async () => {
    const m = await loadManifest(boot.root, boot.datasets, dataset);
    const h = m?.headline as unknown as (EventHeadline & { categories?: { key: string; label: string }[]; cityByCategory?: Record<string, number[]> }) | undefined;
    const head = m?.cubes[`${dataset}.${level}.2020`];
    if (!m || !h?.categories?.length || !head) return null;
    const full = h.city.years.filter((y) => y !== h.partialYear);
    const yr = full.includes(year) ? year : full.find((y) => y >= year) ?? full[full.length - 1];
    if (yr == null) return null;
    const hy = h.city.years.indexOf(yr);
    const ids = await loadIds(head.ids);
    const i = ids.indexOf(id);
    if (i < 0) return null;
    const rows = await Promise.all(h.categories.map(async (c) => {
      const ce = m.cubes[`${dataset}.${level}.2020.${c.key}`];
      const cube = ce ? await loadCube(ce.series.nominal!) : undefined;
      const y = cube?.years.find((x) => x.year === yr);
      const here = y && y.value[i] !== NO_VALUE ? y.value[i]! * (ce!.scale ?? 1) : 0;
      return { key: c.key, label: c.label, here, city: h.cityByCategory?.[c.key]?.[hy] ?? 0 };
    }));
    return { year: yr, rows };
  } : null, [dataset, id, level, year]).data;
  if (!st) return null;
  const total = st.rows.reduce((a, r) => a + r.here, 0);
  const cityTotal = st.rows.reduce((a, r) => a + r.city, 0);
  const isA = (r: { key: string; label: string }) => r.label === "A" || r.key.toLowerCase() === "a";
  const a = st.rows.find(isA);
  const shareA = a && total ? (a.here / total) * 100 : null;
  const cityA = a && cityTotal ? (a.city / cityTotal) * 100 : null;
  // Fewer than this many graded inspections and a share says little: give the counts instead.
  const thin = total < 10;
  const bar = (vals: number[], sum: number) => (
    <i aria-hidden="true" {...stylex.props(s.stack)}>
      {vals.map((v, k) => (sum ? <i key={k} {...stylex.props(s.seg)} style={{ width: `${(v / sum) * 100}%`, opacity: SEG_OPACITY[Math.min(k, SEG_OPACITY.length - 1)] }} /> : null))}
    </i>
  );
  return (
    <div {...stylex.props(s.grades)}>
      <h3 {...stylex.props(s.h3)}><span {...stylex.props(s.title)}>{msg.pl_ev_grades()}</span><span>{st.year}</span></h3>
      <p {...stylex.props(s.gradeLede)}>
        {total === 0 ? msg.pl_ev_no_grades({ year: String(st.year) })
          : thin ? msg.pl_ev_thin({ list: st.rows.filter((r) => r.here).map((r) => `${count(r.here)} ${r.label}`).join(clauseSep()), year: String(st.year) })
          : cityA != null
            ? <Rich parts={(msg.pl_ev_share_a_city).parts({ share: `${Math.round(shareA ?? 0)}%`, n: count(total), city: `${Math.round(cityA)}%` })} tags={BOLD} />
            : <Rich parts={(msg.pl_ev_share_a).parts({ share: `${Math.round(shareA ?? 0)}%`, n: count(total) })} tags={BOLD} />}
      </p>
      {total ? (
        <div {...stylex.props(s.gradeBars)}>
          <span {...stylex.props(s.gk)}>{msg.pl_col_here()}</span>{bar(st.rows.map((r) => r.here), total)}
          <span {...stylex.props(s.gk)}>{msg.pl_col_city()}</span>{bar(st.rows.map((r) => r.city), cityTotal)}
        </div>
      ) : null}
      <p {...stylex.props(s.mth)}>{st.rows.map((r, k) => <span key={r.key} {...stylex.props(s.legendItem)}><i {...stylex.props(s.legendSw)} style={{ opacity: SEG_OPACITY[Math.min(k, SEG_OPACITY.length - 1)] }} />{r.label}</span>)}</p>
    </div>
  );
}

/** One ink at falling strengths, so the grade bar reads A to pending without a new color. */
const SEG_OPACITY = [0.95, 0.6, 0.38, 0.22, 0.14];

const s = stylex.create({
  tableTight: { marginTop: "4px" },
  bldg: { color: { default: color.fg, [media.hover]: { default: color.fg, ":hover": color.ice } }, textDecoration: "none" },
  units: { marginLeft: "8px", fontSize: t.sm, color: color.fg3 },
  grades: { marginTop: "16px", paddingTop: "14px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  gradeLede: { marginTop: 0, marginBottom: "10px", fontSize: t.md, lineHeight: t.lh, color: color.fg2 },
  gradeBars: { display: "grid", gridTemplateColumns: "40px minmax(0, 1fr)", alignItems: "center", rowGap: "6px" },
  gk: { fontSize: t.sm, color: color.fg3 },
  stack: { display: "flex", height: "8px", backgroundColor: color.rule, gap: "1px" },
  seg: { display: "block", height: "100%", backgroundColor: color.fg },
  legendItem: { display: "inline-flex", alignItems: "center", gap: "5px", marginRight: "12px" },
  legendSw: { display: "inline-block", width: "8px", height: "8px", backgroundColor: color.fg },
  blk: { paddingTop: "14px", paddingInline: "20px", paddingBottom: "14px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  lead: { backgroundColor: color.raise },
  when: { flex: "none", whiteSpace: "nowrap" },
  h3: { marginTop: 0, marginBottom: "6px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3, display: "flex", justifyContent: "space-between", gap: "12px" },
  title: { color: color.fg2 },
  lede: { marginTop: 0, marginBottom: "12px", fontSize: t.lg, lineHeight: t.lhLede, color: color.fg2 },
  b: { color: color.fg, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  stand: { marginBottom: "14px" },
  mth: { marginTop: "8px", marginBottom: 0, fontSize: t.sm, color: color.fg3 },
  sk: { height: "170px", backgroundColor: color.panel },
  table: { width: "100%", borderCollapse: "collapse", marginTop: "14px", fontSize: t.md },
  th: { textAlign: "left", fontWeight: t.w400, fontSize: t.sm, color: color.fg3, paddingBottom: "6px" },
  num: { textAlign: "right", fontVariantNumeric: "tabular-nums", paddingLeft: "10px", whiteSpace: "nowrap" },
  strong: { color: color.fg },
  td: { paddingBlock: "6px", color: color.fg2, verticalAlign: "top" },
  ruled: { borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  cat: { borderWidth: 0, backgroundColor: "transparent", padding: 0, textAlign: "left", fontSize: "inherit", color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, cursor: "pointer" },
  bar: { position: "relative", display: "block", height: "3px", marginTop: "5px", backgroundColor: color.rule },
  barIn: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: color.fg2 },
  barCity: { position: "absolute", top: "-3px", bottom: "-3px", width: "1px", backgroundColor: color.fg },
});

// Bold spans inside a message ({#b}…{/b}).
const BOLD = { b: (c: ReactNode) => <b {...stylex.props(s.b)}>{c}</b> };
