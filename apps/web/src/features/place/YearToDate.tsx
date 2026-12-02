// "Shootings in the Bronx this year vs last" (usefulness Q28): January through the last full month,
// this year against the same months of every earlier year on file, from the monthly set. The change
// against last year is called clear only when it is beyond twice the Poisson spread of the two counts.
// Rows are years; the strong one is this year. A row maps the dataset for that year.
import * as stylex from "@stylexjs/stylex";
import { count, type LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { fullMonth, measureKey, yearToDate, type Boro, type MonthlyFile } from "../../lib/monthly";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import type { Nav } from "../shell/Workspace";
import { Answer, Rail, s } from "./Answer";
import { lowerName } from "../../lib/lowerName";
import { intlLocale } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

const SHOWN = 8;
const COLS = "minmax(0,1fr) 112px";
/** A month's name (1–12) in the page's language. */
const monthName = (n: number) => new Intl.DateTimeFormat(intlLocale(), { month: "long", timeZone: "UTC" }).format(Date.UTC(2000, n - 1, 1));
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const pc = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`;

export function YearToDate({ dataset, cat, boro, where, boot, nav, ask }: { dataset: string; cat?: string; boro?: Boro; where: string; boot: Boot; nav: Nav; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "monthly");
    if (!m?.files?.ds) return null;
    const f = await pubJson<MonthlyFile>(`${m.files.ds}${dataset}.json`).catch(() => null);
    const key = f && measureKey(f, cat);
    const meas = key ? f.measures[key] : undefined;
    const series = meas && (boro ? meas.borough?.[boro] : meas.city);
    if (!f || !meas || !series) return null;
    const y = yearToDate(f.months, series, fullMonth(f.last_full, f.watermark));
    return y ? { ...y, name: f.name, label: key === f.primary ? "" : meas.label, scale: railScale(y.years.map((x) => x.n)) } : null;
  }, [dataset, cat, boro]).data;
  const what = d ? lowerName(`${d.label ? `${d.label} ` : ""}${d.name}`) : "";
  const one = d?.through === 1 ? "yes" : "no";
  const month = d ? monthName(d.through) : "";
  const place = where === "Bronx" ? msg.pl2_the_bronx() : where;
  const go = (year: number) => nav({ layers: [dataset as LayerId, "boro"], cat, year, rank: undefined, steps: [], query: undefined }, { push: true });
  const rows = d ? [...d.years].reverse().slice(0, SHOWN) : [];
  return (
    <Answer
      label={msg.pl2_ytd_label({ where })}
      kick={msg.pl2_ytd_kick({ what: what || dataset, where })}
      headline={d ? msg.pl2_ytd_headline({ where: place, now: count(d.now), what, one, month, year: String(d.year), last: count(d.last), prev: String(d.year - 1), pc: pc(d.pct), call: d.clear ? (d.now > d.last ? "rise" : "drop") : "none" }) : msg.pl2_ytd_title()}
      lede={d === undefined ? msg.pl2_ytd_reading() : d === null ? msg.pl2_ytd_none() : msg.pl2_ytd_lede({ one, month })}
      note={d ? msg.pl2_ytd_note() : undefined}
      next={ask && d ? [{ label: cap(msg.pl2_ytd_next({ month })), go: () => ask("what changed in NYC this month") }] : undefined}
    >
      {rows.length && d ? (
        <ol {...stylex.props(s.rows)}>
          {rows.map((r) => (
            <li key={r.year}>
              <button type="button" onClick={() => go(r.year)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.who)}>
                  <span {...stylex.props(s.name, r.year === d.year && s.strong)}>{r.year}</span>
                  <span {...stylex.props(s.sub)}>{r.year === d.year ? msg.pl2_ytd_this_year() : msg.pl2_ytd_to_this_year({ pc: pc((d.now / r.n - 1) * 100) })}</span>
                </span>
                <span {...stylex.props(s.cell)}>
                  <span {...stylex.props(s.val, r.year === d.year && s.strong)}>{count(r.n)}</span>
                  <Rail scale={d.scale} value={r.n} strong={r.year === d.year} title={msg.pl2_ytd_rail({ n: count(r.n), one, month, year: String(r.year) })} />
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </Answer>
  );
}
