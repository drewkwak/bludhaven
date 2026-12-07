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
import { localHref } from "../../lib/i18n";
import { intlLocale } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";
import { Rich } from "../../lib/rich";
import type { ReactNode } from "react";

type Row = [id: string, name: string, lots: number, homes: number, count: number, per100: number, office?: 1];
interface TopFile { measures: string[]; min_homes: number; window_months: number; from: number; to: number; top: Record<string, Row[]> }
type Dist = { dist: Record<string, number[]> };

/** Each measure: its title, the unit counted, the question that ranks it, and its short name for a chip. */
const WHAT: Record<string, [title: () => string, unit: () => string, ask: string, short: () => string]> = {
  hpdviol: [msg.pl_ll_hpdviol, msg.pl_ll_unit_violations, "worst landlords by hpd violations", msg.pl_ll_hpdviol],
  hpdcomp: [msg.pl_ll_hpdcomp, msg.pl_ll_unit_complaints, "which landlords have the most tenant complaints", msg.pl_ll_hpdcomp_short],
  litig: [msg.pl_ll_litig, msg.pl_ll_unit_cases, "which landlords have the most housing court cases", msg.pl_ll_litig_short],
  evict: [msg.pl_ll_evict, msg.pl_ll_unit_evictions, "which landlords have the most evictions", msg.pl_ll_evict],
  dobviol: [msg.pl_ll_dobviol, msg.pl_ll_unit_violations, "which landlords have the most dob violations", msg.pl_ll_dobviol],
  ecb: [msg.pl_ll_ecb, msg.pl_ll_unit_violations, "which landlords have the most ecb violations", msg.pl_ll_ecb],
  heat: [msg.pl_ll_heat, msg.pl_ll_unit_complaints, "which landlords have the most heat complaints", msg.pl_ll_heat_short],
};
/** A borough's FIPS code: its digit in a BBL, which names its file of the borough lists, and "in the Bronx". */
const BORO: Record<string, [digit: string, scope: () => string]> = {
  "36061": ["1", msg.pl_ll_in_1],
  "36005": ["2", msg.pl_ll_in_2],
  "36047": ["3", msg.pl_ll_in_3],
  "36081": ["4", msg.pl_ll_in_4],
  "36085": ["5", msg.pl_ll_in_5],
};
/** The measure's title and unit in the page's language; an unknown measure keeps its key. */
const what = (measure: string): [string, string] => { const w = WHAT[measure]; return w ? [w[0](), w[1]()] : [measure, msg.pl_cat_records()]; };
const mon = (m: number) => { const x = monthOf(m); return new Date(Date.UTC(x.year, x.month - 1, 15)).toLocaleString(intlLocale(), { month: "short", year: "numeric", timeZone: "UTC" }); };
const SHOWN = 15;
const COLS = "20px minmax(0,1fr) 112px";
/** A rate per 100 homes, with thousands grouped ("3,036"). */
const per = (v: number) => (v >= 10 ? count(Math.round(v)) : v.toFixed(1));
/** Over 100 per 100 homes reads better per home too: "3,036 per 100 homes, about 30 a home". */
/** The network's largest lots read for its worst buildings: block files are fetched per lot's block. */
const WORST_OF = 60;
const WORST_SHOWN = 5;
const WORST_COLS = "minmax(0,1fr) 64px";
const st2 = stylex.create({ h: { margin: "14px 0 4px" } });

/** The ranking file, and a borough's own lists in place of the city's when it has them. */
async function loadRank(boot: Boot, measure: string, digit: string | undefined) {
  const m = await loadManifest(boot.root, boot.datasets, "landlords");
  if (!m?.files?.top) return null;
  const boros = m.files.boros;
  const [top, dist, own] = await Promise.all([
    pubJson<TopFile>(m.files.top),
    m.files.dist ? pubJson<Dist>(m.files.dist).catch(() => null) : null,
    digit !== undefined && boros !== undefined ? pubJson<Pick<TopFile, "top">>(`${boros}${digit}.json`).catch(() => null) : null,
  ]);
  return { ...top, top: own?.top ?? top.top, inBoro: !!own, q: dist?.dist[measure] };
}

