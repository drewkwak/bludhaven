// One-building ("lot") answer panels unified on one shared block loader, lot map ring, and RankedList:
// BlockRats, BlockWork, BuildingVerdict, HeatSeason, LotFact, LotLane, and NearestSubway.
import * as stylex from "@stylexjs/stylex";
import { count, usd } from "@bludhaven/schema";
import { BUILDING_LANES, blockOf, formatBbl, monthIndex, monthOf, type BlockFile } from "@bludhaven/schema/building";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import type { Boot } from "../../../lib/boot";
import { addressesIn, namedBuilding } from "../../../lib/addresses";
import { addressWords } from "../../../lib/addressWords";
import { askedBuilding } from "../../../lib/askedBuilding";
import { useAnswerMap } from "../../../lib/answerPaint";
import { blockRats, type RatRow } from "../../../lib/blockRats";
import { blockWork, monthName, type WorkRow } from "../../../lib/blockWork";
import { networkOfLot } from "../../../lib/building";
import { LANE_WORDS, reasons, VERDICT_WORDS, verdictOf, versusWords, type PeerFile } from "../../../lib/buildingVerdict";
import { loadManifest, useAsync } from "../../../lib/data";
import { HEAT_CAT, heatSeasons, seasonName, seasonOf } from "../../../lib/heatSeason";
import { getLocale, intlLocale } from "../../../lib/i18n";
import { openPage } from "../../../lib/instantLinks";
import { laneYears } from "../../../lib/lotLane";
import { lowerName } from "../../../lib/lowerName";
import { median } from "../../../lib/math";
import { jobBlockOf, jobShardOf, jobsByLot, type JobShard, type LotJobs } from "../../../lib/projects";
import { pubJson } from "../../../lib/pub";
import { Rich } from "../../../lib/rich";
import { upperFirst } from "../../../lib/titleCase";
import { decodeTransit, DETOUR, nearestStations, NO_PATH, routesOf, type TransitFile } from "../../../lib/transit";
import { sales } from "../../dossier/card";
import { monthLong, prettyOwner } from "../../dossier/format";
import { laneHref } from "../../dossier/links";
import { plainLane } from "../../dossier/plainLanes";
import { Answer, BIG, BORO_NAMES, RankedList, rateFmt, s, StatRow } from "../Answer";
import { Spark } from "../Dossier";
import { titleCase } from "../failing";
import { m as msg } from "../../../paraglide/messages.js";

const st = stylex.create({ kind: { color: color.fg2 }, more: { cursor: "pointer", listStylePosition: "inside" } });

const per100 = (n: number, u: number) => (n * 100) / u;
const nowMonth = () => { const d = new Date(); return monthIndex(d.getFullYear(), d.getMonth() + 1); };
const rentsHomes = (homes: number | undefined) => homes === undefined || homes > 0;
const typedIn = (q: string) => addressesIn(q, 1)[0] ?? namedBuilding(q);
const boroName = (bbl: string) => BORO_NAMES[+bbl[0]!] ?? "NYC";
const lotAddr = (a: string | null | undefined, bbl: string) => (a ? titleCase(a) : msg.pl_lot_title({ bbl: formatBbl(bbl) }));
const lotHere = (q: string, bbl: string, a: string | null | undefined) => { const t = typedIn(q); return t ? addressWords(t) : a ? titleCase(a) : msg.pl_lot({ bbl: formatBbl(bbl) }); };
const ratLots = (n: number) => msg.pl_rats_lots({ count: n, n: count(n) });
const ratOtherLots = (n: number) => msg.pl_rats_other_lots({ count: n, n: count(n) });
const ratAway = (m: number | null) => (m == null ? msg.pl_rats_on_block() : msg.pl_rats_away({ m: String(Math.round(m / 5) * 5) }));
const monShort = (month: number) => new Date(Date.UTC(2000, month - 1, 15)).toLocaleString(intlLocale(), { month: "short", timeZone: "UTC" });

function useLotBlock(boot: Boot, bbl: string) {
  return useAsync(async () => {
    const manifest = await loadManifest(boot.root, boot.datasets, "buildings");
    const block = manifest?.files?.lots ? await pubJson<BlockFile>(`${manifest.files.lots}${blockOf(bbl)}.json`).catch(() => null) : null;
    if (!block) return null;
    const lot = block.lots[bbl];
    return { manifest: manifest!, block, lot, at: lot?.lon != null && lot.lat != null ? ([lot.lon, lot.lat] as const) : null, homes: lot?.u ?? undefined };
  }, [bbl]).data;
}

function useLotRingAt(at: readonly [number, number] | null | undefined, title: string | undefined, unit = "ringed on the map") {
  useAnswerMap(at && title ? { kind: "points", points: [[at[0], at[1], 1]], title, unit } : null, [at, title, unit]);
}

