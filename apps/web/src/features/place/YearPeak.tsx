// "Which year had the most noise complaints": every full calendar year on file for a dataset,
// citywide or in a borough, from the monthly set. The headline names the peak year; rows are years,
// newest first, the peak strong. A row maps the dataset for that year.
import * as stylex from "@stylexjs/stylex";
import { count, type LayerId } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, useAsync } from "../../lib/data";
import { lastFullYear } from "../../lib/nightNoise";
import { cubeYears, fullMonth, fullYears, measureKey, type Boro, type MonthlyFile } from "../../lib/monthly";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import type { Nav } from "../shell/Workspace";
import { Answer, Rail, s } from "./Answer";
import { lowerName } from "../../lib/lowerName";
import { m as msg } from "../../paraglide/messages.js";

const SHOWN = 10;
const SHOWN_RANGE = 40;
const COLS = "minmax(0,1fr) 112px";
const pc = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`;

type Years = { years: { year: number; n: number }[]; name: string; label: string };

/** Full calendar years from the monthly set, for the datasets it carries. */
async function fromMonthly(boot: Boot, dataset: string, cat: string | undefined, boro: Boro | undefined): Promise<Years | null> {
  const m = await loadManifest(boot.root, boot.datasets, "monthly");
  if (!m?.files?.ds) return null;
  const f = await pubJson<MonthlyFile>(`${m.files.ds}${dataset}.json`).catch(() => null);
  const key = f && measureKey(f, cat, true);
  const meas = key ? f.measures[key] : undefined;
  const series = meas && (boro ? meas.borough?.[boro] : meas.city);
  if (!f || !meas || !series) return null;
  return { years: fullYears(f.months, series, fullMonth(f.last_full, f.watermark)), name: f.name, label: key === f.primary ? "" : meas.label };
}

/**
 * Datasets published by year only (311 requests by type) have no monthly file: their neighborhood
 * count cube, summed over the city or the borough's neighborhoods, gives the same years. A year
 * still filling in is left out.
 */
async function fromCube(boot: Boot, dataset: string, cat: string | undefined, boro: Boro | undefined): Promise<Years | null> {
  const m = await loadManifest(boot.root, boot.datasets, dataset);
  const e = m?.cubes[`${dataset}.nta.2020${cat ? `.${cat}` : ""}`];
  const path = e && e.unit === "count" ? (e.series.nominal ?? Object.values(e.series)[0]) : undefined;
  if (!e || !path) return null;
  const [ids, c] = await Promise.all([loadIds(e.ids), loadCube(path)]);
  const last = lastFullYear(c.years.map((y) => y.year), e.periods);
  if (last == null) return null;
  const years = cubeYears(c, ids, last, e.scale ?? 1, boro);
  const info = (LAYER_INFO as Record<string, { name: string } | undefined>)[dataset];
  return { years, name: info?.name ?? dataset, label: cat ? ((m?.headline as { categories?: { key: string; label: string }[] } | undefined)?.categories?.find((x) => x.key === cat)?.label ?? cat) : "" };
}

export function YearPeak({
  dataset,
  cat,
  boro,
  where,
  range,
  boot,
  nav,
}: {
  dataset: string;
  cat?: string;
  boro?: Boro;
  where: string;
  /** The years asked ("from 2016 to 2025"); every full year on file without it. */
  range?: { from: number; to?: number };
  boot: Boot;
  nav: Nav;
}) {
  const d = useAsync(async () => {
    const got = (await fromMonthly(boot, dataset, cat, boro)) ?? (await fromCube(boot, dataset, cat, boro));
    if (!got?.years.length) return null;
    const { name, label } = got;
    const on = { first: got.years[0]!.year, last: got.years[got.years.length - 1]!.year };
    const years = range ? got.years.filter((y) => y.year >= range.from && y.year <= (range.to ?? Infinity)) : got.years;
    if (!years.length) return { years, on, name, label, peak: undefined, scale: railScale([0]) };
    const peak = years.reduce((a, b) => (b.n > a.n ? b : a));
    return {
      years,
      on,
      peak,
      name,
      label,
      scale: railScale(years.map((x) => x.n)),
    };
  }, [dataset, cat, boro, range?.from, range?.to]).data;
  // A category leads and the set's own "by type" goes: "noise 311 service requests", not "noise 311 service requests by type".
  const what = d ? lowerName(d.label ? `${d.label} ${d.name.replace(/\s+by\s+[\p{L}\s]+$/u, "")}` : d.name) : "";
  const place = where === "Bronx" ? msg.pl2_the_bronx() : where;
  const go = (year: number) =>
    nav(
      { layers: [dataset as LayerId, "boro"], cat, year, rank: undefined, steps: [], query: undefined },
      { push: true },
    );
  const rows = d ? [...d.years].reverse().slice(0, range ? SHOWN_RANGE : SHOWN) : [];
  const peak = d?.peak;
  // Years asked before the records begin are said, never silently dropped.
  const early = d && range && range.from < d.on.first ? msg.pl2_peak_starts({ first: String(d.on.first), from: String(range.from), before: String(d.on.first - 1) }) : "";
  const lede = d === undefined ? msg.pl2_peak_reading() : d === null ? msg.pl2_peak_none()
    : !peak ? msg.pl2_peak_out({ from: String(range?.from ?? ""), to: String(range?.to ?? ""), first: String(d.on.first), last: String(d.on.last) })
      : early ? `${early} ${msg.pl2_peak_lede()}` : msg.pl2_peak_lede();
  return (
    <Answer
      label={range ? msg.pl2_peak_label_range({ where, from: String(range.from), to: String(range.to ?? "") }) : msg.pl2_peak_label({ where })}
      kick={msg.pl2_peak_kick({ what: what || dataset, where })}
      headline={peak ? msg.pl2_peak_headline({ where: place, what, year: String(peak.year), n: count(peak.n) }) : ""}
      lede={lede}
      note={peak ? msg.pl2_peak_note() : undefined}
    >
      {rows.length && peak && d ? (
        <ol {...stylex.props(s.rows)}>
          {rows.map((r) => {
            const top = r.year === peak.year;
            return (
              <li key={r.year}>
                <button
                  type="button"
                  onClick={() => go(r.year)}
                  {...stylex.props(s.row, s.button)}
                  style={{ gridTemplateColumns: COLS }}
                >
                  <span {...stylex.props(s.who)}>
                    <span {...stylex.props(s.name, top && s.strong)}>{r.year}</span>
                    <span {...stylex.props(s.sub)}>
                      {top
                        ? msg.pl2_peak_most()
                        : msg.pl2_peak_vs({ pc: pc((r.n / peak.n - 1) * 100), year: String(peak.year) })}
                    </span>
                  </span>
                  <span {...stylex.props(s.cell)}>
                    <span {...stylex.props(s.val, top && s.strong)}>{count(r.n)}</span>
                    <Rail
                      scale={d.scale}
                      value={r.n}
                      strong={top}
                      title={msg.pl2_peak_rail({ n: count(r.n), year: String(r.year) })}
                    />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : null}
    </Answer>
  );
}
