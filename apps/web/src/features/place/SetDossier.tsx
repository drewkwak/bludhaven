// Dossiers for stacked questions about a named set (NYCHA developments): the set itself, a measure
// around / inside / away from it compared with the rest of the city, and one development.
import * as stylex from "@stylexjs/stylex";
import { useMemo, useState } from "react";
import { Histogram, Segmented, TrendChart } from "@bludhaven/charts";
import { count, pct, span, usd, type DatasetManifest, type Step, type ViewSearch } from "@bludhaven/schema";
import { loadCube, loadIds, useAsync, type Places } from "../../lib/data";
import { AROUND_M, INSIDE_SHARE, OUTSIDE_M, tractsFor, type SetFile } from "../../lib/sets";
import { median, trend } from "../../lib/stats";
import type { Frame, Resolved } from "../../lib/view";
import type { Nav } from "../shell/Workspace";
import { d } from "./Focus";
import { title } from "../../lib/titleCase";
import type { Linked } from "./Focus";
import { onActivate } from "../../lib/activate";
import { m as msg } from "../../paraglide/messages.js";

const BORO: Record<string, string> = { Manhattan: "36061", Bronx: "36005", Brooklyn: "36047", Queens: "36081", "Staten Island": "36085" };

/** "NYCHA developments": what the set is, by borough, and NYCHA's own rents beside the market's. */
export function SetOnly({ set, rent, r, fr, nav, onSelect }: { set: SetFile; rent: DatasetManifest; r: Resolved; fr: Frame; nav: Nav; onSelect: (id: string) => void }) {
  const items = Object.entries(set.items);
  const byBoro = new Map<string, { n: number; apts: number; pop: number; rents: number[]; w: number[] }>();
  for (const [, it] of items) {
    const b = byBoro.get(it[1]) ?? byBoro.set(it[1], { n: 0, apts: 0, pop: 0, rents: [], w: [] }).get(it[1])!;
    b.n++;
    b.apts += it[2] ?? 0;
    b.pop += it[3] ?? 0;
    if (it[4] != null && it[2]) {
      b.rents.push(it[4]);
      b.w.push(it[2]);
    }
  }
  const apts = items.reduce((a, [, it]) => a + (it[2] ?? 0), 0);
  const pop = items.reduce((a, [, it]) => a + (it[3] ?? 0), 0);
  const wavg = (vs: number[], ws: number[]) => vs.reduce((a, v, i) => a + v * ws[i]!, 0) / Math.max(1, ws.reduce((a, b) => a + b, 0));
  const allR = items.filter(([, it]) => it[4] != null && it[2]);
  const nychaRent = wavg(allR.map(([, it]) => it[4]!), allR.map(([, it]) => it[2]!));
  const cityTypical = median(fr.areas.map((a) => a.value).filter((v): v is number => v != null));
  const around = tractsFor(set, "around", fr.ids);
  const aroundTypical = median(fr.ids.map((id, i) => (around.has(id) ? fr.areas[i]!.value : null)).filter((v): v is number => v != null));
  const [sort, setSort] = useState<"apts" | "rent" | "name">("apts");
  const list = [...items].sort((a, b) => (sort === "name" ? a[1][0].localeCompare(b[1][0]) : sort === "rent" ? (b[1][4] ?? -1) - (a[1][4] ?? -1) : (b[1][2] ?? 0) - (a[1][2] ?? 0)));
  const per = span(r.year);
  return (
    <div>
      <div {...stylex.props(d.dh)}>
        <div {...stylex.props(d.ty)}><span>{msg.pl2_sd_set()}</span><span {...stylex.props(d.id)}>{msg.pl2_sd_book({ date: set.as_of ?? "" })}</span></div>
        <h2 {...stylex.props(d.h2)}>{msg.pl2_sd_title()}</h2>
        <div {...stylex.props(d.where)}>{msg.pl2_sd_where({ c: items.length, n: count(items.length), apts: count(apts), pop: count(pop) })}</div>
      </div>
      <ul {...stylex.props(d.takeaways)}>
        <li {...stylex.props(d.tk)}>{msg.pl2_sd_rent({ rent: usd(nychaRent), city: cityTypical ? usd(cityTypical) : "–", per, nominal: r.basis === "nominal" ? "yes" : "no", base: String(rent.base_year) })}</li>
        {set.book ? <li {...stylex.props(d.tk)}>{msg.pl2_sd_book_note({ n: count(set.book.n), apts: count(set.book.apts), missing: count(set.book.apts - apts) })}</li> : null}
        {aroundTypical ? <li {...stylex.props(d.tk)}>{msg.pl2_sd_around({ m: String(AROUND_M), rent: usd(aroundTypical) })}</li> : null}
      </ul>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{msg.pl2_sd_by_borough()}</span><span>{msg.pl2_sd_by_borough_cols()}</span></h3>
        <table {...stylex.props(d.table)}>
          <tbody>
            {[...byBoro.entries()].sort((a, b) => b[1].apts - a[1].apts).map(([b, x], i) => (
              <tr key={b} {...stylex.props(i > 0 && d.ruled)}>
                <td {...stylex.props(d.td)}>{b}<div {...stylex.props(d.muted)}>{msg.pl2_sd_devs({ c: x.n, n: count(x.n) })}</div></td>
                <td {...stylex.props(d.td, d.v)}>{count(x.apts)}</td>
                <td {...stylex.props(d.td, d.v)}>{x.rents.length ? usd(wavg(x.rents, x.w)) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{msg.pl2_sd_developments()}</span>
          <Segmented label={msg.pl2_sd_sort()} value={sort} onChange={setSort} options={[["apts", msg.pl2_sd_largest()], ["rent", msg.pl2_sd_rent_col()], ["name", "A–Z"]]} />
        </h3>
        <table {...stylex.props(d.table)}>
          <tbody>
            {list.slice(0, 30).map(([id, it], i) => (
              <tr key={id} tabIndex={0} {...stylex.props(d.go, i > 0 && d.ruled)} onClick={() => onSelect(`nycha:${id}`)} onKeyDown={onActivate(() => onSelect(`nycha:${id}`))}>
                <td {...stylex.props(d.td)}>{title(it[0])}<div {...stylex.props(d.muted)}>{it[1]}{it[5] ? `, ${msg.pl2_sd_built({ year: String(it[5]) })}` : ""}</div></td>
                <td {...stylex.props(d.td, d.v)}>{it[2] != null ? count(it[2]) : "–"}</td>
                <td {...stylex.props(d.td, d.v)}>{it[4] != null ? usd(it[4]) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p {...stylex.props(d.note)}>{[msg.pl2_sd_list_note(), ...(items.length > 30 ? [msg.pl2_sd_top({ n: count(items.length) })] : [])].join(" ")}</p>
      </div>
      <div {...stylex.props(d.blk)}>
        <button type="button" {...stylex.props(d.inline)} onClick={() => nav({ steps: [{ kind: "set", set: "nycha" }, { kind: "measure", measure: "rent", rel: "around", ref: 0 }], q: "rent around nycha" }, { push: true })}>
          {msg.pl2_sd_next()}
        </button>
      </div>
    </div>
  );
}

/** "Rent around NYCHA": the related tracts against NYCHA tracts, tracts away from NYCHA, and the city. */
export function SetMeasure({ set, step, steps, r, fr, nav, linked }: {
  set: SetFile; step: Extract<Step, { kind: "measure" }>; steps: Step[]; rent: DatasetManifest; r: Resolved; fr: Frame;
  places: Places; search: ViewSearch; nav: Nav; onSelect: (id: string) => void; linked: Linked;
}) {
  const amount = r.lens === "amount";
  const fmt = (v: number) => (amount ? usd(v) : pct(v, 0));
  const per = (y: number) => r.info.entry.periods[y] ?? span(y);
  const groups = useMemo(() => ({
    around: tractsFor(set, "around", fr.ids),
    inside: tractsFor(set, "inside", fr.ids),
    outside: tractsFor(set, "outside", fr.ids),
  }), [set, fr]);
  const main = step.rel === "compare" ? groups.around : groups[step.rel];
  const metric = (ids: Set<string>) => fr.ids.map((id, i) => (ids.has(id) ? (amount ? fr.areas[i]!.value : fr.areas[i]!.change) : null)).filter((v): v is number => v != null);
  const vals = { around: metric(groups.around), inside: metric(groups.inside), outside: metric(groups.outside) };
  const city = fr.areas.map((a) => (amount ? a.value : a.change)).filter((v): v is number => v != null);
  const med = { around: median(vals.around), inside: median(vals.inside), outside: median(vals.outside), city: median(city) };
  const mainVals = step.rel === "compare" ? vals.around : vals[step.rel];
  const mainMed = median(mainVals);

  const series = useAsync(async () => {
    const [ids, cube] = await Promise.all([loadIds(r.info.entry.ids), loadCube(r.info.entry.series[r.basis]!)]);
    const a = trend(cube, ids, groups.around, "");
    const o = trend(cube, ids, groups.outside, "");
    return { years: a.years, around: a.area, outside: o.area, city: a.city };
  }, [r.basis, groups]).data;

  const byBoro = Object.entries(BORO).map(([name, fips]) => {
    const inB = (ids: Set<string>) => new Set([...ids].filter((id) => id.startsWith(fips)));
    return { name, around: median(metric(inB(groups.around))), outside: median(metric(inB(groups.outside))), n: inB(groups.around).size };
  });
  const [brush, setBrush] = useState<[number, number] | null>(null);
  const lit = (b: [number, number] | null) => (b ? new Set(fr.ids.filter((id, i) => main.has(id) && ((amount ? fr.areas[i]!.value : fr.areas[i]!.change) ?? NaN) >= b[0] && ((amount ? fr.areas[i]!.value : fr.areas[i]!.change) ?? NaN) < b[1])) : null);
  const dist = { around: String(AROUND_M), out: String(OUTSIDE_M) };
  const label = msg.pl2_sd_label({ rel: step.rel, ...dist });
  /** How a sits against b, for a sentence: "3% less than", "about the same as", "+4.2 points against". */
  const diff = (a: number | null, b: number | null): { diff: "unlike" | "points" | "same" | "more" | "less"; d: string } => {
    if (a == null || b == null) return { diff: "unlike", d: "" };
    if (!amount) return { diff: "points", d: `${a - b >= 0 ? "+" : "\u2212"}${Math.abs(a - b).toFixed(1)}` };
    const p = (a / b - 1) * 100;
    if (Math.abs(p) < 1.5) return { diff: "same", d: "" };
    return { diff: p > 0 ? "more" : "less", d: Math.abs(p).toFixed(0) };
  };
  const yn = amount ? "yes" : "no";
  const rows: [string, number | null, number][] = [
    [msg.pl2_sd_row_around({ m: dist.around }), med.around, groups.around.size],
    [msg.pl2_sd_row_inside(), med.inside, groups.inside.size],
    [msg.pl2_sd_row_outside({ m: dist.out }), med.outside, groups.outside.size],
    [msg.pl2_sd_row_city(), med.city, city.length],
  ];
  return (
    <div>
      <div {...stylex.props(d.dh)}>
        <div {...stylex.props(d.ty)}><span>{msg.pl2_sd_step({ n: String(steps.length), amount: yn, rel: step.rel, ref: String(step.ref + 1) })}</span><span {...stylex.props(d.id)}>{msg.pl2_sd_tracts({ c: main.size, n: count(main.size) })}</span></div>
        <h2 {...stylex.props(d.h2)}>{msg.pl2_sd_h2({ amount: yn, rel: step.rel })}</h2>
        <div {...stylex.props(d.where)}>{label} · {per(r.year)}</div>
      </div>
      <ul {...stylex.props(d.takeaways)}>
        {mainMed != null && med.city != null ? (
          <li {...stylex.props(d.tk)}>{msg.pl2_sd_main({ rel: step.rel, amount: yn, value: fmt(mainMed), ...diff(mainMed, med.city), ...dist })}</li>
        ) : null}
        {step.rel !== "outside" && med.around != null && med.outside != null ? (
          <li {...stylex.props(d.tk)}>{msg.pl2_sd_near({ amount: yn, value: fmt(med.outside), ...diff(med.around, med.outside), out: dist.out })}</li>
        ) : null}
        <li {...stylex.props(d.tk)}>{msg.pl2_sd_excluded()}</li>
      </ul>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{msg.pl2_sd_by_distance()}</span><span>{per(r.year)}</span></h3>
        <table {...stylex.props(d.table)}>
          <tbody>
            {rows.map(([name, v, n], i) => {
              const max = Math.max(...rows.map((x) => x[1] ?? 0));
              return (
                <tr key={name} {...stylex.props(i > 0 && d.ruled)}>
                  <td {...stylex.props(d.td)}>{name}<div {...stylex.props(d.muted)}>{msg.pl2_sd_tracts({ c: n, n: count(n) })}</div></td>
                  <td {...stylex.props(d.td, d.barCell)}>
                    <span {...stylex.props(d.bar, i === 0 && d.barOn)} style={{ width: `${v != null && max ? Math.max(2, (Math.abs(v) / Math.abs(max)) * 100) : 0}%` }} />
                  </td>
                  <td {...stylex.props(d.td, d.v)}>{v != null ? fmt(v) : "–"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{msg.pl2_sd_over_time()}</span>
          <Segmented label={msg.pl2_sd_dollars()} value={r.basis === "nominal" ? "nominal" : "real"} onChange={(v) => nav({ dollars: v }, { push: true })} options={[["real", msg.pl2_sd_real()], ["nominal", msg.pl2_sd_nominal()]]} />
        </h3>
        {series ? (
          <TrendChart years={series.years} format={(v) => usd(v)} current={r.year} gaps={[[2000, 2009]]} onPick={(y) => nav({ year: y })}
            series={[{ key: "a", label: msg.pl2_sd_within({ m: dist.around }), values: series.around, style: "solid", strong: true },
              { key: "o", label: msg.pl2_sd_over({ m: dist.out }), values: series.outside, style: "dashed" },
              { key: "c", label: msg.pl2_pe_city(), values: series.city, style: "dotted" }]}
            summary={msg.pl2_sd_chart()} />
        ) : <div {...stylex.props(d.sk)} />}
      </div>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{msg.pl2_sd_by_borough()}</span><span>{msg.pl2_sd_near_away()}</span></h3>
        <table {...stylex.props(d.table)}>
          <tbody>
            {byBoro.map((b, i) => (
              <tr key={b.name} {...stylex.props(i > 0 && d.ruled)}>
                <td {...stylex.props(d.td)}>{b.name}<div {...stylex.props(d.muted)}>{msg.pl2_sd_tracts_near({ c: b.n, n: count(b.n) })}</div></td>
                <td {...stylex.props(d.td, d.v)}>{b.around != null ? fmt(b.around) : "–"}</td>
                <td {...stylex.props(d.td, d.v, d.muted)}>{b.outside != null ? fmt(b.outside) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{msg.pl2_sd_across()}</span><span>{msg.pl2_sd_outlines()}</span></h3>
        <Histogram values={mainVals} cityValues={city} breaks={fr.breaks} format={fmt} brush={brush}
          onBrush={(b) => { setBrush(b); linked.setHighlight(lit(b)); }} summary={msg.pl2_sd_tracts({ c: mainVals.length, n: count(mainVals.length) })} />
        <p {...stylex.props(d.note)}>{msg.pl2_sd_drag()}</p>
      </div>
      <p {...stylex.props(d.note, d.pad)}>
        {msg.pl2_sd_method({ share: String(INSIDE_SHARE * 100), ...dist })}
      </p>
      <div {...stylex.props(d.blk)}>
        <span {...stylex.props(d.muted)}>{msg.pl2_sd_try()}</span>
        {(["inside", "outside", "compare"] as const).filter((x) => x !== step.rel).map((x) => (
          <button key={x} type="button" {...stylex.props(d.inline, d.gapR)}
            onClick={() => nav({ steps: [...steps.slice(0, step.ref + 1), { kind: "measure", measure: "rent", rel: x, ref: step.ref }] }, { push: true })}>
            {x === "inside" ? msg.pl2_sd_try_inside() : x === "outside" ? msg.pl2_sd_try_outside() : msg.pl2_sd_try_compare()}
          </button>
        ))}
      </div>
    </div>
  );
}

/** One development: its facts and the market around it. */
export function DevDossier({ id, set, fr, places, r, onSelect }: { id: string; set: SetFile; fr: Frame; places: Places; r: Resolved; onSelect: (id: string) => void }) {
  const it = set.items[id];
  if (!it) return null;
  const near = fr.ids.map((tid, i) => ({ tid, t: set.tracts[tid], a: fr.areas[i]! })).filter((x) => x.t && x.t[2] === id && x.t[1] <= AROUND_M);
  const nearVals = near.filter((x) => (x.t![0] < INSIDE_SHARE) && x.a.value != null).map((x) => x.a.value!);
  const m = median(nearVals);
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
        <table {...stylex.props(d.table)}>
          <tbody>
            <tr><td {...stylex.props(d.td)}>{msg.pl2_sd_apartments()}</td><td {...stylex.props(d.td, d.v)}>{it[2] != null ? count(it[2]) : "–"}</td></tr>
            <tr {...stylex.props(d.ruled)}><td {...stylex.props(d.td)}>{msg.pl2_pe_residents()}</td><td {...stylex.props(d.td, d.v)}>{it[3] != null ? count(it[3]) : "–"}</td></tr>
            <tr {...stylex.props(d.ruled)}><td {...stylex.props(d.td)}>{msg.pl2_sd_avg_rent()}</td><td {...stylex.props(d.td, d.v)}>{it[4] != null ? usd(it[4]) : "–"}</td></tr>
          </tbody>
        </table>
      </div>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}><span>{msg.pl2_sd_nearest()}</span><span>{msg.pl2_sd_rent_per({ per: span(r.year) })}</span></h3>
        <table {...stylex.props(d.table)}>
          <tbody>
            {near.sort((a, b) => a.t![1] - b.t![1]).slice(0, 12).map((x, i) => (
              <tr key={x.tid} tabIndex={0} {...stylex.props(d.go, i > 0 && d.ruled)} onClick={() => onSelect(x.tid)} onKeyDown={onActivate(() => onSelect(x.tid))}>
                <td {...stylex.props(d.td)}>{places.tract[x.tid]?.[0].replace("Census tract", msg.pl2_tract_word()) ?? x.tid}
                  <div {...stylex.props(d.muted)}>{x.t![0] >= INSIDE_SHARE ? msg.pl2_sd_mostly() : x.t![1] === 0 ? msg.pl2_sd_touches() : msg.pl2_sd_away({ m: String(x.t![1]) })}</div></td>
                <td {...stylex.props(d.td, d.v)}>{x.a.value != null ? usd(x.a.value, x.a.moe) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