export function BlockRats({ bbl, q = "", boot, ask }: { bbl: string; q?: string; boot: Boot; ask?: (q: string) => void }) {
  const MONTHS = 36, COLS = "minmax(0,1fr) 52px 44px";
  const blk = useLotBlock(boot, bbl);
  const d = blk === undefined ? undefined : blk === null ? null : blockRats(blk.block.lots, bbl, nowMonth() - (MONTHS - 1), nowMonth());
  const here = lotHere(q, bbl, d?.here?.a), block = Number(bbl.slice(1, 6));
  useLotRingAt(blk?.at, d !== undefined ? msg.pl_rats_ring({ here }) : undefined);
  const others = d?.rows.filter((r) => r.rats > 0) ?? [], mine = d?.here && d.here.rats > 0 ? d.here : undefined;
  const addr = (r: Pick<RatRow, "a" | "bbl">) => lotAddr(r.a, r.bbl);
  const headline = !d ? msg.pl_rats_around({ here })
    : mine ? (others.length ? msg.pl_rats_found_others({ count: mine.rats, n: count(mine.rats), here, month: monthName(mine.lastRats), others: ratOtherLots(others.length) }) : msg.pl_rats_found({ count: mine.rats, n: count(mine.rats), here, month: monthName(mine.lastRats) }))
    : others.length ? msg.pl_rats_none_here({ here, lots: ratLots(others.length), nearest: addr(others[0]!), away: ratAway(others[0]!.m), month: monthName(others[0]!.lastRats) })
    : d.inspected ? <>{msg.pl_rats_none_around({ here })} {d.here?.inspections ? msg.pl_rats_checked_with({ lots: ratLots(d.inspected) }) : msg.pl_rats_checked_without({ lots: ratOtherLots(d.inspected) })}</>
    : msg.pl_rats_no_inspection({ block: String(block), here });
  return (
    <Answer
      label={msg.pl_rats_label()} kick={msg.pl_rats_kick({ block: String(block) })} headline={headline}
      lede={d === undefined ? msg.pl_rats_loading() : d === null ? msg.pl_block_missing() : msg.pl_rats_lede({ months: String(MONTHS), lots: ratLots(d.lots), inspected: count(d.inspected), rats: count(d.withRats) })}
      note={d ? msg.pl_rats_note() : undefined}
      next={ask ? [...(rentsHomes(blk?.homes) ? [{ label: msg.pl_next_good_building(), go: () => ask("is this a good building to rent in") }] : []), { label: msg.pl_rats_next_construction(), go: () => ask("is there construction planned next door") }] : undefined}
    >
      {d?.here ? (
        <StatRow cols={COLS} item={{
          key: bbl, href: laneHref(bbl, "rodent"), name: here, strong: true,
          sub: d.here.lastRats >= 0 ? msg.pl_rats_here_rats({ month: monthName(d.here.lastRats) }) : d.here.last >= 0 ? msg.pl_rats_checked({ month: monthName(d.here.last) }) : msg.pl_rats_here_never({ years: String(MONTHS / 12) }),
          cells: [{ val: count(d.here.inspections), sub: msg.pl_rats_col_checks() }, { val: count(d.here.rats), sub: msg.pl_rats_col_rats(), strong: d.here.rats > 0 }],
        }} />
      ) : null}
      {d?.rows.length ? (
        <RankedList numbered={false} cols={COLS} heading={msg.pl_rats_on_the_block()} items={d.rows.slice(0, 12).map((r) => ({
          key: r.bbl, href: laneHref(r.bbl, "rodent"), name: addr(r), strong: r.rats > 0,
          sub: r.rats > 0 ? msg.pl_rats_row_rats({ away: ratAway(r.m), month: monthName(r.lastRats) }) : msg.pl_rats_row_checked({ away: ratAway(r.m), month: monthName(r.last) }),
          cells: [{ val: count(r.inspections), sub: msg.pl_rats_col_checks() }, { val: count(r.rats), sub: msg.pl_rats_col_rats(), strong: r.rats > 0 }],
        }))} />
      ) : null}
    </Answer>
  );
}

const jobWords = (j: LotJobs) => `${(/^[aeiou]/i.test(j.kind) ? msg.pl_work_job_an : msg.pl_work_job_a)({ kind: j.kind.toLowerCase() })}${j.scale.length ? ` (${j.scale.join(", ")})` : ""}`;
const JobLine = ({ j }: { j: LotJobs | undefined }) =>
  j ? <><span {...stylex.props(st.kind)}>{j.kind}</span>{j.scale.length ? ` · ${j.scale.join(" · ")}` : ""}{j.words ? ` · ${j.words}` : ""}{j.jobs > 1 ? ` · ${msg.pl_work_jobs({ count: j.jobs, n: count(j.jobs) })}` : ""}</> : null;

