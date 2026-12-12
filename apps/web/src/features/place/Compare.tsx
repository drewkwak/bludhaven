// Side-by-side comparison views: CompareDossier (multi-select shift-click with Intervals + CompareTrend)
// and CompareMost (Ask's "A vs B" comparison across renter facts and diverging profile datasets).
import * as stylex from "@stylexjs/stylex";
import { Fragment, useEffect, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { acsValue, count, CubeFlag, NO_VALUE, pct, signed, usd, type AcsSet, type MeasureRef } from "@bludhaven/schema";
import { domainOfId, indexEntry, LAYER_INFO } from "@bludhaven/catalog";
import { andList } from "../../lib/andList";
import type { Boot } from "../../lib/boot";
import { compareLead } from "../../lib/compareLead";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import { differences } from "../../lib/differences";
import { intlLocale } from "../../lib/i18n";
import { usd as usdNum } from "../../lib/num";
import { wholeOf } from "../../lib/parse";
import { ASKED_FACTS, factKey, ntaRates, ntaRents, RENTER_FACTS, type FactSpec } from "../../lib/placeFacts";
import { groupPlaces, type PlaceGroup } from "../../lib/placeNames";
import { PLACE_TOPICS, readMeasure, type MeasureRead } from "../../lib/placeVerdict";
import type { AroundRow, RankCell, RankFile } from "../../lib/profile";
import { pubJson } from "../../lib/pub";
import { loadAcs } from "../../lib/rates";
import { upperFirst } from "../../lib/titleCase";
import type { Frame, Resolved } from "../../lib/view";
import { niceStep } from "../dossier/format";
import type { Nav } from "../shell/Workspace";
import { Answer, s as as } from "./Answer";
import { acsRentCap, districtRent, type DistrictRent, type PumsRentSet } from "./pumsRent";
import { m as msg } from "../../paraglide/messages.js";

const SKIP_CMP = new Set(["pluto", "subway", "citibike", "geo", "trees", "311"]);
export const comparable = (ds: string) => !!LAYER_INFO[ds] && indexEntry(ds)?.tier === 1 && !SKIP_CMP.has(ds);

type Around = Record<string, [number, number, number | null]>;
const rateLocale = (v: number) => (v === 0 ? "0" : v < 1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString(intlLocale()));

// 1. CompareTrend (multi-line rent trend with 90% MOE bands)
const TW = 600, TH = 150, PAD_T = 8, PAD_B = 20, FIRST_YR = 2009;
const DASH = ["", "5 3", "1.5 3", "7 2 1.5 2"] as const;
type TLine = { id: string; v: (number | null)[]; m: (number | null)[]; top: boolean[] };

function CompareTrend({ r, ids, names, nav }: { r: Resolved; ids: string[]; names: string[]; nav: Nav }) {
  const data = useAsync(async () => {
    const [all, cube] = await Promise.all([loadIds(r.info.entry.ids), loadCube(r.info.entry.series[r.basis]!)]);
    const ys = cube.years.filter((y) => y.year >= FIRST_YR);
    const lines: TLine[] = ids.map((id) => {
      const i = all.indexOf(id);
      const at = (a: Uint16Array) => (i < 0 || a[i] === NO_VALUE ? null : a[i]!);
      return { id, v: ys.map((y) => at(y.value)), m: ys.map((y) => (at(y.value) == null ? null : at(y.moe))), top: ys.map((y) => i >= 0 && (y.flags[i]! & CubeFlag.topCoded) !== 0) };
    });
    return { years: ys.map((y) => y.year), lines };
  }, [ids.join(), r.basis, r.info.entry.ids]).data;
  const [cur, setCur] = useState<number | null>(null);
  if (!data) return <div {...stylex.props(s.sk)} />;
  const { years } = data;
  const lines = data.lines.map((l, k) => ({ ...l, name: names[k] ?? l.id }));
  const have = years.filter((_, j) => lines.some((l) => l.v[j] != null));
  if (have.length < 2) return null;
  const y0 = have[0]!, y1 = have[have.length - 1]!;
  const span = years.map((y, j) => [y, j] as const).filter(([y]) => y >= y0 && y <= y1);
  const vals = lines.flatMap((l) => span.flatMap(([, j]) => (l.v[j] == null ? [] : [l.v[j]])));
  const room = Math.max(1, (Math.max(...vals) - Math.min(...vals)) * 0.2);
  const step = niceStep((Math.max(...vals) + room - Math.max(0, Math.min(...vals) - room)) / 3);
  const v0 = Math.max(0, Math.floor((Math.min(...vals) - room) / step) * step), v1 = Math.ceil((Math.max(...vals) + room) / step) * step;
  const X = (y: number) => ((y - y0) / Math.max(1, y1 - y0)) * TW;
  const Y = (v: number) => PAD_T + (1 - (v - v0) / (v1 - v0 || 1)) * (TH - PAD_T - PAD_B);
  const runs = (l: TLine) => {
    const out: number[][] = [];
    let run: number[] = [];
    for (const [, j] of span) { if (l.v[j] == null) { if (run.length) out.push(run); run = []; } else run.push(j); }
    if (run.length) out.push(run);
    return out;
  };
  const linePath = (l: TLine) => runs(l).map((rs) => `M${rs.map((j) => `${X(years[j]!).toFixed(1)},${Y(l.v[j]!).toFixed(1)}`).join("L")}`).join("");
  const bandPath = (l: TLine) => runs(l).map((rs) => `M${[...rs.map((j) => `${X(years[j]!).toFixed(1)},${Y(l.v[j]! + (l.m[j] ?? 0)).toFixed(1)}`), ...[...rs].reverse().map((j) => `${X(years[j]!).toFixed(1)},${Y(l.v[j]! - (l.m[j] ?? 0)).toFixed(1)}`)].join("L")}Z`).join("");
  const ticks: number[] = [];
  for (let v = v0; v <= v1 + 1; v += step) ticks.push(v);
  const at = cur ?? (have.includes(r.year) ? r.year : y1), j = years.indexOf(at);
  const per = (y: number) => r.info.entry.periods[y] ?? String(y);
  const xTicks = have.filter((y) => y === y0 || y === y1 || (y % 5 === 0 && y - y0 >= 3 && y1 - y >= 3));
  const move = (e: PointerEvent<HTMLDivElement>) => { const b = e.currentTarget.getBoundingClientRect(); const yr = y0 + ((e.clientX - b.left) / b.width) * (y1 - y0); setCur(have.reduce((a, c) => (Math.abs(c - yr) < Math.abs(a - yr) ? c : a))); };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = have.indexOf(at);
    if (e.key === "ArrowLeft") setCur(have[Math.max(0, i - 1)]!);
    else if (e.key === "ArrowRight") setCur(have[Math.min(have.length - 1, i + 1)]!);
    else if (e.key === "Home") setCur(y0);
    else if (e.key === "End") setCur(y1);
    else if (e.key === "Enter") nav({ year: at });
    else if (e.key === "Escape") setCur(null);
    else return;
    e.preventDefault();
  };
  return (
    <figure {...stylex.props(s.iv)}>
      <figcaption {...stylex.props(s.ivTitle)}>{msg.pl_ctrend_title()}</figcaption>
      <div {...stylex.props(s.tKey)} aria-live="polite">
        <span {...stylex.props(s.tWhen)}>{per(at)}</span>
        {lines.map((l, k) => (
          <span key={l.id} {...stylex.props(s.tItem)}>
            <svg width="18" height="8" aria-hidden="true" {...stylex.props(s.tSw)}><line x1="0" x2="18" y1="4" y2="4" strokeDasharray={DASH[k]} {...stylex.props(s.tSwLine)} /></svg>
            <span {...stylex.props(s.tName)}>{l.name}</span>
            <b {...stylex.props(s.tVal)}>{j >= 0 && l.v[j] != null ? `${usd(l.v[j])}${l.top[j] ? "+" : ""}` : "–"}</b>
          </span>
        ))}
      </div>
      <div {...stylex.props(s.tPlot)}>
        <svg viewBox={`0 0 ${TW} ${TH}`} width="100%" height={TH} preserveAspectRatio="none" aria-hidden="true" {...stylex.props(s.tSvg)}>
          {ticks.map((v) => <line key={v} x1="0" x2={TW} y1={Y(v)} y2={Y(v)} vectorEffect="non-scaling-stroke" {...stylex.props(s.tGrid)} />)}
          <clipPath id="cmp-clip"><rect x="0" y="0" width={TW} height={TH - PAD_B} /></clipPath>
          <g clipPath="url(#cmp-clip)">{lines.map((l) => <path key={`b${l.id}`} d={bandPath(l)} {...stylex.props(s.tBand)} />)}</g>
          {lines.map((l, k) => <path key={l.id} d={linePath(l)} strokeDasharray={DASH[k]} vectorEffect="non-scaling-stroke" {...stylex.props(s.tLine, k > 0 && s.tLineRest)} />)}
          <line x1={X(at)} x2={X(at)} y1={PAD_T} y2={TH - PAD_B} vectorEffect="non-scaling-stroke" {...stylex.props(s.tCursor)} />
        </svg>
        {lines.flatMap((l) => span.flatMap(([y, i]) => {
          if (l.v[i] == null) return [];
          if (y !== at && !(l.v[i - 1] == null && l.v[i + 1] == null) && !l.top[i]) return [];
          return [<i key={`${l.id}${y}`} {...stylex.props(s.tDot, y === at && s.tDotOn, l.top[i] && s.tDotTop)} style={{ left: `${(X(y) / TW) * 100}%`, top: `${Y(l.v[i])}px` }} />];
        }))}
        {ticks.map((v) => <span key={v} {...stylex.props(s.tYl)} style={{ top: `${Y(v) - 7}px` }}>{usd(v)}</span>)}
        {xTicks.map((y) => <span key={y} {...stylex.props(s.tXl, y === at && s.tXlOn)} style={{ left: `${(X(y) / TW) * 100}%` }}>{y}</span>)}
        <div {...stylex.props(s.tHit)} tabIndex={0} role="slider" aria-label={msg.pl_ctrend_year()} aria-valuemin={y0} aria-valuemax={y1} aria-valuenow={at}
          aria-valuetext={`${per(at)}: ${lines.map((l) => `${l.name} ${j >= 0 && l.v[j] != null ? usd(l.v[j]) : msg.pl_ctrend_no_estimate()}`).join(", ")}`}
          onPointerMove={move} onPointerDown={move} onClick={() => nav({ year: at })} onPointerLeave={() => setCur(null)} onKeyDown={key} onBlur={() => setCur(null)} />
      </div>
      <p {...stylex.props(s.tNote)}>{msg.pl_ctrend_note()}</p>
    </figure>
  );
}

