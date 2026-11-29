// "Most dangerous intersections in Queens", "where do cyclists get hit most?" (usefulness Q26, Q27):
// the intersections set's citywide worst list, filtered to a borough when one is named, ranked by
// people killed then injured (or by pedestrians or cyclists injured). Each row maps crashes in its
// neighborhood.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { boroughIn, rankIntersections, X, xName, type XBy, type XIndex } from "../../lib/intersections";
import type { Nav } from "../shell/Workspace";

const SHOWN = 15;
const TITLE: Record<XBy, string> = { severity: "Most dangerous intersections", ped: "Where pedestrians are hit most", cyc: "Where cyclists are hit most" };
const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

export function IntersectionRank({ by, q, boot, places, nav }: { by: XBy; q?: string; boot: Boot; places: Places | undefined; nav: Nav }) {
  const ix = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "intersections");
    return m?.files?.index ? pubJson<XIndex>(m.files.index) : null;
  }, []).data;
  const boro = boroughIn(q ?? "");
  const rows = ix ? rankIntersections(ix.top, ix.ranked_from, by, boro).slice(0, SHOWN) : [];
  const head = by === "cyc" ? X.cyc : by === "ped" ? X.ped : undefined;
  const go = (nta: string | null) => nta && nav({ layers: ["collisions", "boro"], sel: [`nta:${nta}`], level: "nta", rank: undefined, steps: [], cat: by === "cyc" ? "cyclists_injured" : by === "ped" ? "pedestrians_injured" : undefined, query: undefined }, { push: true });
  return (
    <section aria-label="Intersections ranked" {...stylex.props(s.panel)}>
      <p {...stylex.props(s.kick)}>Intersections</p>
      <h2 {...stylex.props(s.title)}>{TITLE[by]}{boro ? ` in ${boro.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}` : ""}</h2>
      {ix === undefined ? <p {...stylex.props(s.lede)}>Reading the crash records…</p>
        : ix === null ? <p {...stylex.props(s.lede)}>The intersections data isn't published yet.</p>
        : (
          <>
            <p {...stylex.props(s.lede)}>
              Crashes reported by NYPD that name both streets, {ix.ranked_from} to today, ranked by {head === X.cyc ? "cyclists injured" : head === X.ped ? "pedestrians injured" : "people killed, then injured"}.
              Choose one to map crashes in its neighborhood.
            </p>
            <ol {...stylex.props(s.rows)}>
              {rows.map(({ row, t: v }, i) => (
                <li key={`${row[0]}|${row[1]}|${row[2]}`}>
                  <button type="button" onClick={() => go(row[5])} {...stylex.props(s.row)}>
                    <span {...stylex.props(s.n)}>{i + 1}</span>
                    <span {...stylex.props(s.name, i === 0 && s.strong)}>{xName(row)}</span>
                    <span {...stylex.props(s.val, i === 0 && s.strong)}>
                      {head != null ? count(v[head]!) : v[X.killed]! > 0 ? plural(v[X.killed]!, "killed", "killed") : `${count(v[X.injured]!)} hurt`}
                    </span>
                    <span {...stylex.props(s.sub)}>
                      {row[5] ? `${places?.nta[row[5]]?.[0] ?? row[5]} · ` : ""}{plural(v[X.crashes]!, "crash", "crashes")}, {count(v[X.injured]!)} injured
                      {v[X.killed]! ? `, ${count(v[X.killed]!)} killed` : ""}, {count(v[X.ped]!)} pedestrians and {count(v[X.cyc]!)} cyclists hurt
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <p {...stylex.props(s.note)}>
              Only crashes whose report names both streets are counted at an intersection, so busy corridors are undercounted. A crash count
              reflects traffic volume as well as danger.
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
  sub: { gridColumn: "2 / 4", fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  note: { margin: "8px 0 0", fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