export function BlockWork({ bbl, q, boot, ask }: { bbl: string; q?: string; boot: Boot; ask?: (q: string) => void }) {
  const MONTHS = 24, NEXT_DOOR = 40, COLS = "minmax(0,1fr) 64px 64px";
  const blk = useLotBlock(boot, bbl);
  const d = blk === undefined ? undefined : blk === null ? null : blockWork(blk.block.lots, bbl, nowMonth() - (MONTHS - 1), nowMonth());
  const jobs = useAsync(async () => {
    if (!d) return null;
    const m = await loadManifest(boot.root, boot.datasets, "projects");
    if (!m?.files?.jobs) return null;
    const shard = await pubJson<JobShard>(`${m.files.jobs}${jobShardOf(bbl)}`).catch(() => null);
    return jobsByLot(shard?.[jobBlockOf(bbl)] ?? [], new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth() - (MONTHS - 1), 1)).toISOString().slice(0, 10));
  }, [bbl, !!d]).data;
  const job = (k: string) => jobs?.get(k), addr = (r: Pick<WorkRow, "a" | "bbl">) => lotAddr(r.a, r.bbl);
  const away = (m: number | null) => (m == null ? msg.pl_rats_on_block() : m < NEXT_DOOR ? msg.pl_work_next_door({ m: String(Math.round(m)) }) : ratAway(m));
  const near = d?.rows.filter((r) => r.m != null && r.m < NEXT_DOOR) ?? [], first = d?.rows[0];
  const here = askedBuilding(q) ?? (d?.here ? addr(d.here) : msg.pl_lot({ bbl: formatBbl(bbl) }));
  useLotRingAt(blk?.at, d !== undefined ? msg.pl_work_ring({ here }) : undefined);
  const what = (r: WorkRow) => {
    const filed = r.filings ? msg.pl_work_filed({ count: r.filings, n: count(r.filings) }) : "", issued = r.permits ? msg.pl_work_issued({ count: r.permits, n: count(r.permits) }) : "";
    return filed && issued ? msg.pl_work_both({ filed, issued }) : filed || issued;
  };
  return (
    <Answer
      label={msg.pl_work_label()} kick={msg.pl_work_kick({ block: String(Number(bbl.slice(1, 6))) })}
      headline={d ? (near.length ? (() => { const j = job(near[0]!.bbl), v = { count: near.length, n: count(near.length), lot: addr(near[0]!), what: what(near[0]!), month: monthName(near[0]!.last), job: j ? jobWords(j) : "" }; return j ? msg.pl_work_next_door_job(v) : msg.pl_work_next_door_headline(v); })()
        : first ? msg.pl_work_nothing_next_door({ count: d.rows.length, n: count(d.rows.length), here, nearest: addr(first), away: away(first.m) })
        : msg.pl_work_none({ block: String(Number(bbl.slice(1, 6))), here })) : msg.pl_work_around({ here })}
      lede={d === undefined ? msg.pl_work_loading() : d === null ? msg.pl_block_missing() : msg.pl_work_lede({ months: String(MONTHS), lots: ratLots(d.lots), m: String(NEXT_DOOR) })}
      note={d ? (jobs ? `${msg.pl_work_note()} ${msg.pl_work_note_jobs()}` : msg.pl_work_note()) : undefined}
      next={ask ? [...(boot.root.datasets.planned ? [{ label: msg.pl_work_next_sun(), go: () => openPage(`/b/${bbl}#sunlight`) }] : []), { label: msg.pl_rats_label(), go: () => ask("are there rats on this street") }, ...(rentsHomes(blk?.homes) ? [{ label: msg.pl_next_good_building(), go: () => ask("is this a good building to rent in") }] : [])] : undefined}
    >
      {d?.here ? (
        <StatRow cols={COLS} item={{
          key: bbl, href: laneHref(bbl, "filings"), name: here, strong: true, wrapSub: true,
          sub: d.here.last >= 0 ? msg.pl_work_this_building_month({ month: monthName(d.here.last) }) : msg.pl_work_this_building(),
          sub2: job(bbl) ? <JobLine j={job(bbl)} /> : undefined,
          cells: [{ val: count(d.here.filings), sub: msg.pl_work_col_filed() }, { val: count(d.here.permits), sub: msg.pl_work_col_permits() }],
        }} />
      ) : null}
      {d?.rows.length ? (
        <RankedList numbered={false} cols={COLS} heading={msg.pl_work_on_block()} items={d.rows.slice(0, 12).map((r) => ({
          key: r.bbl, href: laneHref(r.bbl, "filings"), name: addr(r), strong: r.m != null && r.m < NEXT_DOOR, wrapSub: true,
          sub: r.m == null ? msg.pl_work_row_block({ month: monthName(r.last) }) : msg.pl_work_row_m({ m: String(Math.round(r.m)), month: monthName(r.last) }),
          sub2: job(r.bbl) ? <JobLine j={job(r.bbl)} /> : undefined,
          cells: [{ val: count(r.filings), sub: msg.pl_work_col_filed() }, { val: count(r.permits), sub: msg.pl_work_col_permits() }],
        }))} />
      ) : null}
    </Answer>
  );
}