function Intervals({ title, rows, fmt, fmtM = fmt, zero = false }: {
  title: string; fmt: (v: number) => string; fmtM?: (m: number) => string; zero?: boolean;
  rows: { id: string; name: string; v: number | null; m: number | null; open: boolean; dashed?: boolean; text?: string }[];
}) {
  const have = rows.filter((r) => r.v != null);
  if (!have.length) return null;
  let lo = Math.min(...have.map((r) => r.v! - (r.m ?? 0))), hi = Math.max(...have.map((r) => r.v! + (r.m ?? 0)));
  if (zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  const pad = (hi - lo) * 0.08 || 1;
  lo -= pad; hi += pad;
  const X = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  return (
    <figure {...stylex.props(s.iv)} aria-label={`${title}: ${have.map((r) => (r.m ? msg.pl_cmp_iv_moe({ name: r.name, v: fmt(r.v!), m: fmt(r.m) }) : `${r.name} ${fmt(r.v!)}`)).join("; ")}`}>
      <figcaption {...stylex.props(s.ivTitle)}>{title}</figcaption>
      {rows.map((r) => (
        <div key={r.id} {...stylex.props(s.ivRow)}>
          <span {...stylex.props(s.ivName)}>{r.name}</span>
          <span {...stylex.props(s.ivTrack)}>
            {zero && lo < 0 && hi > 0 ? <i {...stylex.props(s.ivZero)} style={{ left: X(0) }} /> : null}
            {r.v != null ? (<>{r.m ? <i {...stylex.props(s.ivWhisk, r.dashed && s.ivDashed)} style={{ left: X(r.v - r.m), width: `calc(${X(r.open ? hi : r.v + r.m)} - ${X(r.v - r.m)})` }} /> : null}<i {...stylex.props(s.ivDot, r.dashed && s.ivDotOpen)} style={{ left: X(r.v) }} /></>) : null}
          </span>
          <span {...stylex.props(s.ivVal)}>{r.text ?? (r.v != null ? fmt(r.v) : msg.pl_ctrend_no_estimate())}{r.m && !r.text ? <span {...stylex.props(s.sub)}>± {fmtM(r.m)}</span> : null}</span>
        </div>
      ))}
    </figure>
  );
}

// 2. CompareDossier
export function CompareDossier({ boot, r, fr, places, ids, nav }: {
  boot: Boot; r: Resolved; fr: Frame | undefined; places: Places | undefined; ids: { kind: string; id: string }[]; nav: Nav;
}) {
  const [around, setAround] = useState<(Around | null)[]>([]), [acs, setAcs] = useState<AcsSet | null>(null), [district, setDistrict] = useState<(DistrictRent | null)[]>([]);
  const key = ids.map((x) => x.id).join();
  useEffect(() => {
    let dead = false;
    (async () => {
      const m = await loadManifest(boot.root, boot.datasets, "around");
      const levels = (m?.headline as { levels?: string[] } | undefined)?.levels ?? ["tract"];
      const rows = await Promise.all(ids.map((x) => (m?.profiles && levels.includes(x.kind) ? pubJson<Around>(`${m.profiles}${x.kind}/${x.id}.json`).catch(() => null) : Promise.resolve(null))));
      if (!dead) setAround(rows);
    })().catch(() => { if (!dead) setAround(ids.map(() => null)); });
    return () => { dead = true; };
  }, [key]);
  useEffect(() => { void loadAcs(boot).then(setAcs, () => setAcs(null)); }, []);
  useEffect(() => {
    let dead = false;
    if (!boot.root.datasets.pumsrent) return;
    (async () => {
      const m = await loadManifest(boot.root, boot.datasets, "pumsrent");
      const set = m?.files?.set ? await pubJson<PumsRentSet>(m.files.set) : null;
      if (!dead) setDistrict(ids.map((x) => (set && (x.kind === "tract" || x.kind === "nta") ? districtRent(set, x.kind, x.id) : null)));
    })().catch(() => { if (!dead) setDistrict([]); });
    return () => { dead = true; };
  }, [key]);

  const perOf = (ds: string) => (["housing", "buildings"].includes(domainOfId(ds) ?? "") ? "homes" : "residents");
  const denOf = (x: { kind: string; id: string }, per: "homes" | "residents") => {
    const row = acs && (x.kind === "tract" || x.kind === "nta" || x.kind === "zip") ? acs[x.kind][x.id] : undefined;
    const v = acs && row ? acsValue(acs, row, per === "homes" ? "housing_units" : "population").e : null;
    return v && v >= 100 ? v : null;
  };
  const name = (x: { kind: string; id: string }) => {
    const tr = places?.tract[x.id];
    if (tr) return { title: tr[0].replace("Census tract", "Tract"), sub: places?.nta[tr[1]]?.[0] ?? tr[2] };
    if (places?.nta[x.id]) return { title: places.nta[x.id]![0], sub: places.nta[x.id]![1] };
    return { title: x.kind === "zip" ? msg.pl_zip({ id: x.id }) : x.id, sub: "" };
  };
  const idx = ids.map((x) => fr?.ids.indexOf(x.id) ?? -1), area = (i: number) => (idx[i]! >= 0 && fr ? fr.areas[idx[i]!] : undefined);
  const two = ids.length === 2, per = r.info.entry.periods[r.year] ?? String(r.year);
  const rentRow = (() => {
    const a = area(0), b = area(1);
    if (!two || a?.value == null || b?.value == null) return { diff: undefined as string | undefined, clear: true };
    const d = b.value - a.value, clear = Math.abs(d) > Math.hypot(a.moe ?? 0, b.moe ?? 0);
    return { diff: clear ? signed(d).replace(/^(\D?)/, "$1$") : "no clear difference", clear };
  })();
  const datasets = (() => {
    const seen = new Map<string, number>();
    for (const row of around) for (const [ds, [, n]] of Object.entries(row ?? {})) if (comparable(ds)) seen.set(ds, Math.max(seen.get(ds) ?? 0, n));
    return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([ds]) => ds).slice(0, 12);
  })();
  return (
    <div>
      <div {...stylex.props(s.head)}>
        <div {...stylex.props(s.ty)}>{msg.pl_cmp_title()} <button type="button" onClick={() => nav({ sel: [] }, { push: true })} {...stylex.props(s.clear)}>{msg.pl_cmp_clear()}</button></div>
        <p {...stylex.props(s.tip)}>{msg.pl_cmp_tip()}</p>
      </div>
      <div {...stylex.props(s.pad)}>
        {district.some((d) => d?.here.recent) ? (() => {
          const rows = ids.map((x, i) => { const c = district[i]?.here.recent; return { id: x.id, name: name(x).title, v: c?.[0] ?? null, m: c?.[1] ?? null, open: false }; });
          const [a, b] = [district[0], district[1]], same = two && a && b && a.puma === b.puma;
          const ca = a?.here.recent, cb = b?.here.recent, gap = two && !same && ca && cb ? cb[0]! - ca[0]! : null;
          const clearGap = gap != null && Math.abs(gap) > Math.hypot(ca![1] ?? 0, cb![1] ?? 0);
          return (
            <>
              <Intervals title={msg.pl_cmp_district_title({ year: String(district.find((d) => d)?.year ?? "") })} fmt={(v) => usd(v)} rows={rows} />
              {same ? <p {...stylex.props(s.verdict, s.unclear)}>{msg.pl_cmp_same_district()}</p>
                : gap != null ? <p {...stylex.props(s.verdict, !clearGap && s.unclear)}>{clearGap ? (gap < 0 ? msg.pl_cmp_district_lower : msg.pl_cmp_district_higher)({ name: name(ids[1]!).title, gap: usd(Math.abs(gap)) }) : msg.pl_cmp_unclear_district()}</p> : null}
            </>
          );
        })() : null}
        <Intervals title={msg.pl_area_median_rent({ period: per })} fmt={(v) => usd(v)} rows={ids.map((x, i) => { const a = area(i); return { id: x.id, name: name(x).title, v: a?.value ?? null, m: a?.moe ?? null, open: a?.top ?? false, text: a?.top ? `${usd(acsRentCap(r.year))}+` : undefined }; })} />
        {two && rentRow.diff ? <p {...stylex.props(s.verdict, !rentRow.clear && s.unclear)}>{rentRow.clear ? (rentRow.diff.startsWith("−") || rentRow.diff.startsWith("-") ? msg.pl_cmp_lower : msg.pl_cmp_higher)({ name: name(ids[1]!).title, gap: rentRow.diff.replace(/^[+−-]/, "") }) : msg.pl_cmp_unclear()}</p> : null}
        {r.lens === "change" ? (
          <Intervals title={msg.pl_area_change_since({ from: String(r.info.entry.periods[r.from] ?? r.from) })} fmt={(v) => pct(v, 0)} fmtM={(m) => msg.pl_cmp_pts({ n: String(Math.round(m)) })} zero rows={ids.map((x, i) => { const a = area(i); return { id: x.id, name: name(x).title, v: a?.change ?? null, m: a?.changeMoe ?? null, open: false, dashed: a?.change != null && !a.clear }; })} />
        ) : null}
        <CompareTrend r={r} ids={ids.map((x) => x.id)} names={ids.map((x) => name(x).title)} nav={nav} />
      </div>
      {datasets.length ? (
        <div {...stylex.props(s.scroll)}>
          <table {...stylex.props(s.table)}>
            <thead>
              <tr>
                <th {...stylex.props(s.th, s.rowh, s.yr)}>{msg.pl_lane_records()}</th>
                {ids.map((x) => <th key={x.id} {...stylex.props(s.th)}><button type="button" onClick={() => nav({ sel: [`${x.kind}:${x.id}`] }, { push: true })} {...stylex.props(s.name)}>{name(x).title}</button></th>)}
              </tr>
            </thead>
            <tbody>
              {datasets.map((ds) => {
                const raw = around.map((row) => row?.[ds]?.[1] ?? 0), year = around.map((row) => row?.[ds]?.[0]).find((y) => y);
                const p = perOf(ds), dens = ids.map((x) => denOf(x, p)), rated = dens.every((d) => d != null);
                const ns = rated ? raw.map((n, i) => (n / dens[i]!) * 1000) : raw, top = Math.max(rated ? 1e-9 : 1, ...ns);
                return (
                  <Fragment key={ds}>
                    <tr><td colSpan={ids.length + 1} {...stylex.props(s.dsRow)}><button type="button" onClick={() => nav({ layers: [ds, "boro"], cat: undefined }, { push: true })} {...stylex.props(s.ds)}>{LAYER_INFO[ds]!.name}</button></td></tr>
                    <tr>
                      <td {...stylex.props(s.td, s.rowh, s.yr)}>{rated ? (p === "homes" ? msg.pl_cmp_per_homes : msg.pl_cmp_per_residents)({ year: String(year ?? "") }) : year}</td>
                      {ns.map((n, i) => (
                        <td key={i} {...stylex.props(s.td, s.v)} title={rated ? msg.pl_cmp_records({ n: count(raw[i]!) }) : undefined}>
                          {rated ? (n < 10 ? n.toFixed(1) : count(Math.round(n))) : count(n)}
                          <i aria-hidden="true" {...stylex.props(s.cbar, n === top && ns.filter((x) => x === top).length === 1 && s.cbarTop)} style={{ width: `${(n / top) * 100}%` }} />
                        </td>
                      ))}
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      <p {...stylex.props(s.note)}>{[msg.pl_cmp_note(), datasets.length ? msg.pl_cmp_note_records() : "", datasets.length && ids.some((x) => x.kind === "zip") ? msg.pl_cmp_note_zip() : ""].filter(Boolean).join(" ")}</p>
    </div>
  );
}

// 3. CompareMost ("Williamsburg vs Bushwick")
const LIVING = new Set(["evictions", "hpdcomplaints", "litigations", "bedbugs", "noise311", "311x", "collisions", "dobviol", "trees", "childcare", "grades", "subway", "citibike", "affordable", "liquor"]);
const SHOWN_DS = new Set(["rent", ...RENTER_FACTS.map((f) => f.dataset)]);
const factPerOf = (key: string) => ([...RENTER_FACTS, ...ASKED_FACTS].find((f) => factKey(f) === key)?.per === "homes" ? msg.pl_cmpm_unit_home() : msg.pl_cmpm_unit_resident());

function askedTopic(lead: readonly MeasureRef[]) {
  const topics = Object.values(PLACE_TOPICS).filter((x) => x.key !== "rent")
    .map((t0) => ({ t: t0, at: lead.findIndex((l) => t0.measures.some((m) => m.dataset === l.dataset && m.cat === l.cat)) }))
    .filter((x) => x.at >= 0).sort((a, b) => a.at - b.at).map((x) => x.t);
  if (!topics.length) {
    const facts = lead.flatMap((l) => [...ASKED_FACTS, ...RENTER_FACTS].filter((f) => f.dataset === l.dataset && (f.cat ?? "") === (l.cat ?? "")).slice(0, 1));
    return facts.length ? { key: facts.map(factKey).join("+"), facts, ask: undefined, label: undefined, rent: false } : undefined;
  }
  const facts: FactSpec[] = topics.flatMap((t0) => t0.measures.filter((m) => lead.some((l) => l.dataset === m.dataset && m.cat === l.cat)).map((m) => RENTER_FACTS.find((f) => factKey(f) === factKey(m)) ?? { dataset: m.dataset, cat: m.cat, also: m.also, words: m.words, per: "residents" as const }));
  const k = topics[0]!.key;
  return {
    key: topics.map((t0) => t0.key).join("+"), facts, rent: lead.some((l) => l.dataset === "rent"),
    ask: k === "safety" ? (n: string) => `is ${n} safe` : k === "noise" ? (n: string) => `is ${n} noisy` : (n: string) => `rats in ${n}`,
    label: k === "safety" ? msg.pl_cmpm_is_safe : k === "noise" ? msg.pl_cmpm_is_noisy : msg.pl_cmpm_rats_in,
  };
}

export function CompareMost({ ids, lead: asked = [], boot, places, nav, ask, q, sides }: {
  ids: string[]; sides?: PlaceGroup[]; q?: string; lead?: readonly MeasureRef[]; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void;
}) {
  const name = (id: string) => places?.nta[id]?.[0] ?? id;
  const groups = useMemo(() => sides ?? (q && places ? wholeOf(q, places, ids) : undefined) ?? groupPlaces(ids, name), [ids.join(), q, places, sides]);
  const all = groups.flatMap((g) => g.ids), topic = askedTopic(asked);
  const factList = topic ? [...topic.facts, ...RENTER_FACTS.filter((f) => !topic.facts.some((t0) => factKey(t0) === factKey(f)))] : RENTER_FACTS;
  const d = useAsync(async () => {
    const [acs, rents, around] = await Promise.all([loadAcs(boot), ntaRents(boot), loadManifest(boot.root, boot.datasets, "around")]);
    const facts = acs ? await Promise.all(factList.map(async (f) => { const r = await ntaRates(boot, acs, places, f).catch(() => null); return r ? { f, period: r.period, reads: groups.map((g) => readMeasure(factKey(f), f.words, r.rows, g.ids)) } : null; })) : [];
    const rent = rents ? groups.map((g) => { const vs = g.ids.map((id) => rents.by.get(id)).filter((v): v is number => v != null); return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null; }) : undefined;
    const capped = groups.map((g) => !!rents && g.ids.some((id) => rents.capped.has(id)));
    let diffs: ReturnType<typeof differences> = [], counts: Record<string, number>[] = [], homes: (number | null)[] = [], perHome = new Set<string>();
    if (around?.profiles) {
      const [rows, ranks] = await Promise.all([Promise.all(all.map((id) => pubJson<AroundRow>(`${around.profiles}nta/${id}.json`).catch(() => ({})))), Promise.all(all.map((id) => pubJson<RankFile>(`${around.profiles}rank/nta/${id}.json`).catch(() => null)))]);
      if (ranks.every((r) => r)) {
        const at = (id: string) => all.indexOf(id);
        const merged = groups.map((g) => {
          const out: Record<string, RankCell> = {};
          for (const ds of Object.keys(ranks[at(g.ids[0]!)]!.ds)) { const cells = g.ids.map((id) => ranks[at(id)]!.ds[ds]); if (cells.every(Boolean)) out[ds] = [cells.reduce((a, c) => a + (c![1] ?? c![0]), 0) / cells.length, null, 0, null, 0]; }
          return out;
        });
        homes = groups.map((g) => { const hs = g.ids.map((id) => ranks[at(id)]!.homes); return hs.every((h) => h != null && h > 0) ? hs.reduce<number>((a, h) => a + (h ?? 0), 0) : null; });
        perHome = new Set(Object.keys(ranks[0]!.ds).filter((ds) => ranks.every((r) => r!.ds[ds]?.[1] != null)));
        counts = groups.map((g) => { const out: Record<string, number> = {}; for (const id of g.ids) for (const [ds, c] of Object.entries(rows[at(id)]!)) out[ds] = (out[ds] ?? 0) + c[1]; return out; });
        diffs = differences(merged, (ds) => LIVING.has(ds) && !SHOWN_DS.has(ds) && !factList.some((f) => f.dataset === ds) && !!LAYER_INFO[ds] && !!boot.root.datasets[ds] && !indexEntry(ds)?.archived && (indexEntry(ds)?.tier ?? 1) === 1, 6);
      }
    }
    return { rent, capped, rentPeriod: rents?.period, facts: facts.filter((x): x is NonNullable<typeof x> => !!x && x.reads.some(Boolean)), diffs, counts, homes, perHome };
  }, [all.join(), !!places, topic?.key]).data;
  const names = groups.map((g) => g.name.split("-")[0]!.trim());
  const shown = names.map((n, i) => (names.some((o, j) => j !== i && o === n) ? groups[i]!.name : n));
  const go = (ds: string, cat?: string) => nav({ layers: [ds, "boro"], sel: all.map((id) => `nta:${id}`), level: "nta", cat, rank: undefined, steps: [], query: undefined }, { push: true });
  const cols = `repeat(${groups.length}, minmax(0,1fr))`;
  const leadFacts = d && topic ? d.facts.filter((x) => topic.facts.some((t0) => factKey(t0) === factKey(x.f))) : d?.facts;
  const lead = d ? compareLead(shown, topic && !topic.rent ? undefined : d.rent, leadFacts!.map((x) => x.reads), factPerOf, topic ? andList(leadFacts!.map((x) => x.f.words)) : undefined) : undefined;
  const period = d?.facts[0]?.period;
  return (
    <Answer
      label={msg.pl_cmpm_label()}
      kick={period ? msg.pl_cmpm_kick_period({ n: String(groups.length), period }) : msg.pl_cmpm_kick({ n: String(groups.length) })}
      headline={lead ?? shown.join(" vs ")}
      lede={d === undefined ? msg.pl_cmpm_loading() : d.diffs.length ? `${msg.pl_cmpm_lede()} ${msg.pl_cmpm_lede_gaps()}` : msg.pl_cmpm_lede()}
      note={d ? `${msg.pl_cmpm_note()}${d.facts.some((x) => x.f.dataset === "rodents") ? ` ${msg.pl_cmpm_rat_note()}` : ""}` : undefined}
      next={ask ? groups.map((g, i) => ({ label: (topic?.label ?? msg.pl_cmpm_is_safe)({ name: shown[i]! }), go: () => ask((topic?.ask ?? ((n: string) => `is ${n} safe`))(g.name)) })) : undefined}
    >
      {d ? (
        <>
          <div {...stylex.props(as.head)} aria-hidden="true" style={{ gridTemplateColumns: cols }}>
            {shown.map((n) => <span key={n} {...stylex.props(as.hcol, s.mv)}>{n}</span>)}
          </div>
          <ol {...stylex.props(as.rows)} aria-label={msg.pl_cmpm_label()}>
            {d.rent && d.rent.some((v) => v != null) ? (
              <li>
                <button type="button" onClick={() => go("rent")} {...stylex.props(as.row, as.button)} style={{ gridTemplateColumns: cols }}>
                  <span {...stylex.props(as.who, s.mSpan)}>
                    <span {...stylex.props(as.name, as.strong)}>{msg.pl_cmpm_median_rent()}</span>
                    <span {...stylex.props(as.sub)}>{msg.pl_cmpm_today({ period: d.rentPeriod ?? msg.pl_cmpm_latest() })}</span>
                  </span>
                  {d.rent.map((v, i) => <span key={i} {...stylex.props(as.val, as.strong)}>{v == null ? msg.pl_ctrend_no_estimate() : `${usdNum(v)}${d.capped[i] ? "+" : ""}`}</span>)}
                </button>
                {d.rent.some((v) => v == null) ? <p {...stylex.props(as.sub, s.mNote)}>{msg.pl_cmpm_no_median({ names: andList(shown.filter((_, i) => d.rent![i] == null)) })}</p> : null}
              </li>
            ) : null}
            {d.facts.map((x) => {
              const m0 = x.reads.find((m): m is MeasureRead => !!m)!;
              return (
                <li key={factKey(x.f)}>
                  <button type="button" onClick={() => go(x.f.dataset, x.f.cat)} {...stylex.props(as.row, as.button)} style={{ gridTemplateColumns: cols }}>
                    <span {...stylex.props(as.who, s.mSpan)}>
                      <span {...stylex.props(as.name)}>{upperFirst(m0.words)}</span>
                      <span {...stylex.props(as.sub)}>{(x.f.per === "homes" ? msg.pl_cmpm_per_homes : msg.pl_cmpm_per_residents)({ typical: rateLocale(m0.city) })}</span>
                    </span>
                    {x.reads.map((m, i) => (
                      <span key={i} {...stylex.props(s.mv)}>
                        <span {...stylex.props(as.val, m?.side === "worse" && as.strong)}>{m ? rateLocale(m.rate) : "–"}</span>
                        <span {...stylex.props(as.sub)}>{m ? (m.side === "worse" ? msg.pl_cmpm_above() : m.side === "better" ? msg.pl_cmpm_below() : msg.pl_cmpm_near()) : ""}</span>
                      </span>
                    ))}
                  </button>
                </li>
              );
            })}
            {d.diffs.map((x) => {
              const per = d.perHome.has(x.ds) && d.homes.every((h) => h != null);
              return (
                <li key={x.ds}>
                  <button type="button" onClick={() => go(x.ds)} {...stylex.props(as.row, as.button)} style={{ gridTemplateColumns: cols }}>
                    <span {...stylex.props(as.who, s.mSpan)}>
                      <span {...stylex.props(as.name)}>{LAYER_INFO[x.ds]?.name ?? x.ds}</span>
                      <span {...stylex.props(as.sub)}>{per ? msg.pl_cmpm_differs_homes() : msg.pl_cmpm_differs({ n: String(Math.round(x.gap)) })}</span>
                    </span>
                    {x.pcts.map((p, i) => (
                      <span key={i} {...stylex.props(s.mv)}>
                        <span {...stylex.props(as.val, i === x.hi && as.strong)}>{per ? rateLocale(((d.counts[i]?.[x.ds] ?? 0) * 1000) / d.homes[i]!) : count(d.counts[i]?.[x.ds] ?? 0)}</span>
                        <span {...stylex.props(as.sub)}>{msg.pl_cmpm_ord({ n: Math.round(p) })}</span>
                      </span>
                    ))}
                  </button>
                </li>
              );
            })}
          </ol>
        </>
      ) : null}
    </Answer>
  );
}

const s = stylex.create({
  pad: { paddingInline: "20px" },
  iv: { margin: 0, paddingBlock: "10px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  ivTitle: { fontSize: t.sm, color: color.fg3, marginBottom: "6px" },
  ivRow: { display: "grid", gridTemplateColumns: "96px minmax(0,1fr) 72px", alignItems: "center", columnGap: "12px", minHeight: "30px" },
  ivName: { fontSize: t.sm, color: color.fg2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  ivTrack: { position: "relative", height: "14px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  ivZero: { position: "absolute", top: "-4px", bottom: "-4px", width: "1px", backgroundColor: color.rule2 },
  ivWhisk: { position: "absolute", top: "6px", height: "2px", backgroundColor: color.fg3 },
  ivDashed: { backgroundColor: "transparent", backgroundImage: `repeating-linear-gradient(90deg, ${color.fg3} 0 3px, transparent 3px 5px)` },
  ivDot: { position: "absolute", top: "3px", width: "8px", height: "8px", marginLeft: "-4px", borderRadius: "50%", cornerShape: "round", backgroundColor: color.fg },
  ivDotOpen: { backgroundColor: color.panel, boxShadow: `inset 0 0 0 1.5px ${color.fg}` },
  ivVal: { textAlign: "right", fontSize: t.md, color: color.fg, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  verdict: { margin: "0 0 8px", fontSize: t.sm, color: color.fg2, lineHeight: 1.45 },
  dsRow: { paddingTop: "8px", paddingBottom: 0 },
  yr: { fontSize: t.xs, color: color.fg3, width: "44px" },
  cbar: { display: "block", height: "2px", marginTop: "3px", marginLeft: "auto", backgroundColor: color.rule2 },
  cbarTop: { backgroundColor: color.fg3 },
  head: { paddingTop: "18px", paddingInline: "20px", paddingBottom: "6px" },
  ty: { fontSize: t.sm, color: color.fg3, display: "flex", justifyContent: "space-between" },
  clear: { borderWidth: 0, backgroundColor: "transparent", padding: 0, fontSize: t.sm, color: { default: color.fg3, ":hover": color.fg }, cursor: "pointer" },
  tip: { margin: "4px 0 0", fontSize: t.sm, color: color.fg3 },
  scroll: { overflowX: "auto", paddingInline: "20px" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: t.md },
  th: { textAlign: "right", verticalAlign: "bottom", fontWeight: t.w400, paddingBlock: "8px", paddingLeft: "10px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2 },
  rowh: { textAlign: "left", paddingLeft: 0, color: color.fg2 },
  name: { borderWidth: 0, backgroundColor: "transparent", padding: 0, color: { default: color.fg, ":hover": color.ice }, fontSize: t.md, fontWeight: t.w500, cursor: "pointer", textAlign: "right" },
  sub: { display: "block", fontSize: t.xs, color: color.fg3, fontWeight: t.w400 },
  td: { paddingBlock: "6px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, verticalAlign: "top" },
  v: { textAlign: "right", fontVariantNumeric: "tabular-nums", paddingLeft: "10px", color: color.fg, whiteSpace: "nowrap" },
  unclear: { color: color.fg3, fontSize: t.sm, whiteSpace: "normal" },
  ds: { borderWidth: 0, backgroundColor: "transparent", padding: 0, textAlign: "left", fontSize: t.md, color: { default: color.fg2, ":hover": color.fg }, cursor: "pointer" },
  note: { margin: 0, paddingInline: "20px", paddingBlock: "10px 16px", fontSize: t.sm, color: color.fg3, lineHeight: 1.45 },
  mv: { display: "grid", rowGap: "1px", textAlign: "end", minWidth: 0 },
  mSpan: { gridColumn: "1 / -1" },
  mNote: { whiteSpace: "normal", margin: 0, paddingBlockEnd: "7px", paddingInline: "2px" },
  tKey: { display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: "14px", rowGap: "4px", marginBottom: "10px", fontSize: t.sm, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  tWhen: { color: color.fg, fontWeight: t.w500, flexBasis: "100%" },
  tItem: { display: "inline-flex", alignItems: "baseline", gap: "6px", minWidth: 0, maxWidth: "100%" },
  tName: { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "120px" },
  tVal: { color: color.fg, fontWeight: t.w500 },
  tSw: { alignSelf: "center", flexShrink: 0, overflow: "visible" },
  tSwLine: { stroke: color.fg, strokeWidth: 1.5 },
  tPlot: { position: "relative", height: `${TH}px`, marginLeft: "44px", marginBottom: "4px" },
  tSvg: { display: "block", overflow: "visible" },
  tGrid: { stroke: color.rule, strokeWidth: 1 },
  tBand: { fill: color.fg, opacity: 0.08 },
  tLine: { fill: "none", stroke: color.fg, strokeWidth: 1.5, strokeLinejoin: "round" },
  tLineRest: { stroke: color.fg2 },
  tCursor: { stroke: color.fg3, strokeWidth: 1, strokeDasharray: "2 2" },
  tYl: { position: "absolute", left: "-44px", width: "38px", textAlign: "right", fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  tXl: { position: "absolute", bottom: 0, transform: "translateX(-50%)", fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  tXlOn: { color: color.fg },
  tHit: { position: "absolute", inset: `0 0 ${PAD_B}px 0`, cursor: "crosshair", touchAction: "pan-y", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "4px" },
  tNote: { margin: "8px 0 0", fontSize: t.sm, color: color.fg3, lineHeight: 1.45 },
  tDot: { position: "absolute", width: "5px", height: "5px", marginLeft: "-2.5px", marginTop: "-2.5px", borderRadius: "50%", cornerShape: "round", backgroundColor: color.fg2, pointerEvents: "none" },
  tDotOn: { width: "7px", height: "7px", marginLeft: "-3.5px", marginTop: "-3.5px", backgroundColor: color.fg },
  tDotTop: { backgroundColor: color.panel, boxShadow: `inset 0 0 0 1.5px ${color.fg2}` },
  sk: { height: "220px", backgroundColor: color.raise, marginBlock: "10px" },
});
