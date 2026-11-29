// "Where do 311 complaints go unanswered longest?" (usefulness Q48): average days from a 311 request
// to its closing, by neighborhood, for the latest full year, from the 311x cubes' closed and
// days-open measures, for every request or one type the question names. Rows select the place.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count, NO_VALUE, type LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import { cityDays, responseTimes } from "../../lib/response";
import type { Nav } from "../shell/Workspace";

const SHOWN = 12;

export function Response311({ cat, boot, places, nav }: { cat?: string; boot: Boot; places: Places | undefined; nav: Nav }) {
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "311x");
    const suf = cat ? `.${cat}` : "";
    const cc = m?.cubes[`311x.nta.2020.closed${suf}`], dc = m?.cubes[`311x.nta.2020.days_open${suf}`];
    if (!cc || !dc) return null;
    const [ids, c, dd] = await Promise.all([loadIds(cc.ids), loadCube(cc.series.nominal ?? Object.values(cc.series)[0]!), loadCube(dc.series.nominal ?? Object.values(dc.series)[0]!)]);
    const now = new Date().getFullYear();
    const year = c.years.map((y) => y.year).filter((y) => y < now).pop() ?? c.years[c.years.length - 1]!.year;
    const val = (cube: typeof c, scale: number) => Array.from(cube.years.find((y) => y.year === year)?.value ?? [], (v) => (v === NO_VALUE ? null : v * scale));
    const rows = responseTimes(ids, val(c, cc.scale ?? 1), val(dd, dc.scale ?? 1));
    const label = (m!.headline as { categories?: { key: string; label: string }[] } | undefined)?.categories?.find((x) => x.key === cat)?.label;
    return { year, rows, city: cityDays(rows), label };
  }, [cat]).data;
  const shown = d?.rows.slice(0, SHOWN) ?? [];
  const max = shown[0]?.days ?? 1;
  const go = (id: string) => nav({ layers: ["311x" as LayerId, "boro"], sel: [`nta:${id}`], level: "nta", rank: undefined, steps: [], cat, query: undefined }, { push: true });
  return (
    <section aria-label="311 response times" {...stylex.props(s.panel)}>
      <p {...stylex.props(s.kick)}>311 response</p>
      <h2 {...stylex.props(s.title)}>Where {d?.label ? `${d.label.toLowerCase()} requests` : "311 requests"} take longest to close</h2>
      {d === undefined ? <p {...stylex.props(s.lede)}>Reading 311 requests…</p>
        : d === null ? <p {...stylex.props(s.lede)}>Time to close isn't published for 311 yet.</p>
        : (
          <>
            <p {...stylex.props(s.lede)}>
              Average days from a request to the agency closing it, {d.year}, by neighborhood{d.city != null ? `; ${d.city} days across the city` : ""}.
              Neighborhoods with fewer than 200 closed requests are left out.
            </p>
            <ol {...stylex.props(s.rows)}>
              {shown.map((r, i) => (
                <li key={r.id}>
                  <button type="button" onClick={() => go(r.id)} {...stylex.props(s.row)}>
                    <span {...stylex.props(s.n)}>{i + 1}</span>
                    <span {...stylex.props(s.name, i === 0 && s.strong)}>{places?.nta[r.id]?.[0] ?? r.id}</span>
                    <span {...stylex.props(s.val, i === 0 && s.strong)}>{r.days.toFixed(1)} days</span>
                    <span {...stylex.props(s.sub)}>{count(r.closed)} requests closed</span>
                    <span {...stylex.props(s.track)} aria-hidden="true"><i {...stylex.props(s.bar, i === 0 && s.barFirst)} style={{ inlineSize: `${(r.days / max) * 100}%` }} /></span>
                  </button>
                </li>
              ))}
            </ol>
            <p {...stylex.props(s.note)}>
              Closed is when the agency marks the request done, which may be an inspection or a referral, not a fix. Requests still open are not
              counted, so the slowest places may read faster than they are.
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
  track: { gridColumn: "2 / 4", display: "block", height: "2px", marginTop: "4px", backgroundColor: color.rule },
  bar: { display: "block", height: "100%", backgroundColor: color.fg3 },
  barFirst: { backgroundColor: color.fg },
  note: { margin: "8px 0 0", fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
