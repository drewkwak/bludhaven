// "Where is air quality worst?" and "hottest neighborhoods in summer" (usefulness Q42, Q43), from the
// environment set: the Community Air Survey's annual means by community district, with the
// neighborhoods in each, and the Heat Vulnerability Index by ZIP. Rows select those places on the map.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { airRank, heatGroups, type EnvSet } from "../../lib/environment";
import type { Nav } from "../shell/Workspace";

const SHOWN = 12;
const fmt = (v: number) => v.toFixed(1);

export function EnvironmentRank({ cat, boot, places, nav }: { cat: string; boot: Boot; places: Places | undefined; nav: Nav }) {
  const set = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "environment");
    return m?.files?.set ? pubJson<EnvSet>(m.files.set) : null;
  }, []).data;
  const pick = (sel: string[], level: "nta" | "zip") => nav({ sel, level, rank: undefined, steps: [], query: undefined }, { push: true });
  if (set === undefined) return <Shell kick="Environment" title="Reading the environment data…" />;
  if (set === null) return <Shell kick="Environment" title="The environment data isn't published yet." />;
  if (cat === "hvi") {
    const g = heatGroups(set);
    return (
      <Shell kick="Heat" title="Where summer heat is most dangerous">
        <p {...stylex.props(s.lede)}>
          DOHMH's Heat Vulnerability Index scores each ZIP code from 1 to 5 on surface temperature, green space, air conditioning, and residents' age,
          income and health. Level 5 is where heat waves send the most people to hospital. Choose a ZIP to select it on the map.
        </p>
        {g.filter((x) => x.level >= 4).map((x) => (
          <div key={x.level} {...stylex.props(s.group)}>
            <p {...stylex.props(s.gh)}>Level {x.level}{x.level === 5 ? ", most vulnerable" : ""} · {x.boroughs.reduce((a, [, zs]) => a + zs.length, 0)} ZIP codes</p>
            {x.boroughs.map(([b, zs]) => (
              <p key={b} {...stylex.props(s.chips)}>
                <span {...stylex.props(s.boro)}>{b}</span>
                {zs.map((z) => <button key={z} type="button" onClick={() => pick([`zip:${z}`], "zip")} {...stylex.props(s.chip, x.level === 5 && s.chipHot)}>{z}</button>)}
              </p>
            ))}
          </div>
        ))}
        <p {...stylex.props(s.note)}>The index measures who is hurt by heat, not the temperature alone; it is published by ZIP, so it can't be read block by block.</p>
      </Shell>
    );
  }
  const key = set.air[cat] ? cat : "pm25";
  const r = airRank(set, key), r2 = airRank(set, key === "no2" ? "pm25" : "no2");
  const [name, kind, unit] = set.measures[key] ?? [key, "", ""];
  if (!r) return <Shell kick="Air" title="No air survey values for this pollutant." />;
  const other = new Map(r2?.rows.map((x) => [x.cd, x.v]));
  const max = r.rows[0]?.v ?? 1, min = r.rows[r.rows.length - 1]?.v ?? 0;
  return (
    <Shell kick="Air" title={`${name}, worst community districts`}>
      <p {...stylex.props(s.lede)}>
        {kind} in {r.year} from the NYC Community Air Survey, in {unit}{r.city != null ? `; the city as a whole is ${fmt(r.city)}` : ""}.
        {r2 ? ` ${set.measures[key === "no2" ? "pm25" : "no2"]?.[0]} beside it.` : ""} Choose a district to select its neighborhoods.
      </p>
      <ol {...stylex.props(s.rows)}>
        {r.rows.slice(0, SHOWN).map((x, i) => (
          <li key={x.cd}>
            <button type="button" onClick={() => x.ntas.length && pick(x.ntas.map((n) => `nta:${n}`), "nta")} {...stylex.props(s.row)}>
              <span {...stylex.props(s.n)}>{i + 1}</span>
              <span {...stylex.props(s.name, i === 0 && s.strong)}>{x.name}</span>
              <span {...stylex.props(s.val, i === 0 && s.strong)}>{fmt(x.v)}</span>
              <span {...stylex.props(s.sub)}>
                {x.ntas.slice(0, 3).map((n) => places?.nta[n]?.[0] ?? n).join(", ")}{x.ntas.length > 3 ? ` and ${x.ntas.length - 3} more` : ""}
                {other.get(x.cd) != null ? ` · ${set.measures[key === "no2" ? "pm25" : "no2"]?.[0].split(" (")[0]} ${fmt(other.get(x.cd)!)}` : ""}
              </span>
              <span {...stylex.props(s.track)} aria-hidden="true"><i {...stylex.props(s.bar, i === 0 && s.barFirst)} style={{ inlineSize: `${max > min ? 8 + ((x.v - min) / (max - min)) * 92 : 100}%` }} /></span>
            </button>
          </li>
        ))}
      </ol>
      <p {...stylex.props(s.note)}>Survey values are modeled annual means for whole districts; streets beside highways and truck routes run higher than their district.</p>
    </Shell>
  );
}

function Shell({ kick, title, children }: { kick: string; title: string; children?: React.ReactNode }) {
  return (
    <section aria-label={title} {...stylex.props(s.panel)}>
      <p {...stylex.props(s.kick)}>{kick}</p>
      <h2 {...stylex.props(s.title)}>{title}</h2>
      {children}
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
  row: {
    display: "grid", gridTemplateColumns: "20px minmax(0,1fr) auto", columnGap: "8px", rowGap: "2px", alignItems: "baseline", inlineSize: "100%",
    textAlign: "start", font: "inherit", cursor: "pointer", borderWidth: 0, borderTop: `1px solid ${color.rule}`,
    backgroundColor: { default: "transparent", ":hover": color.raise }, paddingBlock: "8px 7px", paddingInline: "2px", minHeight: layout.hit, color: color.fg2,
    transitionProperty: "background-color", transitionDuration: motion.press, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  n: { fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  name: { fontSize: t.md, color: color.fg2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  strong: { color: color.fg, fontWeight: t.w500 },
  val: { fontSize: t.md, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  sub: { gridColumn: "2 / 4", fontSize: t.sm, color: color.fg3 },
  track: { gridColumn: "2 / 4", display: "block", height: "2px", marginTop: "4px", backgroundColor: color.rule },
  bar: { display: "block", height: "100%", backgroundColor: color.fg3 },
  barFirst: { backgroundColor: color.fg },
  group: { marginBottom: "10px" },
  gh: { margin: "0 0 6px", fontSize: t.sm, color: color.fg, fontWeight: t.w500 },
  chips: { margin: "0 0 6px", display: "flex", flexWrap: "wrap", gap: "4px", alignItems: "baseline" },
  boro: { fontSize: t.sm, color: color.fg3, minInlineSize: "96px" },
  chip: {
    font: "inherit", fontSize: t.sm, fontVariantNumeric: "tabular-nums", cursor: "pointer", color: color.fg2, paddingBlock: "2px", paddingInline: "6px",
    borderWidth: "1px", borderStyle: "solid", borderColor: color.rule, borderRadius: "3px", backgroundColor: { default: "transparent", ":hover": color.raise },
    transitionProperty: "background-color", transitionDuration: motion.press, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  chipHot: { color: color.fg, borderColor: color.fg3 },
  note: { margin: "8px 0 0", fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