export function BuildingVerdict({ bbl, q = "", boot, ask }: { bbl: string; q?: string; boot: Boot; ask?: (q: string) => void }) {
  const YEARS = 3, COLS = "minmax(0,1fr) 64px 64px";
  const blk = useLotBlock(boot, bbl);
  const d = useAsync(async () => {
    if (blk === undefined) return undefined;
    if (!blk) return null;
    const to = new Date().getFullYear(), peers = blk.manifest.files?.peers ? await pubJson<PeerFile>(blk.manifest.files.peers).catch(() => null) : null;
    const v = verdictOf(blk.block.lots, bbl, to - (YEARS - 1), to, peers);
    return v ? { v, owner: boot.root.datasets.owners ? await networkOfLot(boot, bbl).catch(() => undefined) : undefined } : null;
  }, [bbl, blk]).data;
  const v = d?.v, typed = typedIn(q), boro = boroName(bbl);
  const here = typed ? addressWords(typed) : v?.address ? addressWords(titleCase(v.address)) : msg.pl_lot({ bbl: formatBbl(bbl) });
  useLotRingAt(blk?.at, d ? msg.pl_bv_map_title({ here }) : undefined, msg.pl_bv_map_unit());
  return (
    <Answer
      label={msg.pl_bv_label()} kick={v ? msg.pl_bv_kick_years({ here, boro, from: String(v.years[0]), to: String(v.years.at(-1)) }) : `${here}, ${boro}`}
      headline={v ? (v.call === "thin" && !v.units ? msg.pl_bv_no_homes({ here, boro }) : msg.pl_bv_headline({ verdict: VERDICT_WORDS[v.call], here, boro, reasons: reasons(v) })) : msg.pl_bv_question({ here })}
      lede={d === undefined ? msg.pl_lane_loading() : d === null ? msg.pl_bv_missing() : (() => {
        const x = v!, base = { years: String(YEARS), units: count(x.units ?? 0), peers: x.peers ?? "", lots: count(x.blockLots), homes: count(x.blockHomes) };
        const first = (x.peers ? (x.units ? msg.pl_bv_lede_peers_units : msg.pl_bv_lede_peers) : x.units ? msg.pl_bv_lede_block_units : msg.pl_bv_lede_block)(base);
        return [first, x.peers ? msg.pl_bv_counts_peers() : msg.pl_bv_counts_block(), d.owner ? msg.pl_bv_owner({ name: titleCase(d.owner.name) }) : ""].filter(Boolean).join(" ");
      })()}
      note={v ? msg.pl_bv_note() : undefined}
      next={ask ? [...(d?.owner ? [{ label: msg.pl_next_landlord_violations(), go: () => ask("does this landlord have a lot of violations") }] : []), { label: msg.pl_bv_next_heat(), go: () => ask("has this building had heat complaints in winter") }, { label: msg.pl_bv_next_stabilized(), go: () => ask("is this building rent stabilized") }] : undefined}
    >
      {v ? (
        <>
          <RankedList numbered={false} cols="minmax(0,1fr) auto" ariaLabel={msg.pl_bv_records_aria({ years: String(YEARS) })} items={v.lanes.map((l) => ({
            key: l.lane, href: laneHref(bbl, l.lane.split(".")[0]), name: upperFirst(LANE_WORDS[l.lane]), strong: l.side === "worse", sub: versusWords(l), wrapSub: true,
            cells: [{ val: count(l.n), strong: l.side === "worse", sub: v.units && l.cmpHomes ? <Spark values={l.byYear} typical={l.blockByYear.map((n) => (n * v.units!) / l.cmpHomes)} w={56} /> : undefined }],
          }))} />
          <details>
            <summary {...stylex.props(s.sub, st.more)}>{v.peers ? msg.pl_bv_per100_peers() : msg.pl_bv_per100_block()}</summary>
            <RankedList numbered={false} cols={COLS} ariaLabel={msg.pl_bv_per100_aria()} headers={[{}, { label: msg.pl_col_here(), end: true }, { label: v.peers ? msg.pl_bv_col_size() : msg.pl_col_block(), end: true }]}
              items={v.lanes.map((l) => ({ key: l.lane, name: upperFirst(LANE_WORDS[l.lane]), cells: [{ val: rateFmt(l.per100) }, { val: rateFmt(l.block100) }] }))} />
          </details>
          <StatRow cols="minmax(0,1fr)" item={{ key: "page", href: `/b/${bbl}${typed ? `?${new URLSearchParams({ a: typed })}` : ""}`, name: msg.pl_bv_every({ here }), strong: true, sub: msg.pl_bv_open_page() }} />
        </>
      ) : null}
    </Answer>
  );
}

