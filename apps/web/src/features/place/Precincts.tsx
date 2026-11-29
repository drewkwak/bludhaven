// "Which precincts have the most complaints?": NYPD precincts ranked per 1,000 residents for the
// latest full year, with the count beside, from the precincts set (counts by the precinct NYPD
// records) and the ACS set (residents summed from the tracts in each precinct).
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { acsValue, count } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { loadAcs } from "../../lib/rates";
import { latestYear, precinctName, rankPrecincts, type PrecinctSet } from "../../lib/precincts";

const WHAT: Record<string, [title: string, unit: string]> = {
  complaints: ["Crime complaints", "complaints"], "complaints.F": ["Felony complaints", "felonies"],
  arrests: ["Arrests", "arrests"], shootings: ["Shootings", "shootings"],
};
const SHOWN = 15;

export function PrecinctRank({ measure, cat, q, boot }: { measure: string; cat?: string; q?: string; boot: Boot }) {
  const dir = /\b(fewest|least|lowest|safest)\b/i.test(q ?? "") ? "low" : "high";
  const d = useAsync(async () => {
    const [m, acs] = await Promise.all([loadManifest(boot.root, boot.datasets, "precincts"), loadAcs(boot)]);
    if (!m?.files?.set || !acs) return null;
    const set = await pubJson<PrecinctSet>(m.files.set);
    const year = latestYear(set, measure);
    if (year == null) return null;
    const rows = rankPrecincts(set, (g) => acsValue(acs, acs.tract[g], "population").e, measure, year, cat);
    return { year, rows: dir === "low" ? rows.slice().reverse() : rows };
  }, [measure, cat, dir]).data;
  const [title, unit] = WHAT[cat ? `${measure}.${cat}` : measure] ?? [measure, "records"];
  const shown = d?.rows.slice(0, SHOWN) ?? [];
  const max = Math.max(...(d?.rows ?? []).map((r) => r.per1000), 1e-9);
  return (
    <section aria-label="Precincts ranked" {...stylex.props(s.panel)}>
      <p {...stylex.props(s.kick)}>Precincts ranked</p>
      <h2 {...stylex.props(s.title)}>{title} per 1,000 residents{d ? `, ${d.year}` : ""}</h2>
      {d === undefined ? <p {...stylex.props(s.lede)}>Reading the precincts and the census…</p>
        : d === null ? <p {...stylex.props(s.lede)}>The precincts set or residents per place (ACS) aren't published yet.</p>
        : (
          <>
            <p {...stylex.props(s.lede)}>
              All {d.rows.length} residential precincts, {dir === "low" ? "lowest" : "highest"} rate first. Counted by the precinct NYPD records, with
              residents summed from the census tracts inside each.
            </p>
            <ol {...stylex.props(s.rows)}>
              {shown.map((r, i) => (
                <li key={r.id} {...stylex.props(s.row)}>
                  <span {...stylex.props(s.n)}>{i + 1}</span>
                  <span {...stylex.props(s.name, i === 0 && s.strong)}>{precinctName(r.id)}</span>
                  <span {...stylex.props(s.val, i === 0 && s.strong)}>{r.per1000 < 10 ? r.per1000.toFixed(1) : count(Math.round(r.per1000))}</span>
                  <span {...stylex.props(s.sub)}>{count(r.n)} {unit} · {count(r.residents)} residents</span>
                  <span {...stylex.props(s.track)} aria-hidden="true"><i {...stylex.props(s.bar, i === 0 && s.barFirst)} style={{ inlineSize: `${(r.per1000 / max) * 100}%` }} /></span>
                </li>
              ))}
            </ol>
            <p {...stylex.props(s.note)}>
              Precincts with many workers, shoppers or visitors and few residents (Midtown, the Financial District) read high per resident. Complaints are
              reports to the police, not convictions. Central Park and other precincts with under 5,000 residents are left out.
            </p>
          </>
        )}
    </section>
  );
}

const fadeIn = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

const s = stylex.create({
  panel: { paddingTop: "14px", paddingInline: "20px", paddingBottom: "10px", borderBottom: `1px solid ${color.rule}`, animationName: fadeIn, animationDuration: motion.fade, animationTimingFunction: motion.easeOut },
  kick: { margin: 0, fontSize: t.sm, color: color.fg3, letterSpacing: "0.04em", textTransform: "uppercase" },
  title: { margin: "2px 0 6px", fontSize: t.md, fontWeight: t.w500, color: color.fg },
  lede: { margin: "0 0 10px", fontSize: t.sm, lineHeight: t.lh, color: color.fg2 },
  rows: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
  row: { display: "grid", gridTemplateColumns: "20px minmax(0,1fr) auto", columnGap: "8px", rowGap: "2px", alignItems: "baseline", borderTop: `1px solid ${color.rule}`, paddingBlock: "8px 7px", paddingInline: "2px", color: color.fg2 },
  n: { fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  name: { fontSize: t.md, color: color.fg2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  strong: { color: color.fg, fontWeight: t.w500 },
  val: { fontSize: t.md, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  sub: { gridColumn: "2 / 4", fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  track: { gridColumn: "2 / 4", display: "block", height: "2px", marginTop: "4px", backgroundColor: color.rule },
  bar: { display: "block", height: "100%", backgroundColor: color.fg3 },
  barFirst: { backgroundColor: color.fg },
  note: { margin: "8px 0 0", fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
