// Time & trend answer panels unified on AnswerKit + shared cube/monthly loaders:
// ChangeSince, MonthChanged, NightNoise, PlaceTrend, RentSeason, YearPeak, and YearToDate.
import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { acsValue, count, CubeFlag, NO_VALUE, type Cube, type EntityRef } from "@bludhaven/schema";
import { blockOf, type BlockFile } from "@bludhaven/schema/building";
import { indexEntry, LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../../lib/boot";
import { addressWords } from "../../../lib/addressWords";
import { moved, mostMoved, type Moved } from "../../../lib/changeSince";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../../lib/data";
import { intlLocale } from "../../../lib/i18n";
import { lowerName } from "../../../lib/lowerName";
import { median } from "../../../lib/math";
import { cubeYears, fullMonth, fullYears, measureKey, monthShift, yearToDate, type Boro, type MonthlyFile, type MonthlyIndex, type MonthShift } from "../../../lib/monthly";
import { monthlyFile } from "../../../lib/monthlyFile";
import { lastFullYear, nightCall, nightShare, percentBelow, type NoiseHour } from "../../../lib/nightNoise";
import { groupName } from "../../../lib/ntaName";
import { signedPct, usd } from "../../../lib/num";
import { rateText } from "../../../lib/per";
import { placementWords } from "../../../lib/placement";
import { placeTrend, type Step } from "../../../lib/placeTrend";
import type { RankFile } from "../../../lib/profile";
import { pubJson } from "../../../lib/pub";
import { railScale } from "../../../lib/rail";
import { loadAcs, ratesPer } from "../../../lib/rates";
import { CITY_SEASON, monthName as seasonMonth, seasonHeadline, seasonRead } from "../../../lib/rentSeasons";
import { upperFirst } from "../../../lib/titleCase";
import type { Nav } from "../../shell/Workspace";
import { Answer, cellAt, loadCubeSlice, ntaName, num, Rail, RankedList, s, sumCube } from "../Answer";
import { Spark } from "../Dossier";
import { m as msg } from "../../../paraglide/messages.js";

export type NoisePlace = { kind: "lot" | "tract" | "nta"; ids: string[] };
export type TrendLevel = "tract" | "nta" | "zip";

const st = stylex.create({ span: { gridColumn: "1 / -1" } });
const pc = (v: number) => `${Math.round(v * 100)}%`;
const MARK = "\u0001";
const ymLong = (ym: string) => new Intl.DateTimeFormat(intlLocale(), { month: "long", year: "numeric", timeZone: "UTC" }).format(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1));
const monLong = (n: number) => new Intl.DateTimeFormat(intlLocale(), { month: "long", timeZone: "UTC" }).format(Date.UTC(2000, n - 1, 1));
const dirOf = (x: Pick<Step, "pct" | "clear">) => (!x.clear ? "level" : x.pct > 0 ? "up" : "down");
const cubeCol = (c: Cube, year: number, scale: number) => Array.from(c.years.find((y) => y.year === year)?.value ?? [], (v) => (v === NO_VALUE ? 0 : v * scale));
const signed1 = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`;

function SparkRows({ cols, rows }: { cols: string; rows: { key: string; title: ReactNode; sub: ReactNode; strong?: boolean; spark: ReactNode; val: ReactNode; valSub?: ReactNode; onClick: () => void }[] }) {
  if (!rows.length) return null;
  return (
    <ol {...stylex.props(s.rows)}>
      {rows.map((r) => (
        <li key={r.key}>
          <button type="button" onClick={r.onClick} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: cols }}>
            <span {...stylex.props(s.name, r.strong && s.strong, st.span)}>{r.title}</span>
            <span {...stylex.props(s.sub)}>{r.sub}</span>
            {r.spark}
            {r.valSub ? <span {...stylex.props(s.cell)}><span {...stylex.props(s.val, r.strong && s.strong)}>{r.val}</span><span {...stylex.props(s.sub, s.end)}>{r.valSub}</span></span>
              : <span {...stylex.props(s.val, r.strong && s.strong)}>{r.val}</span>}
          </button>
        </li>
      ))}
    </ol>
  );
}

interface ChangeRow extends Moved { place: (number | null)[]; city: (number | null)[]; rent?: boolean; capped?: boolean; placed?: string }

export function ChangeSince({ id, from, boot, places, nav, ask }: { id: string; from?: number; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const ids = id.split("+");
  const d = useAsync(async () => {
    if (!places) return undefined;
    const now = new Date().getFullYear(), start = from ?? now - 15;
    const am = await loadManifest(boot.root, boot.datasets, "around");
    const rank = am?.profiles ? await pubJson<RankFile>(`${am.profiles}rank/nta/${ids[0]}.json`).catch(() => null) : null;
    const dss = Object.keys(rank?.ds ?? {}).filter((ds) => !!LAYER_INFO[ds] && !!boot.root.datasets[ds] && !indexEntry(ds)?.archived && (indexEntry(ds)?.tier ?? 1) === 1);
    const rows = await Promise.all(dss.map(async (ds): Promise<ChangeRow | undefined> => {
      const sl = await loadCubeSlice(boot, ds, `${ds}.nta.2020`).catch(() => null);
      if (!sl || sl.entry.unit !== "count") return undefined;
      const pos = ids.map((x) => sl.ids.indexOf(x)).filter((i) => i >= 0);
      if (!pos.length) return undefined;
      const years = sl.cube.years.map((y) => y.year).filter((y) => y >= start - 2);
      const place = years.map((y) => sumCube(sl.cube, y, pos, sl.scale)), city = years.map((y) => sumCube(sl.cube, y, null, sl.scale) || null);
      const full = years.filter((y, i) => y < now && city[i] != null);
      const r = full.length ? moved(ds, { years, place, city }, start, full[full.length - 1]!) : undefined;
      if (!r) return undefined;
      const sp = years.map((y, i) => [y, i] as const).filter(([y]) => y >= r.from && y <= r.to);
      return { ...r, place: sp.map(([, i]) => place[i]!), city: sp.map(([, i]) => city[i]!), placed: placementWords(sl.man.quality, r.from, r.to, LAYER_INFO[ds]?.name ?? ds) };
    }));
    const top = mostMoved(rows) as ChangeRow[];
    let rent: ChangeRow | undefined;
    const rm = await loadManifest(boot.root, boot.datasets, "rent"), re = rm?.cubes["acs5.tract.2020"], rp = re?.series["real-all"];
    if (re && rp) {
      const [tids, rc] = await Promise.all([loadIds(re.ids), loadCube(rp)]);
      const mine = new Set(tids.map((t, i) => (ids.includes(places.tract[t]?.[1] ?? "") ? i : -1)).filter((i) => i >= 0));
      const ys = rc.years.map((y) => y.year).filter((y) => y >= start), pl: (number | null)[] = [], ci: (number | null)[] = [];
      let capped = 0;
      for (const y of ys) {
        const all: number[] = [], here: number[] = [], yf = rc.years.find((x) => x.year === y)!.flags;
        tids.forEach((_, i) => {
          const v = cellAt(rc, y, i, re.scale ?? 1);
          if (v == null) return;
          all.push(v);
          if (mine.has(i)) { here.push(v); if (y === ys[ys.length - 1] && yf[i]! & CubeFlag.topCoded) capped++; }
        });
        pl.push(here.length ? median(here) : null); ci.push(all.length ? median(all) : null);
      }
      const p0 = pl[0], p1 = pl[pl.length - 1], c0 = ci[0], c1 = ci[ci.length - 1];
      if (ys.length >= 2 && p0 && p1 && c0 && c1) {
        rent = { ds: "rent", from: ys[0]!, to: ys[ys.length - 1]!, p0, p1, c0, c1, pc: (p1 / p0 - 1) * 100, cc: (c1 / c0 - 1) * 100, rel: (p1 / p0) / (c1 / c0), place: pl, city: ci, rent: true, capped: capped * 2 >= mine.size };
        const per = re.periods ?? {};
        return { rows: top, rent, considered: rows.filter(Boolean).length, start, rentFrom: per[String(rent.from)] ?? String(rent.from), rentTo: per[String(rent.to)] ?? String(rent.to) };
      }
    }
    return { rows: top, rent, considered: rows.filter(Boolean).length, start, rentFrom: "", rentTo: "" };
  }, [id, from, !!places]).data;
  const name = ntaName(places, ids[0]!).replace(/\s*\(.*\)$/, "");
  const dsName = (ds: string) => (ds === "rent" ? msg.pl_change_rent() : LAYER_INFO[ds]?.name ?? ds);
  const go = (ds: string) => nav({ layers: [ds, "boro"], sel: ids.map((x) => `nta:${x}`), level: "nta", lens: ds === "rent" ? "change" : undefined, rank: undefined, steps: [], query: undefined }, { push: true });
  const lead = d?.rows[0], all = d ? [...(d.rent ? [d.rent] : []), ...d.rows] : [];
  return (
    <Answer
      label={msg.pl_change_label({ name, year: String(d?.start ?? from ?? "") })}
      kick={d ? msg.pl_change_kick({ n: String(all.length), name }) : msg.pl_change_kick_loading({ name })}
      headline={d && (d.rent || lead) ? (() => {
        const rent = d.rent ? { name, p0: usd(d.rent.p0), p1: usd(d.rent.p1), pc: signedPct(d.rent.pc), cc: signedPct(d.rent.cc) } : undefined;
        const mv = lead ? { ds: lowerName(dsName(lead.ds)), a: num(lead.p0), b: num(lead.p1), lpc: signedPct(lead.pc), lcc: signedPct(lead.cc) } : undefined;
        return rent && mv ? msg.pl_change_headline_both({ ...rent, ...mv }) : rent ? msg.pl_change_headline_rent(rent) : msg.pl_change_headline_most({ name, ...mv! });
      })() : msg.pl_change_how({ name })}
      lede={d === undefined ? msg.pl_change_loading() : !all.length ? msg.pl_change_none()
        : <>{all.filter((x) => x.placed).map((x) => <strong key={x.ds}>{x.placed} </strong>)}{msg.pl_change_lede({ n: String(d.considered) })}{d.rent ? ` ${msg.pl_change_lede_rent({ from: d.rentFrom, to: d.rentTo })}` : ""}</>}
      note={d ? msg.pl_change_note() : undefined}
      next={ask ? [{ label: msg.pl_change_next_all({ name }), go: () => nav({ sel: ids.map((x) => `nta:${x}`), query: { op: "profile", entities: [{ kind: "nta", id: ids[0]! }], measures: [{ preset: "all" }], time: { kind: "latest" }, norm: { kind: "per", denominator: "homes" } } }, { push: true }) }, { label: msg.pl_gent_label(), go: () => ask("which neighborhoods are gentrifying") }] : undefined}
    >
      <SparkRows cols="minmax(0,1fr) 64px 72px" rows={all.map((r, i) => ({
        key: r.ds, strong: i === 0, onClick: () => go(r.ds),
        title: !r.rent && d && r.from !== d.start ? msg.pl_change_from({ name: dsName(r.ds), year: String(r.from) }) : dsName(r.ds),
        sub: r.rent ? (r.capped ? msg.pl_change_rent_capped({ a: usd(r.p0), b: usd(r.p1) }) : `${usd(r.p0)} → ${usd(r.p1)}`) : msg.pl_change_a_year({ a: num(r.p0), b: num(r.p1) }),
        spark: <Spark values={r.place} typical={r.city.map((v) => (v == null ? null : v * (r.p0 / r.c0)))} />,
        val: signedPct(r.pc), valSub: msg.pl_change_city({ pc: signedPct(r.cc) }),
      }))} />
    </Answer>
  );
}

export function MonthChanged({ boot, nav, ask }: { boot: Boot; nav: Nav; ask?: (q: string) => void }) {
  const SHOWN = 12, Z = 3;
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "monthly");
    if (!m?.files?.index || !m.files.ds) return null;
    const idx = await pubJson<MonthlyIndex>(m.files.index);
    const rows = (await Promise.all(idx.datasets.map(async (x) => {
      const f = await pubJson<MonthlyFile>(`${m.files!.ds}${x.dataset}.json`).catch(() => null), lane = f?.measures[f.primary]?.city;
      const r = f && lane ? monthShift(f.primary, f.months, lane, fullMonth(f.last_full, f.watermark)) : undefined;
      return r ? { ...r, ds: x.dataset, name: x.name } : undefined;
    }))).filter((r): r is MonthShift & { ds: string; name: string } => !!r);
    const shifted = rows.filter((r) => Math.abs(r.z) >= Z).sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
    return { rows: shifted, considered: rows.length, month: [...new Set(rows.map((r) => r.month))].sort().at(-1) };
  }, []).data;
  const shown = d?.rows.slice(0, SHOWN) ?? [], top = shown[0];
  return (
    <Answer
      label={msg.pl2_mc_label()}
      kick={d?.month ? msg.pl2_mc_kick_month({ month: ymLong(d.month) }) : msg.pl2_mc_kick()}
      headline={top && d ? `${msg.pl2_mc_top({ name: top.name, n: count(Math.round(top.n)), month: ymLong(top.month), typical: count(Math.round(top.typical)), pc: signedPct((top.ratio - 1) * 100) })} ${msg.pl2_mc_moved({ count: d.rows.length, n: String(d.rows.length), total: String(d.considered) })}`
        : d ? msg.pl2_mc_none({ total: String(d.considered) }) : msg.pl2_mc_title()}
      lede={d === undefined ? msg.pl2_mc_reading() : d === null ? msg.pl2_mc_unpublished() : msg.pl2_mc_lede({ z: String(Z) })}
      note={d ? msg.pl2_mc_note() : undefined}
      next={ask ? [{ label: msg.pl2_mc_next(), go: () => ask("what's the weirdest pattern in the data") }] : undefined}
    >
      <SparkRows cols="minmax(0,1fr) 64px 56px" rows={shown.map((r, i) => ({
        key: r.ds, strong: i === 0, onClick: () => nav({ layers: [r.ds, "boro"], rank: undefined, steps: [], query: undefined }, { push: true }), title: r.name,
        sub: msg.pl2_mc_row({ month: upperFirst(ymLong(r.month)), n: count(Math.round(r.n)), typical: count(Math.round(r.typical)) }),
        spark: <Spark values={r.recent} />, val: signedPct((r.ratio - 1) * 100),
      }))} />
    </Answer>
  );
}

export function NightNoise({ at, hour = "night", boot, places, nav, ask }: { at: NoisePlace; hour?: NoiseHour; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const day = hour === "day";
  const d = useAsync(async () => {
    const level: "tract" | "nta" = at.kind === "nta" ? "nta" : "tract";
    let mine = at.ids, address: string | null = null;
    if (at.kind === "lot") {
      const bm = await loadManifest(boot.root, boot.datasets, "buildings");
      const lot = (bm?.files?.lots ? await pubJson<BlockFile>(`${bm.files.lots}${blockOf(at.ids[0]!)}.json`).catch(() => null) : null)?.lots[at.ids[0]!];
      if (!lot?.t) return null;
      mine = [lot.t]; address = lot.a;
    }
    const [sn, sd, acs] = await Promise.all([loadCubeSlice(boot, "noise311", `noise311.${level}.2020.night`), loadCubeSlice(boot, "noise311", `noise311.${level}.2020.day`), loadAcs(boot)]);
    if (!sn || !sd) return null;
    const pos = mine.map((k) => sn.ids.indexOf(k)).filter((i) => i >= 0), years = sn.cube.years.map((y) => y.year), y = lastFullYear(years, sn.entry.periods);
    if (!pos.length || y == null) return null;
    const at_ = (a: number[]) => pos.reduce((acc, i) => acc + (a[i] ?? 0), 0), sum = (a: number[]) => a.reduce((acc, v) => acc + v, 0);
    const ys = years.filter((x) => x <= y), night = cubeCol(sn.cube, y, sn.scale), dayCol = cubeCol(sd.cube, y, sd.scale);
    const [ca, sa, asked] = day ? [sd.cube, sd.scale, dayCol] : [sn.cube, sn.scale, night];
    const rates = acs ? ratesPer(acs, level, "residents", sn.ids.map((k, j) => ({ id: k, v: asked[j] ?? 0 }))) : [];
    const pop = acs ? mine.reduce((acc, k) => acc + (acsValue(acs, acs[level][k], "population").e ?? 0), 0) : 0;
    const rate = pop >= 500 ? Math.round((at_(asked) * 10000) / pop) / 10 : undefined, values = rates.map((r) => r.v);
    return {
      level, ids: mine, address, year: y, night: at_(night), day: at_(dayCol), cityNight: sum(night), cityDay: sum(dayCol), rate,
      below: rate != null ? percentBelow(values, rate) : undefined, typical: values.length ? values.slice().sort((a, b) => a - b)[values.length >> 1] : undefined,
      scale: railScale(values), places: values.length, series: ys.map((x) => at_(cubeCol(ca, x, sa))), citySeries: ys.map((x) => sum(cubeCol(ca, x, sa))),
    };
  }, [at.kind, at.ids.join(), hour]).data;
  const pName = d ? (d.level === "nta" ? groupName(d.ids.map((k) => ntaName(places, k))) : places?.tract[d.ids[0]!]?.[0] ?? msg.pl2_tract({ id: d.ids[0]! })) : "";
  const where = d?.address ? msg.pl2_nn_tract_of({ address: addressWords(d.address) }) : pName;
  const shareAt = (n: number, dd: number) => { const v = nightShare(n, dd); return v == null ? null : day ? 1 - v : v; };
  const share = d ? shareAt(d.night, d.day) : null, cityShare = d ? shareAt(d.cityNight, d.cityDay) : null;
  const t = day
    ? { label: msg.pl2_nd_label, kick: msg.pl2_nd_kick, headline: msg.pl2_nd_headline, headlineRate: msg.pl2_nd_headline_rate, lede: msg.pl2_nd_lede, share: msg.pl2_nd_share, big: msg.pl2_nd_big }
    : { label: msg.pl2_nn_label, kick: msg.pl2_nn_kick, headline: msg.pl2_nn_headline, headlineRate: msg.pl2_nn_headline_rate, lede: msg.pl2_nn_lede, share: msg.pl2_nn_share, big: msg.pl2_nn_big };
  const grain = msg.pl2_nn_grain({ level: d?.level ?? "tract" }), k = d && d.citySeries[0] ? (d.series[0] ?? 0) / d.citySeries[0] : 0;
  const go = (cat: NoiseHour) => d && nav({ layers: ["noise311", "boro"], sel: d.ids.map((x) => `${d.level}:${x}`), level: d.level, cat, rank: undefined, steps: [], query: undefined }, { push: true });
  return (
    <Answer
      label={t.label()} kick={t.kick({ level: d?.level ?? "place" })}
      headline={d ? upperFirst(d.rate != null ? t.headlineRate({ call: nightCall(d.rate, d.typical, d.below ?? 0, hour), where, n: count(day ? d.day : d.night), year: String(d.year), rate: rateText(d.rate), p: String(Math.round(d.below ?? 0)), grain }) : t.headline({ where, n: count(day ? d.day : d.night), year: String(d.year) })) : t.label()}
      lede={d === undefined ? msg.pl2_nn_reading() : d === null ? msg.pl2_nn_unpublished() : [t.lede({ year: String(d.year), place: pName, own: d.address ? "yes" : "no", vs: d.places && d.rate != null ? "yes" : "no", n: count(d.places), grain }), ...(share != null && cityShare != null ? [t.share({ share: pc(share), city: pc(cityShare) })] : [])].join(" ")}
      note={d ? [...(day ? [msg.pl2_nd_split()] : []), msg.pl2_nn_note(), ...(d.level === "tract" ? [msg.pl2_nn_note_tract()] : [])].join(" ") : undefined}
      next={ask ? (at.kind === "lot" ? [{ label: msg.pl2_nn_next_work(), go: () => ask("is there construction planned next door") }, { label: msg.pl2_nn_next_rent(), go: () => ask("is this a good building to rent in") }] : d?.level === "nta" ? [{ label: msg.pl2_how_changed({ name: pName }), go: () => ask(`how has ${pName} changed`) }] : undefined) : undefined}
    >
      {d ? (
        <>
          {d.rate != null ? (
            <>
              <p {...stylex.props(s.big)}>{(([a, b]) => <>{a}<span {...stylex.props(s.bigV)}>{rateText(d.rate)}</span>{b}</>)(t.big({ level: d.level, rate: MARK, typical: d.typical != null ? rateText(d.typical) : "–" }).split(MARK))}</p>
              <span {...stylex.props(s.railWide)}><Rail scale={d.scale} value={d.rate} strong title={msg.pl2_nn_rail({ rate: rateText(d.rate), pctile: Math.round(d.below ?? 0), grain })} /></span>
            </>
          ) : null}
          <RankedList numbered={false} cols="minmax(0,1fr) 64px 84px" items={(day ? (["day", "night"] as const) : (["night", "day"] as const)).map((h, i) => ({
            key: h, onClick: () => go(h), strong: i === 0, name: h === "night" ? msg.pl2_nn_at_night() : msg.pl2_nn_by_day(),
            sub: i === 0 && d.series.length > 1 ? msg.pl2_nn_from({ n: count(d.series[0]!), year: String(d.year - d.series.length + 1) }) : h === "night" ? msg.pl2_nn_night_hours() : msg.pl2_nn_day_hours(),
            extra: i === 0 ? <Spark values={d.series} typical={d.citySeries.map((v) => v * k)} /> : <span />,
            cells: [{ val: count(h === "day" ? d.day : d.night), sub: share != null ? msg.pl2_nn_of_timed({ share: pc(i === 0 ? share : 1 - share) }) : undefined, strong: i === 0 }],
          }))} />
        </>
      ) : null}
    </Answer>
  );
}

export function PlaceTrend({ level, ids, dataset, cat, boot, places, nav, ask }: { level: TrendLevel; ids: string[]; dataset: string; cat?: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const sl = await loadCubeSlice(boot, dataset, `${dataset}.${level}.2020${cat ? `.${cat}` : ""}`);
    if (!sl || sl.entry.unit !== "count") return null;
    const pos = ids.map((x) => sl.ids.indexOf(x)).filter((i) => i >= 0), years = sl.cube.years.map((y) => y.year), last = lastFullYear(years, sl.entry.periods);
    if (!pos.length || last == null) return null;
    const t = placeTrend(years, years.map((y) => sumCube(sl.cube, y, pos, sl.scale)), years.map((y) => sumCube(sl.cube, y, null, sl.scale)), last);
    const partial = years.find((y) => y > last), sp = t?.steps[t.steps.length - 1];
    return t ? { ...t, placed: sp ? placementWords(sl.man.quality, sp.from, sp.to) : undefined, partialLabel: partial != null ? sl.entry.periods?.[String(partial)] : undefined, partialN: partial != null ? sumCube(sl.cube, partial, pos, sl.scale) : undefined } : null;
  }, [level, ids.join(), dataset, cat]).data;
  const name = level === "nta" ? groupName(ids.map((k) => ntaName(places, k))) : level === "zip" ? msg.pl2_zip({ id: ids[0]! }) : places?.tract[ids[0]!]?.[0] ?? msg.pl2_tract({ id: ids[0]! });
  const what = `${LAYER_INFO[dataset]?.name ?? dataset}${cat ? ` (${cat.replace(/[-_]/g, " ")})` : ""}`, one = d?.steps[0], three = d?.steps[1];
  const go = () => nav({ layers: [dataset, "boro"], sel: ids.map((k) => `${level}:${k}`), level, cat, rank: undefined, steps: [], query: undefined }, { push: true });
  const rows = d ? d.years.map((y, i) => ({ y, n: d.here[i]!, prev: i ? d.here[i - 1]! : null })).slice(-8).reverse() : [], k = d && d.city[0] ? d.here[0]! / d.city[0] : 0;
  return (
    <Answer
      label={msg.pl2_pt_label({ what, name })} kick={msg.pl2_pt_kick({ what, level })}
      headline={one ? msg.pl2_pt_headline({ what, name, dir: dirOf(one), to: String(one.to), now: count(one.b), before: count(one.a), pc: signedPct(one.pct), city: one.city != null ? "yes" : "no", cityPc: one.city != null ? signedPct(one.city) : "", three: three ? dirOf(three) : "none", pc3: three ? signedPct(three.pct) : "" }) : msg.pl2_pt_title({ what, name })}
      lede={d === undefined ? msg.pl2_pt_reading() : d === null ? msg.pl2_pt_none({ what }) : <>{d.placed ? <><strong>{d.placed}</strong> </> : null}{msg.pl2_pt_lede()}{d.partialLabel && d.partialN != null ? ` ${msg.pl2_pt_partial({ period: d.partialLabel, n: count(d.partialN) })}` : ""}</>}
      note={d ? msg.pl2_pt_note() : undefined}
      next={ask ? [{ label: msg.pl2_how_changed({ name }), go: () => ask(`how has ${name} changed`) }, { label: msg.pl2_everything_about({ name }), go: () => nav({ sel: ids.map((x) => `${level}:${x}`), query: { op: "profile", entities: [{ kind: level, id: ids[0]! }], measures: [{ preset: "all" }], time: { kind: "latest" }, norm: { kind: "per", denominator: "homes" } } }, { push: true }) }] : undefined}
    >
      {d ? (
        <>
          <p {...stylex.props(s.big)}><span {...stylex.props(s.bigV)}>{count(d.here[d.here.length - 1]!)}</span> {msg.pl2_pt_in_year({ year: String(d.last) })} <Spark values={d.here} typical={d.city.map((v) => v * k)} w={96} h={20} /></p>
          <RankedList numbered={false} cols="minmax(0,1fr) 72px 56px" items={rows.map((r, i) => ({ key: String(r.y), name: r.y, onClick: go, cells: [{ val: count(r.n), strong: i === 0 }, { val: r.prev ? signedPct((r.n / r.prev - 1) * 100) : "" }] }))} />
        </>
      ) : null}
    </Answer>
  );
}

export function RentSeason({ at, q, places, ask }: { at: EntityRef[]; q?: string; places: Places | undefined; ask?: (q: string) => void }) {
  const ntas = at.filter((e) => e.kind === "nta").map((e) => e.id), names = ntas.map((id) => ntaName(places, id));
  const boro = at[0]?.kind === "borough" ? places?.borough[at[0].id]?.[0] : ntas[0] ? places?.nta[ntas[0]]?.[1] : undefined;
  const asked = names.length ? names[0]!.replace(/\s*\(.*\)$/, "") : at[0]?.kind === "borough" ? boro : undefined;
  const read = seasonRead(names, boro, q), fallback = asked && read.from !== "place" && asked !== read.where;
  const rows = [
    { key: "lo", name: msg.pl2_rs_cheapest(), sub: read.from === "place" ? msg.pl2_rs_avg_place() : msg.pl2_rs_avg_where({ where: read.where }), val: upperFirst(seasonMonth(read.lo)) },
    read.hi ? { key: "hi", name: msg.pl2_rs_against({ month: seasonMonth(read.hi) }), sub: msg.pl2_rs_priciest(), val: signed1(read.gap) } : { key: "hi", name: msg.pl2_rs_winter(), sub: msg.pl2_rs_vs_summer(), val: signed1(read.gap) },
    ...(read.won != null && read.years ? [{ key: "won", name: msg.pl2_rs_won(), sub: read.from === "city" ? msg.pl2_rs_won_city() : msg.pl2_rs_won_place(), val: msg.pl2_n_of({ n: String(read.won), total: String(read.years) }) }] : []),
    ...(read.from !== "city" ? [{ key: "city", name: msg.pl2_rs_city(), sub: msg.pl2_rs_lo_hi({ lo: seasonMonth(CITY_SEASON.lo), hi: seasonMonth(CITY_SEASON.hi) }), val: signed1(-CITY_SEASON.gap) }] : []),
  ];
  return (
    <Answer
      label={msg.pl2_rs_label()} kick={msg.pl2_rs_kick({ where: read.where })}
      headline={fallback && asked ? `${msg.pl2_rs_fallback({ asked, where: read.where })} ${seasonHeadline(read)}` : seasonHeadline(read)}
      lede={msg.pl2_rs_lede()} note={msg.pl2_rs_note()}
      next={ask && asked ? [{ label: msg.pl2_rs_expensive({ asked }), go: () => ask(`is ${asked} expensive`) }, { label: msg.pl2_everything_about({ name: asked }), go: () => ask(`everything about ${asked}`) }] : undefined}
    >
      <RankedList numbered={false} cols="minmax(0,1fr) auto" ariaLabel={msg.pl2_rs_by_season()} items={rows.map((x) => ({ key: x.key, name: x.name, sub: x.sub, wrapSub: true, cells: [{ val: x.val, strong: true }] }))} />
    </Answer>
  );
}

export function YearPeak({ dataset, cat, boro, where, range, boot, nav }: { dataset: string; cat?: string; boro?: Boro; where: string; range?: { from: number; to?: number }; boot: Boot; nav: Nav }) {
  const d = useAsync(async () => {
    const f = await monthlyFile(boot, dataset), key = f && measureKey(f, cat, true), meas = key ? f.measures[key] : undefined;
    const series = meas && (boro ? meas.borough?.[boro] : meas.city);
    let got = f && meas && series ? { years: fullYears(f.months, series, fullMonth(f.last_full, f.watermark)), name: f.name, label: key === f.primary ? "" : meas.label } : null;
    if (!got) {
      const sl = await loadCubeSlice(boot, dataset, `${dataset}.nta.2020${cat ? `.${cat}` : ""}`);
      const last = sl?.entry.unit === "count" ? lastFullYear(sl.cube.years.map((y) => y.year), sl.entry.periods) : null;
      if (sl && last != null) {
        const label = cat ? ((sl.man.headline as { categories?: { key: string; label: string }[] } | undefined)?.categories?.find((x) => x.key === cat)?.label ?? cat) : "";
        got = { years: cubeYears(sl.cube, sl.ids, last, sl.scale, boro), name: (LAYER_INFO as Record<string, { name: string } | undefined>)[dataset]?.name ?? dataset, label };
      }
    }
    if (!got?.years.length) return null;
    const on = { first: got.years[0]!.year, last: got.years[got.years.length - 1]!.year };
    const years = range ? got.years.filter((y) => y.year >= range.from && y.year <= (range.to ?? Infinity)) : got.years;
    const peak = years.length ? years.reduce((a, b) => (b.n > a.n ? b : a)) : undefined;
    return { years, on, peak, name: got.name, label: got.label, scale: railScale(years.length ? years.map((x) => x.n) : [0]) };
  }, [dataset, cat, boro, range?.from, range?.to]).data;
  const what = d ? lowerName(d.label ? `${d.label} ${d.name.replace(/\s+by\s+[\p{L}\s]+$/u, "")}` : d.name) : "";
  const place = where === "Bronx" ? msg.pl2_the_bronx() : where, rows = d ? [...d.years].reverse().slice(0, range ? 40 : 10) : [], peak = d?.peak;
  const early = d && range && range.from < d.on.first ? msg.pl2_peak_starts({ first: String(d.on.first), from: String(range.from), before: String(d.on.first - 1) }) : "";
  return (
    <Answer
      label={range ? msg.pl2_peak_label_range({ where, from: String(range.from), to: String(range.to ?? "") }) : msg.pl2_peak_label({ where })}
      kick={msg.pl2_peak_kick({ what: what || dataset, where })}
      headline={peak ? msg.pl2_peak_headline({ where: place, what, year: String(peak.year), n: count(peak.n) }) : ""}
      lede={d === undefined ? msg.pl2_peak_reading() : d === null ? msg.pl2_peak_none() : !peak ? msg.pl2_peak_out({ from: String(range?.from ?? ""), to: String(range?.to ?? ""), first: String(d.on.first), last: String(d.on.last) }) : early ? `${early} ${msg.pl2_peak_lede()}` : msg.pl2_peak_lede()}
      note={peak ? msg.pl2_peak_note() : undefined}
    >
      {rows.length && peak && d ? (
        <RankedList numbered={false} cols="minmax(0,1fr) 112px" items={rows.map((r) => ({
          key: String(r.year), name: r.year, strong: r.year === peak.year,
          onClick: () => nav({ layers: [dataset, "boro"], cat, year: r.year, rank: undefined, steps: [], query: undefined }, { push: true }),
          sub: r.year === peak.year ? msg.pl2_peak_most() : msg.pl2_peak_vs({ pc: signedPct((r.n / peak.n - 1) * 100), year: String(peak.year) }),
          val: count(r.n), rail: { scale: d.scale, value: r.n, title: msg.pl2_peak_rail({ n: count(r.n), year: String(r.year) }) },
        }))} />
      ) : null}
    </Answer>
  );
}

export function YearToDate({ dataset, cat, boro, where, boot, nav, ask }: { dataset: string; cat?: string; boro?: Boro; where: string; boot: Boot; nav: Nav; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const f = await monthlyFile(boot, dataset), key = f && measureKey(f, cat), meas = key ? f.measures[key] : undefined;
    const series = meas && (boro ? meas.borough?.[boro] : meas.city);
    if (!f || !meas || !series) return null;
    const y = yearToDate(f.months, series, fullMonth(f.last_full, f.watermark));
    return y ? { ...y, name: f.name, label: key === f.primary ? "" : meas.label, scale: railScale(y.years.map((x) => x.n)) } : null;
  }, [dataset, cat, boro]).data;
  const what = d ? lowerName(`${d.label ? `${d.label} ` : ""}${d.name}`) : "", one = d?.through === 1 ? "yes" : "no", month = d ? monLong(d.through) : "";
  const place = where === "Bronx" ? msg.pl2_the_bronx() : where, rows = d ? [...d.years].reverse().slice(0, 8) : [];
  return (
    <Answer
      label={msg.pl2_ytd_label({ where })} kick={msg.pl2_ytd_kick({ what: what || dataset, where })}
      headline={d ? msg.pl2_ytd_headline({ where: place, now: count(d.now), what, one, month, year: String(d.year), last: count(d.last), prev: String(d.year - 1), pc: signedPct(d.pct), call: d.clear ? (d.now > d.last ? "rise" : "drop") : "none" }) : msg.pl2_ytd_title()}
      lede={d === undefined ? msg.pl2_ytd_reading() : d === null ? msg.pl2_ytd_none() : msg.pl2_ytd_lede({ one, month })}
      note={d ? msg.pl2_ytd_note() : undefined}
      next={ask && d ? [{ label: upperFirst(msg.pl2_ytd_next({ month })), go: () => ask("what changed in NYC this month") }] : undefined}
    >
      {rows.length && d ? (
        <RankedList numbered={false} cols="minmax(0,1fr) 112px" items={rows.map((r) => ({
          key: String(r.year), name: r.year, strong: r.year === d.year,
          onClick: () => nav({ layers: [dataset, "boro"], cat, year: r.year, rank: undefined, steps: [], query: undefined }, { push: true }),
          sub: r.year === d.year ? msg.pl2_ytd_this_year() : msg.pl2_ytd_to_this_year({ pc: signedPct((d.now / r.n - 1) * 100) }),
          val: count(r.n), rail: { scale: d.scale, value: r.n, title: msg.pl2_ytd_rail({ n: count(r.n), one, month, year: String(r.year) }) },
        }))} />
      ) : null}
    </Answer>
  );
}