export function HeatSeason({ bbl, q, boot, ask }: { bbl: string; q?: string; boot: Boot; ask?: (q: string) => void }) {
  const SEASONS = 7;
  const blk = useLotBlock(boot, bbl);
  const d = useAsync(async () => {
    if (blk === undefined) return undefined;
    if (!blk?.lot) return null;
    const categorized = Object.values(blk.block.lots).some((l) => Object.keys(l.e).some((k) => k.startsWith("hpdcomp:")));
    const last = nowMonth(), open = seasonOf(last) != null, first = (seasonOf(last) ?? monthOf(last).year - 1) - (SEASONS - 1);
    const h = heatSeasons(blk.lot.e[HEAT_CAT], first, last), full = h.seasons[h.seasons.length - (open ? 2 : 1)];
    const rates = (b: BlockFile) => (full ? Object.entries(b.lots).filter(([k, l]) => k !== bbl && (l.u ?? 0) >= 3).map(([, l]) => per100(heatSeasons(l.e[HEAT_CAT], full.start, monthIndex(full.start + 1, 5)).seasons[0]!.n, l.u!)) : []);
    let others = rates(blk.block);
    const nearby = others.length < 3 && full;
    if (nearby && blk.manifest.files?.lots) {
      const b0 = blockOf(bbl), n = Number(b0.slice(1));
      let done = 0;
      for (const reach of [3, 10, 25]) {
        const ids = Array.from({ length: reach - done }, (_, i) => done + i + 1).flatMap((k) => [-k, k]).map((k) => n + k).filter((x) => x > 0).map((x) => `${b0[0]}${String(x).padStart(5, "0")}`);
        others = [...others, ...(await Promise.all(ids.map((id) => pubJson<BlockFile>(`${blk.manifest.files!.lots}${id}.json`).catch(() => null)))).flatMap((x) => (x ? rates(x) : []))];
        done = reach;
        if (others.length >= 3) break;
      }
    }
    return { ...h, open, categorized, address: blk.lot.a, units: blk.lot.u, full, others: others.length >= 3 ? median(others) : undefined, nearby: !!nearby };
  }, [bbl, blk]).data;
  const here = askedBuilding(q) ?? (d?.address ? titleCase(d.address) : msg.pl_lot({ bbl: formatBbl(bbl) }));
  useLotRingAt(blk?.at, d !== undefined ? msg.pl_heat_ring({ here }) : undefined);
  const cur = d?.open ? d.seasons[d.seasons.length - 1] : undefined, total = d?.seasons.reduce((a, x) => a + x.n, 0) ?? 0;
  const worst = d?.seasons.reduce((a, x) => (x.n > a.n ? x : a), d.seasons[0]!);
  const months = (ms: number[]) => [...new Set(ms.map((m) => monthOf(m).month))].sort((a, b) => ((a + 2) % 12) - ((b + 2) % 12)).map(monShort).join(", ");
  return (
    <Answer
      label={msg.pl_heat_label()} kick={d ? msg.pl_heat_kick_seasons({ n: String(d.seasons.length) }) : msg.pl_heat_kick()}
      headline={d ? (!d.categorized ? msg.pl_heat_at({ here }) : total === 0 ? msg.pl_heat_none({ here, seasons: String(d.seasons.length) })
        : d.full && d.units && d.others != null ? (() => {
          const mine = per100(d.full.n, d.units), r = d.others > 0 ? mine / d.others : mine > 0 ? Infinity : 1;
          const v = { season: seasonName(d.full.start), here, rate: mine.toFixed(1), typical: d.nearby ? msg.pl_heat_typical_nearby() : msg.pl_heat_typical_block(), others: d.others.toFixed(1) };
          const line = (r >= 1.25 ? msg.pl_heat_cmp_more : r <= 0.8 ? msg.pl_heat_cmp_fewer : msg.pl_heat_cmp_same)(v);
          return cur ? `${msg.pl_heat_so_far_lead({ n: count(cur.n), season: seasonName(cur.start) })} ${line}` : line;
        })()
        : (() => {
          const v = { count: total, n: count(total), here, seasons: String(d.seasons.length), worst: worst ? seasonName(worst.start) : "", k: worst ? count(worst.n) : "", cur: cur ? count(cur.n) : "" };
          return (worst && worst.n ? (cur ? msg.pl_heat_total_most_cur : msg.pl_heat_total_most) : cur ? msg.pl_heat_total_cur : msg.pl_heat_total)(v);
        })()) : msg.pl_heat_at({ here })}
      lede={d === undefined ? msg.pl_heat_loading() : d === null ? msg.pl_lot_missing() : !d.categorized ? msg.pl_heat_uncategorized()
        : [msg.pl_heat_lede(), d.full && d.units && d.others == null ? msg.pl_heat_lede_rate({ season: seasonName(d.full.start), rate: per100(d.full.n, d.units).toFixed(1) }) : "", (cur ? msg.pl_heat_lede_all_cur : msg.pl_heat_lede_all)({ count: total, n: count(total), seasons: String(d.seasons.length), cur: cur ? count(cur.n) : "" })].filter(Boolean).join(" ")}
      note={d?.categorized ? [msg.pl_heat_note(), d.summer ? msg.pl_heat_note_summer({ n: count(d.summer) }) : "", msg.pl_heat_note_call()].filter(Boolean).join(" ") : undefined}
      next={[{ label: msg.pl_heat_next_compare(), go: () => openPage(`/compare?${new URLSearchParams({ e: `lot:${bbl}` })}`) }, ...(ask ? [...(rentsHomes(blk?.homes) ? [{ label: msg.pl_next_good_building(), go: () => ask("is this a good building to rent in") }] : []), { label: msg.pl_next_who_owns(), go: () => ask("who owns this building") }] : [])]}
    >
      {d?.categorized ? (
        <>
          <p {...stylex.props(s.big)}><Rich parts={msg.pl_heat_big.parts({ n: count(total), seasons: String(d.seasons.length) })} tags={BIG} /> <Spark values={d.seasons.map((x) => x.n)} w={96} h={20} /></p>
          <RankedList numbered={false} cols="minmax(0,1fr) 72px" items={d.seasons.slice().reverse().map((x, i) => ({
            key: String(x.start), href: laneHref(bbl, "hpdcomp"), name: i === 0 && d.open ? msg.pl_heat_season_so_far({ season: seasonName(x.start) }) : seasonName(x.start),
            sub: x.n ? months(x.months) : msg.pl_heat_none_short(), val: count(x.n), strong: x === worst && x.n > 0,
          }))} />
        </>
      ) : null}
    </Answer>
  );
}

