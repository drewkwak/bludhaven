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
import { intlLocale } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

const SHOWN = 12;
const Z = 3;
const COLS = "minmax(0,1fr) 64px 56px";
// The dataset's name takes the row's width; the month, line and change sit beneath.
const st = stylex.create({ span: { gridColumn: "1 / -1" } });
const pc = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`;
/** "2025-05" as "May 2025", in the page's language. */
const monthName = (ym: string) => new Intl.DateTimeFormat(intlLocale(), { month: "long", year: "numeric", timeZone: "UTC" }).format(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1));
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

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
      label={msg.pl2_mc_label()}
      kick={d?.month ? msg.pl2_mc_kick_month({ month: monthName(d.month) }) : msg.pl2_mc_kick()}
      headline={top && d ? `${msg.pl2_mc_top({ name: top.name, n: count(Math.round(top.n)), month: monthName(top.month), typical: count(Math.round(top.typical)), pc: pc((top.ratio - 1) * 100) })} ${msg.pl2_mc_moved({ count: d.rows.length, n: String(d.rows.length), total: String(d.considered) })}`
        : d ? msg.pl2_mc_none({ total: String(d.considered) }) : msg.pl2_mc_title()}
      lede={d === undefined ? msg.pl2_mc_reading() : d === null ? msg.pl2_mc_unpublished() : msg.pl2_mc_lede({ z: String(Z) })}
      note={d ? msg.pl2_mc_note() : undefined}
      next={ask ? [{ label: msg.pl2_mc_next(), go: () => ask("what's the weirdest pattern in the data") }] : undefined}
    >
      {shown.length ? (
        <ol {...stylex.props(s.rows)}>
          {shown.map((r, i) => (
            <li key={r.ds}>
              <button type="button" onClick={() => go(r.ds)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.name, i === 0 && s.strong, st.span)}>{r.name}</span>
                <span {...stylex.props(s.sub)}>{msg.pl2_mc_row({ month: cap(monthName(r.month)), n: count(Math.round(r.n)), typical: count(Math.round(r.typical)) })}</span>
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