/** The ranking as asked: the file, the borough's words when its own list was read, the rows and their rail. */
function useRank(boot: Boot, measure: string, boro: string | undefined) {
  const place = boro !== undefined ? BORO[boro] : undefined;
  const digit = place?.[0];
  const f = useAsync(() => loadRank(boot, measure, digit), [measure, digit]).data;
  const scope = f?.inBoro === true && place ? place[1]() : undefined;
  const rows = f?.top[measure] ?? [];
  return { f, scope, cityOnly: !!place && !scope, rows, scale: railScale(f?.q ?? rows.map((r) => r[5])) };
}

export function LandlordRank({ measure, boro, boot, ask }: { measure: string; boro?: string; boot: Boot; ask?: (q: string) => void }) {
  const { f, scope, cityOnly, rows, scale } = useRank(boot, measure, boro);
  const [title, unit] = what(measure);
  const top = rows[0];
  return (
    <Answer
      label={msg.pl_ll_label()}
      kick={f ? msg.pl_ll_kick_period({ from: mon(f.from), to: mon(f.to) }) : msg.pl_ll_kick()}
      headline={top && f ? headlineOf(top, unit, scope) : msg.pl_ll_per100({ title })}
      lede={ledeOf(f, title, scope)}
      note={f ? noteOf(cityOnly) : undefined}
      next={f && ask ? nextOf(measure, f.measures, ask) : undefined}
    >
      {rows.length ? <RankRows rows={rows} unit={unit} scale={scale} /> : null}
    </Answer>
  );
}

/** The top row in words. Over 100 per 100 homes reads better per home too: "3,036 per 100 homes, about 30 a home". */
function headlineOf(top: Row, unit: string, scope: string | undefined) {
  const v = { name: networkTitle(top[1], top[6] === 1), unit, rate: per(top[5]), home: count(Math.round(top[5] / 100)) };
  const perHome = top[5] >= 200;
  if (scope) return perHome ? msg.pl_ll_headline_home_in({ ...v, scope }) : msg.pl_ll_headline_in({ ...v, scope });
  return perHome ? msg.pl_ll_headline_home(v) : msg.pl_ll_headline(v);
}

/** The other measures to rank by, as chips. */
const nextOf = (measure: string, measures: string[], ask: (q: string) => void) =>
  Object.entries(WHAT).filter(([k]) => k !== measure && measures.includes(k)).slice(0, 3).map(([, [, , q, short]]) => ({ label: short(), go: () => ask(q) }));

/** The ranked networks: name, size and count, the rate on a rail; each opens its page. */
function RankRows({ rows, unit, scale }: { rows: Row[]; unit: string; scale: ReturnType<typeof railScale> }) {
  return (
    <ol {...stylex.props(s.rows)}>
      {rows.slice(0, SHOWN).map((r, i) => (
        <li key={r[0]}>
          <a href={localHref(`/o/${r[0]}`)} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
            <span {...stylex.props(s.n)}>{i + 1}</span>
            <span {...stylex.props(s.who)}>
              <span {...stylex.props(s.name, i === 0 && s.strong)}>{networkTitle(r[1], r[6] === 1)}</span>
              <span {...stylex.props(s.sub)}>{msg.pl_ll_row({ count: r[2], n: count(r[4]), unit, homes: count(r[3]), buildings: count(r[2]) })}</span>
            </span>
            <span {...stylex.props(s.cell)}>
              <span {...stylex.props(s.val, i === 0 && s.strong)}>{per(r[5])}</span>
              <Rail scale={scale} value={r[5]} strong={i === 0} title={msg.pl_ll_rail({ rate: per(r[5]), unit })} />
            </span>
          </a>
        </li>
      ))}
    </ol>
  );
}

/** The note, saying so when a borough was asked and only the city's list is published. */
const noteOf = (cityOnly: boolean) => (cityOnly ? `${msg.pl_ll_no_boro()} ${msg.pl_ll_note()}` : msg.pl_ll_note());

