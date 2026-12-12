// Workspace data pipeline: rent/event frames, joins, overlays, rankings, map captions, legend keys,
// and Casefile step recording.
import { useEffect, useMemo, useRef, useState } from "react";
import { serializeSearch, whereStep, type ViewSearch } from "@bludhaven/schema";
import type { BusinessIndex, KindRow } from "@bludhaven/schema/businesses";
import { domainOfId, LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, loadPlaces, prefetchNeighbors, useAsync, type Places } from "../../lib/data";
import { eventFrame, frameFits } from "../../lib/eventFrame";
import { useEncoding } from "../../lib/encoding";
import { bivariate } from "../../lib/bivariate";
import type { CameraSet } from "../../lib/cameras";
import type { SubwayMapFile } from "../../lib/subwayMap";
import { pubJson } from "../../lib/pub";
import { frame, inRank, rankablePlace, resolve, type Frame } from "../../lib/view";
import { metricOf, parseFocus, tractsIn, trend } from "../../lib/stats";
import { rankTop } from "../../lib/rank";
import { activeMeasure, loadSet, tractsFor, whereLabel } from "../../lib/sets";
import { corrWords, joinStats, loadSecond, withinAt, type Series } from "../../lib/join";
import { anyShare, fitCounts } from "../../lib/countScale";
import { helpOn } from "../../lib/overlays";
import { CENSUS_RE, mixLine, PEOPLE_RE } from "../../lib/people";
import { measuresOf } from "../../lib/profileRef";
import { paintOverDataset, type AnswerPaint } from "../../lib/answerMap";
import { recordStep } from "../../lib/casefile";
import { placeList } from "../../lib/placeNames";
import { lowerName } from "../../lib/lowerName";
import { intlLocale } from "../../lib/i18n";
import { useScheme } from "../../lib/theme";
import type { Here } from "../../lib/handoff";
import { useHorizon } from "../park/store";
import type { StackView } from "../place/stackLayer";
import type { LegendKey } from "../legend/Legend";
import type { StageApi } from "../viewer/Stage";
import { m } from "../../paraglide/messages.js";

const AREA = {
  nta: { one: m.app_area_nta, many: m.app_areas_nta, count: m.app_count_nta, everyOther: m.app_every_other_nta, unit: m.app_area_nta },
  zip: { one: m.app_area_zip, many: m.app_areas_zip, count: m.app_count_zip, everyOther: m.app_every_other_zip, unit: m.app_area_zip },
  tract: { one: m.app_area_tract, many: m.app_areas_tract, count: m.app_count_tract, everyOther: m.app_every_other_tract, unit: m.app_unit_tract },
};
export const areaWords = (l: string) => AREA[l === "nta" || l === "zip" ? l : "tract"];
export const areaCount = (l: string, n: number) => areaWords(l).count({ count: n, n: n.toLocaleString(intlLocale()) });

export type Solo = "asp" | "subway" | "cams" | "restrooms" | "priority";
export const NET_TEXT = () => ({ title: m.app_lots_title(), sub: m.app_lots_sub() });
export const SOLO_TEXT: Record<Solo, (later: boolean) => { title: string; sub: string }> = {
  asp: (later) => ({ title: m.app_asp_title(), sub: later ? m.app_asp_sub_later() : m.app_asp_sub() }),
  subway: () => ({ title: m.app_map_subway(), sub: m.app_subway_sub() }),
  cams: () => ({ title: m.app_alpr_title(), sub: m.app_alpr_sub() }),
  restrooms: () => ({ title: m.app_map_help(), sub: m.app_help_sub() }),
  priority: () => ({ title: m.ps_map_title(), sub: m.ps_map_sub() }),
};

function soloLayer(search: ViewSearch, datasets: Boot["root"]["datasets"], painted: boolean): Solo | undefined {
  const on = (l: string) => search.layers.includes(l);
  if (on("rent") || painted || search.steps.length) return undefined;
  if (on("priority")) return "priority";
  if (on("asp") && datasets.asp) return "asp";
  if (on("subwaymap")) return "subway";
  if (on("alpr")) return "cams";
  return helpOn(search.layers) && (datasets.restrooms || datasets.help) ? "restrooms" : undefined;
}