export type LotFactKind = "owner" | "sale";

export function LotFact({ bbl, kind, q = "", boot, ask }: { bbl: string; kind: LotFactKind; q?: string; boot: Boot; ask?: (q: string) => void }) {
  const PARTIAL_PER_HOME = 20_000, PARTIAL_HOMES = 20;
  const blk = useLotBlock(boot, bbl);
  const network = useAsync(async () => (kind === "owner" && blk?.lot ? networkOfLot(boot, bbl).catch(() => undefined) : undefined), [bbl, kind, !!blk?.lot]).data;
  const lot = blk?.lot, typed = typedIn(q), here = typed ? addressWords(typed) : lot?.a ? addressWords(lot.a) : msg.pl_lot({ bbl: formatBbl(bbl) });
  const where = `${here}, ${boroName(bbl)}`, page = `/b/${bbl}${typed ? `?${new URLSearchParams({ a: typed })}` : ""}#${kind === "owner" ? "network" : "sales"}`;
  if (kind === "owner") {
    const owner = lot?.o ? prettyOwner(lot.o) : undefined;
    return (
      <Answer
        label={msg.pl_fact_owner_label()} kick={msg.pl_fact_owner_kick({ where })}
        headline={blk === undefined ? msg.pl_fact_who_owns({ here }) : !lot ? msg.pl_fact_not_listed({ here }) : owner ? (network ? msg.pl_fact_owned_network({ where, owner, network: prettyOwner(network.name) }) : msg.pl_fact_owned({ where, owner })) : lot.oh === "small" ? msg.pl_fact_small({ where }) : msg.pl_fact_no_owner({ where })}
        lede={owner ? msg.pl_fact_owner_lede() : undefined} note={msg.pl_fact_owner_note()}
        next={[{ label: msg.pl_fact_owner_page(), go: () => openPage(page) }, ...(ask && network ? [{ label: msg.pl_next_landlord_violations(), go: () => ask("does this landlord have a lot of violations") }] : [])]}
      />
    );
  }
  const homes = lot?.u ?? 0, partial = (x: { usd: number | null }) => x.usd != null && homes >= PARTIAL_HOMES && x.usd / homes < PARTIAL_PER_HOME;
  const sold = lot ? sales(lot) : [], whole = sold.filter((x) => !partial(x)), last = whole[0], priced = whole.find((x) => x.usd != null), parts = sold.length - whole.length;
  return (
    <Answer
      label={msg.pl_fact_sale_label()} kick={msg.pl_fact_sale_kick({ where })}
      headline={blk === undefined ? msg.pl_fact_last_sell({ here }) : !lot ? msg.pl_fact_not_listed({ here })
        : !last ? (parts ? msg.pl_fact_no_sale_parts({ count: parts, where, n: String(parts) }) : msg.pl_fact_no_sale({ where }))
        : last.usd != null ? (last.n > 1 ? msg.pl_fact_sold_many({ where, month: monthLong(last.m), price: usd(last.usd), n: String(last.n) }) : msg.pl_fact_sold({ where, month: monthLong(last.m), price: usd(last.usd) }))
        : priced ? msg.pl_fact_no_price_last({ where, month: monthLong(last.m), price: usd(priced.usd!), when: monthLong(priced.m) }) : msg.pl_fact_no_price({ where, month: monthLong(last.m) })}
      lede={parts ? msg.pl_fact_parts({ count: parts, n: count(parts), under: usd(PARTIAL_PER_HOME), homes: count(homes) }) : sold.length > 1 ? msg.pl_fact_sales_on_record({ n: count(sold.length) }) : undefined}
      note={msg.pl_fact_sale_note()} next={[{ label: msg.pl_fact_sale_page(), go: () => openPage(page) }]}
    >
      <RankedList numbered={false} cols="minmax(0,1fr) auto" ariaLabel={msg.pl_fact_sales_aria()} items={sold.slice(0, 5).map((x) => ({
        key: String(x.m), name: monthLong(x.m), wrapSub: true,
        sub: partial(x) ? msg.pl_fact_part() : x.n > 1 ? msg.pl_fact_month_sales({ n: String(x.n) }) : undefined,
        cells: [{ val: x.usd != null ? usd(x.usd) : msg.pl_fact_no_price_short(), strong: true }],
      }))} />
    </Answer>
  );
}

