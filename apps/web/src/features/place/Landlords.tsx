// "Worst landlords in NYC" (ADR 0015: rank over owner networks). Networks with 50 or more homes,
// ranked by a housing-code measure per 100 homes over the last 36 months, from the landlords
// index. Each row names the network, its size and its count, and opens its page. Small owners are
// never ranked: one bad building is not a pattern, and a person's home is not a landlord.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count } from "@bludhaven/schema/format";
import { monthOf } from "@bludhaven/schema/building";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { networkTitle } from "../owners/words";
import { standingOf } from "../../lib/landlords";

type Row = [id: string, name: string, lots: number, homes: number, count: number, per100: number, office?: 1];
interface TopFile { measures: string[]; min_homes: number; window_months: number; from: number; to: number; top: Record<string, Row[]> }

const WHAT: Record<string, [title: string, unit: string]> = {
  hpdviol: ["HPD housing code violations", "violations"],
  hpdcomp: ["HPD complaints from tenants", "complaints"],
  litig: ["Housing court cases brought by tenants or HPD", "cases"],
  evict: ["Executed evictions", "evictions"],
  dobviol: ["DOB violations", "violations"],
  ecb: ["ECB violations", "violations"],
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const mon = (m: number) => { const x = monthOf(m); return `${MONTHS[x.month - 1]} ${x.year}`; };
const SHOWN = 15;

export function LandlordRank({ measure, boot }: { measure: string; boot: Boot }) {
  const f = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "landlords");
    return m?.files?.top ? pubJson<TopFile>(m.files.top) : null;
  }, []).data;
  const rows = f?.top[measure] ?? [];
  const [title, unit] = WHAT[measure] ?? [measure, "records"];
  const max = Math.max(...rows.slice(0, SHOWN).map((r) => r[5]), 1e-9);
  return (
    <section aria-label="Landlords ranked" {...stylex.props(s.panel)}>
      <p {...stylex.props(s.kick)}>Landlords ranked</p>
      <h2 {...stylex.props(s.title)}>{title} per 100 homes</h2>
      {f ? (
        <p {...stylex.props(s.lede)}>
          Owner networks with {count(f.min_homes)} or more homes, {mon(f.from)} to {mon(f.to)}. A network is every building linked by the
          same owner names, business addresses or registration contacts on HPD filings.
        </p>
      ) : <p {...stylex.props(s.lede)}>{f === null ? "The landlords index isn't published yet." : "Reading the landlords index…"}</p>}
      <ol {...stylex.props(s.rows)}>
        {rows.slice(0, SHOWN).map((r, i) => (
          <li key={r[0]}>
            <a href={`/o/${r[0]}`} {...stylex.props(s.row)}>
              <span {...stylex.props(s.n)}>{i + 1}</span>
              <span {...stylex.props(s.name, i === 0 && s.strong)}>{networkTitle(r[1], r[6] === 1)}</span>
              <span {...stylex.props(s.val, i === 0 && s.strong)}>{r[5].toFixed(r[5] >= 10 ? 0 : 1)}</span>
              <span {...stylex.props(s.sub)}>{count(r[4])} {unit} · {count(r[3])} homes in {count(r[2])} {r[2] === 1 ? "building" : "buildings"}</span>
              <span {...stylex.props(s.track)} aria-hidden="true"><i {...stylex.props(s.bar, i === 0 && s.barFirst)} style={{ inlineSize: `${(r[5] / max) * 100}%` }} /></span>
            </a>
          </li>
        ))}
      </ol>
      {f ? <p {...stylex.props(s.note)}>Counts are public records, not findings of fault: a violation is HPD's, a case is filed, not decided. Larger networks have more buildings to be cited; the rate per home evens that out.</p> : null}
    </section>
  );
}

/**
 * "Does this landlord have a lot of violations?": the building's landlord network against every
 * network with 50 or more homes, per 100 homes over the same 36 months as the ranking.
 */
