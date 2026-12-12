// Topic, verdict, crime, birthplace, restaurant, camera, need, relate, standout, and profile panels.
import { useContext, useEffect, useId, useState, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as ty } from "@bludhaven/ui/tokens/type.stylex";
import { acsValue, count, CubeFlag, NO_VALUE, type EntityRef, type LayerId, type ViewSearch } from "@bludhaven/schema";
import { CATALOG, domainOfId, indexEntry, LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../../lib/boot";
import { addressAt, addressesIn, namedBuilding } from "../../../lib/addresses";
import { andList } from "../../../lib/andList";
import type { ScatterData } from "../../../lib/answer";
import { useAnswerMap } from "../../../lib/answerPaint";
import { addressesIn as askAddressesIn, withAddress, withPlace, type Need } from "../../../lib/askLocal";
import { countriesIn, COUNTRIES, countryIn, countryName, hoodsOf, indexOf, seriesOf, shareMoe, sumRows, sureness, type BirthplaceSet, type BirthRow, type CountryRow, type Hood } from "../../../lib/birthplace";
import { boroughsOfAddress } from "../../../lib/building";
import { asksAllCameras, asksFlock, camerasNear, compass, countsIn, makersOf, operatorColors, osmUrl, tally, topNtas, type CameraSet } from "../../../lib/cameras";
import { incidentsIn, monthOf as crimeMonth, perYear, placeOf, type Violence as ViolenceKind, type ViolenceFile } from "../../../lib/crime";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../../lib/data";
import type { Category } from "../../../lib/eventFrame";
import { typicalBy } from "../../../lib/gentrify";
import { byMotive, cityByYear, hateYears, keysOf, motiveLabel, precinctsOf, rankHate } from "../../../lib/hate";
import { getLocale, intlLocale, localHref } from "../../../lib/i18n";
import { corrWords } from "../../../lib/join";
import { areaOf, inArea, kindMatch, kindPlaces, NEAR_M as KIND_NEAR_M, type Area } from "../../../lib/kindPlaces";
import { lowerName } from "../../../lib/lowerName";
import { median } from "../../../lib/math";
import { loadNames, namedPlaceOf } from "../../../lib/namedPlaces";
import { lastFullYear } from "../../../lib/nightNoise";
import { groupName, listNames, sharedName } from "../../../lib/ntaName";
import { signedPct } from "../../../lib/num";
import { geocode, parseQuestion } from "../../../lib/parse";
import { ntaCounts, ntaRates } from "../../../lib/placeFacts";
import { countStanding, MEASURE_TOPIC, measureTopic, noRate, PLACE_TOPICS, placeCall, placeReasons, readCount, readMeasure, rentSide, standing, versusCity, type Side } from "../../../lib/placeVerdict";
import { precinctName, type PrecinctSet } from "../../../lib/precincts";
import { buildProfile, STANDOUT_PCT, standingWords, typicalWords, type AroundRow, type ProfileItem, type ProfileLevel, type RankFile } from "../../../lib/profile";
import { pubJson } from "../../../lib/pub";
import { railScale } from "../../../lib/rail";
import { isResidentialNta, loadAcs } from "../../../lib/rates";
import { MIN_HOMES, percentRanks, relatePairs, rhoOf } from "../../../lib/relate";
import { bestByCuisine, bestFirst, closedFirst, closuresSince, cuisineOf, failingNear, gradeFirst, nearAsked, ntasNear, pestCodes, type Point, type RestaurantAsk } from "../../../lib/restaurants";
import { Rich } from "../../../lib/rich";
import { loadTopStandouts, measureWords, standoutFacts, standoutSentence } from "../../../lib/standouts";
import { upperFirst } from "../../../lib/titleCase";
import { modeYear, yearCandidates, yearMoves } from "../../../lib/yearMoves";
import { track } from "../../analytics/lazy";
import { Body } from "../../ask/Blocks";
import type { Nav } from "../../shell/Workspace";
import { BootContext } from "../../timeline/events";
import { Answer, cellAt, goNta, ntaName, ntasOf, num, placeName, RankedList, s, sumCube, useManifestFile, useMarkExpand, WorthKnowing, type Next, type RankItem } from "../Answer";
import { day, FAIL, failing, joinPath, plainViolation, titleCase, toRestaurant, worstFirst, type Restaurant, type RestaurantsIndex } from "../failing";
import { m as msg } from "../../../paraglide/messages.js";

const fadeIn = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

const st = stylex.create({
  h3: { margin: "10px 0 4px", fontSize: ty.sm, fontWeight: ty.w400, color: color.fg3, display: "flex", justifyContent: "space-between", columnGap: "8px" },
  gap: { marginBottom: "6px" },
  dot: { display: "inline-block", width: "8px", height: "8px", borderRadius: "50%", cornerShape: "round", marginInlineEnd: "8px", flexShrink: 0 },
  op: { display: "flex", alignItems: "center", minWidth: 0 },
  mean: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.s2, marginTop: space.s1 },
  form: { display: "flex", alignItems: "flex-end", gap: space.s2, marginTop: space.s1 },
  meanLabel: { fontSize: ty.sm, color: color.fg3, whiteSpace: "nowrap" },
  label: { display: "flex", flexDirection: "column", gap: space.s1, flex: 1, minWidth: 0, fontSize: ty.sm, color: color.fg3 },
  input: { borderWidth: 0, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2, backgroundColor: "transparent", color: color.fg, fontSize: ty.md, paddingBlock: space.s1, outline: { default: "none", ":focus-visible": `1px solid ${color.fg2}` } },
  detail: { paddingLeft: "32px", paddingBottom: "8px" },
  dl: { marginTop: 0, marginBottom: "6px", fontSize: ty.sm, lineHeight: ty.lh, color: color.fg2 },
  codes: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", rowGap: "4px" },
  code: { display: "grid", gridTemplateColumns: "34px minmax(0, 1fr)", fontSize: ty.sm, lineHeight: ty.lh, color: color.fg3 },
  cc: { color: color.fg2, fontVariantNumeric: "tabular-nums" },
  rlink: { display: "inline-block", marginTop: "6px", fontSize: ty.sm, color: { default: color.ice, ":hover": color.fg } },
  rwrap: { marginTop: "16px", paddingTop: "14px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  rtitle: { color: color.fg2 },
  rlede: { marginTop: 0, marginBottom: "8px", fontSize: ty.md, lineHeight: ty.lh, color: color.fg2 },
  rb: { color: color.fg, fontWeight: ty.w500, fontVariantNumeric: "tabular-nums" },
  rlist: { listStyle: "none", margin: 0, padding: 0 },
  rruled: { borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  rrow: { display: "grid", gridTemplateColumns: "22px minmax(0, 1fr) auto", alignItems: "baseline", columnGap: "10px", width: "100%", paddingBlock: "7px", paddingInline: 0, borderWidth: 0, backgroundColor: "transparent", textAlign: "left", fontFamily: "inherit", fontSize: "inherit", color: { default: color.fg2, ":hover": color.fg }, cursor: "pointer" },
  rmark: { fontSize: ty.sm, fontWeight: ty.w500, color: color.fg, textAlign: "center", fontVariantNumeric: "tabular-nums" },
  rmarkClosed: { color: color.danger },
  rmarkNone: { color: color.fg3 },
  rscore: { fontSize: ty.md, color: color.fg, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  rpts: { fontSize: ty.sm, color: color.fg3 },
  rclosed: { fontSize: ty.sm, color: color.danger },
  rmth: { marginTop: "8px", marginBottom: 0, fontSize: ty.sm, color: color.fg3 },
  pfPanel: { paddingTop: "14px", paddingInline: "20px", paddingBottom: "10px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, animationName: fadeIn, animationDuration: motion.fade, animationTimingFunction: motion.easeOut },
  pfTitle: { margin: "2px 0 6px", fontSize: ty.md, fontWeight: ty.w500, color: color.fg },
  pfH: { margin: "14px 0 4px", fontSize: ty.sm, fontWeight: ty.w400, color: color.fg3 },
  pfRow: { display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", columnGap: "8px", rowGap: "2px", alignItems: "baseline", width: "100%", borderWidth: 0, borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, backgroundColor: { default: "transparent", ":hover": color.raise }, textAlign: "left", cursor: "pointer", paddingBlock: "7px 6px", paddingInline: "2px", minHeight: layout.hit, color: color.fg2, transitionProperty: "background-color", transitionDuration: motion.press, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  pfStandout: { paddingBlock: "9px 8px" },
  pfWide: { gridColumn: "1 / 3" },
  pfRail: { gridColumn: "1 / 3", position: "relative", display: "block", height: "8px", marginBlock: "3px 1px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2 },
  pfMid: { position: "absolute", insetInlineStart: "50%", bottom: 0, height: "4px", width: "1px", backgroundColor: color.fg3 },
  pfTick: { position: "absolute", bottom: 0, height: "8px", width: "2px", marginInlineStart: "-1px", backgroundColor: color.fg },
  pfGroup: { marginTop: "8px" },
  pfSum: { display: "flex", justifyContent: "space-between", cursor: "pointer", paddingBlock: "6px", fontSize: ty.sm, color: color.fg2 },
  wkText: { fontSize: ty.md, color: color.fg, lineHeight: ty.lh, textWrap: "pretty" },
});

const SectionHead = ({ left, right }: { left: ReactNode; right?: ReactNode }) => (
  <h3 {...stylex.props(st.h3)}><span>{left}</span>{right === undefined ? null : <span>{right}</span>}</h3>
);
const SectionList = ({ left, right, items, gap = true }: { left: ReactNode; right?: ReactNode; items: RankItem[]; gap?: boolean }) => (
  <>
    <SectionHead left={left} right={right} />
    {gap ? <div {...stylex.props(st.gap)}><RankedList numbered={false} cols="minmax(0,1fr) 112px" items={items} /></div> : <RankedList numbered={false} cols="minmax(0,1fr) 112px" items={items} />}
  </>
);
const ShowMore = ({ total, shown, all, setAll, fewer = msg.pl2_show_fewer, allMsg = msg.pl2_show_all }: { total: number; shown: number; all: boolean; setAll: (v: boolean) => void; fewer?: () => string; allMsg?: (p: { n: string }) => string }) =>
  total > shown ? <button type="button" onClick={() => setAll(!all)} {...stylex.props(s.more)}>{all ? fewer() : allMsg({ n: count(total) })}</button> : null;
const loadShards = async (base: string, shards: string[]) => (await Promise.all(shards.map((n) => pubJson<unknown[][]>(joinPath(base, `${n}.json`)).catch(() => [])))).flat();
const ledeOf = <T,>(d: T | null | undefined, loading: () => string, missing: () => string, ready: (x: T) => string | undefined) =>
  d === undefined ? loading() : d === null ? missing() : ready(d);

const NTA_BORO: Record<string, string> = { "36005": "BX", "36047": "BK", "36061": "MN", "36081": "QN", "36085": "SI" };
const rateEn = (v: number) => (v === 0 ? "0" : v < 1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString("en-US"));
const usdEn = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;

// 1. Birthplace
const bpAbout = (n: number) => (n >= 10_000 ? count(Math.round(n / 1000) * 1000) : count(n >= 1000 ? Math.round(n / 100) * 100 : n));
const bpPc = (x: number) => (x > 0 && x < 1 ? "<1" : String(Math.round(x)));
const joinSub = (parts: string[]) => parts.filter(Boolean).join(" · ");

function bpBoxOf(w: { boro?: string; ntas: string[] }, places: Places | undefined): [number, number, number, number] | undefined {
  const bbox = places?.bbox;
  if (!bbox) return undefined;
  if (w.boro !== undefined) return bbox[`borough:${w.boro}`];
  const boxes = w.ntas.map((id) => bbox[`nta:${id}`]).filter((b) => b !== undefined);
  if (!boxes.length) return undefined;
  const [x0, y0, x1, y1] = boxes.reduce<[number, number, number, number]>((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [Infinity, Infinity, -Infinity, -Infinity]);
  return [x0 - (x1 - x0), y0 - (y1 - y0), x1 + (x1 - x0), y1 + (y1 - y0)];
}

function halvingBreaks(values: number[]): number[] {
  const top = Math.max(0, ...values), out: number[] = [];
  for (const d of [32, 16, 8, 4, 2]) { const b = Math.round((top / d) * 10) / 10; if (b > 0 && b > (out[out.length - 1] ?? 0)) out.push(b); }
  return out;
}

function BirthYears({ rows }: { rows: { year: number; n: number }[] }) {
  const first = rows[0]?.year, last = rows.at(-1)?.year;
  if (rows.length < 2 || first === undefined || last === undefined) return null;
  const shown = rows.filter((r) => r.year === last || r.year === first || r.year % 5 === 0 || r.year === 2019).reverse(), scale = railScale(rows.map((r) => r.n));
  return <SectionList gap={false} left={msg.bp_by_year()} right={msg.bp_by_year_unit()} items={shown.map((r) => ({ key: String(r.year), name: r.year, val: count(r.n), rail: { scale, value: r.n, title: `${r.year} ${count(r.n)}` } }))} />;
}

export function Birthplace({ cat, at, boot, places, nav, ask }: { cat: string; at: EntityRef[]; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const set = useManifestFile<BirthplaceSet>(boot, "birthplace", "set"), ci = set && cat !== "all" ? indexOf(set, cat) : undefined;
  const boro = at.find((e) => e.kind === "borough")?.id, ntas = at.filter((e) => e.kind === "nta").map((e) => e.id);
  const w: { boro?: string; ntas: string[]; name?: string; here?: BirthRow; hereThen?: BirthRow } = !set ? { ntas: [] }
    : boro !== undefined ? { boro, ntas, name: places?.borough[boro]?.[0], here: set.borough[boro], hereThen: set.earlier?.borough[boro] }
    : !ntas.length ? { ntas } : { ntas, name: places?.nta[ntas[0]!]?.[0], here: sumRows(ntas.map((id) => set.nta[id])), hereThen: sumRows(ntas.map((id) => set.earlier?.nta[id])) };
  const hoods: Hood[] = set ? hoodsOf(set, ci ?? "all", w.boro === undefined ? undefined : (id) => id.startsWith(NTA_BORO[w.boro ?? ""] ?? "--")) : [];
  const loc = intlLocale(), country = set && ci !== undefined ? countryIn(set, ci, loc) : "", box = bpBoxOf(w, places), mapKey = `${cat}:${w.boro ?? w.ntas.join("+")}`;
  useAnswerMap(set && hoods.length ? { kind: "areas", level: "nta", values: Object.fromEntries(hoods.map((h) => [h.id, Math.round(h.pct * 10) / 10])), over: true, title: ci === undefined ? msg.bp_map_title_all() : msg.bp_map_title_country({ country }), unit: msg.bp_map_unit({ years: set.years }), high: msg.bp_map_high(), low: msg.bp_map_low(), digits: 1, ...(ci === undefined ? {} : { breaks: halvingBreaks(hoods.map((h) => h.pct)) }), ...(box ? { box } : {}), fitKey: mapKey } : null, [set, mapKey, ci]);
  if (!set) return <Answer label={msg.bp_label()} kick={msg.bp_label()} lede={set === undefined ? msg.bp_reading() : msg.bp_unpublished()} />;
  const next: Next[] | undefined = ask ? [
    ...(ci === undefined ? [] : [{ label: msg.bp_next_all(), go: () => ask(w.name === undefined ? msg.bp_ask_all() : msg.bp_ask_in({ place: w.name })) }]),
    ...countriesIn(set, set.city.nyc).filter((c) => c.i !== ci && COUNTRIES.some((x) => x.key === c.key)).slice(0, ci === undefined ? 3 : 2).map((c) => ({ label: countryName(set, c.i, loc), go: () => ask(msg.bp_ask_country({ country: countryIn(set, c.i, loc) })) })),
  ] : undefined;
  const pick = (id: string) => nav({ sel: [`nta:${id}`], level: "nta", rank: undefined, steps: [], query: undefined }, { push: true }), hoodName = (id: string) => places?.nta[id]?.[0] ?? id;
  if (ci !== undefined) {
    const v = set.city.nyc.c[ci], ranked = countriesIn(set, set.city.nyc), rank = ranked.findIndex((c) => c.i === ci) + 1;
    const hv = w.here?.c[ci], hn = hv?.[0], hpop = w.here?.pop[0], hok = hv !== undefined && hn != null && sureness(hv) !== "thin" && hpop != null && hpop > 0, hoodScale = railScale(hoods.map((h) => h.n));
    return (
      <Answer label={msg.bp_label()} kick={msg.bp_kick_country({ country, years: set.years })} headline={v?.[0] == null ? undefined : msg.bp_headline_country({ n: bpAbout(v[0]), country })} lede={[rank > 0 ? msg.bp_rank({ rank: String(rank), total: String(ranked.length) }) : "", hoods.length ? msg.bp_most_in({ list: hoods.slice(0, 3).map((h) => hoodName(h.id)).join(", ") }) : ""].filter(Boolean).join(" ")} note={msg.bp_note({ years: set.years })} next={next}>
        {w.here && w.name !== undefined ? <SectionList left={msg.bp_here({ place: w.name })} items={[{ key: "here", name: w.name, strong: true, sub: hok ? msg.bp_here_value({ pct: bpPc((hn / hpop) * 100), moe: String(Math.max(1, Math.round(shareMoe(hv, w.here.pop) ?? 0))) }) : msg.bp_here_thin(), val: hok ? count(hn) : "–" }]} /> : null}
        {hoods.length ? <SectionList left={w.boro !== undefined && w.name !== undefined ? msg.bp_hoods_in({ place: w.name }) : msg.bp_hoods()} right={set.years} items={hoods.slice(0, 12).map((h, k) => ({ key: h.id, name: hoodName(h.id), strong: k === 0, onClick: () => pick(h.id), sub: joinSub([msg.bp_row_pct({ pct: bpPc(h.pct) }), h.sure === "rough" ? msg.bp_row_rough() : "", h.was !== undefined && set.earlier ? msg.bp_row_then({ n: count(h.was), years: set.earlier.years }) : ""]), val: count(h.n), rail: { scale: hoodScale, value: h.n, title: `${hoodName(h.id)} ${count(h.n)}` } }))} /> : null}
        <BirthYears rows={seriesOf(set, ci)} />
      </Answer>
    );
  }
  const placed = w.here !== undefined && w.name !== undefined, row = w.here ?? set.city.nyc, fb = row.fb[0] ?? 0, pop = row.pop[0] ?? 0, share = bpPc(pop > 0 ? (fb / pop) * 100 : 0);
  const list: CountryRow[] = countriesIn(set, row, placed ? w.hereThen : set.earlier?.city.nyc).filter((c) => c.sure !== "thin").slice(0, placed ? 10 : 15);
  const cityShare = new Map(countriesIn(set, set.city.nyc).map((c) => [c.i, c.pct])), scale = railScale(list.map((c) => c.n));
  const askOf = (n: string) => (placed ? `${msg.bp_ask_country({ country: n })} ${w.name ?? ""}` : msg.bp_ask_country({ country: n }));
  return (
    <Answer label={msg.bp_label()} kick={msg.bp_kick_all({ years: set.years })} headline={placed ? msg.bp_headline_place({ pct: share, place: w.name ?? "" }) : msg.bp_headline_all({ n: bpAbout(fb), pct: share })} lede={[cat !== "all" ? msg.bp_not_counted() : "", list.length ? msg.bp_top_countries({ list: list.slice(0, 3).map((c) => countryIn(set, c.i, loc)).join(", ") }) : ""].filter(Boolean).join(" ")} note={msg.bp_note({ years: set.years })} next={next}>
      <SectionList left={placed ? msg.bp_countries_here() : msg.bp_countries()} right={set.years} items={list.map((c, k) => {
        const name = countryName(set, c.i, loc), cp = placed ? (cityShare.get(c.i) ?? 0) : undefined;
        return { key: c.key, name, strong: k === 0, onClick: ask !== undefined && COUNTRIES.some((x) => x.key === c.key) ? () => ask(askOf(countryIn(set, c.i, loc))) : undefined, sub: joinSub([cp === undefined ? msg.bp_row_share({ pct: bpPc(c.pct) }) : msg.bp_row_share_city({ pct: bpPc(c.pct), city: bpPc(cp) }), c.sure === "rough" ? msg.bp_row_rough() : "", c.was !== undefined && set.earlier ? msg.bp_row_then({ n: count(c.was), years: set.earlier.years }) : ""]), val: count(c.n), rail: { scale, value: c.n, title: `${name} ${count(c.n)}` } };
      })} />
      {placed ? null : <BirthYears rows={seriesOf(set, "all")} />}
    </Answer>
  );
}

// 2. RestaurantReport + Restaurants + RestaurantList
export function RestaurantReport({ r, violations, full, where }: { r: Restaurant; violations: Record<string, string>; full?: boolean; where?: boolean }) {
  return (
    <div {...stylex.props(st.detail)}>
      {where && (r.address || r.cuisine) ? <p {...stylex.props(st.dl)}>{[r.address && titleCase(r.address), r.cuisine].filter(Boolean).join(" · ")}</p> : null}
      <p {...stylex.props(st.dl)}>{[r.inspected ? msg.pl2_rr_inspected({ date: day(r.inspected), scored: r.score != null ? "yes" : "no", score: String(r.score ?? ""), crit: r.critical ? "yes" : "no", critical: r.critical ?? 0, n: count(r.critical ?? 0) }) : msg.pl2_rr_not_inspected(), r.last_closed ? msg.pl2_rr_closed({ date: day(r.last_closed) }) : null, r.grade && r.graded ? msg.pl2_rr_grade({ grade: r.grade, date: day(r.graded) }) : null].filter(Boolean).join(" ")}</p>
      {r.codes.length ? <ul aria-label={msg.pl2_rr_cited()} {...stylex.props(st.codes)}>{r.codes.map((c) => <li key={c} {...stylex.props(st.code)}><span {...stylex.props(st.cc)}>{c}</span>{violations[c] ?? ""}</li>)}</ul> : null}
      {full ? <a href={localHref(`/biz/${encodeURIComponent(r.camis)}`)} {...stylex.props(st.rlink)}>{msg.pl2_rr_every()}</a> : null}
    </div>
  );
}

export function Restaurants({ id, level, places }: { id: string; level: "tract" | "nta" | "zip"; places: Places | undefined }) {
  const MARK = "\u0001", boot = useContext(BootContext), [all, setAll] = useState(false), [open, setOpen] = useState<string | null>(null);
  const nta = level === "tract" ? places?.tract[id]?.[1] : level === "nta" ? id : undefined;
  const r = useAsync(boot?.root.datasets.restaurantlists ? async () => {
    const f = (await loadManifest(boot.root, boot.datasets, "restaurantlists"))?.files;
    if (!f?.index || !f.nta) return null;
    const index = await pubJson<RestaurantsIndex>(f.index), shards = level === "zip" ? index.zip_ntas?.[id] ?? [] : nta ? [nta] : [];
    if (!shards.length) return null;
    const rows = await loadShards(f.nta, shards), key = (index.fields as readonly string[]).indexOf(level);
    return { here: rows.filter((x) => String(x[key]) === id).map((x) => toRestaurant(x, index.fields)), violations: index.violations ?? {} };
  } : null, [id, level, nta]).data;
  if (!r) return null;
  const bad = failing(r.here).sort(worstFirst), shown = all ? bad : bad.slice(0, 6);
  return (
    <div {...stylex.props(st.rwrap)}>
      <SectionHead left={<span {...stylex.props(st.rtitle)}>{msg.pl2_rest_title()}</span>} right={msg.pl2_rest_latest()} />
      <p {...stylex.props(st.rlede)}>{bad.length ? (([a, b]) => <>{a}<b {...stylex.props(st.rb)}>{count(bad.length)}</b>{b}</>)(msg.pl2_rest_failing({ count: bad.length, n: MARK, total: count(r.here.length) }).split(MARK)) : msg.pl2_rest_none({ total: count(r.here.length) })}</p>
      {shown.length ? (
        <ul {...stylex.props(st.rlist)}>
          {shown.map((x, n) => {
            const isOpen = open === x.camis;
            return (
              <li key={x.camis} {...stylex.props(n > 0 && st.rruled)}>
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : x.camis)} {...stylex.props(st.rrow)}>
                  <span {...stylex.props(st.rmark, x.failed & FAIL.closed ? st.rmarkClosed : x.grade ? null : st.rmarkNone)}>{x.failed & FAIL.closed ? "✕" : x.grade ?? "–"}</span>
                  <span {...stylex.props(s.who)}><span {...stylex.props(s.name, s.strong)}>{titleCase(x.name)}</span><span {...stylex.props(s.sub)}>{[x.address && titleCase(x.address), x.cuisine].filter(Boolean).join(" · ")}</span></span>
                  <span {...stylex.props(st.rscore)}>{x.failed & FAIL.closed ? <span {...stylex.props(st.rclosed)}>{msg.pl2_rest_closed()}</span> : x.score != null ? <>{x.score}<span {...stylex.props(st.rpts)}>{msg.pl2_rest_pts()}</span></> : null}</span>
                </button>
                {isOpen ? <RestaurantReport r={x} violations={r.violations} full={!!boot?.root.datasets.businesses} /> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      <ShowMore total={bad.length} shown={6} all={all} setAll={setAll} />
      <p {...stylex.props(st.rmth)}>{msg.pl2_rest_method()}</p>
    </div>
  );
}

type RestAt = { level: "nta" | "tract" | "zip"; id: string };
type RestRow = Restaurant & { nta: string | null; lon: number | null; lat: number | null; m?: number };

export function RestaurantList({ kind, at: given, q = "", boot, places, ask }: { kind: RestaurantAsk; at?: RestAt; q?: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const SHOWN = 12, CLOSURE_MONTHS = 12;
  const named = !given && places ? parseQuestion(q, places).place : undefined;
  const at: RestAt | undefined = given ?? (named?.kind === "nta" || named?.kind === "tract" ? { level: named.kind, id: named.id } : undefined);
  const centre: Point | undefined = kind === "failing" && at && nearAsked(q) && places ? (() => {
    const id0 = at.id.split("+")[0]!, xy = at.level === "nta" ? places.nta[id0]?.slice(2) : at.level === "tract" ? places.tract[id0]?.slice(3) : places.zip?.[id0];
    return xy && typeof xy[0] === "number" && typeof xy[1] === "number" ? { lon: xy[0], lat: xy[1] } : undefined;
  })() : undefined;
  const d = useAsync(async () => {
    const f = (await loadManifest(boot.root, boot.datasets, "restaurantlists"))?.files;
    if (!f?.index) return null;
    const index = await pubJson<RestaurantsIndex>(f.index), col = (k: string) => (index.fields as readonly string[]).indexOf(k);
    const read = (rows: unknown[][]): RestRow[] => rows.map((r) => ({ ...toRestaurant(r, index.fields), nta: (r[col("nta")] as string | null) ?? null, lon: (r[col("lon")] as number | null) ?? null, lat: (r[col("lat")] as number | null) ?? null }));
    if (!at) {
      if (kind === "closed" && f.closures) return { index, rows: read(await pubJson<unknown[][]>(f.closures)), history: true };
      return kind === "best" || kind === "all" || !f.failed ? { index, rows: [] as RestRow[] } : { index, rows: read(await pubJson<unknown[][]>(f.failed)) };
    }
    if (!f.nta) return null;
    if (centre && places) { const near = failingNear(read(await loadShards(f.nta, ntasNear(places.nta, centre, 3))), centre); return { index, rows: near.rows, near: { radius: near.radius, total: near.inRadius } }; }
    const ids = at.id.split("+"), shards = at.level === "zip" ? index.zip_ntas?.[at.id] ?? [] : (at.level === "tract" ? ids.map((t) => places?.tract[t]?.[1]) : ids).filter((x): x is string => !!x);
    const key = col(at.level), want = new Set(ids);
    return { index, rows: read((await loadShards(f.nta, shards)).filter((r) => want.has(String(r[key])))), history: kind === "closed" };
  }, [kind, at?.level, at?.id, centre?.lon, centre?.lat]).data;
  const near = d && "near" in d ? d.near : undefined, history = !!d && "history" in d && d.history === true;
  const since = d?.index.as_of ? (() => { const x = new Date(`${d.index.as_of}T00:00:00Z`); x.setUTCMonth(x.getUTCMonth() - CLOSURE_MONTHS); return x.toISOString().slice(0, 10); })() : "";
  const oneName = (lv: RestAt["level"], id: string, raw = false) => (lv === "nta" ? places?.nta[id]?.[0] : lv === "zip" ? (raw ? `ZIP ${id}` : msg.pl2_zip({ id })) : places?.tract[id]?.[0].replace("Census tract", raw ? "Tract" : msg.pl2_tract_word())) ?? id;
  const address = at?.level === "tract" ? addressAt(q) : undefined, boro = address && at?.level === "tract" ? places?.tract[at.id]?.[2] : undefined;
  const where = address ? msg.pl2_rl_tract_at({ address: titleCase(address), boroKnown: boro ? "yes" : "no", boro: boro ?? "" }) : at ? groupName(at.id.split("+").map((x) => oneName(at.level, x))) : msg.pl2_rl_city();
  const whereQ = address ? `the census tract at ${titleCase(address)}${boro ? `, ${boro}` : ""}` : at ? groupName(at.id.split("+").map((x) => oneName(at.level, x, true))) : "the city";
  const cuisine = (kind === "best" || kind === "all") && d ? cuisineOf(q, [...new Set(d.rows.map((r) => r.cuisine).filter(Boolean))]) : undefined;
  const pool = d ? (cuisine ? d.rows.filter((r) => r.cuisine === cuisine) : d.rows) : [], byCuisine = kind === "best" && !cuisine && d ? bestByCuisine(d.rows, 6) : [];
  const closures = history && d ? closuresSince(d.rows, since) : [], reopened = closures.filter((r) => r.reopened).length, pest = kind === "pests" ? pestCodes(q) : undefined;
  const list = !d ? [] : near ? d.rows : pest ? d.rows.filter((r) => r.codes.some((c) => pest.codes.includes(c))).sort(worstFirst) : kind === "closed" ? (history ? closures : closedFirst(d.rows)) : kind === "best" ? bestFirst(pool) : kind === "all" ? gradeFirst(pool) : d.rows.filter((r) => r.failed > 0).sort(worstFirst);
  const { mk, all, setAll } = useMarkExpand(SHOWN), shown = all ? list : list.slice(0, SHOWN), top = shown[0], asOf = d?.index.as_of ? ` · ${msg.pl2_rl_as_of({ date: day(d.index.as_of) })}` : "";
  const metres = (m: number) => (m < 100 ? `${Math.round(m / 10) * 10} m` : `${Math.round(m / 50) * 50} m`);
  const title = near ? msg.pl2_rl_t_near() : pest ? msg.pl2_rl_t_pest({ words: pest.words }) : kind === "closed" ? msg.pl2_rl_t_closed() : kind === "best" ? msg.pl2_rl_t_best() : kind === "all" ? (cuisine ? msg.pl2_rl_t_cuisine({ cuisine }) : msg.pl2_rl_t_all()) : msg.pl2_rest_title();
  const marked = list.slice(0, 300);
  useAnswerMap(d && marked.length ? { kind: "marks", marks: marked.map((r) => (r.lon != null && r.lat != null ? { lon: r.lon, lat: r.lat } : null)), title, unit: msg.pl2_rl_unit({ scope: near ? "near" : at ? "place" : "city", n: count(marked.length), dist: near ? metres(near.radius) : "", where }) } : null, [d, marked.length, list[0]?.camis, title, where]);
  const n = count(list.length), kindOf = cuisine ? "yes" : "no", cuisineWords = cuisine ? lowerName(cuisine) : "";
  const headline = !d ? undefined
    : near ? (top?.m != null ? msg.pl2_rl_near({ count: list.length, n, total: count(near.total), dist: metres(near.radius), where, name: titleCase(top.name), away: metres(top.m), tail: top.failed & FAIL.closed ? "closed" : top.score != null ? "score" : "none", score: String(top.score ?? "") }) : msg.pl2_rl_near_none({ total: count(near.total), dist: metres(near.radius), where }))
    : pest ? (list.length ? msg.pl2_rl_pest({ scoped: at ? "yes" : "no", count: list.length, n, total: count(d.rows.length), where, words: pest.words }) : at ? msg.pl2_rl_pest_none({ total: count(d.rows.length), where, words: pest.words }) : undefined)
    : kind === "all" ? (at ? msg.pl2_rl_all({ kind: kindOf, cuisine: cuisineWords, count: list.length, n, where, a: count(list.filter((r) => r.grade === "A" && !r.failed).length), failing: count(list.filter((r) => r.failed > 0).length) }) : undefined)
    : kind === "best" ? (top ? msg.pl2_rl_best({ name: titleCase(top.name), where, kind: kindOf, cuisine: cuisineWords, score: top.score ?? 0, points: String(top.score ?? ""), noCritical: top.critical === 0 ? "yes" : "no" }) : undefined)
    : kind === "closed" && history ? (list.length ? msg.pl2_rl_closed_history({ count: list.length, n, scoped: at ? "yes" : "no", where, months: String(CLOSURE_MONTHS), reopened, r: count(reopened), still: list.length - reopened, s: count(list.length - reopened) }) : msg.pl2_rl_closed_history_none({ where, months: String(CLOSURE_MONTHS) }))
    : kind === "closed" ? (list.length ? msg.pl2_rl_closed_now({ count: list.length, n, scoped: at ? "yes" : "no", where, latest: top?.last_closed ? "yes" : "no", name: top ? titleCase(top.name) : "", date: top?.last_closed ? day(top.last_closed) : "" }) : msg.pl2_rl_closed_now_none({ where }))
    : list.length ? msg.pl2_rl_failing({ count: list.length, n, total: count(at ? d.rows.length : d.index.totals.restaurants), where }) : at ? msg.pl2_rl_failing_none({ total: count(d.rows.length), where }) : undefined;
  const sub = (r: RestRow) => [r.address && titleCase(r.address), r.cuisine, !at && r.nta ? places?.nta[r.nta]?.[0] : undefined].filter(Boolean).join(" · ");
  const val = (r: RestRow) => (kind === "closed" ? day(r.last_closed ?? r.inspected).replace(/, \d{4}$/, "") : r.failed & FAIL.closed ? msg.pl2_rest_closed() : r.score != null ? (r.grade ? `${r.grade} · ${r.score} pts` : `${r.score} pts`) : r.grade ?? "–");
  const why = (r: RestRow) => (pest ? r.codes.filter((c) => pest.codes.includes(c)) : r.codes).map((c) => d?.index.violations[c]).filter(Boolean)[0];
  return (
    <Answer
      label={title} kick={`${msg.pl2_rl_kick({ scope: near ? msg.pl2_rl_within({ dist: metres(near.radius), where }) : at ? where : msg.pl2_rl_citywide() })}${asOf}`} headline={headline ?? title}
      lede={ledeOf(d, msg.pl2_rl_reading, msg.pl2_rl_unpublished, () => pest && !at ? msg.pl2_rl_l_pest_city({ words: pest.words }) : pest ? msg.pl2_rl_l_pest({ words: pest.words }) : kind === "all" && !at ? msg.pl2_rl_l_all_city() : kind === "all" ? msg.pl2_rl_l_all() : kind === "best" && !at ? msg.pl2_rl_l_best_city() : kind === "best" ? msg.pl2_rl_l_best({ count: list.length, n, total: count(pool.length), kind: kindOf, cuisine: cuisineWords }) : near ? msg.pl2_rl_l_near({ dist: metres(near.radius), where, widened: near.radius > 800 ? "yes" : "no" }) : kind === "closed" && history ? msg.pl2_rl_l_history({ date: day(since) }) : kind === "closed" ? msg.pl2_rl_l_closed() : msg.pl2_rl_l_failing())}
      note={d ? msg.pl2_rl_note() : undefined}
      next={ask ? (kind === "closed" ? [{ label: msg.pl2_rl_n_selection(), go: () => ask("restaurants that failed inspection near me") }] : kind === "all" && at ? [{ label: msg.pl2_rl_n_failing({ where }), go: () => ask(`restaurants that failed inspection in ${whereQ}`) }, { label: msg.pl2_rl_n_cleanest({ where }), go: () => ask(`best food safety grades in ${whereQ}`) }] : kind === "best" ? [{ label: msg.pl2_rl_n_failing({ where }), go: () => ask(`restaurants that failed inspection in ${whereQ}`) }, { label: msg.pl2_rl_n_closed(), go: () => ask("which restaurants have been closed by the health department") }] : near ? [{ label: msg.pl2_rl_n_anywhere({ where }), go: () => ask(`restaurants that failed inspection in ${whereQ}`) }, { label: msg.pl2_rl_n_cleanest({ where }), go: () => ask(`best food safety grades in ${whereQ}`) }] : [{ label: msg.pl2_rl_n_cleanest({ where }), go: () => ask(`best food safety grades in ${whereQ}`) }, { label: msg.pl2_rl_n_closed(), go: () => ask("which restaurants have been closed by the health department") }]) : undefined}
    >
      <RankedList cols="20px minmax(0,1fr) 96px" items={shown.map((r, i) => ({
        key: r.camis, name: titleCase(r.name), strong: i === 0, lit: mk.lit === i, rowProps: { ...mk.row(i), title: why(r) },
        sub: kind !== "best" && kind !== "all" && !near && why(r) ? plainViolation(why(r)) : sub(r),
        cells: [{ val: val(r), strong: i === 0, sub: history && kind === "closed" ? ((r as RestRow & { reopened?: boolean }).reopened ? msg.pl2_rl_reopened() : msg.pl2_rl_still_closed()) : r.m != null ? metres(r.m) : kind === "best" || kind === "all" ? (r.graded ? msg.pl2_rl_graded({ date: day(r.graded).replace(/, \d{4}$/, "") }) : "") : r.critical ? msg.pl2_rl_critical({ count: r.critical, n: String(r.critical) }) : "" }],
        detail: mk.open === i && d ? <RestaurantReport r={r} violations={d.index.violations} full={!!boot.root.datasets.businesses} where={kind !== "all"} /> : undefined,
      }))} />
      <ShowMore total={list.length} shown={SHOWN} all={all} setAll={setAll} />
      {byCuisine.length > 1 ? <RankedList numbered={false} cols="minmax(0,1fr) 96px" heading={msg.pl2_rl_cuisines()} items={byCuisine.map((c) => ({ key: c.cuisine, name: c.cuisine, sub: msg.pl2_rl_with_a({ name: titleCase(c.best.name), n: count(c.count) }), val: `A · ${c.best.score} pts`, onClick: () => ask?.(`best ${lowerName(c.cuisine)} food safety grades in ${whereQ}`) }))} /> : null}
    </Answer>
  );
}

// 3. PlaceVerdict + RentVerdict
const YEARS_RE = /\b(?:last|this|past|previous) year\b|\b(?:19|20)\d\d\b|\byears? ago\b/i;
const HOURS_RE = /\b(night|nights|nighttime|after dark|late|evening|overnight|morning|daytime|during the day|weekends?|rush hour)\b/i;

export function PlaceVerdict({ topic, ids, boot, places, nav, ask, name: named, q }: { topic: string; q?: string; ids: string[]; name?: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const label = useAsync(async () => {
    if (!topic.startsWith(MEASURE_TOPIC)) return undefined;
    const [ds, cat] = topic.slice(MEASURE_TOPIC.length).split("."), m = await loadManifest(boot.root, boot.datasets, ds!).catch(() => undefined);
    return (m?.headline as { categories?: { key: string; label: string }[] } | undefined)?.categories?.find((c) => c.key === cat)?.label;
  }, [topic]).data;
  const t = PLACE_TOPICS[topic] ?? (topic.startsWith(MEASURE_TOPIC) ? measureTopic(topic, label) : PLACE_TOPICS.safety!);
  const d = useAsync(async () => {
    const acs = await loadAcs(boot);
    if (!acs) return null;
    const ok = (await Promise.all(t.measures.map(async (m) => { const r = await ntaRates(boot, acs, places, { ...m, per: "residents" }).catch(() => null), read = r ? readMeasure(m.cat ? `${m.dataset}.${m.cat}` : m.dataset, m.words, r.rows, ids) : null; return read && r ? { read, period: r.period, rows: r.rows } : null; }))).filter((x): x is NonNullable<typeof x> => !!x);
    const counts = ok.length ? [] : (await Promise.all(t.measures.map(async (m) => { const c = await ntaCounts(boot, places, m).catch(() => null), r = c ? readCount(m.cat ? `${m.dataset}.${m.cat}` : m.dataset, m.words, c.by, ids) : undefined; return r ? { ...r, period: c!.period, by: c!.by } : undefined; }))).filter((x): x is NonNullable<typeof x> => !!x);
    return { ms: ok.map((x) => x.read), period: ok[0]?.period ?? counts[0]?.period, first: ok[0], acs, counts };
  }, [topic, ids.join("+"), label]).data;
  const ns = ids.map((k) => places?.nta[k]?.[0] ?? k), shared = sharedName(ns), many = !named && !shared, name = named ?? shared ?? listNames(ns);
  const parts = !named && shared && ns.length > 1 && ns.some((n) => n !== shared && !/^\S+ \((West|East|North|South|Central)\)$/.test(n)) ? msg.pl2_pv_parts({ name: shared, list: listNames(ns) }) : "";
  const call = d ? placeCall(d.ms) : undefined, first = d?.first;
  useAnswerMap(first ? { kind: "areas", level: "nta", values: Object.fromEntries(first.rows.map((r) => [r.id, r.v])), title: msg.pl2_pv_map_title({ words: upperFirst(first.read.words) }), unit: msg.pl2_pv_map_unit({ period: String(first.period) }), high: msg.pl2_more(), low: msg.pl2_fewer() } : d?.counts[0] ? { kind: "areas", level: "nta", values: Object.fromEntries(d.counts[0].by), title: upperFirst(d.counts[0].words), unit: msg.pl2_pv_map_unit_count({ period: String(d.period) }), high: msg.pl2_more(), low: msg.pl2_fewer() } : null, [first, d]);
  const goKey = (key: string) => nav({ layers: [key.split(".")[0] as LayerId, "boro"], ...(ids.length > 1 ? { focus: `nta:${ids.join("+")}`, sel: [] } : { sel: [`nta:${ids[0]}`] }), level: "nta", cat: key.split(".")[1], query: undefined, steps: [] }, { push: true });
  const headers = [{}, { label: ids.length > 1 ? msg.pl2_pv_each_avg() : msg.pl2_here(), end: true }, { label: msg.pl2_typical(), end: true }];
  return (
    <Answer
      label={t.label} kick={msg.pl2_pv_kick({ name, by: d && !d.ms.length && d.counts.length ? "count" : "person", dated: d?.period ? "yes" : "no", period: String(d?.period ?? "") })}
      headline={call && d ? msg.pl2_pv_headline({ call: t.calls[call], name, many: many ? "yes" : "no", reasons: placeReasons(d.ms) }) : d?.counts[0] ? (ids.length > 1 ? msg.pl2_pv_avg : msg.pl2_pv_had)({ name, n: count(d.counts[0].n), words: d.counts[0].words, period: String(d.period), standing: countStanding(d.counts[0]) }) : t.ask(name)}
      lede={ledeOf(d, msg.pl2_pv_reading, msg.pl2_pv_unpublished, (x) => !x.ms.length ? [noRate(name, ids, x.acs), ...(x.counts.length ? [msg.pl2_pv_counts()] : [])].join(" ") : [...(q && YEARS_RE.test(q) && x.period ? [msg.pl2_pv_latest_year({ period: String(x.period) })] : []), ...(t.key === "safety" && q && HOURS_RE.test(q) ? [msg.pl2_pv_hours()] : []), ...(t.caveat ? [t.caveat] : []), msg.pl2_pv_method({ name })].join(" "))}
      note={d?.ms.length ? [msg.pl2_pv_note(), ...(t.key === "safety" ? [msg.pl2_pv_walk()] : []), t.sources, ...(parts ? [parts] : [])].join(" ") : parts || undefined}
      next={ask ? [...t.more(name).map(([l, q2]) => ({ label: l, go: () => ask(q2) })), ...(named || t.more(name).some(([, q2]) => q2 === `everything about ${name}`) ? [] : [{ label: msg.pl2_everything_about({ name }), go: () => ask(`everything about ${name}`) }])] : undefined}
    >
      {d?.ms.length ? <RankedList numbered={false} cols="minmax(0,1fr) 64px 64px" headers={headers} ariaLabel={msg.pl2_pv_rows()} items={d.ms.map((m) => ({ key: m.key, name: upperFirst(m.words), strong: m.side === "worse", onClick: () => first && goKey(first.read.key), sub: msg.pl2_pv_row({ n: count(m.n), versus: versusCity(m), standing: standing(m) }), cells: [{ val: rateEn(m.rate), strong: m.side === "worse" }, { val: rateEn(m.city) }] }))} />
        : d?.counts.length ? <RankedList numbered={false} cols="minmax(0,1fr) 64px 64px" headers={headers} ariaLabel={msg.pl2_pv_count_rows()} items={d.counts.map((c) => ({ key: c.key, name: upperFirst(c.words), sub: countStanding(c), onClick: () => goKey(c.key), cells: [{ val: count(c.n) }, { val: count(c.typical) }] }))} /> : null}
    </Answer>
  );
}

export function RentVerdict({ ids, boot, places, nav, ask }: { ids: string[]; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const t = PLACE_TOPICS.rent!;
  const d = useAsync(async () => {
    const e = (await loadManifest(boot.root, boot.datasets, "rent"))?.cubes["acs5_nta.nta.2020"], path = e?.series["real-all"] ?? e?.series.nominal;
    if (!e || !path) return null;
    const [all, cube] = await Promise.all([loadIds(e.ids), loadCube(path)]), sc = e.scale ?? 1;
    const at = (k: number) => {
      const y = cube.years[k];
      if (!y) return undefined;
      const by = new Map<string, number>();
      all.forEach((id, i) => { const v = y.value[i]!; if (v !== NO_VALUE && isResidentialNta(id)) by.set(id, v * sc); });
      return { year: y.year, by, capped: new Set(all.filter((_, i) => !!(y.flags[i]! & CubeFlag.topCoded))) };
    };
    const last = at(cube.years.length - 1), before = at(cube.years.findIndex((y) => y.year >= (last?.year ?? 0) - 5));
    if (!last) return null;
    const mine = ids.map((id) => last.by.get(id)).filter((v): v is number => v != null);
    if (!mine.length || last.by.size < 10) return { last, rent: undefined };
    const rent = mine.reduce((a, b) => a + b, 0) / mine.length, city = median([...last.by.values()]), ratio = rent / city, pct = Math.round(([...last.by.values()].filter((v) => v < rent).length / last.by.size) * 100);
    let rise: { from: number; here: number; city: number } | undefined;
    if (before && before.year < last.year) {
      const was = ids.map((id) => before.by.get(id)).filter((v): v is number => v != null), ch = [...last.by].flatMap(([id, v]) => { const w = before.by.get(id); return w ? [v / w - 1] : []; });
      if (was.length === mine.length && ch.length) rise = { from: before.year, here: rent / (was.reduce((a, b) => a + b, 0) / was.length) - 1, city: median(ch) };
    }
    return { last, rent: { rent, city, ratio, pct, side: rentSide(ratio, pct) as Side, rise, capped: ids.some((id) => last.capped.has(id)), among: last.by.size } };
  }, [ids.join("+")]).data;
  const ns = ids.map((k) => places?.nta[k]?.[0] ?? k), base = ns[0]!.replace(/\s*\(.*\)$/, ""), name = ns.every((n) => n.startsWith(base)) ? base : ns.join(" and "), r = d?.rent;
  useAnswerMap(d?.last ? { kind: "areas", level: "nta", values: Object.fromEntries(d.last.by), title: msg.pl2_rv_map_title(), unit: msg.pl2_rv_map_unit({ year: String(d.last.year) }), high: msg.pl2_rv_high(), low: msg.pl2_rv_low() } : null, [d]);
  const call = r ? (r.side === "worse" ? "no" : r.side === "better" ? "yes" : "typical") : undefined, side = r ? (r.ratio >= 1.15 ? "above" : r.ratio <= 0.87 ? "below" : "close") : "close";
  const pc = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))}%`;
  const go = () => nav({ layers: ["rent", "boro"], ...(ids.length > 1 ? { focus: `nta:${ids.join("+")}`, sel: [] } : { sel: [`nta:${ids[0]}`] }), level: "nta", query: undefined, steps: [] }, { push: true });
  return (
    <Answer
      label={t.label} kick={d?.last ? msg.pl2_rv_kick_year({ name, year: String(d.last.year) }) : msg.pl2_rv_kick({ name })}
      headline={call && r ? msg.pl2_rv_headline({ call: t.calls[call], name, rent: usdEn(r.rent), side, p: String(Math.round(Math.abs(r.ratio - 1) * 100)), city: usdEn(r.city) }) : msg.pl2_rs_expensive({ asked: name })}
      lede={d === undefined ? msg.pl2_rv_reading() : d === null || !r ? msg.pl2_rv_unpublished({ name }) : msg.pl2_rv_lede({ n: String(r.among) })}
      note={r ? [msg.pl2_rv_note(), ...(r.capped ? [msg.pl2_rv_capped()] : []), t.sources].join(" ") : undefined}
      next={ask ? t.more(name).map(([l, q2]) => ({ label: l, go: () => ask(q2) })) : undefined}
    >
      {r ? <RankedList numbered={false} cols="minmax(0,1fr) 72px 72px" headers={[{}, { label: msg.pl2_here(), end: true }, { label: msg.pl2_typical(), end: true }]} ariaLabel={msg.pl2_rv_rows()} items={[{ key: "med", name: msg.pl2_rv_median(), strong: r.side !== "same", onClick: go, sub: msg.pl2_rv_rank({ hi: r.pct >= 50 ? "yes" : "no", p: String(r.pct >= 50 ? r.pct : 100 - r.pct), n: String(r.among) }), cells: [{ val: usdEn(r.rent), strong: r.side !== "same" }, { val: usdEn(r.city) }] }, ...(r.rise ? [{ key: "rise", name: msg.pl2_rv_since({ year: String(r.rise.from) }), onClick: go, sub: msg.pl2_rv_rise({ pace: Math.abs(r.rise.here - r.rise.city) < 0.03 ? "same" : r.rise.here > r.rise.city ? "faster" : "slower" }), cells: [{ val: pc(r.rise.here) }, { val: pc(r.rise.city) }] }] : [])]} /> : null}
    </Answer>
  );
}

// 4. Violence + CrimeKinds + HateCrimes
export async function violenceIn(boot: Boot, t: ViolenceKind, ntas: string[] | undefined) {
  const m = await loadManifest(boot.root, boot.datasets, "violence");
  if (!m?.files?.index) return null;
  const f = await pubJson<ViolenceFile>(m.files.index);
  return { from: f.from, rows: incidentsIn(f.incidents, t, ntas) };
}

export function Violence({ t, at, boot, places, ask }: { t: ViolenceKind; at: EntityRef[]; boot: Boot; places: Places | undefined; ask?: (q: string) => void }) {
  const SHOWN = 12, ntas = ntasOf(at, places), name = placeName(at, places), title = msg.pl2_vi_title({ t });
  const d = useAsync(() => violenceIn(boot, t, ntas), [t, ntas?.join()]).data, top = d?.rows[0], last = top?.m.slice(0, 4);
  const years = d && last ? perYear(d.rows, d.from, Number(last)) : [], other: ViolenceKind = t === "murder" ? "shooting" : "murder";
  const { mk, all, setAll } = useMarkExpand(SHOWN), marked = d ? d.rows.slice(0, 300) : [], listed = d ? (all ? marked : d.rows.slice(0, SHOWN)) : [];
  useAnswerMap(d && marked.length ? { kind: "marks", marks: marked.map((r) => ({ lon: r.x, lat: r.y })), title, unit: msg.pl2_vi_map_unit({ subset: marked.length < d.rows.length ? "yes" : "no", n: count(marked.length), total: count(d.rows.length), name, from: String(d.from) }) } : null, [d, name]);
  return (
    <Answer
      label={msg.pl2_vi_label({ t, name })} kick={msg.pl2_vi_kick({ t, name })}
      headline={d && top ? msg.pl2_vi_headline({ t, count: d.rows.length, n: count(d.rows.length), name, from: String(d.from), month: crimeMonth(top.m), place: placeOf(top).toLowerCase() }) : d ? msg.pl2_vi_none({ t, name, from: String(d.from) }) : msg.pl2_vi_label({ t, name })}
      lede={ledeOf(d, () => msg.pl2_vi_reading({ t }), () => msg.pl2_vi_unpublished({ t }), () => [msg.pl2_vi_lede(), ...(years.length ? [msg.pl2_vi_by_year({ list: years.map((y) => `${y.year} ${count(y.n)}`).join(", "), partial: Number(last) === new Date().getFullYear() ? "yes" : "no" })] : [])].join(" "))}
      note={d ? msg.pl2_vi_note({ t }) : undefined}
      next={ask ? [{ label: msg.pl2_vi_where_other({ t: other }), go: () => ask(`where did the ${other === "murder" ? "murders" : "shootings"} happen in ${name}`) }, { label: msg.pl2_vi_kinds({ name }), go: () => ask(`what kinds of crime in ${name}`) }] : undefined}
    >
      <RankedList cols="20px minmax(0,1fr) auto" ariaLabel={msg.pl2_vi_recent({ t })} items={listed.map((r, i) => ({
        key: `${r.m}:${i}`, name: `${placeOf(r)}${!ntas && r.nta ? ` · ${places?.nta[r.nta]?.[0] ?? ""}` : ""}`, val: crimeMonth(r.m), lit: mk.lit === i, rowProps: mk.row(i),
        detail: mk.open === i ? <div {...stylex.props(s.record)}><p {...stylex.props(s.recordLine)}>{msg.pl2_vi_record({ month: crimeMonth(r.m), fatal: t === "shooting" ? (r.f ? "yes" : "no") : "none", shot: r.v && r.v > 1 ? "yes" : "no", n: count(r.v ?? 0) })}</p><p {...stylex.props(s.recordLine)}>{[placeOf(r), r.nta ? places?.nta[r.nta]?.[0] : undefined, r.pct ? msg.pl2_vi_precinct({ pct: String(r.pct) }) : undefined, r.tract && places?.tract[r.tract] ? places.tract[r.tract]![0] : undefined].filter(Boolean).join(" · ")}</p></div> : undefined,
      }))} />
      <ShowMore total={marked.length} shown={SHOWN} all={all} setAll={setAll} />
    </Answer>
  );
}

export function CrimeKinds({ at, boot, places, nav, ask }: { at: EntityRef[]; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const ntas = ntasOf(at, places), askName = placeName(at, places), name = !at[0] || at[0].kind === "city" ? msg.pl_the_city() : askName;
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "crimetypes"), cats = ((m?.headline as { categories?: Category[] } | undefined)?.categories ?? []).filter((c) => c.key !== "other"), head = m?.cubes["crimetypes.nta.2020"];
    if (!m || !head || !cats.length) return null;
    const ids = await loadIds(head.ids), pos = ntas ? ntas.map((x) => ids.indexOf(x)).filter((i) => i >= 0) : null;
    if (pos && !pos.length) return null;
    const rows = await Promise.all(cats.map(async (c) => {
      const e = m.cubes[`crimetypes.nta.2020.${c.key}`], path = e && (e.series.nominal ?? Object.values(e.series)[0]);
      if (!e || !path) return undefined;
      const cube = await loadCube(path), last = lastFullYear(cube.years.map((y) => y.year), e.periods);
      return last == null ? undefined : { key: c.key, label: c.label, last, now: Math.round(sumCube(cube, last, pos, e.scale ?? 1)), prev: Math.round(sumCube(cube, last - 1, pos, e.scale ?? 1)) };
    }));
    const v = boot.root.datasets.violence ? await violenceIn(boot, "murder", ntas).catch(() => null) : null;
    const inYear = (y: number) => v!.rows.filter((r) => r.m.startsWith(`${y}-`)).length;
    for (const r of rows) if (r && r.key === "murder" && v) Object.assign(r, { now: inYear(r.last), prev: inYear(r.last - 1) });
    const ok = rows.filter((r): r is NonNullable<typeof r> => !!r && r.now + r.prev > 0).sort((a, b) => b.now - a.now);
    return ok.length ? { rows: ok, last: ok[0]!.last, total: ok.reduce((n, r) => n + r.now, 0) } : null;
  }, [ntas?.join(), "crimetypes"]).data;
  const top = d?.rows.slice(0, 3) ?? [], murders = d?.rows.find((r) => r.key === "murder"), sel = ntas && at[0]?.kind === "nta" ? ntas.map((x) => `nta:${x}`) : [];
  const go = (key: string) => nav({ layers: ["crimetypes", "boro"], cat: key, sel, level: "nta", rank: undefined, steps: [], query: undefined }, { push: true });
  const list = (xs: typeof top) => { const items = xs.map((r) => `${r.label.toLowerCase()} (${count(r.now)})`); return getLocale() !== "en" ? andList(items) : items.map((x, i) => `${i === items.length - 1 && i ? "and " : ""}${x}`).join(items.length > 2 ? ", " : " "); };
  return (
    <Answer
      label={msg.pl_crime_label({ name })} kick={msg.pl_crime_kick({ name })} headline={d ? msg.pl_crime_headline({ name, year: String(d.last), list: list(top) }) : msg.pl_crime_label({ name })}
      lede={ledeOf(d, msg.pl_crime_loading, () => msg.pl_crime_missing({ name }), (x) => [msg.pl_crime_lede({ n: count(x.total), name, year: String(x.last), prev: String(x.last - 1) }), murders ? msg.pl_crime_murders({ count: murders.now, n: count(murders.now) }) : "", msg.pl_crime_click()].filter(Boolean).join(" "))}
      note={d ? msg.pl_crime_note() : undefined}
      next={ask ? [{ label: msg.pl_crime_next_murders({ name }), go: () => ask(`where did the murders happen in ${askName}`) }, { label: msg.pl_crime_next_rising({ name }), go: () => ask(`is crime going up in ${askName}`) }] : undefined}
    >
      {d ? <RankedList numbered={false} cols="minmax(0,1fr) 72px 56px" ariaLabel={msg.pl_crime_by_type()} items={d.rows.map((r) => ({ key: r.key, name: r.label, onClick: () => go(r.key), cells: [{ val: count(r.now) }, { val: r.prev ? signedPct((r.now / r.prev - 1) * 100) : "" }] }))} /> : null}
    </Answer>
  );
}

export function HateCrimes({ bias, at, boot, places, ask }: { bias?: string; at: EntityRef[]; boot: Boot; places: Places | undefined; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const [m, acs] = await Promise.all([loadManifest(boot.root, boot.datasets, "precincts"), loadAcs(boot)]);
    if (!m?.files?.set || !acs) return null;
    const set = await pubJson<PrecinctSet>(m.files.set);
    if (!set.counts.hate) return null;
    const { years, last } = hateYears(set);
    if (last == null) return null;
    const keys = keysOf(set, bias), labels = set.cat_labels?.hate ?? {}, full = years.filter((y) => y <= last);
    const city = cityByYear(set, keys, full), partial = years.includes(last + 1) ? cityByYear(set, keys, [last + 1])[0] : undefined;
    const recent = full.slice(-3), residents = (g: string) => acsValue(acs, acs.tract[g], "population").e, rows = rankHate(set, residents, keys, recent), allTracts = Object.keys(set.tract_pct);
    const tracts = at.flatMap((e) => (e.kind === "borough" ? allTracts.filter((g) => g.startsWith(e.id)) : e.kind === "tract" ? [e.id] : e.kind === "nta" ? allTracts.filter((g) => places?.tract[g]?.[1] === e.id) : []));
    const near = at.length ? precinctsOf(set, tracts) : [], local = near.length ? rankHate(set, residents, keys, recent, 0).filter((r) => near.includes(r.id)) : [];
    const mine = [...local.map((r) => r.id), ...near.filter((id) => !local.some((r) => r.id === id))];
    const motives = bias ? [] : byMotive(set, last).slice(0, 8).map((x) => ({ ...x, label: motiveLabel(labels[x.key] ?? x.key) }));
    const peak = city.reduce((a, b) => (b.n > a.n ? b : a), city[0]!), nMap = new Map(rankHate(set, residents, keys, recent, 1).map((r) => [r.id, r.n])), mapTracts: Record<string, number> = {};
    for (const [g, p] of Object.entries(set.tract_pct)) if (nMap.has(p)) mapTracts[g] = nMap.get(p)!;
    return { keys, last, city, partial, recent, rows, local, mine, motives, peak, tracts: mapTracts, cityScale: railScale(city.map((x) => x.n)), rowScale: railScale(rows.map((r) => r.n)), motiveScale: railScale(motives.map((x) => x.n)) };
  }, [bias, at.map((e) => `${e.kind}:${e.id}`).join(), !!places]).data;
  const what = bias ? msg.hate_bias({ bias }) : msg.hate_all(), span = d ? `${d.recent[0]}–${d.recent[d.recent.length - 1]}` : "";
  useAnswerMap(d?.rows.length ? { kind: "areas", level: "tract", values: d.tracts, over: true, title: msg.hate_map_title({ what }), unit: msg.hate_map_unit({ span }), high: msg.hate_map_high(), low: msg.pl2_fewer() } : null, [d, what]);
  const now = d?.city[d.city.length - 1], before = d?.city[d.city.length - 2], pName = at[0]?.kind === "borough" ? places?.borough[at[0].id]?.[0] : at[0]?.kind === "nta" ? places?.nta[at[0].id]?.[0] : undefined;
  return (
    <Answer
      label={msg.hate_label()} kick={msg.hate_kick({ what })}
      headline={d && now ? msg.hate_headline({ what, n: count(now.n), year: String(now.year), dir: !before ? "none" : now.n > before.n ? "up" : now.n < before.n ? "down" : "same", prev: before ? count(before.n) : "", prevYear: before ? String(before.year) : "", peak: count(d.peak.n), peakYear: String(d.peak.year) }) : ""}
      lede={ledeOf(d, msg.hate_reading, msg.hate_unpublished, (x) => !x.keys.length ? msg.hate_no_motive({ what }) : x.partial ? msg.hate_partial({ n: count(x.partial.n), year: String(x.partial.year) }) : msg.hate_lede())}
      note={d ? msg.hate_note() : undefined}
      next={d && ask ? (bias ? [{ label: msg.hate_every_motive(), go: () => ask("hate crimes") }] : [{ label: msg.hate_asian(), go: () => ask("anti-Asian hate crimes") }, { label: msg.hate_jewish(), go: () => ask("antisemitic hate crimes") }]) : undefined}
    >
      {d && d.keys.length ? (
        <>
          {d.mine.length ? <SectionList left={msg.hate_here({ place: pName ?? msg.hate_the_place() })} right={span} items={d.mine.map((id) => { const r = d.local.find((x) => x.id === id); return { key: id, name: precinctName(id), strong: true, sub: r ? msg.hate_row_rate({ rate: num(r.per100k) }) : msg.hate_none_here(), val: count(r?.n ?? 0) }; })} /> : null}
          <SectionList left={msg.hate_city_years()} right={msg.hate_full_years()} items={[...d.city].reverse().map((r) => ({ key: String(r.year), name: r.year, strong: r.year === d.peak.year, val: count(r.n), rail: { scale: d.cityScale, value: r.n, title: msg.hate_rail({ n: count(r.n), year: String(r.year) }) } }))} />
          {d.rows.length ? <SectionList left={msg.hate_precincts()} right={span} items={d.rows.slice(0, 10).map((r, i) => ({ key: r.id, name: precinctName(r.id), strong: i === 0, sub: msg.hate_row_rate({ rate: num(r.per100k) }), val: count(r.n), rail: { scale: d.rowScale, value: r.n, title: msg.hate_rail_precinct({ n: count(r.n), span }) } }))} /> : null}
          {d.motives.length ? <SectionList gap={false} left={msg.hate_motives()} right={String(d.last)} items={d.motives.map((x, i) => ({ key: x.key, name: x.label, strong: i === 0, val: count(x.n), rail: { scale: d.motiveScale, value: x.n, title: msg.hate_rail({ n: count(x.n), year: String(d.last) }) } }))} /> : null}
        </>
      ) : null}
    </Answer>
  );
}

// 5. CameraCount
export const NEAR_M = 400;
type CamWhere = { kind: "address"; name: string; at: [number, number] } | { kind: "tract" | "nta" | "zip" | "borough"; name: string; ids: string[] } | { kind: "city" };

export function CameraCount({ at: given, q = "", boot, places, nav, ask }: { at?: EntityRef; q?: string; boot: Boot; places: Places | undefined; nav?: Nav; ask?: (q: string) => void }) {
  const camNameOf = (kind: "tract" | "nta" | "zip" | "borough", id: string) => {
    const first = id.split("+")[0]!;
    return kind === "nta" ? places?.nta[first]?.[0] ?? id : kind === "tract" ? (places?.tract[first] ? `${places.tract[first][0]}, ${places.tract[first][2]}` : msg.pl_cam_tract({ id })) : kind === "borough" ? places?.borough[first]?.[0] ?? id : msg.pl_zip({ id });
  };
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "alpr");
    if (!m?.files?.set) return null;
    const set = await pubJson<CameraSet>(m.files.set), addr = addressesIn(q)[0], geo = addr ? await geocode(addr) : undefined;
    let where: CamWhere = { kind: "city" };
    if (geo) where = { kind: "address", name: geo.name, at: geo.center };
    else if (given && (given.kind === "nta" || given.kind === "tract" || given.kind === "zip" || given.kind === "borough")) where = { kind: given.kind, name: camNameOf(given.kind, given.id), ids: given.id.split("+") };
    else if (places) { const p = parseQuestion(q, places).place; if (p && (p.kind === "nta" || p.kind === "tract" || p.kind === "borough")) where = { kind: p.kind, name: p.name, ids: p.id.split("+") }; }
    return { set, where };
  }, [q, given?.kind, given?.id, !!places]).data;
  const w = d?.where, focusKey = w && (w.kind === "nta" || w.kind === "borough") ? `${w.kind}:${w.ids.join("+")}` : undefined;
  useEffect(() => { if (focusKey && nav) nav({ focus: focusKey, ...(q ? { q } : {}) }, { push: false }); }, [focusKey]);
  const kick = msg.pl_cam_kick(), fmt = (x: number) => x.toLocaleString(intlLocale());
  if (!d) return <Answer label={msg.pl_cam_label()} kick={kick} lede={d === undefined ? msg.pl_cam_loading() : msg.pl_cam_missing()} />;
  const { set, where } = d, colors = operatorColors(set.operators), near = where.kind === "address" ? camerasNear(set, where.at, NEAR_M) : undefined;
  const by = near ? tally(set, near.map((x) => x.row)) : where.kind === "city" ? (set.city?.nyc ?? tally(set, set.cameras)) : where.kind !== "address" ? (countsIn(set, where.kind, where.ids) ?? []) : [];
  const n = by.reduce((a, b) => a + b, 0), place = where.kind === "address" ? msg.pl_kind_near({ m: String(NEAR_M), spot: where.name }) : where.kind === "city" ? msg.pl_cam_in_nyc() : msg.pl_kind_in({ name: where.name });
  const top = where.kind === "city" && set.nta && places ? topNtas(set.nta, places) : [], rows = near ? near.map((x) => x.row) : where.kind === "city" ? set.cameras : undefined;
  const makers = rows ? makersOf(set, rows) : [], flock = asksFlock(q), nFlock = makers.find((m) => /flock/i.test(m.name))?.n ?? 0;
  return (
    <Answer
      label={msg.pl_cam_label()} kick={`${kick} · ${where.kind === "city" ? msg.pl_cam_nyc() : where.name}`}
      headline={flock && rows ? msg.pl_cam_flock({ count: nFlock, n: fmt(nFlock), place }) : msg.pl_cam_readers({ count: n, n: fmt(n), place })}
      lede={[flock && rows ? msg.pl_cam_of({ n: fmt(n), place }) : !flock && n === 0 ? msg.pl_cam_none() : msg.pl_cam_by_operator(), asksAllCameras(q) ? msg.pl_cam_only() : ""].filter(Boolean).join(" ")}
      note={<Rich parts={msg.pl_cam_credit.parts({ data: set.attribution, licence: set.licence, date: set.as_of.openstreetmap })} tags={{ a: (c) => <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" {...stylex.props(s.link)}>{c}</a> }} />}
      next={ask ? [...(where.kind !== "city" ? [{ label: msg.pl_x_next_citywide(), go: () => ask("how many license plate readers are in New York City") }] : []), ...(where.kind === "city" && top[0] ? [{ label: msg.pl_cam_in({ name: top[0].name }), go: () => ask(`how many license plate readers are in ${top[0]!.name}`) }] : [])] : undefined}
    >
      {n ? <RankedList numbered={false} cols="minmax(0,1fr) 64px" items={set.operators.flatMap((o, i) => by[i] ? [{ key: o, name: <span {...stylex.props(st.op)}><i aria-hidden="true" {...stylex.props(st.dot)} style={{ backgroundColor: colors[i] }} />{o}</span>, val: fmt(by[i]) }] : [])} /> : null}
      {makers.length ? <RankedList numbered={false} cols="minmax(0,1fr) 64px" heading={msg.pl_cam_made_by()} items={makers.slice(0, 8).map((m) => ({ key: m.name, name: m.name, strong: flock && /flock/i.test(m.name), val: fmt(m.n) }))} /> : null}
      {near?.length ? <RankedList numbered={false} cols="minmax(0,1fr) 64px" heading={msg.pl_cam_nearest()} items={near.slice(0, 8).map(({ row, m }) => ({ key: String(row[5]), name: <a href={localHref(osmUrl(row[5]))} target="_blank" rel="noreferrer" {...stylex.props(s.link)}>{set.operators[row[3]]}, {set.makers[row[4]] ?? msg.pl_cam_no_maker()}</a>, sub: row[2] == null ? msg.pl_cam_no_facing() : msg.pl_cam_faces({ dir: compass(row[2]) }), val: `${Math.round(m)} m` }))} /> : null}
      {top.length ? <RankedList numbered={false} cols="minmax(0,1fr) 64px" heading={msg.pl_cam_most()} items={top.map((t) => ({ key: t.id, name: t.name, val: fmt(t.n), onClick: ask ? () => ask(`how many license plate readers are in ${t.name}`) : undefined }))} /> : null}
    </Answer>
  );
}

// 6. KindPlaces
export function KindPlaces({ q, at, boot, places }: { q: string; at: EntityRef[]; boot: Boot; places: Places | undefined }) {
  const SHOWN = 12, MARKED = 300;
  const d = useAsync(async () => {
    if (!places) return undefined;
    const m = await kindMatch(q, boot);
    if (!m) return null;
    let spot: { at: [number, number]; name: string } | undefined;
    const p = parseQuestion(q, places).place;
    if (p?.kind === "address") spot = { at: p.center, name: p.name };
    else if (!at.some((e) => e.kind !== "city")) { const names = await loadNames(boot).catch(() => undefined), n = names ? namedPlaceOf(q, names) : undefined; if (n) spot = { at: [n.place.x, n.place.y], name: n.name }; }
    const whole = p?.kind === "nta" && at.some((e) => e.kind === "nta" && p.id.split("+").includes(e.id)) ? [{ kind: "nta", id: p.id }] : at;
    const area = areaOf(whole, places, spot?.at);
    return { m, area, spot, rows: area ? inArea(await kindPlaces(m, boot), area, places) : [] };
  }, [q, at.map((e) => `${e.kind}:${e.id}`).join(), !!places]).data;
  const whereOf = (a: Area, spot?: string) => {
    if (a.kind === "near") { const near = msg.pl_kind_near({ m: String(KIND_NEAR_M), spot: spot ?? msg.pl_kind_the_spot() }); return { where: near, bare: near }; }
    const name = a.kind === "borough" ? a.name : a.kind === "tract" ? places?.tract[a.id]?.[0] ?? a.id : groupName(a.ids.map((id) => places?.nta[id]?.[0] ?? id));
    return { where: msg.pl_kind_in({ name }), bare: name };
  };
  const { where, bare } = !d?.area ? { where: msg.pl_kind_citywide(), bare: msg.pl_kind_citywide() } : whereOf(d.area, d.spot?.name);
  const rows = d?.rows ?? [], marked = rows.slice(0, MARKED), label = d?.m.label ?? msg.pl_kind_places(), { mk, all, setAll } = useMarkExpand(SHOWN), shown = all ? marked : marked.slice(0, SHOWN);
  useAnswerMap(marked.length ? { kind: "marks", marks: marked.map((r) => ({ lon: r.lon, lat: r.lat })), title: label, unit: msg.pl_kind_unit({ n: count(marked.length), where }) } : null, [d, where]);
  const hoodOf = (tract: string | undefined) => { const t = tract ? places?.tract[tract] : undefined, n = t ? places?.nta[t[1]]?.[0] : undefined; return n && t ? `${n}, ${t[2]}` : undefined; };
  const lower = label.toLowerCase();
  return (
    <Answer
      label={label} kick={msg.pl_kind_kick({ what: lower, where: bare })}
      headline={!d ? label : !d.area ? msg.pl_kind_name_one({ label }) : rows.length ? msg.pl_kind_count({ label, n: count(rows.length), where }) : msg.pl_kind_none({ what: lower, where })}
      lede={ledeOf(d, msg.pl_kind_loading, msg.pl_kind_missing, (x) => [x.m.gap, rows.length > MARKED ? msg.pl_kind_first({ n: count(MARKED) }) : undefined, x.area?.kind === "near" ? msg.pl_kind_nearest() : undefined].filter(Boolean).join(" ") || undefined)}
      note={d ? (d.m.source === "dcwp" ? msg.pl_kind_note_dcwp() : d.m.source === "facility" ? msg.pl_kind_note_facility() : msg.pl_kind_note_names()) : undefined}
    >
      <RankedList cols="20px minmax(0,1fr)" ariaLabel={label} items={shown.map((r, i) => ({
        key: r.id, name: r.name, sub: r.sub, strong: i === 0, lit: mk.lit === i, rowProps: mk.row(i),
        detail: mk.open === i ? <div {...stylex.props(s.record)}>{[...r.lines, hoodOf(r.tract)].filter(Boolean).map((l) => <p key={l} {...stylex.props(s.recordLine)}>{l}</p>)}{r.link ? <a href={localHref(r.link.href)} {...stylex.props(s.recordLine, s.link)}>{r.link.label}</a> : r.tract ? <a href={localHref(`/t/${r.tract}`)} {...stylex.props(s.recordLine, s.link)}>{msg.pl_kind_blocks()}</a> : null}</div> : undefined,
      }))} />
      <ShowMore total={marked.length} shown={SHOWN} all={all} setAll={setAll} fewer={msg.pl_show_fewer} allMsg={msg.pl_show_all} />
    </Answer>
  );
}

// 7. NeedPanel
const NEED_SETS: Record<string, () => string> = {
  buildings: msg.pl2_np_set_buildings, landlords: msg.pl2_np_set_landlords, owners: msg.pl2_np_set_owners, standouts: msg.pl2_np_set_standouts,
  rentstab: msg.pl2_np_set_rentstab, "housing-database-project-level": msg.pl2_np_set_hdb, bikelanes: msg.pl2_np_set_bikelanes, collisions: msg.pl2_np_set_collisions,
  intersections: msg.pl2_np_set_intersections, environment: msg.pl2_np_set_environment, trees: msg.pl2_np_set_trees, precincts: msg.pl2_np_set_precincts,
  acs: msg.pl2_np_set_acs, nypd: msg.pl2_np_set_nypd, rent: msg.pl2_np_set_rent, dobbisjobs: msg.pl2_np_set_dobbisjobs, sales: msg.pl2_np_set_sales, area: msg.pl2_np_set_area, ehdp: msg.pl2_np_set_ehdp,
};
const NEED_NEAR = /\b(near( me| here| us)?|nearby|around (me|here|us)|close by)\b/i;
const BORO_WORD = /\b(bklyn|brooklyn|bk|bronx|bx|manhattan|queens|qns|staten island)\b/i;

function NearMe({ question, places, ask }: { question: string; places: Places | undefined; ask: (q: string) => void }) {
  const [note, setNote] = useState<string | null>(null);
  const go = () => {
    if (!navigator.geolocation || !places) return setNote(msg.pl2_np_loc_off());
    setNote(msg.pl2_np_finding());
    navigator.geolocation.getCurrentPosition((pos) => {
      const { longitude: x, latitude: y } = pos.coords;
      let best: [string, number] | undefined;
      for (const [id, p] of Object.entries(places.nta)) { if (!isResidentialNta(id)) continue; const dist = (p[2] - x) ** 2 * 0.58 + (p[3] - y) ** 2; if (!best || dist < best[1]) best = [id, dist]; }
      if (!best || best[1] > 0.002) return setNote(msg.pl2_np_outside());
      setNote(null); ask(withPlace(question, places.nta[best[0]]![0]));
    }, () => setNote(msg.pl2_np_loc_off()), { maximumAge: 600_000, timeout: 8000 });
  };
  return <div {...stylex.props(st.mean)}><button type="button" onClick={go} {...stylex.props(s.chip)}>{msg.pl2_np_use_loc()}</button>{note ? <span {...stylex.props(st.label)}>{note}</span> : null}</div>;
}

function DidYouMean({ typed, question, ask, exact }: { typed: string; question: string; ask: (q: string) => void; exact?: boolean }) {
  const [hits, setHits] = useState<string[]>([]);
  useEffect(() => {
    const ctl = new AbortController();
    if (exact) { boroughsOfAddress(typed, ctl.signal).then((b) => setHits(b.slice(0, 5)), () => {}); return () => ctl.abort(); }
    const boro = BORO_WORD.exec(question)?.[0] ?? "";
    fetch(`/api/v1/search?v=3&fuzzy=1&q=${encodeURIComponent(`${typed} ${boro}`.trim())}`, { signal: ctl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<{ data?: { label: string }[] }>) : { data: [] }))
      .then((j) => setHits([...new Set((j.data ?? []).map((h) => h.label))].slice(0, 4))).catch(() => {});
    return () => ctl.abort();
  }, [typed, question, exact]);
  if (!hits.length) return null;
  const swap = (label: string) => { const i = question.indexOf(typed); return question.slice(0, i) + label + question.slice(i + typed.length).replace(new RegExp(`^[\\s,]*(${BORO_WORD.source})\\b`, "i"), ""); };
  return (
    <div role="group" aria-label={exact ? msg.pl2_np_which_one() : msg.pl2_np_did_you_mean()} {...stylex.props(st.mean)}>
      <span {...stylex.props(st.meanLabel)}>{exact ? msg.pl2_np_which_one() : msg.pl2_np_did_you_mean()}</span>
      {hits.map((h) => <button key={h} type="button" onClick={() => ask(question.includes(typed) ? swap(h) : withAddress(question, h))} {...stylex.props(s.chip)}>{h}</button>)}
    </div>
  );
}

function AskInput({ kind, question, ask, places }: { kind: "building" | "place"; question: string; ask: (q: string) => void; places?: Places }) {
  const [v, setV] = useState(""), list = useId();
  const names = kind === "place" && places ? Object.entries(places.nta).filter(([id]) => isResidentialNta(id)).map(([, p]) => p[0]).sort() : [];
  return (
    <form {...stylex.props(st.form)} onSubmit={(e) => { e.preventDefault(); const x = v.trim(); if (x) ask(kind === "building" ? withAddress(question, x) : withPlace(question, x)); }}>
      <label {...stylex.props(st.label)}><span>{kind === "building" ? msg.pl2_np_address() : msg.pl2_np_neighborhood()}</span><input value={v} onChange={(e) => setV(e.target.value)} list={names.length ? list : undefined} autoComplete="off" spellCheck={false} placeholder={kind === "building" ? "350 5th Ave, Manhattan" : "Bushwick"} {...stylex.props(st.input)} /></label>
      {names.length ? <datalist id={list}>{names.map((n) => <option key={n} value={n} />)}</datalist> : null}
      <button type="submit" {...stylex.props(s.chip)}>{msg.pl2_np_ask()}</button>
    </form>
  );
}

export function NeedPanel({ need, q, places, ask }: { need: Need; q?: string; places: Places | undefined; ask: (q: string) => void }) {
  const question = q ?? "";
  if (need.startsWith("missing-")) { const ds = need.slice("missing-".length); return <Answer label={msg.pl2_np_missing_label()} kick={msg.pl2_np_missing_kick()} headline={msg.pl2_np_missing({ set: NEED_SETS[ds]?.() ?? ds })} />; }
  if (need === "unfound") { const found = askAddressesIn(question, 1)[0] ?? namedBuilding(question); return <Answer label={msg.pl2_np_unfound_label()} kick={msg.pl2_np_unfound_kick()} headline={msg.pl2_np_unfound({ typed: found ?? msg.pl2_np_that_address() })} lede={BORO_WORD.test(question) ? msg.pl2_np_check_street() : msg.pl2_np_check_boro()}><DidYouMean typed={found ?? "that address"} question={question} ask={ask} /><AskInput kind="building" question={question} ask={ask} /></Answer>; }
  if (need === "which") { const found = askAddressesIn(question, 1)[0] ?? addressAt(question); return <Answer label={msg.pl2_np_which_label()} kick={msg.pl2_np_which_kick()} headline={msg.pl2_np_which({ typed: found ?? msg.pl2_np_which_that() })} lede={msg.pl2_np_which_lede()}><DidYouMean typed={found ?? "That address"} question={question} ask={ask} exact /></Answer>; }
  if (need === "building") return <Answer label={msg.pl2_np_building()} kick={msg.pl2_np_building_kick()} headline={msg.pl2_np_building()} lede={msg.pl2_np_building_lede()}><AskInput kind="building" question={question} ask={ask} /></Answer>;
  const near = NEED_NEAR.test(question);
  return <Answer label={msg.pl2_np_place()} kick={msg.pl2_np_place_kick()} headline={msg.pl2_np_place()} lede={near ? msg.pl2_np_near_lede() : msg.pl2_np_pick()}>{near ? <NearMe question={question} places={places} ask={ask} /> : null}<AskInput kind="place" question={question} ask={ask} places={places} /></Answer>;
}

// 8. RelateRent
export function RelateRent({ dataset, boot, places, nav, ask }: { dataset: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const name = (LAYER_INFO[dataset]?.name ?? dataset).toLowerCase();
  const d = useAsync(async () => {
    if (!places) return undefined;
    const [rent, ev, pluto] = await Promise.all(["rent", dataset, "pluto"].map((x) => loadManifest(boot.root, boot.datasets, x)));
    const re = rent?.cubes["acs5.tract.2020"], rp = re?.series["real-all"];
    const pick = (m: typeof ev, key: (lv: "nta" | "tract") => string) => { for (const lv of ["nta", "tract"] as const) { const e = m?.cubes[key(lv)], p = e && (e.series.nominal ?? Object.values(e.series)[0]); if (e && p) return { lv, e, p }; } return undefined; };
    const evc = pick(ev, (lv) => `${dataset}.${lv}.2020`), hk = pick(pluto, (lv) => `pluto.${lv}.2020.units_res`);
    if (!re || !rp || !evc || !hk) return null;
    const [tids, rc, eids, ec, hids, hc] = await Promise.all([loadIds(re.ids), loadCube(rp), loadIds(evc.e.ids), loadCube(evc.p), loadIds(hk.e.ids), loadCube(hk.p)]);
    const ntaOf = (lv: "nta" | "tract", id: string) => (lv === "nta" ? id : places.tract[id]?.[1]);
    const add = (m: Map<string, number>, k: string | undefined, v: number) => { if (k) m.set(k, (m.get(k) ?? 0) + v); };
    const ys = rc.years.map((y) => y.year), y0 = ys.includes(2010) ? 2010 : ys[0]!, y1 = ys[ys.length - 1]!, chg: { nta: string; v: number }[] = [];
    tids.forEach((id, i) => { const nta = places.tract[id]?.[1], a = cellAt(rc, y0, i), b = cellAt(rc, y1, i); if (nta && a != null && b != null && a > 0) chg.push({ nta, v: (b / a - 1) * 100 }); });
    const years = ec.years.map((y) => y.year).filter((y) => y < new Date().getFullYear()), counts = new Map<string, number>(), homes = new Map<string, number>();
    eids.forEach((id, i) => add(counts, ntaOf(evc.lv, id), years.reduce((n, y) => n + (cellAt(ec, y, i, evc.e.scale ?? 1) ?? 0), 0)));
    const hy = hc.years[hc.years.length - 1]!.year;
    hids.forEach((id, i) => { const h = cellAt(hc, hy, i, hk.e.scale ?? 1); if (h != null) add(homes, ntaOf(hk.lv, id), h); });
    const pairs = relatePairs(counts, homes, typicalBy(chg));
    if (pairs.length < 8) return null;
    const ya = percentRanks(pairs.map((p) => p.a)), xb = percentRanks(pairs.map((p) => p.b));
    const scatter: ScatterData = { kind: "scatter", level: "nta", rho: rhoOf(pairs), yLabel: msg.pl2_rel_y({ name }), xLabel: msg.pl2_rel_x(), yUnit: "count", xUnit: "pct", points: pairs.map((p, i) => ({ id: p.id, name: places.nta[p.id]?.[0] ?? p.id, x: xb[i]!, y: ya[i]!, a: Math.round(p.a * 10) / 10, b: p.b })) };
    return { scatter, rentFrom: re.periods?.[String(y0)] ?? String(y0), rentTo: re.periods?.[String(y1)] ?? String(y1), first: years[0]!, last: years[years.length - 1]! };
  }, [dataset, !!places]).data;
  const rho = d?.scatter.rho;
  return (
    <Answer
      label={msg.pl2_rel_label({ name })} kick={msg.pl2_rel_kick({ name })}
      headline={d && rho != null ? (Math.abs(rho) < 0.1 ? msg.pl2_rel_none({ n: String(d.scatter.points.length), name, corr: corrWords(rho) }) : msg.pl2_rel_link({ n: String(d.scatter.points.length), name, dir: rho > 0 ? "up" : "down", corr: corrWords(rho) })) : msg.pl2_rel_title({ name })}
      lede={ledeOf(d, () => msg.pl2_rel_reading({ name }), () => msg.pl2_rel_unpublished({ name }), (x) => msg.pl2_rel_lede({ min: count(MIN_HOMES), name, first: String(x.first), last: String(x.last), from: x.rentFrom, to: x.rentTo }))}
      note={d ? msg.pl2_rel_note() : undefined}
      next={ask ? [{ label: msg.pl2_rel_highest({ name }), go: () => ask(`most ${name} per home`) }, { label: msg.pl2_rel_rent(), go: () => ask("where is rent rising fastest") }] : undefined}
    >
      {d ? <Body data={d.scatter} onHover={() => undefined} onPick={(id) => goNta(nav, dataset, id)} /> : null}
    </Answer>
  );
}

// 9. StandoutsTop
export function StandoutsTop({ boot, places, nav, ask }: { boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const top = useAsync(() => loadTopStandouts(boot.root, boot.datasets), []).data, name = (id: string) => ntaName(places, id), first = top?.[0];
  const open = (m: string, id: string) => { track("worth", `open:${m}`); const [dataset, cat] = m.split("."); goNta(nav, dataset as LayerId, id, { cat }); };
  return (
    <Answer
      label={msg.pl2_wk_top_label()} kick={msg.pl2_wk_top_kick()}
      headline={first ? msg.pl2_wk_top_headline({ name: name(first.id), borough: first.s.borough === "Bronx" ? msg.pl2_wk_the_bronx() : first.s.borough, measure: measureWords(first.s.label, first.s.m), ratio: first.s.ratio.toFixed(1) }) : msg.pl2_wk_top_label()}
      lede={ledeOf(top, msg.pl2_wk_top_reading, msg.pl2_wk_top_unpublished, msg.pl2_wk_top_lede)}
      note={top?.length ? msg.pl2_wk_top_note() : undefined}
      next={ask && top ? [{ label: msg.pl2_mc_label(), go: () => ask("what changed this month") }] : undefined}
    >
      {top?.length ? <RankedList cols="20px minmax(0,1fr)" items={top.map((x, i) => ({ key: `${x.id}:${x.s.m}`, name: name(x.id), strong: i === 0, onClick: () => open(x.s.m, x.id), sub: <span {...stylex.props(st.wkText)}>{standoutSentence(x.s, "nta")}</span>, sub2: standoutFacts(x.s) }))} /> : null}
    </Answer>
  );
}

// 10. ProfilePanel
export function ProfilePanel({ level, id, boot, places, nav }: { level: ProfileLevel; id: string; boot: Boot; places: Places | undefined; nav: Nav; search?: ViewSearch }) {
  const data = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "around");
    if (!m?.profiles) return null;
    const hasRank = !!(m.headline as { rank?: boolean } | undefined)?.rank;
    const [row, rank] = await Promise.all([pubJson<AroundRow>(`${m.profiles}${level}/${id}.json`).catch(() => ({})), hasRank ? pubJson<RankFile>(`${m.profiles}rank/${level}/${id}.json`).catch(() => null) : Promise.resolve(null)]);
    return { row, rank };
  }, [level, id]);
  const nta = level === "tract" ? places?.tract[id]?.[1] : level === "nta" ? id : undefined;
  const name = level === "tract" ? `${(places?.tract[id]?.[0] ?? msg.pl2_tract({ id })).replace("Census tract", msg.pl2_tract_word())}${nta && places?.nta[nta] ? `, ${places.nta[nta][0]}` : ""}`
    : level === "nta" ? places?.nta[id]?.[0] ?? msg.pl2_pf_name_nta({ id }) : msg.pl2_zip({ id });
  const p = data.data ? buildProfile(data.data.row, data.data.rank, { name: (ds) => (LAYER_INFO[ds] && boot.root.datasets[ds] ? LAYER_INFO[ds]!.name : undefined), domain: domainOfId, domains: CATALOG, weight: (ds) => { const x = indexEntry(ds); return x?.archived ? 0 : (x?.tier ?? 1) === 1 ? 2 : 1; } }) : undefined;
  const latest = p ? modeYear([...p.standouts, ...p.groups.flatMap((g) => g.items)].map((x) => x.year)) : 0;
  const cands = p ? yearCandidates([...p.standouts, ...p.groups.flatMap((g) => g.items)].filter((x) => (indexEntry(x.ds)?.tier ?? 1) === 1 && !indexEntry(x.ds)?.archived), latest).slice(0, 12) : [];
  const moves = useAsync(cands.length ? async () => {
    const city = new Map<string, number | null>();
    await Promise.all(cands.map(async (x) => {
      const h = (await loadManifest(boot.root, boot.datasets, x.ds).catch(() => undefined))?.headline as { city?: { years: number[]; values: number[] } } | undefined;
      const ys = h?.city?.years ?? [], vs = h?.city?.values ?? [], a = vs[ys.indexOf(x.year! - 1)], b = vs[ys.indexOf(x.year!)];
      city.set(x.ds, a && b != null && ys.includes(x.year! - 1) && ys.includes(x.year!) ? (b / a - 1) * 100 : null);
    }));
    return yearMoves(cands, (ds) => city.get(ds) ?? null);
  } : null, [level, id, cands.map((x) => x.ds).join()]).data ?? [];
  const here = `${level}:${id}`, show = (ds: string) => nav({ layers: [ds, "boro"], ...(level === "tract" ? { sel: [here] } : { focus: here, sel: [] }), level: "tract", rank: undefined, steps: [], cat: undefined, query: undefined }, { push: true });
  const Standout = ({ x }: { x: ProfileItem }) => {
    const ch = x.prev != null && x.prev > 0 ? Math.round(((x.n - x.prev) / x.prev) * 100) : null;
    return (
      <li>
        <button type="button" onClick={() => show(x.ds)} {...stylex.props(st.pfRow, st.pfStandout)}>
          <span {...stylex.props(s.name, s.strong)}>{x.name}</span><span {...stylex.props(s.val, s.strong)}>{count(x.n)}</span>
          <span {...stylex.props(st.pfRail)} aria-hidden="true"><i {...stylex.props(st.pfMid)} /><i {...stylex.props(st.pfTick)} style={{ insetInlineStart: `${x.pct ?? 50}%` }} /></span>
          <span {...stylex.props(s.sub, st.pfWide)}>{standingWords(x, level)}. {typicalWords(x, level)}{ch !== null && x.year ? ` · ${msg.pl2_pf_on_year({ pc: `${ch > 0 ? "+" : ch < 0 ? "−" : ""}${Math.abs(ch)}%`, year: String(x.year - 1) })}` : ""}</span>
        </button>
      </li>
    );
  };
  return (
    <section aria-label={msg.pl2_everything_about({ name })} {...stylex.props(st.pfPanel)}>
      <p {...stylex.props(s.kick)}>{msg.pl2_pf_kick()}</p>
      <h2 {...stylex.props(st.pfTitle)}>{name}</h2>
      <p {...stylex.props(s.lede)}>{p ? (p.standouts.length ? msg.pl2_pf_standouts({ count: p.standouts.length, n: String(p.standouts.length), areas: count(p.areas), level, sized: p.homes ? "yes" : "no", homes: count(Math.round(p.homes ?? 0)) }) : msg.pl2_pf_nothing({ pct: String(STANDOUT_PCT), level, sized: p.homes ? "yes" : "no", homes: count(Math.round(p.homes ?? 0)) })) : data.loading ? msg.pl2_pf_reading() : msg.pl2_pf_none()}</p>
      {p?.standouts.length ? <ul {...stylex.props(s.rows)} aria-label={msg.pl2_pf_stands_out()}>{p.standouts.map((x) => <Standout key={x.ds} x={x} />)}</ul> : null}
      {moves.length ? (
        <>
          <h3 {...stylex.props(st.pfH)}>{msg.pl2_pf_moved_h({ year: String(moves[0]!.year) })}</h3>
          <ul {...stylex.props(s.rows)} aria-label={msg.pl2_pf_moved({ year: String(moves[0]!.year) })}>{moves.map((x) => <li key={x.ds}><button type="button" onClick={() => show(x.ds)} {...stylex.props(st.pfRow)}><span {...stylex.props(s.name, s.strong)}>{LAYER_INFO[x.ds]?.name ?? x.ds}</span><span {...stylex.props(s.val, s.strong)}>{signedPct(x.pct)}</span><span {...stylex.props(s.sub, st.pfWide)}>{msg.pl2_pf_move_sub({ prev: count(x.prev), before: String(x.year - 1), n: count(x.n), year: String(x.year), vsCity: x.city != null ? "yes" : "no", pc: x.city != null ? signedPct(x.city) : "" })}</span></button></li>)}</ul>
        </>
      ) : null}
      {p ? <WorthKnowing level={level} id={id} name={name} boot={boot} nav={nav} skip={new Set(p.standouts.map((x) => x.ds))} /> : null}
      {p?.groups.map((g) => (
        <details key={g.domain} {...stylex.props(st.pfGroup)} open={g.items.length <= 4}>
          <summary {...stylex.props(st.pfSum)}><span>{g.name}</span><span {...stylex.props(s.sub)}>{g.items.length}</span></summary>
          <ul {...stylex.props(s.rows)}>{g.items.map((x) => <li key={x.ds}><button type="button" onClick={() => show(x.ds)} {...stylex.props(st.pfRow)}><span {...stylex.props(s.name)}>{x.name}</span><span {...stylex.props(s.val)}>{count(x.n)}{x.approx ? "*" : ""}</span><span {...stylex.props(s.sub, st.pfWide)}>{[x.year, x.common && x.pct !== null ? standingWords(x, level) : null].filter(Boolean).join(" · ")}</span></button></li>)}</ul>
        </details>
      ))}
      {p?.groups.some((g) => g.items.some((x) => x.approx)) ? <p {...stylex.props(s.note)}>{msg.pl2_pf_approx()}</p> : null}
      {p ? <p {...stylex.props(s.note)}>{msg.pl2_pf_note()}</p> : null}
    </section>
  );
}
