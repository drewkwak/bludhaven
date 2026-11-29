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

const SHOWN = 8;
const COLS = "minmax(0,1fr) 112px";
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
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
  const span = d ? (d.through === 1 ? "January" : `January through ${MONTH[d.through - 1]}`) : "";
  const go = (year: number) => nav({ layers: [dataset as LayerId, "boro"], cat, year, rank: undefined, steps: [], query: undefined }, { push: true });
  const rows = d ? [...d.years].reverse().slice(0, SHOWN) : [];
  return (
    <Answer
      label={`${where}: this year against last`}
      kick={`Trend · ${what || dataset} · ${where} · year to date`}
      headline={d ? <>{where === "Bronx" ? "The Bronx" : where} recorded {count(d.now)} {what} from {span} {d.year}, against {count(d.last)} in the same months of {d.year - 1}: {pc(d.pct)}, {d.clear ? `a ${d.now > d.last ? "rise" : "drop"} beyond normal year-to-year swings` : "within normal year-to-year swings"}.</> : "This year against last"}
      lede={d === undefined ? "Reading the monthly counts…" : d === null ? "Monthly counts for this dataset aren't published yet."
        : <>Each year counts the same months, {span}, so the partial year compares fairly. A change is called clear when the gap is more than twice the spread two Poisson counts that size would show by chance.</>}
      note={d ? "Counts are records as the city publishes them: late reports can still add to recent months, and a change in how records are kept moves the count without the thing changing." : undefined}
      next={ask && d ? [{ label: `${MONTH[d.through - 1]} against past years, every dataset`, go: () => ask("what changed in NYC this month") }] : undefined}
    >
      {rows.length && d ? (
        <ol {...stylex.props(s.rows)}>
          {rows.map((r) => (
            <li key={r.year}>
              <button type="button" onClick={() => go(r.year)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.who)}>
                  <span {...stylex.props(s.name, r.year === d.year && s.strong)}>{r.year}</span>
                  <span {...stylex.props(s.sub)}>{r.year === d.year ? "this year" : `${pc((d.now / r.n - 1) * 100)} to this year`}</span>
                </span>
                <span {...stylex.props(s.cell)}>
                  <span {...stylex.props(s.val, r.year === d.year && s.strong)}>{count(r.n)}</span>
                  <Rail scale={d.scale} value={r.n} strong={r.year === d.year} title={`${count(r.n)}, ${span} ${r.year}`} />
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </Answer>
  );
}
