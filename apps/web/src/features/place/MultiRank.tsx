// A rank over several measures (ADR 0015): "safest neighborhoods for families". Each measure is a
// rate per 1,000 residents from its own cube and the ACS set; places are ordered by the mean of their
// percentiles, and every measure stays beside the order with its own small rail, so a place that is
// quiet on crime but dangerous on its streets shows both. Clicking a row maps the first measure there.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { LayerId, MeasureRef } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { eventFrame } from "../../lib/eventFrame";
import { multiRank } from "../../lib/multiRank";
import { loadAcs, ratesPer } from "../../lib/rates";
import type { Nav } from "../shell/Workspace";

const LABEL: Record<string, string> = {
  "nypd.felony": "Felonies", nypd: "Crime complaints", shootings: "Shootings", collisions: "Crashes",
  "collisions.pedestrians_injured": "Pedestrians hurt", "collisions.killed": "Traffic deaths", "311x.noise": "Noise complaints",
};
const keyOf = (m: MeasureRef) => (m.cat ? `${m.dataset}.${m.cat}` : m.dataset);
const SHOWN = 12;
const WORD = { nta: "neighborhoods", tract: "tracts", zip: "ZIP codes" } as const;

export function MultiRank({ measures, dir, level, boot, places, nav }: { measures: MeasureRef[]; dir: "low" | "high"; level: "nta" | "tract" | "zip"; boot: Boot; places: Places | undefined; nav: Nav }) {
  const d = useAsync(async () => {
    const acs = await loadAcs(boot);
    if (!acs) return null;
    const series = await Promise.all(measures.map(async (m) => {
      const man = await loadManifest(boot.root, boot.datasets, m.dataset);
      const ef = man ? await eventFrame(man, 9999, m.cat, undefined, level) : undefined;
      if (!ef || ef.level !== level) return null;
      const rows = ef.frame.ids.flatMap((id, i) => { const v = ef.frame.areas[i]!.value; return v == null ? [] : [{ id, v }]; });
      return { key: keyOf(m), label: LABEL[keyOf(m)] ?? ef.catLabel ?? ef.unit, period: ef.period, rows: ratesPer(acs, level, "residents", rows) };
    }));
    const ok = series.filter((s): s is NonNullable<typeof s> => !!s);
    return { series: ok, rows: multiRank(ok, dir) };
  }, [measures.map(keyOf).join(","), dir, level]).data;
  const name = (id: string) => (level === "nta" ? places?.nta[id]?.[0] : level === "zip" ? `ZIP ${id}` : places?.tract[id]?.[0].replace("Census tract", "Tract")) ?? id;
  const go = (id: string) => d?.series[0] && nav({ layers: [d.series[0].key.split(".")[0] as LayerId, "boro"], sel: [`${level}:${id}`], level, rank: undefined, steps: [], cat: d.series[0].key.split(".")[1], query: undefined }, { push: true });
  return (
    <section aria-label="Ranked on several measures" {...stylex.props(s.panel)}>
      <p {...stylex.props(s.kick)}>Ranked on {measures.length} measures</p>
      <h2 {...stylex.props(s.title)}>{dir === "low" ? "Safest" : "Least safe"} {WORD[level]}, per resident</h2>
      {d === undefined ? <p {...stylex.props(s.lede)}>Reading {measures.length} datasets and the census…</p>
        : !d || !d.rows.length ? <p {...stylex.props(s.lede)}>{d === null ? "Residents per place (the ACS set) aren't published yet, so places can't be ranked per resident." : "No place has every measure."}</p>
        : (
          <>
            <p {...stylex.props(s.lede)}>
              Each place's {d.series.map((x) => x.label.toLowerCase()).join(", ")} per 1,000 residents ({d.series[0]!.period}), as a percentile
              among {d.rows.length} {WORD[level]}; the order is the average. Places with fewer than 500 residents are left out.
            </p>
            <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: `20px minmax(0,1fr) repeat(${d.series.length}, 64px)` }}>
              <span />
              <span />
              {d.series.map((x) => <span key={x.key} {...stylex.props(s.hcol)}>{x.label}</span>)}
            </div>
            <ol {...stylex.props(s.rows)}>
              {d.rows.slice(0, SHOWN).map((r, i) => (
                <li key={r.id}>
                  <button type="button" onClick={() => go(r.id)} {...stylex.props(s.row)} style={{ gridTemplateColumns: `20px minmax(0,1fr) repeat(${d.series.length}, 64px)` }}>
                    <span {...stylex.props(s.n)}>{i + 1}</span>
                    <span {...stylex.props(s.name, i === 0 && s.strong)}>{name(r.id)}</span>
                    {r.vals.map((v, k) => (
                      <span key={k} {...stylex.props(s.cell)} title={`${d.series[k]!.label}: ${v} per 1,000, higher than ${r.pcts[k]}% of ${WORD[level]}`}>
                        {v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString("en-US")}
                        <span {...stylex.props(s.track)} aria-hidden="true"><i {...stylex.props(s.bar)} style={{ inlineSize: `${Math.max(r.pcts[k]!, 2)}%` }} /></span>
                      </span>
                    ))}
                  </button>
                </li>
              ))}
            </ol>
            <p {...stylex.props(s.note)}>
              Rates are per resident, so places with many workers or visitors and few residents (Midtown, airports, parks) read high. A percentile bar
              is how a place compares on that measure alone; short is good. Counts are reports, not proof of crime or fault.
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
  head: { display: "grid", columnGap: "8px", paddingInline: "2px", marginBottom: "4px" },
  hcol: { fontSize: t.sm, color: color.fg3, textAlign: "end", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  rows: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
  row: {
    display: "grid", columnGap: "8px", alignItems: "baseline", inlineSize: "100%", textAlign: "start", font: "inherit", cursor: "pointer",
    borderWidth: 0, borderTop: `1px solid ${color.rule}`, backgroundColor: { default: "transparent", ":hover": color.raise },
    paddingBlock: "8px 7px", paddingInline: "2px", minHeight: layout.hit, color: color.fg2,
    transitionProperty: "background-color", transitionDuration: motion.press, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  n: { fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  name: { fontSize: t.md, color: color.fg2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  strong: { color: color.fg, fontWeight: t.w500 },
  cell: { fontSize: t.sm, color: color.fg2, textAlign: "end", fontVariantNumeric: "tabular-nums" },
  track: { display: "block", height: "2px", marginTop: "4px", backgroundColor: color.rule },
  bar: { display: "block", height: "100%", backgroundColor: color.fg3, marginInlineStart: "auto" },
  note: { margin: "8px 0 0", fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
