// A health indicator by place (usefulness Q41, "asthma rates by neighborhood"), from the Health
// Department's Environment and Health Data Portal: community districts (or UHF42 neighborhoods)
// for the latest period, highest first, against the city, each with its change since the last
// period. Any of the portal's indicators works; lib/health picks the one the question names.
// A row selects that district's neighborhoods (or its ZIP codes) on the map.
import * as stylex from "@stylexjs/stylex";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { latest, type EhdpData, type EhdpIndex } from "../../lib/health";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import type { Nav } from "../shell/Workspace";
import { Answer, num, Rail, s } from "./Answer";
import { lowerName } from "../../lib/lowerName";
import { useAnswerMap } from "../../lib/answerPaint";
import { m as msg } from "../../paraglide/messages.js";

const SHOWN = 12;
const COLS = "20px minmax(0,1fr) 112px";
const GEO_WORD = { CD: msg.pl_health_geo_cd, UHF42: msg.pl_health_geo_uhf } as const;

/** A borough's FIPS code to the first digit of its community district numbers (101, 204, 412). */
const BORO_DIGIT: Record<string, string> = { "36061": "1", "36005": "2", "36047": "3", "36081": "4", "36085": "5" };
const IN_BORO = [msg.pl_ll_in_1, msg.pl_ll_in_2, msg.pl_ll_in_3, msg.pl_ll_in_4, msg.pl_ll_in_5];