/** What the ranking counts, and where: the whole city, or a borough's buildings alone. */
function ledeOf(f: { min_homes: number } | null | undefined, title: string, scope: string | undefined) {
  if (f === null) return msg.pl_ll_missing();
  if (f === undefined) return msg.pl_ll_loading();
  const n = count(f.min_homes);
  return scope ? msg.pl_ll_lede_in({ title, n, scope }) : msg.pl_ll_lede({ title, n });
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
  const [title, unit] = what(measure);
  const name = d?.net ? networkTitle(d.net.name, d.net.office === true) : msg.pl_ll_this();
  const st = d?.st;
  const rank = d ? (d.top.top[measure] ?? []).findIndex((r) => r[0] === id) : -1;
  // The owner's name links to its page, inside the sentence.
  const link = { a: (c: ReactNode) => <a href={localHref(`/o/${id}`)} {...stylex.props(s.link)}>{c}</a> };
  const standing = st?.pct == null ? undefined : st.pct >= 90 ? msg.pl_ll_stand_worst : st.pct >= 75 ? msg.pl_ll_stand_worse : st.pct <= 25 ? msg.pl_ll_stand_better : msg.pl_ll_stand_typical;
  return (
    <Answer
      label={msg.pl_ll_standing()}
      kick={msg.pl_ll_standing_kick()}
      headline={st?.ranked && standing
        ? <Rich parts={standing.parts({ name, unit })} tags={link} />
        : <a href={localHref(`/o/${id}`)} {...stylex.props(s.link)}>{name}</a>}
      lede={d === undefined ? msg.pl_ll_loading() : !st ? (d === null ? msg.pl_ll_missing() : msg.pl_ll_no_record())
        : msg.pl_ll_standing_lede({ count: st.lots, homes: count(st.homes), lots: count(st.lots), title, from: mon(d.top.from), to: mon(d.top.to) })}
      note={st ? <Rich parts={msg.pl_ll_standing_note.parts({ page: msg.pl_ll_its_page() })} tags={link} /> : undefined}
    >
      {st && d ? (
        <>
          <p {...stylex.props(s.big)}>
            {<Rich parts={(msg.pl_lane_big).parts({ rate: per(st.per100) })} tags={BIG} />}
            <span {...stylex.props(s.sub)}> · {count(st.count)} {unit}</span>
          </p>
          {st.ranked && st.pct != null ? (
            <>
              {d.scale ? <span {...stylex.props(s.railWide)}><Rail scale={d.scale} value={st.per100} strong title={msg.pl_ll_stand_rail({ rate: per(st.per100), pct: String(st.pct) })} /></span> : null}
              <p {...stylex.props(s.lede)}>
                {msg.pl_ll_higher_than({ pct: String(st.pct), n: count(d.top.min_homes), median: st.median != null ? st.median.toFixed(1) : "–" })}
                {rank >= 0 ? ` ${msg.pl_ll_number({ rank: String(rank + 1) })}` : ""}
              </p>
            </>
          ) : <p {...stylex.props(s.lede)}>{msg.pl_ll_not_ranked({ n: count(d.top.min_homes) })}</p>}
          {worst?.rows.length ? (
            <>
              <p {...stylex.props(s.kick, st2.h)}>{worst.read < worst.of ? msg.pl_ll_worst_of({ n: count(worst.read) }) : msg.pl_ll_worst()}</p>
              <ol {...stylex.props(s.rows)}>
                {worst.rows.slice(0, WORST_SHOWN).map((r) => (
                  <li key={r.bbl}>
                    <a href={localHref(laneHref(r.bbl, measure))} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: WORST_COLS }}>
                      <span {...stylex.props(s.who)}>
                        <span {...stylex.props(s.name)}>{r.a ? titleCase(r.a) : msg.pl_lot_title({ bbl: r.bbl })}</span>
                        <span {...stylex.props(s.sub)}>{msg.pl_ll_worst_row({ n: count(r.n), unit, homes: count(r.units) })}</span>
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

// The big figure inside a message ({#big}…{/big}).
const BIG = { big: (c: ReactNode) => <span {...stylex.props(s.bigV)}>{c}</span> };
