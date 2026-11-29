// "What changed in NYC this month?" (usefulness Q47): every dataset in the monthly set, its latest
// full month against the same month in up to three earlier years, ordered by how far beyond chance
// the gap is (a Poisson z-score). Same month against same month, so seasons don't read as change.
// Each row has the last two years as a line. A row maps the dataset.
import * as stylex from "@stylexjs/stylex";
import { count, type LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { fullMonth, monthShift, type MonthlyFile, type MonthlyIndex, type MonthShift } from "../../lib/monthly";
import { pubJson } from "../../lib/pub";
import type { Nav } from "../shell/Workspace";
import { Answer, s } from "./Answer";
import { Spark } from "./Spark";

const SHOWN = 12;
const Z = 3;
const COLS = "minmax(0,1fr) 64px 56px";
// The dataset's name takes the row's width; the month, line and change sit beneath.
const st = stylex.create({ span: { gridColumn: "1 / -1" } });
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pc = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`;
const monthName = (ym: string) => `${MONTH[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`;

export function MonthChanged({ boot, nav, ask }: { boot: Boot; nav: Nav; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "monthly");
    if (!m?.files?.index || !m.files.ds) return null;
    const idx = await pubJson<MonthlyIndex>(m.files.index);
    const rows = (await Promise.all(idx.datasets.map(async (x) => {
      const f = await pubJson<MonthlyFile>(`${m.files!.ds}${x.dataset}.json`).catch(() => null);
      const lane = f?.measures[f.primary]?.city;
      const r = f && lane ? monthShift(f.primary, f.months, lane, fullMonth(f.last_full, f.watermark)) : undefined;
      return r ? { ...r, ds: x.dataset, name: x.name } : undefined;
    }))).filter((r): r is MonthShift & { ds: string; name: string } => !!r);
    const shifted = rows.filter((r) => Math.abs(r.z) >= Z).sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
    const months = [...new Set(rows.map((r) => r.month))].sort();
    return { rows: shifted, considered: rows.length, month: months[months.length - 1] };
  }, []).data;
  const go = (ds: string) => nav({ layers: [ds as LayerId, "boro"], rank: undefined, steps: [], query: undefined }, { push: true });
  const shown = d?.rows.slice(0, SHOWN) ?? [];
  const top = shown[0];
  return (
    <Answer
      label="What changed this month"
      kick={`Trend · every monthly dataset · city${d?.month ? ` · ${monthName(d.month)}` : ""}`}
      headline={top && d ? <>{top.name} moved most: {count(Math.round(top.n))} in {monthName(top.month)}, against a typical {count(Math.round(top.typical))} in the same month of earlier years ({pc((top.ratio - 1) * 100)}). {d.rows.length} of {d.considered} datasets moved beyond chance.</>
        : d ? `None of ${d.considered} monthly datasets moved beyond chance in their latest full month.` : "What changed in NYC this month"}
      lede={d === undefined ? "Reading every monthly dataset…" : d === null ? "Monthly counts aren't published yet."
        : <>Each dataset's latest full month against the mean of the same month in up to three earlier years, so seasons don't read as change. Listed when the gap is at least {Z} times the Poisson spread, largest first. The line is the last two years.</>}
      note={d ? "Datasets close their months at different times, so a latest month can differ between rows. A jump can be a change in how the city records something, not in the thing itself." : undefined}
      next={ask ? [{ label: "The findings the nightly scan holds", go: () => ask("what's the weirdest pattern in the data") }] : undefined}
    >
      {shown.length ? (
        <ol {...stylex.props(s.rows)}>
          {shown.map((r, i) => (
            <li key={r.ds}>
              <button type="button" onClick={() => go(r.ds)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.name, i === 0 && s.strong, st.span)}>{r.name}</span>
                <span {...stylex.props(s.sub)}>{monthName(r.month)}: {count(Math.round(r.n))} against {count(Math.round(r.typical))}</span>
                <Spark values={r.recent} />
                <span {...stylex.props(s.val, i === 0 && s.strong)}>{pc((r.ratio - 1) * 100)}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </Answer>
  );
}
