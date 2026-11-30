// "How noisy is this block at night?" (usefulness Q11): 311 noise complaints made between 10 pm and
// 7 am in the place (a building's census tract, or a tract or neighborhood asked for), per 1,000
// residents against every place at that grain, the share of its noise that comes at night against
// the city's, and the years before. Rows map the night complaints.
import * as stylex from "@stylexjs/stylex";
import { acsValue, count, NO_VALUE, type Cube, type LayerId } from "@bludhaven/schema";
import { blockOf, type BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import { lastFullYear, nightCall, nightShare, percentBelow } from "../../lib/nightNoise";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import { loadAcs, ratesPer } from "../../lib/rates";
import { rateText } from "../../lib/per";
import type { Nav } from "../shell/Workspace";
import { Answer, Rail, s } from "./Answer";
import { addressWords } from "../../lib/addressWords";
import { Spark } from "./Spark";

/** A building, a tract, or a neighborhood (one or more NTAs, as "Bushwick" is two). */
export type NoisePlace = { kind: "lot" | "tract" | "nta"; ids: string[] };
const COLS = "minmax(0,1fr) 64px 84px";
const pc = (v: number) => `${Math.round(v * 100)}%`;
const ord = (n: number) => { const r = Math.round(n); return `${r}${r % 100 >= 11 && r % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][r % 10] ?? "th"}`; };
const st = stylex.create({ end: { textAlign: "end" } });

const col = (c: Cube, year: number, scale: number) => Array.from(c.years.find((y) => y.year === year)?.value ?? [], (v) => (v === NO_VALUE ? 0 : v * scale));

export function NightNoise({ at, boot, places, nav, ask }: { at: NoisePlace; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    // A building asks about its census tract; its address names the answer.
    const level: "tract" | "nta" = at.kind === "nta" ? "nta" : "tract";
    let mine = at.ids, address: string | null = null;
    if (at.kind === "lot") {
      const bm = await loadManifest(boot.root, boot.datasets, "buildings");
      const block = bm?.files?.lots ? await pubJson<BlockFile>(`${bm.files.lots}${blockOf(at.ids[0]!)}.json`).catch(() => null) : null;
      const lot = block?.lots[at.ids[0]!];
      if (!lot?.t) return null;
      mine = [lot.t]; address = lot.a;
    }
    const m = await loadManifest(boot.root, boot.datasets, "noise311");
    const en = m?.cubes[`noise311.${level}.2020.night`], ed = m?.cubes[`noise311.${level}.2020.day`];
    const pn = en && (en.series.nominal ?? Object.values(en.series)[0]), pd = ed && (ed.series.nominal ?? Object.values(ed.series)[0]);
    if (!en || !ed || !pn || !pd) return null;
    const [ids, cn, cd, acs] = await Promise.all([loadIds(en.ids), loadCube(pn), loadCube(pd), loadAcs(boot)]);
    const pos = mine.map((k) => ids.indexOf(k)).filter((i) => i >= 0);
    const years = cn.years.map((y) => y.year);
    const y = lastFullYear(years, en.periods);
    if (!pos.length || y == null) return null;
    const at_ = (a: number[]) => pos.reduce((s, i) => s + (a[i] ?? 0), 0);
    const ys = years.filter((x) => x <= y);
    const sn = en.scale ?? 1, sd = ed.scale ?? 1;
    const night = col(cn, y, sn), day = col(cd, y, sd);
    const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
    const series = ys.map((x) => at_(col(cn, x, sn)));
    const citySeries = ys.map((x) => sum(col(cn, x, sn)));
    const rates = acs ? ratesPer(acs, level, "residents", ids.map((k, j) => ({ id: k, v: night[j] ?? 0 }))) : [];
    // The place's own rate: its night complaints over its residents (summed when it is several NTAs).
    const pop = acs ? mine.reduce((s, k) => s + (acsValue(acs, acs[level][k], "population").e ?? 0), 0) : 0;
    const rate = pop >= 500 ? Math.round((at_(night) * 10000) / pop) / 10 : undefined;
    const values = rates.map((r) => r.v);
    return {
      level, ids: mine, address, year: y, night: at_(night), day: at_(day), cityNight: sum(night), cityDay: sum(day),
      rate, below: rate != null ? percentBelow(values, rate) : undefined, typical: values.length ? values.slice().sort((a, b) => a - b)[values.length >> 1] : undefined,
      scale: railScale(values), places: values.length, series, citySeries,
    };
  }, [at.kind, at.ids.join()]).data;
  // "Bushwick (East)" and "Bushwick (West)" read "Bushwick".
  const ntaName = (ids: string[]) => { const ns = ids.map((k) => places?.nta[k]?.[0] ?? k); const base = ns[0]!.replace(/\s*\(.*\)$/, ""); return ns.every((n) => n.startsWith(base)) ? base : ns.join(" and "); };
  const placeName = d ? (d.level === "nta" ? ntaName(d.ids) : places?.tract[d.ids[0]!]?.[0] ?? `Tract ${d.ids[0]}`) : "";
  const where = d?.address ? `${addressWords(d.address)}'s census tract` : placeName;
  const share = d ? nightShare(d.night, d.day) : null, cityShare = d ? nightShare(d.cityNight, d.cityDay) : null;
  const grain = d?.level === "nta" ? "neighborhoods" : "census tracts";
  const go = () => d && nav({ layers: ["noise311" as LayerId, "boro"], sel: d.ids.map((k) => `${d.level}:${k}`), level: d.level, cat: "night", rank: undefined, steps: [], query: undefined }, { push: true });
  const k = d && d.citySeries.length && d.citySeries[0] ? (d.series[0] ?? 0) / d.citySeries[0] : 0;
  return (
    <Answer
      label="Noise at night"
      kick={`Trend · 311 noise, 10 pm to 7 am · ${d ? (d.level === "nta" ? "neighborhood" : "census tract") : "place"}`}
      headline={d ? (
        <>{d.rate != null ? `${nightCall(d.rate, d.typical, d.below ?? 0)}: ` : ""}{where}{d.rate != null ? " had" : ":"} {count(d.night)} noise complaints at night in {d.year}{d.rate != null ? `, ${rateText(d.rate)} per 1,000 residents, more than in ${Math.round(d.below ?? 0)}% of ${grain}` : ""}.</>
      ) : "Noise at night"}
      lede={d === undefined ? "Reading 311 noise complaints by hour…" : d === null ? "Noise complaints by hour aren't published for this place yet."
        : [`311 noise complaints of every kind (loud music, parties, construction, cars, neighbors) made between 10 pm and 7 am in ${d.year}, in ${d.address ? `${placeName}, the census tract around the building` : placeName}${d.places && d.rate != null ? `, per 1,000 residents against all ${count(d.places)} ${grain}` : ""}.`,
          share != null && cityShare != null ? `${pc(share)} of its noise complaints with a time came at night, against ${pc(cityShare)} citywide.` : ""].join(" ")}
      note={d ? `Complaints count who calls, not decibels: a block of light sleepers calls more. Complaints stamped at exactly midnight carry no time and are left out of the night and day split.${d.level === "tract" ? " A tract is a few blocks; the block itself is not measured." : ""}` : undefined}
      next={ask ? (at.kind === "lot" ? [{ label: "Construction on this block", go: () => ask("is there construction planned next door") }, { label: "Is this a good building to rent in?", go: () => ask("is this a good building to rent in") }]
        : d?.level === "nta" ? [{ label: `How has ${placeName} changed?`, go: () => ask(`how has ${placeName} changed`) }] : undefined) : undefined}
    >
      {d ? (
        <>
          {d.rate != null ? (
            <>
              <p {...stylex.props(s.big)}><span {...stylex.props(s.bigV)}>{rateText(d.rate)}</span> at night per 1,000 residents · typical {grain.slice(0, -1)} {d.typical != null ? rateText(d.typical) : "–"}</p>
              <span {...stylex.props(s.railWide)}><Rail scale={d.scale} value={d.rate} strong title={`${rateText(d.rate)} per 1,000 residents; the ${ord(d.below ?? 0)} percentile of ${grain}`} /></span>
            </>
          ) : null}
          <ol {...stylex.props(s.rows)}>
            <li>
              <button type="button" onClick={go} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.who)}><span {...stylex.props(s.name, s.strong)}>At night</span><span {...stylex.props(s.sub)}>{d.series.length > 1 ? `from ${count(d.series[0]!)} in ${d.year - d.series.length + 1}` : "10 pm to 7 am"}</span></span>
                <Spark values={d.series} typical={d.citySeries.map((v) => v * k)} />
                <span {...stylex.props(s.cell)}><span {...stylex.props(s.val, s.strong)}>{count(d.night)}</span><span {...stylex.props(s.sub, st.end)}>{share != null ? `${pc(share)} of timed` : ""}</span></span>
              </button>
            </li>
            <li>
              <button type="button" onClick={go} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.who)}><span {...stylex.props(s.name)}>By day</span><span {...stylex.props(s.sub)}>7 am to 10 pm</span></span>
                <span />
                <span {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>{count(d.day)}</span><span {...stylex.props(s.sub, st.end)}>{cityShare != null ? `city ${pc(cityShare)}` : ""}</span></span>
              </button>
            </li>
          </ol>
        </>
      ) : null}
    </Answer>
  );
}