export function HealthRank({ ind, measure, low = false, boro, boot, nav, ask }: { ind: number; measure: number; low?: boolean; boro?: string; boot: Boot; nav: Nav; ask?: (q: string) => void }) {
  const digit = boro ? BORO_DIGIT[boro] : undefined;
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "ehdp");
    if (!m?.files?.index || !m.files.ind) return null;
    const [idx, data] = await Promise.all([pubJson<EhdpIndex>(m.files.index), pubJson<EhdpData>(`${m.files.ind}${ind}.json`)]);
    const indicator = idx.indicators.find((i) => i.id === ind);
    const meas = indicator?.measures.find((x) => x.id === measure);
    if (!indicator || !meas) return null;
    const geo = meas.geos.includes("CD") ? "CD" as const : "UHF42" as const;
    const l = latest(data[String(measure)]?.[geo]);
    if (!l) return null;
    if (low) l.rows.reverse();
    // "In Queens": that borough's districts, still against the city's rate.
    const inBoro = digit && geo === "CD" ? IN_BORO[Number(digit) - 1] : undefined;
    if (inBoro) l.rows = l.rows.filter((r) => r.id.startsWith(digit ?? ""));
    const cityRow = Object.values(data[String(measure)]?.Citywide ?? {})[0];
    const city = cityRow?.find(([p]) => p === l.period)?.[1] ?? null;
    const siblings = indicator ? idx.indicators.filter((i) => i.id !== ind && i.name.split(/[ (,:]/)[0] === indicator.name.split(/[ (,:]/)[0]).slice(0, 2) : [];
    return { idx, indicator, meas, geo, ...l, city, siblings, inBoro, scale: railScale(l.rows.map((r) => r.v)) };
  }, [ind, measure, low, digit]).data;
  const name = (id: string) => (d ? (d.idx.names[d.geo]?.[id] ?? id).replace(/\s*\(CD\d+\)$/, "") : id);
  const where = (id: string) => (d?.geo === "CD" ? msg.pl_health_district({ boro: ["", "Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"][Number(id[0])] ?? "", n: String(Number(id.slice(1))) }) : "");
  // "Percent" in the type or the display ("percent of land area") reads as a percent, not a rate.
  const unit = /percent/i.test(`${d?.meas.type ?? ""} ${d?.meas.display ?? ""}`) ? "%" : d?.meas.display ? ` ${d.meas.display}` : "";
  const deg = /degrees fahrenheit/i.test(d?.meas.type ?? "");
  const fmt = (v: number) => (unit === "%" ? `${num(v)}%` : deg ? `${Math.round(v)}°F` : num(v));
  /** A level (a percent, degrees, an index) reads "ranks highest on"; a rate reads "highest rate of". */
  const level = unit === "%" || !d?.meas.display;
  const go = (id: string) => {
    if (!d) return;
    const sel = d.geo === "CD"
      ? Object.entries(d.idx.nta_cd).filter(([, cd]) => cd === id).map(([nta]) => `nta:${nta}`)
      : Object.entries(d.idx.zip_uhf).filter(([, u]) => u === id).map(([zip]) => `zip:${zip}`);
    if (sel.length) nav({ layers: ["boro"], sel, level: d.geo === "CD" ? "nta" : "zip", rank: undefined, steps: [], query: undefined }, { push: true });
  };
  // The map shows the indicator (QA-89): each neighborhood (or ZIP code) colored by its district's value.
  useAnswerMap(d ? (() => {
    const by = new Map(d.rows.map((r) => [r.id, r.v]));
    const pairs = d.geo === "CD" ? Object.entries(d.idx.nta_cd) : Object.entries(d.idx.zip_uhf);
    const values = Object.fromEntries(pairs.flatMap(([place, g]) => (by.has(g) ? [[place, by.get(g)!]] : [])));
    return Object.keys(values).length ? {
      kind: "areas" as const, level: d.geo === "CD" ? "nta" as const : "zip" as const, values, digits: 1, title: d.indicator.name.split(" (")[0]!,
      unit: d.geo === "CD" ? msg.pl_health_map_unit_cd({ measure: d.meas.display || d.meas.type, period: d.period }) : msg.pl_health_map_unit_uhf({ measure: d.meas.display || d.meas.type, period: d.period }),
      high: low ? msg.pl_map_worse() : msg.pl_map_higher(), low: msg.pl_map_lower(),
    } : null;
  })() : null, [d, low]);
  const shown = d?.rows.slice(0, SHOWN) ?? [];
  const top = shown[0];
  const what = d ? lowerName(d.indicator.name.replace(/\s*\(([^)]+)\)/, " among $1")) : "";
  const times = top && d?.city ? top.v / d.city : undefined;
  const tied = top && d ? d.rows.filter((r) => r.v === top.v).length : 0;
  return (
    <Answer
      label={d?.indicator.name ?? msg.pl_health_label()}
      kick={d ? msg.pl_health_kick({ measure: `${d.meas.type.toLowerCase()}${unit === "%" ? "" : unit}`, geo: GEO_WORD[d.geo](), period: d.period }) : msg.pl_health_kick_loading()}
      headline={top && d ? (() => {
        const city = d.city != null ? fmt(d.city) : undefined;
        if (tied > 1) {
          const v = { n: String(tied), geo: GEO_WORD[d.geo](), name: lowerName(d.indicator.name), value: `${fmt(top.v)}${unit === "%" ? "" : unit}`, top: name(top.id), city: city ?? "" };
          return low ? (city ? msg.pl_health_tied_low_city(v) : msg.pl_health_tied_low(v)) : city ? msg.pl_health_tied_high_city(v) : msg.pl_health_tied_high(v);
        }
        if (d.inBoro && city) {
          const v = { top: name(top.id), what: level ? lowerName(d.indicator.name) : what, value: `${fmt(top.v)}${level ? "" : unit}`, city, in: d.inBoro(), times: !level && times !== undefined && times >= 1.5 ? ` (${times.toFixed(1)}×)` : "" };
          return low ? msg.pl_health_in_low(v) : msg.pl_health_in_high(v);
        }
        if (level) {
          const v = { top: name(top.id), name: lowerName(d.indicator.name), value: fmt(top.v), city: city ?? "" };
          return low ? (city ? msg.pl_health_level_low_city(v) : msg.pl_health_level_low(v)) : city ? msg.pl_health_level_high_city(v) : msg.pl_health_level_high(v);
        }
        const v = { top: name(top.id), what, value: `${fmt(top.v)}${unit}`, city: city ?? "", times: city && times && times >= 1.5 ? ` (${times.toFixed(1)}×)` : "" };
        return low ? (city ? msg.pl_health_rate_low_city(v) : msg.pl_health_rate_low(v)) : city ? msg.pl_health_rate_high_city(v) : msg.pl_health_rate_high(v);
      })() : msg.pl_health_label()}
      lede={d === undefined ? msg.pl_health_loading() : d === null ? msg.pl_health_missing()
        : [
          d.indicator.about ?? "",
          (low ? msg.pl_health_lede_low : msg.pl_health_lede_high)({ measure: `${d.meas.type}${unit && unit !== "%" ? unit : ""}`, period: d.period, n: String(d.rows.length), geo: GEO_WORD[d.geo]() }),
          /age-adjusted/i.test(d.meas.type) ? msg.pl_health_age_adjusted() : "",
          msg.pl_rail_note(),
        ].filter(Boolean).join(" ")}
      note={d ? (d.meas.geos.includes("CD") ? msg.pl_health_note() : msg.pl_health_note_uhf()) : undefined}
      next={top && d && ask ? [
        { label: msg.pl_next_map({ name: name(top.id) }), go: () => go(top.id) },
        ...d.siblings.map((x) => ({ label: x.name, go: () => ask(`${x.name} by neighborhood`) })),
      ] : undefined}
    >
      {shown.length && d ? (
        <ol {...stylex.props(s.rows)}>
          {shown.map((r, i) => (
            <li key={r.id}>
              <button type="button" onClick={() => go(r.id)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.n)}>{i + 1}</span>
                <span {...stylex.props(s.who)}>
                  <span {...stylex.props(s.name, i === 0 && s.strong)}>{name(r.id)}</span>
                  <span {...stylex.props(s.sub)}>{[where(r.id), r.prev != null ? (r.v > r.prev ? msg.pl_health_up_from : r.v < r.prev ? msg.pl_health_down_from : msg.pl_health_level_from)({ prev: fmt(r.prev) }) : null].filter(Boolean).join(" · ")}</span>
                </span>
                <span {...stylex.props(s.cell)}>
                  <span {...stylex.props(s.val, i === 0 && s.strong)}>{fmt(r.v)}</span>
                  <Rail scale={d.scale} value={r.v} strong={i === 0} title={`${fmt(r.v)}${unit === "%" ? "" : unit}`} />
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </Answer>
  );
}
