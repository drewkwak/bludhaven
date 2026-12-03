// "Which year had the most noise complaints": every full calendar year on file for a dataset,
// citywide or in a borough, from the monthly set. The headline names the peak year; rows are years,
// newest first, the peak strong. A row maps the dataset for that year.
import * as stylex from "@stylexjs/stylex";
import { count, type LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { fullMonth, fullYears, measureKey, type Boro, type MonthlyFile } from "../../lib/monthly";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import type { Nav } from "../shell/Workspace";
import { Answer, Rail, s } from "./Answer";
import { lowerName } from "../../lib/lowerName";
import { m as msg } from "../../paraglide/messages.js";

const SHOWN = 10;
const COLS = "minmax(0,1fr) 112px";
const pc = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`;

export function YearPeak({
  dataset,
  cat,
  boro,
  where,
  boot,
  nav,
}: {
  dataset: string;
  cat?: string;
  boro?: Boro;
  where: string;
  boot: Boot;
  nav: Nav;
}) {
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "monthly");
    if (!m?.files?.ds) return null;
    const f = await pubJson<MonthlyFile>(`${m.files.ds}${dataset}.json`).catch(() => null);
    const key = f && measureKey(f, cat, true);
    const meas = key ? f.measures[key] : undefined;
    const series = meas && (boro ? meas.borough?.[boro] : meas.city);
    if (!f || !meas || !series) return null;
    const years = fullYears(f.months, series, fullMonth(f.last_full, f.watermark));
    if (!years.length) return null;
    const peak = years.reduce((a, b) => (b.n > a.n ? b : a));
    return {
      years,
      peak,
      name: f.name,
      label: key === f.primary ? "" : meas.label,
      scale: railScale(years.map((x) => x.n)),
    };
  }, [dataset, cat, boro]).data;
  const what = d ? lowerName(`${d.label ? `${d.label} ` : ""}${d.name}`) : "";
  const place = where === "Bronx" ? msg.pl2_the_bronx() : where;
  const go = (year: number) =>
    nav(
      { layers: [dataset as LayerId, "boro"], cat, year, rank: undefined, steps: [], query: undefined },
      { push: true },
    );
  const rows = d ? [...d.years].reverse().slice(0, SHOWN) : [];
  return (
    <Answer
      label={msg.pl2_peak_label({ where })}
      kick={msg.pl2_peak_kick({ what: what || dataset, where })}
      headline={d ? msg.pl2_peak_headline({ where: place, what, year: String(d.peak.year), n: count(d.peak.n) }) : ""}
      lede={d === undefined ? msg.pl2_peak_reading() : d === null ? msg.pl2_peak_none() : msg.pl2_peak_lede()}
      note={d ? msg.pl2_peak_note() : undefined}
    >
      {rows.length && d ? (
        <ol {...stylex.props(s.rows)}>
          {rows.map((r) => {
            const top = r.year === d.peak.year;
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
                        : msg.pl2_peak_vs({ pc: pc((r.n / d.peak.n - 1) * 100), year: String(d.peak.year) })}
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