export function LandlordStanding({ id, measure, boot }: { id: string; measure: string; boot: Boot }) {
  const d = useAsync(async () => {
    const [m, o] = await Promise.all([loadManifest(boot.root, boot.datasets, "landlords"), loadManifest(boot.root, boot.datasets, "owners")]);
    if (!m?.files?.top || !m.files.dist || !m.files.stats) return null;
    const [top, dist, stats, net] = await Promise.all([
      pubJson<TopFile>(m.files.top),
      pubJson<{ dist: Record<string, number[]> }>(m.files.dist),
      pubJson<Record<string, number[]>>(`${m.files.stats}${id.slice(0, 2)}.json`).catch(() => null),
      o?.files?.networks ? pubJson<{ name: string; office?: boolean }>(`${o.files.networks}${id}.json`).catch(() => null) : null,
    ]);
    return { top, st: standingOf(stats?.[id], top.measures, measure, dist.dist[measure], top.min_homes), net };
  }, [id, measure]).data;
  const [title, unit] = WHAT[measure] ?? [measure, "records"];
  const name = d?.net ? networkTitle(d.net.name, d.net.office === true) : "This landlord";
  const st = d?.st;
  const rank = d ? (d.top.top[measure] ?? []).findIndex((r) => r[0] === id) : -1;
  return (
    <section aria-label="Landlord standing" {...stylex.props(s.panel)}>
      <p {...stylex.props(s.kick)}>This building's landlord</p>
      <h2 {...stylex.props(s.title)}><a href={`/o/${id}`} {...stylex.props(s.link)}>{name}</a></h2>
      {d === undefined ? <p {...stylex.props(s.lede)}>Reading the landlords index…</p>
        : !st ? <p {...stylex.props(s.lede)}>{d === null ? "The landlords index isn't published yet." : "This network has no record in the landlords index."}</p>
        : (
          <>
            <p {...stylex.props(s.lede)}>
              {count(st.homes)} homes in {count(st.lots)} {st.lots === 1 ? "building" : "buildings"}. {title}, {mon(d!.top.from)} to {mon(d!.top.to)}:
            </p>
            <p {...stylex.props(s.big)}>
              <span {...stylex.props(s.bigV)}>{st.per100.toFixed(st.per100 >= 10 ? 0 : 1)}</span> per 100 homes
              <span {...stylex.props(s.sub)}> · {count(st.count)} {unit}</span>
            </p>
            {st.ranked && st.pct != null ? (
              <>
                <span {...stylex.props(s.rail)} aria-hidden="true"><i {...stylex.props(s.dot)} style={{ insetInlineStart: `${st.pct}%` }} /></span>
                <p {...stylex.props(s.lede)}>
                  Higher than {st.pct}% of landlord networks with {count(d!.top.min_homes)} or more homes. The typical one has{" "}
                  {st.median != null ? st.median.toFixed(1) : "–"} per 100 homes.
                  {rank >= 0 ? ` It is number ${rank + 1} of all of them.` : ""}
                </p>
              </>
            ) : <p {...stylex.props(s.lede)}>Networks with fewer than {count(d!.top.min_homes)} homes are not ranked: a few buildings can't show a pattern.</p>}
            <p {...stylex.props(s.note)}>A network joins buildings by shared owner names, business addresses or registration contacts on HPD filings; a link can be wrong, and <a href={`/o/${id}`} {...stylex.props(s.link)}>its page</a> shows the evidence. Counts are public records, not findings of fault.</p>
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
    display: "grid", gridTemplateColumns: "20px minmax(0,1fr) auto", columnGap: "8px", rowGap: "2px", alignItems: "baseline",
    borderTop: `1px solid ${color.rule}`, backgroundColor: { default: "transparent", ":hover": color.raise }, textDecoration: "none",
    paddingBlock: "8px 7px", paddingInline: "2px", minHeight: layout.hit, color: color.fg2,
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
  link: { color: "inherit", textDecorationColor: color.rule, textUnderlineOffset: "3px", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  big: { margin: "0 0 8px", fontSize: t.md, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  bigV: { fontSize: t.xl, fontWeight: t.w500, color: color.fg },
  rail: { position: "relative", display: "block", height: "2px", marginBlock: "6px 10px", backgroundColor: color.rule },
  dot: { position: "absolute", top: "-3px", width: "8px", height: "8px", marginInlineStart: "-4px", borderRadius: "50%", backgroundColor: color.fg },
});
