// "How noisy is this block at night?" (usefulness Q11): 311 noise complaints made between 10 pm and
// 7 am in the place (or, asked about the day, "in the morning", those made between 7 am and 10 pm:
// the hour asked leads, and the answer says that 311 only splits the day in two) (a building's census tract, or a tract or neighborhood asked for), per 1,000
// residents against every place at that grain, the share of its noise that comes at night against
// the city's, and the years before. Rows map the night complaints.
import { groupName } from "../../lib/ntaName";
import * as stylex from "@stylexjs/stylex";
import { acsValue, count, NO_VALUE, type Cube, type LayerId } from "@bludhaven/schema";
import { blockOf, type BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import { lastFullYear, nightCall, nightShare, percentBelow, type NoiseHour } from "../../lib/nightNoise";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import { loadAcs, ratesPer } from "../../lib/rates";
import { rateText } from "../../lib/per";
import type { Nav } from "../shell/Workspace";
import { Answer, Rail, s } from "./Answer";
import { addressWords } from "../../lib/addressWords";
import { Spark } from "./Spark";
import { m as msg } from "../../paraglide/messages.js";

/** A building, a tract, or a neighborhood (one or more NTAs, as "Bushwick" is two). */
export type NoisePlace = { kind: "lot" | "tract" | "nta"; ids: string[] };
const COLS = "minmax(0,1fr) 64px 84px";
const pc = (v: number) => `${Math.round(v * 100)}%`;
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
/** Stands in for the big number, so its line stays one message and splits around it. */
const MARK = "\u0001";
const st = stylex.create({ end: { textAlign: "end" } });

const col = (c: Cube, year: number, scale: number) => Array.from(c.years.find((y) => y.year === year)?.value ?? [], (v) => (v === NO_VALUE ? 0 : v * scale));

export function NightNoise({ at, hour = "night", boot, places, nav, ask }: { at: NoisePlace; hour?: NoiseHour; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const day = hour === "day";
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
    const night = col(cn, y, sn), dayCol = col(cd, y, sd);
    const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
    // The hour asked leads: its trend, its rate and the places it is ranked against.
    const [ca, sa, asked] = day ? [cd, sd, dayCol] : [cn, sn, night];
    const series = ys.map((x) => at_(col(ca, x, sa)));
    const citySeries = ys.map((x) => sum(col(ca, x, sa)));
    const rates = acs ? ratesPer(acs, level, "residents", ids.map((k, j) => ({ id: k, v: asked[j] ?? 0 }))) : [];
    // The place's own rate: its complaints at that hour over its residents (summed when it is several NTAs).
    const pop = acs ? mine.reduce((s, k) => s + (acsValue(acs, acs[level][k], "population").e ?? 0), 0) : 0;
    const rate = pop >= 500 ? Math.round((at_(asked) * 10000) / pop) / 10 : undefined;
    const values = rates.map((r) => r.v);
    return {
      level, ids: mine, address, year: y, night: at_(night), day: at_(dayCol), cityNight: sum(night), cityDay: sum(dayCol),
      rate, below: rate != null ? percentBelow(values, rate) : undefined, typical: values.length ? values.slice().sort((a, b) => a - b)[values.length >> 1] : undefined,
      scale: railScale(values), places: values.length, series, citySeries,
    };
  }, [at.kind, at.ids.join(), hour]).data;
  // "Bushwick (East)" and "Bushwick (West)" read "Bushwick".
  const ntaName = (ids: string[]) => { return groupName(ids.map((k) => places?.nta[k]?.[0] ?? k)); };
  const placeName = d ? (d.level === "nta" ? ntaName(d.ids) : places?.tract[d.ids[0]!]?.[0] ?? msg.pl2_tract({ id: d.ids[0]! })) : "";
  const where = d?.address ? msg.pl2_nn_tract_of({ address: addressWords(d.address) }) : placeName;
  // The share of timed complaints that came at the hour asked, here and citywide.
  const shareAt = (n: number, dd: number) => { const v = nightShare(n, dd); return v == null ? null : day ? 1 - v : v; };
  const share = d ? shareAt(d.night, d.day) : null, cityShare = d ? shareAt(d.cityNight, d.cityDay) : null;
  const t = day
    ? { label: msg.pl2_nd_label, kick: msg.pl2_nd_kick, headline: msg.pl2_nd_headline, headlineRate: msg.pl2_nd_headline_rate, lede: msg.pl2_nd_lede, share: msg.pl2_nd_share, big: msg.pl2_nd_big }
    : { label: msg.pl2_nn_label, kick: msg.pl2_nn_kick, headline: msg.pl2_nn_headline, headlineRate: msg.pl2_nn_headline_rate, lede: msg.pl2_nn_lede, share: msg.pl2_nn_share, big: msg.pl2_nn_big };
  const grain = msg.pl2_nn_grain({ level: d?.level ?? "tract" });
  const go = (cat: NoiseHour) => d && nav({ layers: ["noise311" as LayerId, "boro"], sel: d.ids.map((k) => `${d.level}:${k}`), level: d.level, cat, rank: undefined, steps: [], query: undefined }, { push: true });
  const k = d && d.citySeries.length && d.citySeries[0] ? (d.series[0] ?? 0) / d.citySeries[0] : 0;
  return (
    <Answer
      label={t.label()}
      kick={t.kick({ level: d?.level ?? "place" })}
      headline={d ? cap(d.rate != null
        ? t.headlineRate({ call: nightCall(d.rate, d.typical, d.below ?? 0, hour), where, n: count(day ? d.day : d.night), year: String(d.year), rate: rateText(d.rate), p: String(Math.round(d.below ?? 0)), grain })
        : t.headline({ where, n: count(day ? d.day : d.night), year: String(d.year) })) : t.label()}
      lede={d === undefined ? msg.pl2_nn_reading() : d === null ? msg.pl2_nn_unpublished()
        : [t.lede({ year: String(d.year), place: placeName, own: d.address ? "yes" : "no", vs: d.places && d.rate != null ? "yes" : "no", n: count(d.places), grain }),
          ...(share != null && cityShare != null ? [t.share({ share: pc(share), city: pc(cityShare) })] : [])].join(" ")}
      note={d ? [...(day ? [msg.pl2_nd_split()] : []), msg.pl2_nn_note(), ...(d.level === "tract" ? [msg.pl2_nn_note_tract()] : [])].join(" ") : undefined}
      next={ask ? (at.kind === "lot" ? [{ label: msg.pl2_nn_next_work(), go: () => ask("is there construction planned next door") }, { label: msg.pl2_nn_next_rent(), go: () => ask("is this a good building to rent in") }]
        : d?.level === "nta" ? [{ label: msg.pl2_how_changed({ name: placeName }), go: () => ask(`how has ${placeName} changed`) }] : undefined) : undefined}
    >
      {d ? (
        <>
          {d.rate != null ? (
            <>
              <p {...stylex.props(s.big)}>{(([a, b]) => <>{a}<span {...stylex.props(s.bigV)}>{rateText(d.rate!)}</span>{b}</>)(t.big({ level: d.level, rate: MARK, typical: d.typical != null ? rateText(d.typical) : "–" }).split(MARK))}</p>
              <span {...stylex.props(s.railWide)}><Rail scale={d.scale} value={d.rate} strong title={msg.pl2_nn_rail({ rate: rateText(d.rate), pctile: Math.round(d.below ?? 0), grain })} /></span>
            </>
          ) : null}
          <ol {...stylex.props(s.rows)}>
            {/* The hour asked first, with its trend; the other half of the day under it. Each row's
                share is its own; the city's share for the hour asked is in the lede. */}
            {(day ? (["day", "night"] as const) : (["night", "day"] as const)).map((h, i) => {
              const lead = i === 0;
              const n = h === "day" ? d.day : d.night;
              return (
                <li key={h}>
                  <button type="button" onClick={() => go(h)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                    <span {...stylex.props(s.who)}>
                      <span {...stylex.props(s.name, lead && s.strong)}>{h === "night" ? msg.pl2_nn_at_night() : msg.pl2_nn_by_day()}</span>
                      <span {...stylex.props(s.sub)}>{lead && d.series.length > 1 ? msg.pl2_nn_from({ n: count(d.series[0]!), year: String(d.year - d.series.length + 1) }) : h === "night" ? msg.pl2_nn_night_hours() : msg.pl2_nn_day_hours()}</span>
                    </span>
                    {lead ? <Spark values={d.series} typical={d.citySeries.map((v) => v * k)} /> : <span />}
                    <span {...stylex.props(s.cell)}>
                      <span {...stylex.props(s.val, lead && s.strong)}>{count(n)}</span>
                      <span {...stylex.props(s.sub, st.end)}>{share != null ? msg.pl2_nn_of_timed({ share: pc(lead ? share : 1 - share) }) : ""}</span>
                    </span>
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