export function LotLane({ bbl, lane, q = "", boot, ask }: { bbl: string; lane: string; q?: string; boot: Boot; ask?: (q: string) => void }) {
  const YEARS = 10, COLS = "minmax(0,1fr) 64px 64px";
  const lanes = BUILDING_LANES.find((l) => l.key === lane) ?? { key: lane, label: msg.pl_lane_records(), group: "", source: msg.pl_lane_source_city() };
  const units = lane === "bedbug", meta = units ? { ...lanes, label: msg.pl_lane_bedbug_units() } : getLocale() === "en" ? lanes : { ...lanes, label: plainLane(lane, lanes.label) };
  const blk = useLotBlock(boot, bbl);
  const d = blk === undefined ? undefined : blk === null ? null : (() => {
    const to = new Date().getFullYear(), y = laneYears(blk.block.lots, bbl, units ? "bedbug.units" : lane, to - (YEARS - 1), to);
    return y ? { ...y, filed: units ? laneYears(blk.block.lots, bbl, lane, to - (YEARS - 1), to)?.here : undefined } : null;
  })();
  const what = lowerName(meta.label), here = lotHere(q, bbl, d?.a);
  useLotRingAt(blk?.at, d !== undefined ? `${meta.label}: ${here}` : undefined);
  const homes = d?.units && d.units > 0 ? d.units : undefined, mine = d && homes ? per100(d.total, homes) : undefined;
  const alone = !!d && (d.blockLots === 0 || d.blockUnits === 0), theirs = d && !alone ? per100(d.block.reduce((a, b) => a + b, 0), d.blockUnits) : undefined;
  const than = mine != null && theirs != null ? (theirs === 0 ? (mine > 0 ? "none" : "") : mine > theirs * 1.5 ? "times" : mine < theirs / 1.5 ? "fewer" : "about") : "";
  const first = d?.years[0], records = meta.group === "Housing code" ? msg.pl_lane_records_hpd() : msg.pl_lane_records_city();
  const total = () => {
    const v = { n: count(d!.total), what, here, first: String(first), month: monthName(d!.last) };
    if (mine == null) return msg.pl_lane_total(v);
    const w = { ...v, rate: rateFmt(mine) };
    return than === "none" ? msg.pl_lane_total_block_none(w) : than === "times" ? msg.pl_lane_total_times({ ...w, times: rateFmt(mine / theirs!) }) : than === "fewer" ? msg.pl_lane_total_fewer(w) : than === "about" ? msg.pl_lane_total_about(w) : msg.pl_lane_total_rate(w);
  };
  const yearRows = d ? d.years.map((y, i) => ({ y, n: d.here[i]!, b: d.block[i]!, none: d.filed?.[i] === 0 })).filter((_, i, all) => all.slice(0, i + 1).some((x) => x.n > 0 || x.b > 0)).reverse() : [];
  return (
    <Answer
      label={meta.label} kick={d ? msg.pl_lane_kick_years({ what, first: String(first), last: String(d.years[d.years.length - 1]) }) : msg.pl_lane_kick({ what })}
      headline={d ? (d.total ? total() : theirs ? msg.pl_lane_none_block({ what, here, first: String(first), rate: rateFmt(theirs) }) : msg.pl_lane_none({ what, here, first: String(first) })) : msg.pl_lane_at({ label: meta.label, here })}
      lede={d === undefined ? msg.pl_lane_loading() : d === null ? msg.pl_block_missing()
        : alone ? (homes ? msg.pl_lane_lede_alone_homes({ what, first: String(first), records, source: meta.source, homes: count(homes) }) : msg.pl_lane_lede_alone({ what, first: String(first), records, source: meta.source }))
        : homes ? msg.pl_lane_lede_block_homes({ what, first: String(first), records, source: meta.source, lots: count(d.blockLots), units: count(d.blockUnits), homes: count(homes) })
        : msg.pl_lane_lede_block({ what, first: String(first), records, source: meta.source, lots: count(d.blockLots), units: count(d.blockUnits) })}
      note={d ? [msg.pl_lane_note(), lane === "evict" ? msg.pl_lane_note_evict() : "", units ? msg.pl_lane_note_bedbug() : ""].filter(Boolean).join(" ") : undefined}
      next={ask ? [...(rentsHomes(d ? (d.units ?? undefined) : undefined) ? [{ label: msg.pl_next_good_building(), go: () => ask("is this a good building to rent in") }] : []), { label: msg.pl_next_landlord_violations(), go: () => ask("does this landlord have a lot of violations") }] : undefined}
    >
      {d ? (
        <>
          {homes && d.total ? <p {...stylex.props(s.big)}>{theirs != null ? <Rich parts={msg.pl_lane_big_block.parts({ rate: rateFmt(mine!), block: rateFmt(theirs) })} tags={BIG} /> : <Rich parts={msg.pl_lane_big.parts({ rate: rateFmt(mine!) })} tags={BIG} />}</p> : null}
          <StatRow cols={COLS} item={{ key: "spark", href: laneHref(bbl, lane), name: msg.pl_lane_by_year(), strong: true, sub: msg.pl_lane_open_records(), extra: <Spark values={d.here} typical={homes && d.blockUnits ? d.block.map((v) => (v * homes) / d.blockUnits) : undefined} w={56} />, cells: [{ val: count(d.total), sub: msg.pl_lane_in_all(), strong: true }] }} />
          <RankedList numbered={false} cols={alone ? "minmax(0,1fr) 64px" : COLS} headers={alone ? [{}, { label: msg.pl_col_here() }] : [{}, { label: msg.pl_col_here() }, { label: msg.pl_col_block() }]} items={yearRows.map((r) => ({
            key: String(r.y), name: r.y, strong: r.n > 0,
            sub: alone ? (r.none ? msg.pl_lane_row_none() : msg.pl_lane_row_here({ n: count(r.n) })) : r.none ? msg.pl_lane_row_none_block({ b: count(r.b) }) : msg.pl_lane_row_here_block({ n: count(r.n), b: count(r.b) }),
            cells: [{ val: r.none ? "–" : homes ? rateFmt(per100(r.n, homes)) : "–", strong: r.n > 0 }, ...(alone ? [] : [{ val: d.blockUnits ? rateFmt(per100(r.b, d.blockUnits)) : "–" }])],
          }))} />
        </>
      ) : null}
    </Answer>
  );
}

