// "Worst landlords in NYC" (ADR 0015: rank over owner networks). Networks with 50 or more homes,
// ranked by a housing-code measure per 100 homes over the last 36 months, from the landlords
// index. Each row names the network, its size and its count, and opens its page. Small owners are
// never ranked: one bad building is not a pattern, and a person's home is not a landlord.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema/format";
import { blockOf, monthOf, type BlockFile, type Lot } from "@bludhaven/schema/building";
import type { NetworkFile } from "@bludhaven/schema/owners";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import { networkTitle } from "../owners/words";
import { standingOf } from "../../lib/landlords";
import { worstLots } from "../../lib/lotLane";
import { titleCase } from "./failing";
import { Answer, Rail, s } from "./Answer";
import { laneHref } from "../dossier/links";

type Row = [id: string, name: string, lots: number, homes: number, count: number, per100: number, office?: 1];
interface TopFile { measures: string[]; min_homes: number; window_months: number; from: number; to: number; top: Record<string, Row[]> }
type Dist = { dist: Record<string, number[]> };

const WHAT: Record<string, [title: string, unit: string, ask: string]> = {
  hpdviol: ["HPD housing code violations", "violations", "worst landlords by hpd violations"],
  hpdcomp: ["HPD complaints from tenants", "complaints", "which landlords have the most tenant complaints"],
  litig: ["Housing court cases brought by tenants or HPD", "cases", "which landlords have the most housing court cases"],
  evict: ["Executed evictions", "evictions", "which landlords have the most evictions"],
  dobviol: ["DOB violations", "violations", "which landlords have the most dob violations"],
  ecb: ["ECB violations", "violations", "which landlords have the most ecb violations"],
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const mon = (m: number) => { const x = monthOf(m); return `${MONTHS[x.month - 1]} ${x.year}`; };
const SHOWN = 15;
const COLS = "20px minmax(0,1fr) 112px";
/** A rate per 100 homes, with thousands grouped ("3,036"). */
const per = (v: number) => (v >= 10 ? count(Math.round(v)) : v.toFixed(1));
/** Over 100 per 100 homes reads better per home too: "3,036 per 100 homes, about 30 a home". */
const perHome = (v: number) => (v >= 200 ? `, about ${count(Math.round(v / 100))} a home` : "");
/** The network's largest lots read for its worst buildings: block files are fetched per lot's block. */
const WORST_OF = 60;
const WORST_SHOWN = 5;
const WORST_COLS = "minmax(0,1fr) 64px";
const st2 = stylex.create({ h: { margin: "14px 0 4px" } });

export function LandlordRank({ measure, boot, ask }: { measure: string; boot: Boot; ask?: (q: string) => void }) {
  const f = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "landlords");
    if (!m?.files?.top) return null;
    const [top, dist] = await Promise.all([pubJson<TopFile>(m.files.top), m.files.dist ? pubJson<Dist>(m.files.dist).catch(() => null) : null]);
    return { ...top, q: dist?.dist[measure] };
  }, [measure]).data;
  const rows = f?.top[measure] ?? [];
  const [title, unit] = WHAT[measure] ?? [measure, "records", ""];
  const scale = railScale(f?.q ?? rows.map((r) => r[5]));
  const top = rows[0];
  return (
    <Answer
      label="Landlords ranked"
      kick={`Rank · landlord networks · per 100 homes${f ? ` · ${mon(f.from)} to ${mon(f.to)}` : ""}`}
      headline={top && f ? <>{networkTitle(top[1], top[6] === 1)} has the most {unit} per home of any large landlord: {per(top[5])} per 100 homes{perHome(top[5])}.</> : `${title} per 100 homes`}
      lede={f ? `${title} per 100 homes, for owner networks with ${count(f.min_homes)} or more homes. A network is every building linked by the same owner names, business addresses or registration contacts on HPD filings. Each rail is every such network: the notch is the median.`
        : f === null ? "The landlords index isn't published yet." : "Reading the landlords index…"}
      note={f ? "Counts are public records, not findings of fault: a violation is HPD's, a case is filed, not decided. Larger networks have more buildings to be cited; the rate per home evens that out." : undefined}
      next={f && ask ? Object.entries(WHAT).filter(([k]) => k !== measure && f.measures.includes(k)).slice(0, 3).map(([, [t, , q]]) => ({ label: t.replace(/ from tenants| brought by tenants or HPD/, ""), go: () => ask(q) })) : undefined}
    >
      {rows.length ? (
        <ol {...stylex.props(s.rows)}>
          {rows.slice(0, SHOWN).map((r, i) => (
            <li key={r[0]}>
              <a href={`/o/${r[0]}`} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.n)}>{i + 1}</span>
                <span {...stylex.props(s.who)}>
                  <span {...stylex.props(s.name, i === 0 && s.strong)}>{networkTitle(r[1], r[6] === 1)}</span>
                  <span {...stylex.props(s.sub)}>{count(r[4])} {unit} · {count(r[3])} homes in {count(r[2])} {r[2] === 1 ? "building" : "buildings"}</span>
                </span>
                <span {...stylex.props(s.cell)}>
                  <span {...stylex.props(s.val, i === 0 && s.strong)}>{per(r[5])}</span>
                  <Rail scale={scale} value={r[5]} strong={i === 0} title={`${per(r[5])} ${unit} per 100 homes`} />
                </span>
              </a>
            </li>
          ))}
        </ol>
      ) : null}
    </Answer>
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
      pubJson<Dist>(m.files.dist),
      pubJson<Record<string, number[]>>(`${m.files.stats}${id.slice(0, 2)}.json`).catch(() => null),
      o?.files?.networks ? pubJson<NetworkFile>(`${o.files.networks}${id}.json`).catch(() => null) : null,
    ]);
    const q = dist.dist[measure];
    return { top, st: standingOf(stats?.[id], top.measures, measure, q, top.min_homes), net, scale: q ? railScale(q) : null };
  }, [id, measure]).data;
  // Its worst buildings on the same measure and months, from the block files of its largest lots.
  const worst = useAsync(d?.net?.lots?.length ? async () => {
    const bm = await loadManifest(boot.root, boot.datasets, "buildings");
    if (!bm?.files?.lots) return null;
    const mine = d.net!.lots.slice(0, WORST_OF).map((l) => l[0]);
    const blocks = await Promise.all([...new Set(mine.map(blockOf))].map((b) => pubJson<BlockFile>(`${bm.files!.lots}${b}.json`).catch(() => null)));
    const lots: Record<string, Lot> = {};
    for (const b of blocks) for (const k of mine) if (b?.lots[k]) lots[k] = b.lots[k]!;
    return { rows: worstLots(lots, measure, d.top.from, d.top.to), read: Object.keys(lots).length, of: d.net!.n };
  } : null, [id, measure, d?.net?.id]).data;
  const [title, unit] = WHAT[measure] ?? [measure, "records", ""];
  const name = d?.net ? networkTitle(d.net.name, d.net.office === true) : "This landlord";
  const st = d?.st;
  const rank = d ? (d.top.top[measure] ?? []).findIndex((r) => r[0] === id) : -1;
  const word = st?.pct == null ? "" : st.pct >= 90 ? "among the worst tenth of" : st.pct >= 75 ? "worse than most" : st.pct <= 25 ? "better than most" : "about typical for";
  return (
    <Answer
      label="Landlord standing"
      kick="Profile · this building's landlord"
      headline={<><a href={`/o/${id}`} {...stylex.props(s.link)}>{name}</a>{st?.ranked && word ? ` is ${word} large landlords on ${unit}.` : ""}</>}
      lede={d === undefined ? "Reading the landlords index…" : !st ? (d === null ? "The landlords index isn't published yet." : "This network has no record in the landlords index.")
        : `${count(st.homes)} homes in ${count(st.lots)} ${st.lots === 1 ? "building" : "buildings"}. ${title}, ${mon(d!.top.from)} to ${mon(d!.top.to)}:`}
      note={st ? <>A network joins buildings by shared owner names, business addresses or registration contacts on HPD filings; a link can be wrong, and <a href={`/o/${id}`} {...stylex.props(s.link)}>its page</a> shows the evidence. Counts are public records, not findings of fault.</> : undefined}
    >
      {st && d ? (
        <>
          <p {...stylex.props(s.big)}>
            <span {...stylex.props(s.bigV)}>{per(st.per100)}</span> per 100 homes
            <span {...stylex.props(s.sub)}> · {count(st.count)} {unit}</span>
          </p>
          {st.ranked && st.pct != null ? (
            <>
              {d.scale ? <span {...stylex.props(s.railWide)}><Rail scale={d.scale} value={st.per100} strong title={`${per(st.per100)} per 100 homes, higher than ${st.pct}% of networks`} /></span> : null}
              <p {...stylex.props(s.lede)}>
                Higher than {st.pct}% of landlord networks with {count(d.top.min_homes)} or more homes. The typical one has{" "}
                {st.median != null ? st.median.toFixed(1) : "–"} per 100 homes.
                {rank >= 0 ? ` It is number ${rank + 1} of all of them.` : ""}
              </p>
            </>
          ) : <p {...stylex.props(s.lede)}>Networks with fewer than {count(d.top.min_homes)} homes are not ranked: a few buildings can't show a pattern.</p>}
          {worst?.rows.length ? (
            <>
              <p {...stylex.props(s.kick, st2.h)}>Its worst buildings, per 100 homes{worst.read < worst.of ? ` · of its ${count(worst.read)} largest` : ""}</p>
              <ol {...stylex.props(s.rows)}>
                {worst.rows.slice(0, WORST_SHOWN).map((r) => (
                  <li key={r.bbl}>
                    <a href={laneHref(r.bbl, measure)} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: WORST_COLS }}>
                      <span {...stylex.props(s.who)}>
                        <span {...stylex.props(s.name)}>{r.a ? titleCase(r.a) : `Lot ${r.bbl}`}</span>
                        <span {...stylex.props(s.sub)}>{count(r.n)} {unit} · {count(r.units)} homes</span>
                      </span>
                      <span {...stylex.props(s.val)}>{per(r.per100)}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
        </>
      ) : null}
    </Answer>
  );
}