function soloCaption(solo: Exclude<Solo, "subway">, later: string): string {
  if (solo === "asp") return later ? m.app_cap_asp_until({ when: later[0]!.toLowerCase() + later.slice(1) }) : m.app_cap_asp();
  if (solo === "cams") return m.app_cap_alpr();
  return solo === "restrooms" ? m.app_cap_help() : m.ps_map_cap();
}

export function useWorkspaceData({
  boot, search, sel, paintRaw, stack, here, stage, askedRef,
}: {
  boot: Boot;
  search: ViewSearch;
  sel: { kind: string; id: string } | undefined;
  paintRaw: AnswerPaint | null;
  stack: StackView | null;
  here: Here | null;
  stage: React.RefObject<StageApi | null>;
  askedRef: React.RefObject<{ q: string; how: { route: string; models: string[]; cost: number } } | null>;
}) {
  const light = useScheme() === "light" ? "yes" : "no";
  const rent = boot.datasets.rent!;
  const geo = boot.datasets.geo!;
  const r = resolve(rent, search);
  const places = useAsync<Places>(() => loadPlaces(geo), [geo.version]).data;
  const ntaOf = (id: string) => places?.tract[id]?.[1];

  const entry = r?.info.entry;
  const curPath = entry?.slices[r!.year]?.[r!.basis];
  const basePath = r && r.lens === "change" ? entry?.slices[r.from]?.[r.basis] : undefined;
  const fr = useAsync<Frame | undefined>(
    r && entry && curPath
      ? async () => {
          const [ids, cur, base] = await Promise.all([loadIds(entry.ids), loadCube(curPath), basePath ? loadCube(basePath) : undefined]);
          return frame(r, rent, ids, cur, base);
        }
      : null,
    [curPath, basePath, r?.lens, r?.info.level],
  ).data;

  useEffect(() => {
    if (!r || !entry) return;
    const ys = r.info.years;
    const i = ys.indexOf(r.year);
    prefetchNeighbors([ys[i - 1], ys[i + 1]].map((y) => (y ? entry.slices[y]?.[r.basis] : undefined)));
  }, [r?.year, r?.basis, entry]);

  const focus = parseFocus(search.focus, places);
  const inside = useMemo(() => (focus && places ? tractsIn(focus, places) : undefined), [focus?.kind, focus?.id, places]);
  const selNta = sel?.kind === "nta" ? sel.id : undefined;
  const selInside = useMemo(() => (selNta && places ? tractsIn({ kind: "nta", id: selNta }, places) : undefined), [selNta, places]);

  const { measure, set: setId } = activeMeasure(search.steps);
  const setManifest = boot.datasets.nycha;
  const setFile = useAsync(setId && setManifest ? () => loadSet(setManifest) : null, [setId, setManifest?.version]).data;
  const stepTracts = useMemo(() => (measure && setFile && fr ? tractsFor(setFile, measure.rel, fr.ids) : undefined), [measure?.rel, setFile, fr]);

  const focusTrend = useAsync(
    r && focus && inside
      ? async () => {
          const [ids, cube] = await Promise.all([loadIds(r.info.entry.ids), loadCube(r.info.entry.series[r.basis]!)]);
          return trend(cube, ids, inside, focus.boroughId);
        }
      : null,
    [focus?.id, r?.basis, inside],
  ).data;

  const joinView = search.steps.some((x) => x.kind === "where");
  const evAt = joinView || (!!search.rank && search.level === "nta") ? search.level : undefined;
  const primaryDs = !search.layers.includes("rent") ? search.layers.find((l) => LAYER_INFO[l]?.overlay && boot.root.datasets[l]) : undefined;
  const evAsync = useAsync(
    primaryDs && r
      ? async () => {
          const mf = await loadManifest(boot.root, boot.datasets, primaryDs);
          return mf ? eventFrame(mf, search.year ?? 9999, search.cat, search.lens === "change" ? search.from : undefined, evAt) : undefined;
        }
      : null,
    [primaryDs, search.year, search.cat, search.lens, search.from, evAt ?? ""],
  );
  const evf = evAsync.data;
  const paintOver = paintOverDataset(!!search.query || !!search.chain, paintRaw);
  const evRaw = !paintOver && primaryDs && evf?.dataset === primaryDs && frameFits(evf, search.cat) ? evf : undefined;
  const evFrame = useMemo(() => (evRaw ? fitCounts(evRaw, withinAt(evRaw.level, inside, places)) : undefined), [evRaw, inside, places]);
  const evPending = !!primaryDs && !!r && !paintOver && !evAsync.error && (evAsync.loading || evf?.dataset !== primaryDs) ? (LAYER_INFO[primaryDs]?.name ?? primaryDs) : undefined;
  const paint = (search.query || search.chain) && !evRaw ? paintRaw : null;

  const withDs = search.layers.includes("rent") ? search.layers.find((l) => l !== "rent" && l !== "boro" && LAYER_INFO[l]?.overlay && boot.root.datasets[l]) : undefined;
  const withFrame = useAsync(withDs ? async () => { const mf = await loadManifest(boot.root, boot.datasets, withDs); return mf ? eventFrame(mf, 9999) : undefined; } : null, [withDs]).data;

  const join = whereStep(search.steps);
  const primarySeries = useMemo<Series | undefined>(() => {
    if (!join) return undefined;
    if (evFrame) return { level: evFrame.level, ids: evFrame.frame.ids, values: evFrame.frame.areas.map((a) => a.value), kind: "count", label: evFrame.unit, period: evFrame.period };
    if (primaryDs || !fr || !r) return undefined;
    return { level: r.info.level as Series["level"], ids: fr.ids, values: fr.ids.map((_, i) => metricOf(r, fr, i)), kind: "rent", label: r.lens === "change" ? "rent change" : "median rent" };
  }, [!!join, evFrame, fr, r?.lens, primaryDs]);
  const second = useAsync(join && primarySeries ? () => loadSecond(boot, search, join, primarySeries.level, places) : null,
    [join?.dataset, join?.x, primarySeries?.level, search.year, !!places]).data;
  const joined = useMemo(() => (join && primarySeries && second ? joinStats(primarySeries, second, join.cmp, withinAt(primarySeries.level, inside, places)) : undefined), [join?.cmp, primarySeries, second, inside, places]);
  const joinLit = joined && join?.cmp !== "vs" ? joined.lit : undefined;

  const biA = evFrame ? `${evFrame.catLabel ? `${evFrame.catLabel.toLowerCase()} ` : ""}${(primaryDs && LAYER_INFO[primaryDs]?.name.toLowerCase()) ?? evFrame.unit}` : primarySeries?.label ?? "";
  const bi = useMemo(() => (joined && join?.cmp === "vs" && primarySeries && second ? bivariate(joined.pairs, biA, second.label) : undefined), [joined, join?.cmp, biA, second?.label]);
  const encoding = useEncoding(boot, search, r, fr, evFrame, bi);
  const solo = soloLayer(search, boot.root.datasets, !!evFrame || !!paint);
  const later = useHorizon();

  const camOn = search.layers.includes("alpr") && !!boot.root.datasets.alpr;
  const cameras = useAsync(camOn ? async () => {
    const [{ cameraView }, mf] = await Promise.all([import("../../lib/cameras"), loadManifest(boot.root, boot.datasets, "alpr")]);
    return mf?.files?.set ? cameraView(await pubJson<CameraSet>(mf.files.set)) : undefined;
  } : null, [camOn]).data;

  const pinCat = search.layers[0] === "dcwp" && search.cat && boot.root.datasets.businesses ? search.cat : undefined;
  const [pinShade, setPinShade] = useState(false);
  const pins0 = useAsync(pinCat ? async () => {
    const f = (await loadManifest(boot.root, boot.datasets, "businesses"))?.files;
    if (!f?.index || !f.kinds) return undefined;
    const [{ kindOf, pinView }, index] = await Promise.all([import("../../lib/kinds"), pubJson<BusinessIndex>(f.index)]);
    const k = kindOf(index.kinds, pinCat);
    return k ? pinView(k[1], await pubJson<KindRow[]>(`${f.kinds}${k[0]}.json`)) : undefined;
  } : null, [pinCat]).data;
  const pins = pinCat ? pins0 : undefined;
  const pinsOn = !!pinCat && !!pins;

  const subwayOn = search.layers.includes("subwaymap");
  const subwayMap = useAsync(subwayOn ? async () => {
    const mf = await loadManifest(boot.root, boot.datasets, "subwayfacts");
    if (!mf?.files?.map) throw new Error("no subway map in this build");
    return pubJson<SubwayMapFile>(mf.files.map);
  } : null, [subwayOn]);

  const working = joinLit ?? inside ?? stepTracts;
  const several = measuresOf(search.query);
  const [highlight, setHighlight] = useState<Set<string> | null>(null);
  const evWorking = useMemo(() => (evFrame && !joinLit ? withinAt(evFrame.level, working, places) : working), [evFrame?.level, working, joinLit, places]);

  const rates = useAsync(search.rank && evFrame && boot.root.datasets.acs ? async () => {
    const mod = await import("../../lib/rates");
    const acs = await mod.loadAcs(boot);
    return acs ? { acs, m: mod } : null;
  } : null, [!!search.rank && !!evFrame]).data;
  const rankPer = search.rank && evFrame && rates ? rates.m.perFor(domainOfId(evFrame.dataset)) : undefined;

  const rankedAll = useMemo((): { rows: { id: string; v: number | null; n?: number; per?: string; capped?: boolean }[]; apart?: { id: string; v: number; n: number }[] } | undefined => {
    if (search.rank && evFrame) {
      if (!evFrame.rankable) return { rows: [] };
      const xs = evFrame.frame.ids.map((id, i) => ({ id, v: inRank(evFrame.frame.areas[i]!) ? evFrame.frame.areas[i]!.value : null }))
        .filter((x): x is { id: string; v: number } => x.v != null && x.v > 0 && (!evWorking || evWorking.has(x.id)) && rankablePlace(evFrame.level, x.id, ntaOf));
      if (rates && rankPer) {
        const all = rates.m.ratesPer(rates.acs, evFrame.level, rankPer, xs);
        const { kept, apart } = search.rank === "top" ? rates.m.setApart(all) : { kept: all, apart: [] };
        const rows = rankTop(kept.map(({ id, v, n }) => ({ id, v, n, per: rankPer })), search.rank).rows;
        return apart.length ? { rows, apart: apart.map(({ id, v, n }) => ({ id, v, n })) } : { rows };
      }
      if (boot.root.datasets.acs && rates === undefined) return { rows: [] };
      return { rows: rankTop(xs, search.rank).rows };
    }
    if (!search.rank || !fr || !r) return undefined;
    const lv = r.info.level;
    const within = lv === "nta" || lv === "zip" ? withinAt(lv, inside, places) : inside;
    const xs = fr.ids.flatMap((id, i) => {
      const v = metricOf(r, fr, i), a = fr.areas[i]!;
      return v != null && inRank(a) && rankablePlace(lv, id, ntaOf) && (!within || within.has(id)) && (r.lens !== "change" || a.clear) ? [{ id, v, capped: r.lens === "amount" && a.top }] : [];
    });
    return { rows: rankTop(xs, search.rank).rows };
  }, [search.rank, fr, inside, r?.lens, r?.info.level, evFrame, evWorking, rates, rankPer, places]);
  const ranked = rankedAll?.rows;

  const selKey = search.sel.join();
  useEffect(() => {
    const compared = search.sel.length >= 2 ? search.sel.map((x) => x.split(":")[1]!) : null;
    setHighlight(compared ? new Set(compared) : ranked ? new Set(ranked.map((x) => x.id)) : null);
    if (!compared || !search.q || !places || !search.sel.every((x) => x.startsWith("nta:"))) return;
    let live = true;
    void import("../../lib/parse").then(({ wholeOf }) => {
      const whole = wholeOf(search.q!, places, compared);
      if (live && whole) setHighlight(new Set(whole.flatMap((g) => g.ids)));
    });
    return () => { live = false; };
  }, [search.focus, selKey, search.q, places, r?.year, r?.lens, ranked]);

  const rankedKey = ranked?.map((x) => x.id).join() ?? "";
  useEffect(() => {
    if (!ranked?.length || !places || search.sel.length) return;
    const pts = ranked.map((x) => {
      const tr = places.tract[x.id], nt = places.nta[x.id];
      return tr ? ([tr[3], tr[4]] as const) : nt ? ([nt[2], nt[3]] as const) : places.zip?.[x.id];
    }).filter((p): p is readonly [number, number] => !!p);
    if (!pts.length) return;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    stage.current?.fitBox([Math.min(...xs) - 0.01, Math.min(...ys) - 0.008, Math.max(...xs) + 0.01, Math.max(...ys) + 0.008]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rankedKey, places]);

  const per = r ? (r.info.entry.periods[r.year] ?? String(r.year)) : "";
  const measureWord = r?.lens === "change" ? m.app_word_rent_change_since({ since: r.info.entry.periods[r.from] ?? String(r.from) }) : m.app_word_median_rent({ period: per });
  const dsName = primaryDs ? LAYER_INFO[primaryDs]?.name : undefined;
  const evName = evFrame?.catLabel ? dsName?.replace(/, day and night$/, "") : dsName;
  const joinName = join ? (join.dataset === "rent" ? m.app_word_rent() : LAYER_INFO[join.dataset]?.name ?? join.dataset) : "";
  const evWhat = (name: string) => (evFrame?.catLabel ? m.app_word_with_cat({ name, cat: lowerName(evFrame.catLabel) }) : name);
  const primaryWord = evFrame && evName ? m.app_word_what_period({ what: evWhat(lowerName(evName)), period: evFrame.period }) : measureWord;
  const share = evFrame && !evFrame.change ? anyShare(evFrame, withinAt(evFrame.level, inside, places)) : undefined;
  const emptyWords = evFrame?.before ? m.app_cap_no_records({ year: String(evFrame.year), before: String(evFrame.before) })
    : !share || !share.of ? undefined
    : share.any === 0 ? m.app_cap_none_anywhere({ areas: areaCount(evFrame!.level, share.of) })
    : share.any / share.of < 0.4 ? m.app_cap_some_have({ any: share.any.toLocaleString(intlLocale()), areas: areaCount(evFrame!.level, share.of) })
    : undefined;
  const grayOut = focus ? ` ${m.app_cap_gray_outside({ place: focus.name })}` : "";
  const pinsAlone = pinsOn && (!pinShade || !evRaw);

  const caption = !r ? undefined
    : pinsAlone ? pins!.caption ?? m.app_cap_pins({ label: pins!.label })
    : several && stack ? `${m.app_cap_measures({ n: String(stack.measures.length) })}${grayOut}`
    : solo && solo !== "subway" ? soloCaption(solo, later)
    : paint ? (
      paint.kind === "marks" ? m.app_cap_marks({ title: paint.title, unit: paint.unit })
      : paint.kind === "points"
        ? paint.points.length === 1 ? (search.simple ? m.app_cap_point_ringed({ title: paint.title }) : m.app_cap_point_one({ title: paint.title, unit: paint.unit })) : m.app_cap_points({ title: paint.title, unit: paint.unit })
      : paint.frame.ids.length === 0 ? m.app_cap_areas_none({ what: paint.title, why: paint.unit })
      : (search.chain ? m.app_cap_areas_short : m.app_cap_areas)({ light, what: [paint.title, ...paint.unit.split(", ").filter((u) => !paint.title.includes(u))].join(", "), high: paint.high, low: paint.low })
    )
    : join && joined ? (
      join.cmp === "vs" && encoding.bi
        ? `${joined.rho != null ? m.app_cap_bi_corr({ a: encoding.bi.a, b: encoding.bi.b, corr: corrWords(joined.rho) }) : m.app_cap_bi({ a: encoding.bi.a, b: encoding.bi.b })}${grayOut}`
      : join.cmp === "vs"
        ? `${(joined.rho != null ? m.app_cap_vs_corr : m.app_cap_vs)({ a: primaryWord, b: second?.label ?? lowerName(joinName), level: areaWords(joined.level).one(), corr: joined.rho != null ? corrWords(joined.rho) : "" })}${grayOut}`
      : `${focus ? m.app_cap_lit_in({ areas: areaCount(joined.level, joined.inN), where: whereLabel(join, joinName), place: focus.name, by: primaryWord }) : m.app_cap_lit({ areas: areaCount(joined.level, joined.inN), where: whereLabel(join, joinName), by: primaryWord })} ${m.app_cap_gray({ what: areaWords(joined.level).everyOther().toLowerCase() })}`
    )
    : measure && stepTracts
      ? (measure.rel === "inside" ? m.app_cap_nycha_inside : measure.rel === "outside" ? m.app_cap_nycha_outside : m.app_cap_nycha_around)({ tracts: areaCount("tract", stepTracts.size), by: primaryWord })
    : evFrame && evName && encoding.dots
      ? `${focus ? m.app_cap_dots({ what: evWhat(evName), period: evFrame.period }) : m.app_cap_dots_total({ what: evWhat(evName), period: evFrame.period, total: encoding.dots.total.toLocaleString(intlLocale()) })}${grayOut}`
    : evFrame && evName
      ? [
          evFrame.change
            ? m.app_cap_change({ what: evWhat(evName), period: evFrame.period, since: evFrame.change.fromPeriod, unit: encoding.hex ? m.app_unit_hex({ width: String(encoding.hex.width) }) : areaWords(evFrame.level).unit() })
            : m.app_cap_count({ what: evWhat(evName), period: evFrame.period, unit: encoding.hex ? m.app_unit_hex({ width: String(encoding.hex.width) }) : areaWords(evFrame.level).unit() }),
          ranked ? (search.rank === "top" ? m.app_cap_outlined_most : m.app_cap_outlined_fewest)({ areas: areaCount(evFrame.level, ranked.length) }) : "",
          focus ? (encoding.hex ? m.app_cap_outlined : m.app_cap_gray_outside)({ place: focus.name }) : "",
          evFrame.change ? m.app_cap_violet() : encoding.hex ? m.app_cap_hex({ light }) : emptyWords ?? m.app_cap_blue({ light }),
        ].filter(Boolean).join(" ")
    : search.steps.some((x) => x.kind === "set") ? m.app_cap_set({ n: String(Object.keys(setFile?.items ?? {}).length || "") })
    : ranked ? (search.rank === "top" ? (focus ? m.app_cap_rank_top_in : m.app_cap_rank_top) : (focus ? m.app_cap_rank_bottom_in : m.app_cap_rank_bottom))({ areas: areaCount(r.info.level, ranked.length), by: r.lens === "change" ? m.app_word_rent_change() : m.app_word_rent(), place: focus?.name ?? "" })
    : focus && inside
      ? search.q && CENSUS_RE.test(search.q) && !search.query && search.layers.join() === "rent,boro"
        ? m.app_cap_outlined({ place: focus.name })
        : m.app_cap_focus({ place: focus.name, tracts: areaCount("tract", inside.size), by: measureWord })
    : undefined;

  const keys: LegendKey[] = [];
  if (search.steps.some((x) => x.kind === "set")) keys.push({ kind: "set", label: m.app_tip_nycha() });
  if (working && !(evFrame && encoding.hex)) keys.push({ kind: "gray", label: m.app_key_outside() });
  if (ranked) keys.push({ kind: "outline", label: (search.rank === "top" ? m.app_key_highest : m.app_key_lowest)({ n: String(ranked.length) }) });
  const ov = search.layers.find((l) => l !== "alpr" && LAYER_INFO[l]?.overlay && boot.root.datasets[LAYER_INFO[l]!.dataset!]);
  if (ov && !evFrame && paint?.kind !== "areas" && paint?.kind !== "marks") keys.push({ kind: "rings", label: m.app_key_rings({ name: LAYER_INFO[ov]!.name }) });
  const netView = !!search.net && !search.query;
  const neutralView = (search.steps.some((x) => x.kind === "set") && !search.steps.some((x) => x.kind === "measure")) || netView;
  const pending = !fr;
  const rentDrawn = search.layers.includes("rent") && !neutralView && !several && !evFrame && !paint;
  if (rentDrawn && (pending || fr.areas.some((a) => a.top))) keys.push({ kind: "lines", label: m.app_key_top_coded(), pending });
  if (rentDrawn && (pending || fr.areas.some((a) => a.k === -1))) keys.push({ kind: "hatch", label: m.app_key_hatched(), pending });

  const peopleMixFor = (askQ?: string): Record<string, string> | undefined => {
    const q = askQ ?? search.q ?? "";
    if (!ranked?.length || !PEOPLE_RE.test(q) || !rates?.acs || !evFrame) return undefined;
    const level = rates.acs[evFrame.level as "tract" | "nta" | "zip"];
    if (!level) return undefined;
    const mix = Object.fromEntries(ranked.slice(0, 10).flatMap((x) => { const l = mixLine(rates.acs, level[x.id]); return l ? [[x.id, l]] : []; }));
    return Object.keys(mix).length ? mix : undefined;
  };

  // Record non-camera steps in the Casefile once place names are available.
  const serial = serializeSearch(search);
  const { z: _z, pitch: _p, bearing: _b, rail: _r, view: _v, ...questionPart } = serial;
  const stepKey = JSON.stringify(questionPart);
  const lastQ = useRef(search.q);
  const oneLot = search.query?.entities.length === 1 && search.query.entities[0]!.kind === "lot" ? search.query.entities[0]!.id : undefined;
  const where = useMemo(() => {
    if (focus?.name) return focus.name;
    if (oneLot) return paint?.kind === "points" && paint.title.includes(": ") ? paint.title.split(": ").slice(1).join(": ") : here?.ref === `bbl:${oneLot}` && here.label ? here.label : m.app_one_building();
    const names = search.sel.map((x) => {
      const [kind, id] = x.split(":") as [string, string];
      if (kind === "tract") { const tr = places?.tract[id]; return tr ? `${tr[0].replace("Census tract", "Tract")}, ${places?.nta[tr[1]]?.[0] ?? tr[2]}` : undefined; }
      if (kind === "nta") return places?.nta[id]?.[0];
      if (kind === "zip") return m.app_zip_named({ zip: id });
      if (kind === "borough") return places?.borough[id]?.[0];
      return kind === "nycha" ? m.app_a_nycha_development() : undefined;
    });
    return names.every(Boolean) && names.length ? placeList(names as string[]) : names.length ? undefined : m.app_nyc();
  }, [focus?.name, selKey, places, oneLot, paint?.title, here]);

  useEffect(() => {
    if (!r || stepKey === "{}" || !where) return;
    const askedWhat = search.query && !primaryDs && !several
      ? (oneLot && paint?.kind === "points" ? paint.title.split(": ")[0] : paint?.title) ?? [...new Set(search.query.measures.flatMap((x) => ("dataset" in x ? [x.dataset.split(".")[0]!] : [])))].map((d) => LAYER_INFO[d as keyof typeof LAYER_INFO]?.name ?? (d === "buildings" ? m.app_step_building_records() : d)).join(" + ")
      : "";
    const relRent = { around: m.app_step_rent_around, inside: m.app_step_rent_inside, outside: m.app_step_rent_outside, compare: m.app_step_rent_compare };
    const what = (several ? m.app_step_side_by_side({ n: String(several.length) }) : askedWhat || (primaryDs ? (search.cat ? m.app_word_with_cat({ name: LAYER_INFO[primaryDs]?.name ?? primaryDs, cat: search.cat.replace(/-/g, " ") }) : LAYER_INFO[primaryDs]?.name ?? primaryDs) : search.steps.some((x) => x.kind === "set") ? (measure ? relRent[measure.rel]() : m.app_nycha_developments()) : r.lens === "change" ? m.app_step_rent_change() : m.app_lens_rent()))
      + (join ? `, ${m.app_group_lit({ areas: areaWords(search.level).many(), where: whereLabel(join, joinName) })}` : "");
    const when = several ? m.app_last_three_years() : primaryDs || askedWhat ? (search.year ? String(search.year) : m.app_step_latest_year()) : per;
    const asked = askedRef.current && askedRef.current.q === search.q ? askedRef.current : null;
    const via = asked ? "ask" : search.q && search.q !== lastQ.current ? "typed" : "menu";
    lastQ.current = search.q;
    recordStep({ label: [what, where, when].join(" · "), ...(search.q ? { q: search.q } : {}), via, search: questionPart, ...(asked ? { ask: asked.how } : {}) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey, where, paint?.title]);

  return {
    rent, r, places, ntaOf, fr, focus, inside, selInside, measure, setFile, stepTracts, focusTrend,
    primaryDs, evRaw, evFrame, evPending, paint, withDs, withFrame, join, primarySeries, second, joined, joinName,
    encoding, solo, later, camOn, cameras, pins, pinsOn, pinsAlone, pinShade, setPinShade, subwayOn, subwayMap,
    working, several, highlight, setHighlight, evWorking, rankPer, rankedAll, ranked, peopleMixFor,
    caption, keys, netView, neutralView, serial,
  };
}