interface LotFactsIndex { fields: string[]; stations: Record<string, [string, string, number, number]> }

export function NearestSubway({ bbl, q, boot, ask }: { bbl: string; q?: string; boot: Boot; ask?: (q: string) => void }) {
  const WALK_MIN = 10, REACH_MIN = 30, WALK_M_PER_MIN = 80;
  const walkMin = (m: number) => Math.max(1, Math.round((m * DETOUR) / WALK_M_PER_MIN));
  const blk = useLotBlock(boot, bbl);
  const d = useAsync(async () => {
    const lf = await loadManifest(boot.root, boot.datasets, "lotfacts");
    const [idx, facts] = await Promise.all([lf?.files?.index ? pubJson<LotFactsIndex>(lf.files.index).catch(() => null) : null, lf?.files?.lots ? pubJson<{ lots: Record<string, unknown[]> }>(`${lf.files.lots}${blockOf(bbl)}.json`).catch(() => null) : null]);
    if (!idx) return null;
    const row = facts?.lots[bbl], f = (k: string) => (row ? row[idx.fields.indexOf(k)] : undefined);
    const stId = f("station"), stm = f("station_m"), s0 = typeof stId === "string" || typeof stId === "number" ? idx.stations[String(stId)] : undefined;
    return { entrance: s0 && typeof stm === "number" ? { name: s0[0], routes: s0[1].split(" ").filter(Boolean), m: stm } : null };
  }, [bbl]).data;
  const address = askedBuilding(q) ?? (blk?.lot?.a ? titleCase(blk.lot.a) : msg.pl2_ns_lot({ bbl: formatBbl(bbl) }));
  useLotRingAt(blk?.at, d !== undefined ? msg.pl2_ns_map_title({ address }) : undefined, msg.pl2_ns_map_unit());
  const t = useAsync(async () => {
    if (!blk?.at) return null;
    const m = await loadManifest(boot.root, boot.datasets, "transit"), tf = m?.files?.matrix ? await pubJson<TransitFile>(m.files.matrix).catch(() => null) : null;
    if (!tf) return null;
    const tr = decodeTransit(tf), n = tr.stations.length, near = nearestStations(tr, [blk.at[0], blk.at[1]], 12).filter((x) => x.walk <= WALK_MIN);
    const from = near.length ? near : nearestStations(tr, [blk.at[0], blk.at[1]], 1);
    let reach = 0;
    for (let j = 0; j < n; j++) if (Math.min(...from.map((x) => (x.i === j ? x.walk : tr.m[x.i * n + j] === NO_PATH ? Infinity : x.walk + tr.m[x.i * n + j]!))) <= REACH_MIN) reach++;
    return { near: near.map((x) => ({ s: tr.stations[x.i]!, walk: x.walk, m: x.m })), reach, total: n, lines: [...new Set(near.flatMap((x) => routesOf(tr.stations[x.i]!)))].sort() };
  }, [bbl, !!blk?.at]).data;
  const e = d?.entrance;
  return (
    <Answer
      label={msg.pl2_ns_label()} kick={msg.pl2_ns_kick()}
      headline={d ? (e ? msg.pl2_ns_headline({ m: count(Math.round(e.m)), address, count: walkMin(e.m), min: String(walkMin(e.m)), station: titleCase(e.name), lines: e.routes.length ? "yes" : "no", routes: e.routes.join(" ") }) : msg.pl2_ns_none({ address })) : msg.pl2_ns_title()}
      lede={d === undefined ? msg.pl2_ns_reading() : d === null ? msg.pl2_ns_unpublished() : t ? `${msg.pl2_ns_near({ count: t.near.length, n: count(t.near.length), walk: String(WALK_MIN), lines: t.lines.length ? "yes" : "no", routes: t.lines.join(" ") })} ${msg.pl2_ns_reach({ reach: count(t.reach), total: count(t.total), min: String(REACH_MIN) })}` : msg.pl2_ns_lede()}
      note={d ? [msg.pl2_ns_walk_note({ detour: String(DETOUR), speed: String(WALK_M_PER_MIN) }), ...(t ? [msg.pl2_ns_reach_note()] : [])].join(" ") : undefined}
      next={ask ? [{ label: msg.pl2_ns_next_cheap(), go: () => ask("cheapest neighborhoods near Midtown with low crime") }, { label: msg.pl2_ns_next_noise(), go: () => ask("how noisy is this block at night") }] : undefined}
    >
      {t?.near.length ? (
        <RankedList numbered={false} cols="minmax(0,1fr) 72px" items={t.near.map(({ s: stn, walk, m }, i) => ({
          key: stn[0], name: stn[1], strong: i === 0, sub: `${routesOf(stn).join(" ")} · ${count(Math.round(m / 10) * 10)} m`, val: `${Math.max(1, Math.round(walk))} min`,
        }))} />
      ) : null}
    </Answer>
  );
}
