// W2.D: the docked console. Command line across the top, layer rail left (hidden at Level 0),
// the map stage in the middle with its instrument strip, legend and lanes under it, the dossier
// right. Panels sit flush, divided by hairlines; nothing floats. Below 900 px the dossier becomes
// a bottom sheet. Layout is chosen by CSS media queries only, so nothing shifts at hydration.
import { removeRecent } from "../../lib/recent";
import { useScheme } from "../../lib/theme";
import { useAskFlags } from "../ask/useAskFlags";
import { BackButton } from "./BackButton";
import { PickSlot } from "./pickSlot";
import { placeList } from "../../lib/placeNames";
import * as stylex from "@stylexjs/stylex";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { TextButton } from "@bludhaven/ui";
import { fillHeadline, MAX_SEL, NO_VALUE, parseSearch, parseSel, queryOf, restoreSearch, serializeQuery, serializeSearch, whereStep, type AskVia, type Query, type ViewSearch } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, loadPlaces, prefetchNeighbors, useAsync, type Places } from "../../lib/data";
import { eventFrame, frameFits, yearLabel } from "../../lib/eventFrame";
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
import { domainOfId, LAYER_INFO } from "@bludhaven/catalog";
import { CommandLine } from "../search/CommandLine";
import { Stage, type StageApi } from "../viewer/Stage";
import { Legend, type LegendKey } from "../legend/Legend";
import { Lanes } from "../timeline/Lanes";
import { Dossier } from "../place/Dossier";
import { Sheet } from "./Sheet";
import { useEscape } from "./useEscape";
import type { AskState, Next } from "../ask/AnswerCard";
import type { Parsed } from "../../lib/parse";

type AskDone = Extract<AskState, { status: "done" }>;
import type { AroundAt } from "../around/Around";
import { Brief, RUN_EVENT } from "../brief/Brief";
import type { BusinessIndex, KindRow } from "@bludhaven/schema/businesses";
import { useHorizon } from "../park/store";
import type { StackView } from "../place/stackLayer";
import { PresentBar } from "../casefile/Present";
import { askQuestion, slotValues } from "../../lib/ask";
import type { BuiltIn } from "../../lib/askFits";
import { track, trackQuestion } from "../analytics/lazy";
import { ChallengeError, loadPool, type PoolStatus } from "../../lib/pool";
import { CENSUS_RE, mixLine, PEOPLE_RE, raceRankAnswer, ranksByRace } from "../../lib/people";
import { keepTyped, typedAs } from "../../lib/typed";
import { areaName, bodyData, boroughOf, layoutOf, localAnswer, modelFollowups, nextViews, suggestedLayer, yearlyTotals } from "../../lib/answer";
import { recordStep } from "../../lib/casefile";
import { measuresOf, profileQuery } from "../../lib/profileRef";
import { useRouter } from "@tanstack/react-router";
import { isLeaving } from "../../lib/pageLoad";
import { openPage } from "../../lib/instantLinks";
import { withSimple } from "../../lib/viewState";

// The profile loads only when asked for (ADR 0015, "Profile").
import { helpOn } from "../../lib/overlays";
const HelpList = lazy(() => import("../help/HelpList"));
const PriorityPanel = lazy(() => import("../priority-streets/PriorityPanel"));
const ParkPanel = lazy(() => import("../park/ParkPanel"));
const StackFeed = lazy(() => import("../place/StackFeed"));
const STACK_SIDE = false;
const MeasureStage = lazy(() => import("../place/Measures").then((m) => ({ default: m.MeasureStage })));
const AddMeasure = lazy(() => import("../place/AddMeasure").then((m) => ({ default: m.AddMeasure })));
const QueryPanel = lazy(() => import("../place/QueryPanel").then((m) => ({ default: m.QueryPanel })));
const ChainPanel = lazy(() => import("../place/ChainPanel").then((m) => ({ default: m.ChainPanel })));
// Shown only after a question or a right-click, so they stay out of the first view: the chunk loads
// beside the question's own request.
const AnswerCard = lazy(() => import("../ask/AnswerCard").then((m) => ({ default: m.AnswerCard })));
const Thread = lazy(() => import("../ask/FollowUp").then((m) => ({ default: m.Thread })));
const ReportView = lazy(() => import("../ask/Report").then((m) => ({ default: m.ReportView })));
const AroundMenu = lazy(() => import("../around/Around").then((m) => ({ default: m.AroundMenu })));
import { bblForBin, type Building } from "../../lib/building";
import { lowerName } from "../../lib/lowerName";
import { AnswerHover, AnswerMap, AnswerMarks, paintOverDataset, type AnswerPaint, type MarkLight } from "../../lib/answerMap";
import { StoryShelf } from "../stories/Shelf";
import { Guide } from "../guide/Guide";
import { goalsFor } from "../guide/goals";
import { readHandoff, VIA, type Here } from "../../lib/handoff";
import { aboutPage } from "../../lib/aboutPage";
import { getLocale, intlLocale, localHref } from "../../lib/i18n";
import { latestRefresh, refreshDay } from "../../lib/freshness";
import { readerWords } from "../../lib/lang";
import { m } from "../../paraglide/messages.js";
import { Searching } from "./Searching";
import { usePending } from "../../lib/pending";
import { upperFirst } from "../../lib/titleCase";
const NetLots = lazy(() => import("../owners/NetLots").then((m) => ({ default: m.NetLots })));

interface AddressHit { label: string; lon: number; lat: number; tract: string | null; bin?: string | null }

/** Area words by level, each its own message so every language words and inflects it its own way. */
const AREA = {
  nta: { one: m.app_area_nta, many: m.app_areas_nta, count: m.app_count_nta, everyOther: m.app_every_other_nta, unit: m.app_area_nta },
  zip: { one: m.app_area_zip, many: m.app_areas_zip, count: m.app_count_zip, everyOther: m.app_every_other_zip, unit: m.app_area_zip },
  tract: { one: m.app_area_tract, many: m.app_areas_tract, count: m.app_count_tract, everyOther: m.app_every_other_tract, unit: m.app_unit_tract },
};
const area = (l: string) => AREA[l === "nta" || l === "zip" ? l : "tract"];
/** "12 neighborhoods". */
const areaCount = (l: string, n: number) => area(l).count({ count: n, n: n.toLocaleString(intlLocale()) });

/**
 * Moves the view. `fresh` marks a new question: the view is replaced, not patched (lib/viewState),
 * and any answer still on its way for an older question is dropped.
 */
export type Nav = (patch: Partial<ViewSearch>, opts?: { push?: boolean; fresh?: boolean }) => void;

type Place = NonNullable<Parsed["place"]>;

/** An owner network's lots (/?net=): the rings are the answer, so rent stays out of the legend (QA-58). */
// Functions, not constants: the words are read in the page's language when the legend draws.
const NET_TEXT = () => ({ title: m.app_lots_title(), sub: m.app_lots_sub() });
// The colors' meaning follows parking's time buttons: for a later time they mean before or after it.

/** A layer that takes the stage when asked about alone, in the order one wins over another. */
type Solo = "asp" | "subway" | "cams" | "restrooms" | "priority";

/** The layer asked about alone, if one is: no rent under it, no counts or answer painted, no steps. */
function soloLayer(search: ViewSearch, datasets: Boot["root"]["datasets"], painted: boolean): Solo | undefined {
  const on = (l: string) => search.layers.includes(l);
  if (on("rent") || painted || search.steps.length) return undefined;
  if (on("priority")) return "priority";
  if (on("asp") && datasets.asp) return "asp";
  if (on("subwaymap")) return "subway";
  if (on("alpr")) return "cams";
  if (helpOn(search.layers) && (datasets.restrooms || datasets.help)) return "restrooms";
  return undefined;
}

/** The legend's words while a solo layer has the stage. */
const SOLO_TEXT: Record<Solo, (later: boolean) => { title: string; sub: string }> = {
  asp: (later) => ({ title: m.app_asp_title(), sub: later ? m.app_asp_sub_later() : m.app_asp_sub() }),
  subway: () => ({ title: m.app_map_subway(), sub: m.app_subway_sub() }),
  cams: () => ({ title: m.app_alpr_title(), sub: m.app_alpr_sub() }),
  restrooms: () => ({ title: m.app_map_help(), sub: m.app_help_sub() }),
  priority: () => ({ title: m.ps_map_title(), sub: m.ps_map_sub() }),
};

/** The map's caption while a solo layer other than the subway has the stage. */
function soloCaption(solo: Exclude<Solo, "subway">, later: string): string {
  switch (solo) {
    case "asp":
      return later ? m.app_cap_asp_until({ when: later[0]!.toLowerCase() + later.slice(1) }) : m.app_cap_asp();
    case "cams":
      return m.app_cap_alpr();
    case "restrooms":
      return m.app_cap_help();
    case "priority":
      return m.ps_map_cap();
  }
}

type Asked = { q: string; typed?: string; said?: string; search: ViewSearch };
const TRAIL_KEY = "bh-thread";
/** The thread kept for this tab, when the question on screen is the one it was kept for. */
function readTrail(q: string | undefined): Asked[] {
  try {
    const j = JSON.parse(sessionStorage.getItem(TRAIL_KEY) ?? "null") as { at?: string; trail?: Asked[] } | null;
    return q && j?.at === q && Array.isArray(j.trail) ? j.trail : [];
  } catch {
    return [];
  }
}

/**
 * The level an area id belongs to, read from its shape: a neighborhood code (BK0401), an 11-digit
 * tract or a 5-digit ZIP. The map can draw one level's shapes while a dataset is read at another,
 * so the clicked id decides its own kind; a mismatched pair would name a place that doesn't exist.
 */
export function idLevel(id: string, drawn: string): string {
  if (/^[A-Z]{2}\d{4}$/.test(id)) return "nta";
  if (/^\d{11}$/.test(id)) return "tract";
  if (/^\d{5}$/.test(id)) return "zip";
  return drawn;
}

/** How long a handed-over question keeps "Searching…" up while Ask works, at most. */
const HANDED_WAIT_MS = 6000;

export function Workspace({ boot, search, nav: navProp, handoff }: { boot: Boot; search: ViewSearch; nav: Nav; handoff?: boolean }) {
  // The map's ramps run light to dark on a light page and dark to light on a dark one: the captions say which.
  const light = useScheme() === "light" ? "yes" : "no";
  // A question asked from the guide opens as the answer on its own (simple, ADR 0029). Moving the
  // quiet map behind the guide is not a question, and "Explore the data" says which it wants.
  const guideRef = useRef(false);
  const fromGuide = (patch: Partial<ViewSearch>) =>
    guideRef.current && !("explore" in patch) && Object.keys(patch).some((k) => k !== "z" && k !== "pitch" && k !== "bearing");
  // A question handed over from another page (lib/handoff) answers in place of the hand-off entry,
  // so Back returns to the page it was typed on, not to an empty home page in between.
  const handing = useRef(false);
  // A search sent from the box, from Enter until its answer is on screen (lib/pending): the box shows
  // its working line at once, and "Searching…" covers the page while the search decides or Ask reads.
  const sent = usePending();
  const navUrl = useCallback<Nav>((patch, opts) => {
    const step = Object.keys(patch).some((k) => k !== "z" && k !== "pitch" && k !== "bearing");
    // A view on its way is the answer to the search sent: the cover goes.
    if (step) sent.end();
    const o = handing.current && step && opts?.push ? { ...opts, push: false } : opts;
    if (step) handing.current = false;
    navProp(fromGuide(patch) ? { ...patch, simple: true } : patch, o);
  }, [navProp]);
  // Ask: questions the local parser can't read go to the server; the answer is a view plus a
  // headline whose slots are filled here, from what the map draws. The card belongs to one
  // question (askFor): when the URL's question is another, the card goes, and a request still
  // running for it is aborted, so a late answer never lands on a newer question.
  const [ask, setAsk] = useState<AskState | null>(null);
  // Ask has an answer, a check or an error on screen, or let the question go: the search sent is done.
  const asked = useRef(false);
  useEffect(() => {
    if (ask?.status === "asking") asked.current = true;
    else if (ask || asked.current) { asked.current = false; sent.end(); }
  }, [ask?.status]);
  // What a panel answer draws (lib/answerPaint): set by the panel while it shows.
  const [paintRaw, setPaint] = useState<AnswerPaint | null>(null);
  // A list answer's records as numbered marks: which one is lit or picked, shared by the list and the map.
  const [markLit, setMarkLit] = useState<number | null>(null);
  const [markPicked, setMarkPicked] = useState<MarkLight["picked"]>(null);
  const markLight = useMemo<MarkLight>(() => ({
    lit: markLit, picked: markPicked,
    light: setMarkLit,
    pick: (i, from) => { setMarkLit(i); setMarkPicked({ i, from, at: Date.now() }); },
  }), [markLit, markPicked]);
  useEffect(() => {
    setMarkLit(null);
    setMarkPicked(null);
  }, [paintRaw]);
  const askCtl = useRef<AbortController | null>(null);
  const askFor = useRef<string | undefined>(undefined);
  // Answers by question, so Back and Forward bring a question's card back with its view.
  const answers = useRef(new Map<string, AskDone>());
  // The building behind a searched address, for its page at /b/{BBL}; gone once the question moves on.
  const [building, setBuilding] = useState<Building | null>(null);
  // The place a page outside the workspace handed over with its question (lib/handoff): "this
  // building" typed on /b/{BBL} means that lot. It holds until another place is picked.
  const [here, setHere] = useState<Here | null>(null);
  const [handed, setHanded] = useState<string | undefined>(undefined);
  // A search typed on a report arrives here first: "Searching…" covers the page, never the home guide,
  // until the question has opened its page or its answer here.
  const [waiting, setWaiting] = useState(!!handoff);
  const doneWaiting = useCallback(() => {
    if (isLeaving()) return;
    setWaiting(false);
    const u = new URL(location.href);
    if (u.searchParams.has(VIA)) {
      u.searchParams.delete(VIA);
      history.replaceState(history.state, "", u.pathname + u.search + u.hash);
    }
  }, []);
  useEffect(() => {
    const h = readHandoff(location.hash);
    if (!h) return doneWaiting();
    handing.current = true;
    history.replaceState(history.state, "", location.pathname + location.search);
    if (h.here) setHere(h.here);
    setHanded(h.q);
  }, []);
  const nav = useCallback<Nav>((patch, opts) => {
    if (opts?.fresh) {
      askCtl.current?.abort();
      askFor.current = undefined;
      setAsk(null);
      setBuilding(null);
    }
    if (patch.sel?.length || patch.focus) setHere(null);
    navUrl(patch, opts);
  }, [navUrl]);
  const rent = boot.datasets.rent!;
  const geo = boot.datasets.geo!;
  const r = resolve(rent, search);
  const places = useAsync<Places>(() => loadPlaces(geo), [geo.version]).data;
  const ntaOf = (t: string) => places?.tract[t]?.[1];
  const stage = useRef<StageApi | null>(null);

  // The shown year, the baseline, and their slices.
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

  const sel = search.sel.map(parseSel).filter((x) => x !== undefined)[0];
  const level0 = !search.rail && search.sel.length === 0 && !search.q && !search.focus && !search.steps.length && !search.chain && search.layers.join() === "rent,boro";

  // The level the map is drawn at: a measure published by ZIP (311) is clicked as a ZIP, not as the
  // tract the rent layer would use. Set below, once the measure's frame is known.
  const shownLevel = useRef<string | undefined>(undefined);
  const select = useCallback(
    (id: string | null, how: "map" | "list" | "search" = "map", add = false, question?: Partial<ViewSearch>) => {
      if (!id) return add ? undefined : nav({ sel: [], ...(search.query?.op === "profile" ? { query: undefined } : {}) }, { push: true });
      // Shift-click: add the area to a comparison (up to four), or take it out again.
      if (add && !id.startsWith("nycha:")) {
        const key = `${idLevel(id, shownLevel.current ?? r?.info.level ?? "tract")}:${id}`;
        const same = search.sel.filter((x) => x.split(":")[0] === key.split(":")[0]);
        return nav({ sel: same.includes(key) ? same.filter((x) => x !== key) : [...same, key].slice(-4) }, { push: true });
      }
      if (id.startsWith("nycha:")) return nav({ sel: [id] }, { push: true });
      // A searched tract is a new question: the view starts over at the tract level.
      if (question) nav({ ...question, level: "tract", sel: [`tract:${id}`] }, { push: true, fresh: true });
      else {
        const lv = idLevel(id, shownLevel.current ?? r?.info.level ?? "tract");
        // An open profile follows the selection: "this tract" is whichever tract is picked. Any other
        // panel answered a question about other places, so a click on the map moves the subject to
        // the clicked place and the panel goes with it, rather than describing something else.
        const follow = search.query?.op === "profile" && (lv === "tract" || lv === "nta" || lv === "zip") ? { query: profileQuery({ kind: lv, id }) }
          : search.query && how === "map" ? { query: undefined, q: undefined } : {};
        // The panel reads the place at the map's level, so a ZIP clicked on a ZIP map moves the view there.
        const level = lv !== r?.info.level && (lv === "tract" || lv === "nta" || lv === "zip") ? { level: lv as "tract" | "nta" | "zip" } : {};
        nav({ sel: [`${lv}:${id}`], ...level, ...follow }, { push: true });
      }
      if (how !== "map" && places) {
        const t = places.tract[id] ?? null;
        const n = places.nta[id];
        const c = t ? ([t[3], t[4]] as [number, number]) : n ? ([n[2], n[3]] as [number, number]) : undefined;
        if (c) stage.current?.fly(c, question || r?.info.level === "tract" ? 13.3 : 12.2, "place");
      }
    },
    [nav, places, r?.info.level, search.sel, search.query],
  );

  // Focus: a named neighborhood or borough. Everything outside it recedes on the map.
  const focus = parseFocus(search.focus, places);
  const inside = useMemo(() => (focus && places ? tractsIn(focus, places) : undefined), [focus?.kind, focus?.id, places]);
  const selNta = sel?.kind === "nta" ? sel.id : undefined;
  const selInside = useMemo(() => (selNta && places ? tractsIn({ kind: "nta", id: selNta }, places) : undefined), [selNta, places]);
  const setFocus = useCallback(
    (f: string | undefined, _how: "search" | "list" = "search", question?: Partial<ViewSearch>) => {
      // A question keeps its own level ("cheapest neighborhood in Manhattan" ranks neighborhoods, QA-57).
      if (question) nav({ ...question, focus: f, sel: [], level: question.level ?? "tract" }, { push: true, fresh: true });
      else nav({ focus: f, sel: [], ...(f && r?.info.level !== "tract" ? { level: "tract" as const } : {}) }, { push: true });
      const ff = parseFocus(f, places);
      if (ff?.bbox) stage.current?.fitBox(ff.bbox);
    },
    [nav, places, r?.info.level],
  );
  // Stacked questions: a named set and the tracts the last step relates to it.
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
  // A dataset question without rent ("crime in bushwick"): that dataset colors the map.
  // A joined view can be drawn at a coarser level (ZIP codes) than the primary's finest.
  const joinView = search.steps.some((x) => x.kind === "where");
  // "Which neighborhoods have the most crime": a ranking asked by neighborhood reads the dataset's
  // neighborhood counts, so the list names neighborhoods, not their tracts.
  const evAt = joinView || (!!search.rank && search.level === "nta") ? search.level : undefined;
  const primaryDs = !search.layers.includes("rent") ? search.layers.find((l) => LAYER_INFO[l]?.overlay && boot.root.datasets[l]) : undefined;
  const evAsync = useAsync(
    // A dataset has its own years: the asked year, else its year so far once enough of it is in, else
    // its latest full year (not rent's).
    primaryDs && r ? async () => { const m = await loadManifest(boot.root, boot.datasets, primaryDs); return m ? eventFrame(m, search.year ?? 9999, search.cat, search.lens === "change" ? search.from : undefined, evAt, { toDate: true }) : undefined; } : null,
    [primaryDs, search.year, search.cat, search.lens, search.from, evAt ?? ""],
  );
  const evf = evAsync.data;
  // A panel whose number isn't the dataset's count (a rank per resident) draws its own map over it.
  const paintOver = paintOverDataset(!!search.query || !!search.chain, paintRaw);
  const evRaw = !paintOver && primaryDs && evf?.dataset === primaryDs && frameFits(evf, search.cat) ? evf : undefined;
  // Colored on classes cut from the areas in view (the focused place, else the city): lib/countScale.
  const evFrame = useMemo(() => (evRaw ? fitCounts(evRaw, withinAt(evRaw.level, inside, places)) : undefined), [evRaw, inside, places]);
  // The asked dataset's counts are on their way: the panel, key and map wait for them instead of
  // showing rent in the meantime (no rent fallback while a measure loads).
  const evPending = !!primaryDs && !!r && !paintOver && !evAsync.error && (evAsync.loading || evf?.dataset !== primaryDs) ? (LAYER_INFO[primaryDs]?.name ?? primaryDs) : undefined;
  shownLevel.current = evFrame?.level ?? r?.info.level;
  const paint = (search.query || search.chain) && !evRaw ? paintRaw : null;
  // A dataset asked beside rent ("rent and crime in Bushwick"): rent colors the map, the dataset's rings
  // sit on it, and the panel answers both, so its counts load too.
  const withDs = search.layers.includes("rent") ? search.layers.find((l) => l !== "rent" && l !== "boro" && LAYER_INFO[l]?.overlay && boot.root.datasets[l]) : undefined;
  const withFrame = useAsync(withDs ? async () => { const m = await loadManifest(boot.root, boot.datasets, withDs); return m ? eventFrame(m, 9999) : undefined; } : null, [withDs]).data;
  // A joined question (ADR 0012): the second dataset picks the tracts, the primary colors them.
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
  // The mark (ADR 0019): hex bins for a located count, the margin fade for rent, the two-variable
  // color for a "vs" join, else plain areas.
  const biA = evFrame ? `${evFrame.catLabel ? `${evFrame.catLabel.toLowerCase()} ` : ""}${(primaryDs && LAYER_INFO[primaryDs]?.name.toLowerCase()) ?? evFrame.unit}` : primarySeries?.label ?? "";
  const bi = useMemo(() => (joined && join?.cmp === "vs" && primarySeries && second ? bivariate(joined.pairs, biA, second.label) : undefined), [joined, join?.cmp, biA, second?.label]);
  const encoding = useEncoding(boot, search, r, fr, evFrame, bi);
  // A layer asked about alone takes the stage (street cleaning, the subway, plate
  // readers, free help): the areas under it stay plain and the panel is about it.
  const solo = soloLayer(search, boot.root.datasets, !!evFrame || !!paint);
  // The time parking's buttons color the curbs for, in words ("" for now): the caption and legend follow it.
  const later = useHorizon();
  // License-plate readers: a layer of pins, not areas, so it draws over whatever the map shows.
  const camOn = search.layers.includes("alpr") && !!boot.root.datasets.alpr;
  const cameras = useAsync(camOn ? async () => {
    const [{ cameraView }, m] = await Promise.all([import("../../lib/cameras"), loadManifest(boot.root, boot.datasets, "alpr")]);
    return m?.files?.set ? cameraView(await pubJson<CameraSet>(m.files.set)) : undefined;
  } : null, [camOn]).data;
  // A DCWP license category asked about ("smoke shops in Bed-Stuy") is a list of places, so its
  // businesses draw as dots and the areas stay plain unless shading is asked for (ADR 0030).
  const pinCat = search.layers[0] === "dcwp" && search.cat && boot.root.datasets.businesses ? search.cat : undefined;
  const [pinShade, setPinShade] = useState(false);
  // Murders or shootings asked about ("where did the murders happen in Bed-Stuy") are a list, so their
  // panel draws them as numbered marks (lib/answerMap), like any record list about a place.
  const pins0 = useAsync(pinCat ? async () => {
    const m = await loadManifest(boot.root, boot.datasets, "businesses");
    const f = m?.files;
    if (!f?.index || !f.kinds) return undefined;
    const [{ kindOf, pinView }, index] = await Promise.all([import("../../lib/kinds"), pubJson<BusinessIndex>(f.index)]);
    const k = kindOf(index.kinds, pinCat);
    return k ? pinView(k[1], await pubJson<KindRow[]>(`${f.kinds}${k[0]}.json`)) : undefined;
  } : null, [pinCat]).data;
  const pins = pinCat ? pins0 : undefined;
  const pinsOn = !!pinCat && !!pins;
  // The Subway layer: the subway set's map file (lines and stations), drawn over whatever the map shows.
  const subwayOn = search.layers.includes("subwaymap");
  const subwayMap = useAsync(subwayOn ? async () => {
    const m = await loadManifest(boot.root, boot.datasets, "subwayfacts");
    if (!m?.files?.map) throw new Error("no subway map in this build");
    return pubJson<SubwayMapFile>(m.files.map);
  } : null, [subwayOn]);
  const working = joinLit ?? inside ?? stepTracts;
  // Several measures lined up in one place (ADR 0028): small maps take the stage, the panel says how they pair.
  const several = measuresOf(search.query);
  const [stack, setStack] = useState<StackView | null>(null);
  const severalAt = several ? (search.focus ?? (search.query!.entities[0] && search.query!.entities[0].kind === "nta" ? `nta:${search.query!.entities[0].id}` : undefined)) : undefined;
  // Brushing and list hover in the dossier light areas on the map.
  const [highlight, setHighlight] = useState<Set<string> | null>(null);
  const [listHover, setListHover] = useState<string | null>(null);
  // Superlative questions: the ten highest or lowest tracts (inside the focus, if any) are lit.
  // A dataset drawn by neighborhood or ZIP code is ranked at its own level; a focus becomes the
  // areas at that level that its tracts fall in.
  const evWorking = useMemo(() => (evFrame && !joinLit ? withinAt(evFrame.level, working, places) : working), [evFrame?.level, working, joinLit, places]);
  // Ranks of counts are per 1,000 residents or homes (lib/rates, loaded with the first rank).
  const rates = useAsync(search.rank && evFrame && boot.root.datasets.acs ? async () => {
    const m = await import("../../lib/rates");
    const acs = await m.loadAcs(boot);
    return acs ? { acs, m } : null;
  } : null, [!!search.rank && !!evFrame]).data;
  const rankPer = search.rank && evFrame && rates ? rates.m.perFor(domainOfId(evFrame.dataset)) : undefined;
  // Per resident, a place whose rate dwarfs every other's (repeat reports from one spot) is set
  // apart from the ranking and named under it (lib/rates setApart).
  const rankedAll = useMemo((): { rows: { id: string; v: number | null; n?: number; per?: string; capped?: boolean }[]; apart?: { id: string; v: number; n: number }[] } | undefined => {
    if (search.rank && evFrame) {
      // Areas the quality step held (a pileup, a burst) stay drawn but are not ranked (ADR 0019);
      // a source too coarse for this level (county records on five tracts) is not ranked at all.
      if (!evFrame.rankable) return { rows: [] };
      const xs = evFrame.frame.ids.map((id, i) => ({ id, v: inRank(evFrame.frame.areas[i]!) ? evFrame.frame.areas[i]!.value : null }))
        .filter((x): x is { id: string; v: number } => x.v != null && x.v > 0 && (!evWorking || evWorking.has(x.id)) && rankablePlace(evFrame.level, x.id, ntaOf));
      // Per resident, ranked by the rate the list shows (Ask audit: a list ordered by a weighed score
      // but showing the plain rate read as unsorted). Places too small to carry a rate are left out
      // (lib/rates), and one that dwarfs the rest is set apart under the list.
      if (rates && rankPer) {
        const all = rates.m.ratesPer(rates.acs, evFrame.level, rankPer, xs);
        const { kept, apart } = search.rank === "top" ? rates.m.setApart(all) : { kept: all, apart: [] };
        const rows = rankTop(kept.map(({ id, v, n }) => ({ id, v, n, per: rankPer })), search.rank).rows;
        return apart.length ? { rows, apart: apart.map(({ id, v, n }) => ({ id, v, n })) } : { rows };
      }
      // Until the residents load, nothing: a list of counts that turns into rates would reorder under the reader.
      if (boot.root.datasets.acs && rates === undefined) return { rows: [] };
      return { rows: rankTop(xs, search.rank).rows };
    }
    if (!search.rank || !fr || !r) return undefined;
    // A top-coded median ("$3,619+") ties with every other: lib/rank keeps such a tie whole.
    // Ranked by neighborhood or ZIP code (QA-57: "cheapest neighborhood in Manhattan"), a focus becomes the areas at that level.
    const lv = r.info.level;
    const within = lv === "nta" || lv === "zip" ? withinAt(lv, inside, places) : inside;
    const xs = fr.ids.flatMap((id, i) => { const v = metricOf(r, fr, i), a = fr.areas[i]!; return v != null && inRank(a) && rankablePlace(r.info.level, id, ntaOf) && (!within || within.has(id)) && (r.lens !== "change" || a.clear) ? [{ id, v, capped: r.lens === "amount" && a.top }] : []; });
    return { rows: rankTop(xs, search.rank).rows };
  }, [search.rank, fr, inside, r?.lens, r?.info.level, evFrame, evWorking, rates, rankPer, places]);
  const ranked = rankedAll?.rows;
  useEffect(() => {
    const compared = search.sel.length >= 2 ? search.sel.map((x) => x.split(":")[1]!) : null;
    setHighlight(compared ? new Set(compared) : ranked ? new Set(ranked.map((x) => x.id)) : null);
    // Neighborhoods compared by name ("Astoria vs Harlem") light up whole, every NTA the city splits
    // them into, as the side by side sums them, though the link carries only each one's first part.
    const q = search.q;
    if (!compared || !q || !places || !search.sel.every((x) => x.startsWith("nta:"))) return;
    let live = true;
    void import("../../lib/parse").then(({ wholeOf }) => {
      const whole = wholeOf(q, places, compared);
      if (live && whole) setHighlight(new Set(whole.flatMap((g) => g.ids)));
    });
    return () => {
      live = false;
    };
  }, [search.focus, search.sel.join(), search.q, places, r?.year, r?.lens, ranked]);
  const rankedKey = ranked?.map((x) => x.id).join() ?? "";
  useEffect(() => {
    if (!ranked?.length || !places || search.sel.length) return;
    const at = (id: string): readonly [number, number] | undefined => {
      const t = places.tract[id];
      if (t) return [t[3], t[4]];
      const n = places.nta[id];
      if (n) return [n[2], n[3]];
      return places.zip?.[id];
    };
    const pts = ranked.map((x) => at(x.id)).filter((p): p is readonly [number, number] => !!p);
    if (!pts.length) return;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    stage.current?.fitBox([Math.min(...xs) - 0.01, Math.min(...ys) - 0.008, Math.max(...xs) + 0.01, Math.max(...ys) + 0.008]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rankedKey, places]);

  // One plain sentence saying what the map shows right now, and the legend keys for it.
  const per = r ? (r.info.entry.periods[r.year] ?? String(r.year)) : "";
  const measureWord = r?.lens === "change" ? m.app_word_rent_change_since({ since: r.info.entry.periods[r.from] ?? String(r.from) }) : m.app_word_median_rent({ period: per });
  // A chosen category says which part, so the dataset's ", day and night" would repeat it.
  const dsName = primaryDs ? LAYER_INFO[primaryDs]?.name : undefined;
  const evName = evFrame?.catLabel ? dsName?.replace(/, day and night$/, "") : dsName;
  const joinName = join ? (join.dataset === "rent" ? m.app_word_rent() : LAYER_INFO[join.dataset]?.name ?? join.dataset) : "";
  /** "Noise complaints (loud music)": the measure and its chosen category. */
  const evWhat = (name: string) => (evFrame?.catLabel ? m.app_word_with_cat({ name, cat: lowerName(evFrame.catLabel) }) : name);
  const primaryWord = evFrame && evName ? m.app_word_what_period({ what: evWhat(lowerName(evName)), period: evFrame.period }) : measureWord;
  // A mostly empty map says so in words: blank tracts read as missing data, not as none.
  const share = evFrame && !evFrame.change ? anyShare(evFrame, withinAt(evFrame.level, inside, places)) : undefined;
  const emptyWords = evFrame?.before ? m.app_cap_no_records({ year: String(evFrame.year), before: String(evFrame.before) })
    : !share || !share.of ? undefined
    : share.any === 0 ? m.app_cap_none_anywhere({ areas: areaCount(evFrame!.level, share.of) })
    : share.any / share.of < 0.4 ? m.app_cap_some_have({ any: share.any.toLocaleString(intlLocale()), areas: areaCount(evFrame!.level, share.of) })
    : undefined;
  const grayOut = focus ? ` ${m.app_cap_gray_outside({ place: focus.name })}` : "";
  // Dots alone: the caption and legend are about the dots, not a tract shading that isn't drawn (QA-167).
  const pinsAlone = pinsOn && (!pinShade || !evRaw);
  const caption = !r ? undefined
    : pinsAlone
      ? pins!.caption ?? m.app_cap_pins({ label: pins!.label })
    : several && stack
      ? `${m.app_cap_measures({ n: String(stack.measures.length) })}${grayOut}`
    : solo && solo !== "subway"
      ? soloCaption(solo, later)
    : paint
      ? paint.kind === "marks"
        ? m.app_cap_marks({ title: paint.title, unit: paint.unit })
      : paint.kind === "points"
        ? paint.points.length === 1 ? search.simple ? m.app_cap_point_ringed({ title: paint.title }) : m.app_cap_point_one({ title: paint.title, unit: paint.unit }) : m.app_cap_points({ title: paint.title, unit: paint.unit })
        : paint.frame.ids.length === 0 ? m.app_cap_areas_none({ what: paint.title, why: paint.unit })
        // A stack's capsule stays one line: its legend already keys the hatching (film review).
        : (search.chain ? m.app_cap_areas_short : m.app_cap_areas)({ light, what: [paint.title, ...paint.unit.split(", ").filter((u) => !paint.title.includes(u))].join(", "), high: paint.high, low: paint.low })
    : join && joined
      ? join.cmp === "vs" && encoding.bi
        ? `${joined.rho != null ? m.app_cap_bi_corr({ a: encoding.bi.a, b: encoding.bi.b, corr: corrWords(joined.rho) }) : m.app_cap_bi({ a: encoding.bi.a, b: encoding.bi.b })}${grayOut}`
        : join.cmp === "vs"
        ? `${(joined.rho != null ? m.app_cap_vs_corr : m.app_cap_vs)({ a: primaryWord, b: second?.label ?? lowerName(joinName), level: area(joined.level).one(), corr: joined.rho != null ? corrWords(joined.rho) : "" })}${grayOut}`
        : `${focus ? m.app_cap_lit_in({ areas: areaCount(joined.level, joined.inN), where: whereLabel(join, joinName), place: focus.name, by: primaryWord }) : m.app_cap_lit({ areas: areaCount(joined.level, joined.inN), where: whereLabel(join, joinName), by: primaryWord })} ${m.app_cap_gray({ what: area(joined.level).everyOther().toLowerCase() })}`
    : measure && stepTracts
      ? (measure.rel === "inside" ? m.app_cap_nycha_inside : measure.rel === "outside" ? m.app_cap_nycha_outside : m.app_cap_nycha_around)({ tracts: areaCount("tract", stepTracts.size), by: primaryWord })
      : evFrame && evName && encoding.dots
      ? `${focus ? m.app_cap_dots({ what: evWhat(evName), period: evFrame.period }) : m.app_cap_dots_total({ what: evWhat(evName), period: evFrame.period, total: encoding.dots.total.toLocaleString(intlLocale()) })}${grayOut}`
      : evFrame && evName
      ? [
          evFrame.change
            ? m.app_cap_change({ what: evWhat(evName), period: evFrame.period, since: evFrame.change.fromPeriod, unit: encoding.hex ? m.app_unit_hex({ width: String(encoding.hex.width) }) : area(evFrame.level).unit() })
            : m.app_cap_count({ what: evWhat(evName), period: evFrame.period, unit: encoding.hex ? m.app_unit_hex({ width: String(encoding.hex.width) }) : area(evFrame.level).unit() }),
          ranked ? (search.rank === "top" ? m.app_cap_outlined_most : m.app_cap_outlined_fewest)({ areas: areaCount(evFrame.level, ranked.length) }) : "",
          // Hexagons cover the areas, so nothing outside the place turns gray: name the outline instead.
          focus ? (encoding.hex ? m.app_cap_outlined : m.app_cap_gray_outside)({ place: focus.name }) : "",
          evFrame.change ? m.app_cap_violet() : encoding.hex ? m.app_cap_hex({ light }) : emptyWords ?? m.app_cap_blue({ light }),
        ].filter(Boolean).join(" ")
      : search.steps.some((x) => x.kind === "set")
        ? m.app_cap_set({ n: String(Object.keys(setFile?.items ?? {}).length || "") })
        : ranked
          ? (search.rank === "top" ? (focus ? m.app_cap_rank_top_in : m.app_cap_rank_top) : (focus ? m.app_cap_rank_bottom_in : m.app_cap_rank_bottom))({ areas: areaCount(r.info.level, ranked.length), by: r.lens === "change" ? m.app_word_rent_change() : m.app_word_rent(), place: focus?.name ?? "" })
          : focus && inside
            // "Who lives in Astoria": the map is plain, so the caption names the place only (QA-172).
            ? search.q && CENSUS_RE.test(search.q) && !search.query && search.layers.join() === "rent,boro"
              ? m.app_cap_outlined({ place: focus.name })
              : m.app_cap_focus({ place: focus.name, tracts: areaCount("tract", inside.size), by: measureWord })
            : undefined;
  const keys: LegendKey[] = [];
  if (search.steps.some((x) => x.kind === "set")) keys.push({ kind: "set", label: m.app_tip_nycha() });
  if (working && !(evFrame && encoding.hex)) keys.push({ kind: "gray", label: m.app_key_outside() });
  if (ranked) keys.push({ kind: "outline", label: (search.rank === "top" ? m.app_key_highest : m.app_key_lowest)({ n: String(ranked.length) }) });
  // The cameras are pins with their own key on the map, never rings.
  const ov = search.layers.find((l) => l !== "alpr" && LAYER_INFO[l]?.overlay && boot.root.datasets[LAYER_INFO[l]!.dataset!]);
  if (ov && !evFrame && paint?.kind !== "areas" && paint?.kind !== "marks") keys.push({ kind: "rings", label: m.app_key_rings({ name: LAYER_INFO[ov]!.name }) });
  const netView = !!search.net && !search.query;
  const neutralView = (search.steps.some((x) => x.kind === "set") && !search.steps.some((x) => x.kind === "measure")) || netView;
  // Until the frame loads, both rent keys hold their line (unseen), so the timeline under the
  // legend does not jump when they appear (CLS).
  const pending = !fr;
  // The two rent keys belong to the rent map alone: any other measure, overlay or layer (the subway,
  // cameras, parking, free help, a 311 topic) draws no top-coded or hatched tracts.
  const rentDrawn = search.layers.includes("rent") && !neutralView && !several && !evFrame && !paint;
  if (rentDrawn && (pending || fr.areas.some((a) => a.top))) keys.push({ kind: "lines", label: m.app_key_top_coded(), pending });
  if (rentDrawn && (pending || fr.areas.some((a) => a.k === -1))) keys.push({ kind: "hatch", label: m.app_key_hatched(), pending });

  const askedRef = useRef<{ q: string; how: { route: string; models: string[]; cost: number } } | null>(null);
  // The shared question pool, read after each answer (never on the first view).
  const [pool, setPool] = useState<PoolStatus | undefined>(undefined);
  // The home view (/compare) ships separately; building questions route there once it exists.
  const routes = useRouter().routesByPath as unknown as Record<string, unknown>;
  const askFlags = useAskFlags();
  // An address lands on its building: the building page when building records are published and the
  // address has a tax lot; otherwise an address card over the tract it sits in, never a bare tract.
  const landAddress = (p: { id: string; name: string; center: [number, number]; bin?: string; bbl?: string }, q?: string, at = "home-report") => {
    const toTract = () => {
      // One step in history: the question, the address and its tract, as a fresh view.
      const asked = q ?? p.name;
      // From our index the tract is known; from GeoSearch, read it off the map under the pin.
      if (/^\d{11}$/.test(p.id)) {
        nav({ q: asked, level: "tract", sel: [`tract:${p.id}`] }, { push: true, fresh: true });
        void stage.current?.areaAt(p.center[0], p.center[1]);
      } else {
        nav({ q: asked, level: "tract" }, { push: true, fresh: true });
        void stage.current?.areaAt(p.center[0], p.center[1]).then((id) => id && navUrl({ sel: [`tract:${id}`] }, { push: false }));
      }
      // The map goes to the spot itself, a corner or an address with no tax lot, not just its tract's
      // outline on the whole city (QA-276).
      stage.current?.fly(p.center, 16, "place");
      // After the fresh navigation, which clears the last address card.
      setBuilding({ label: p.name, ...(q ? { q } : {}) });
    };
    // Only when building pages are published, so the page never says "not built yet".
    if (!boot.root.datasets.buildings || !("/b/$bbl" in routes)) return toTract();
    // "Searching…" stays up while the lot is looked up and its page opens in place.
    sent.hold();
    // The address as picked goes along: the page names the building by it when the lot is listed under another.
    const open = (bbl: string | undefined) => (bbl ? openPage(`/b/${bbl}?a=${encodeURIComponent(p.name)}#${at}`, handing.current) : toTract());
    if (p.bbl) return open(p.bbl);
    // Returned, so a handed-over search keeps "Searching…" up until the building page is on its way.
    if (p.bin) return bblForBin(boot, p.bin).then(open, toTract);
    toTract();
  };
  // A sentence with one address in it ("is 1 Stuyvesant Oval a good building?") that nothing local
  // answers still lands on the address, rather than on a model guess about the whole city.
  const addressFallback = useCallback(async (q: string, signal: AbortSignal) => {
    const { addressesIn } = await import("../../lib/askLocal");
    const [a, more] = addressesIn(q);
    if (!a || more) return false;
    const hit = await fetch(`/api/v1/search?v=3&q=${encodeURIComponent(a)}`, { signal })
      .then((r) => (r.ok ? (r.json() as Promise<{ data?: AddressHit[] }>) : { data: [] }))
      .then((j) => j.data?.[0], () => undefined);
    if (!hit || signal.aborted) return false;
    askCtl.current = null;
    trackQuestion("address", "[address]", hit.tract ? `tract:${hit.tract}` : undefined);
    void landAddress({ id: hit.tract ?? "", name: hit.label, center: [hit.lon, hit.lat], ...(hit.bin ? { bin: hit.bin } : {}) }, q);
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boot, routes, nav]);
  // The model path: the Ask Worker decides, compiles and streams its steps.
  // The view goes with a follow-up, and with "my neighborhood" or "here" when a place is selected,
  // so the model reads which place is meant.
  // The built-in answers last offered to Ask, kept for a retry after the person check.
  const builtInsRef = useRef<{ q: string; list: BuiltIn[] } | undefined>(undefined);
  const runAskRef = useRef<((q: string, deep?: boolean, turnstile?: string, via?: AskVia) => void) | null>(null);
  // `kept`: a built-in answer already on screen for a follow-up; when the models can't add to it (the
  // daily limit, no plan, an error), that answer stays, with no card over it, so a follow-up never dead-ends.
  // `builtIns`: the built-in answers found for the question by its words. Ask picks the one that
  // answers it (AskAnswer.fit), or answers itself when none does.
  const askModel = useCallback((q: string, deep = false, turnstile?: string, via: AskVia = "typed", from: ViewSearch = search, kept = false, builtIns: BuiltIn[] = []) => {
    askCtl.current?.abort();
    if (deep && !turnstile) track("deep");
    const ctl = (askCtl.current = new AbortController());
    askFor.current = q;
    // With a built-in answer already on screen, the models work behind it: a "Reading the question"
    // card over an answer that has loaded reads as stuck. Their answer shows when it adds something.
    setAsk(kept ? null : { status: "asking", q, deep, steps: [] });
    const onStep = (text: string) => { if (!ctl.signal.aborted) setAsk((a) => (a?.status === "asking" && a.q === q ? { ...a, steps: [...a.steps, text] } : a)); };
    // The view the question was asked from goes with a follow-up or a "here", so the model reads which place is meant.
    askQuestion(q, (from.q || (/\b(my|this|here|our|nearby|near me)\b/i.test(q) && (from.sel.length || from.focus))) && !deep ? serializeSearch(from) : {}, ctl.signal, deep, onStep, turnstile, turnstile ? "retry" : via, builtIns.map((b) => b.words))
      .then((a) => {
        if (ctl.signal.aborted) return;
        // Words that aren't a question about the city (a slip of the keys) don't stay in the recent searches.
        if (a.refusal === "not_data") removeRecent(q.trim().replace(/\s+/g, " "));
        // A built-in answer Ask found to fit: shown as it is, with no model-written view. When Ask
        // couldn't run (the daily limit, an outage), one the word check finds fits is shown instead.
        const chosen = a.fit !== undefined ? builtIns[a.fit] : a.how.route === "fallback" && !a.refusal ? builtIns.find((b) => b.ok) : undefined;
        if (chosen) { askFor.current = undefined; setAsk(null); chosen.show(); return; }
        void loadPool(ctl.signal).then((p) => { if (p) setPool(p); });
        // A built-in answer is on screen: the models may refine it (a year, an hour), never swap in
        // another subject. An answer whose measures differ from it ("critical violations" for a list
        // of failing restaurants) is dropped, and the built-in answer stays.
        const measures = (x: ViewSearch["query"]) => JSON.stringify(x?.measures ?? null);
        if (kept && (a.refusal || a.how.route === "fallback" || measures(((v) => v.query ?? queryOf(v))(parseSearch(a.search))) !== measures(from.query ?? queryOf(from)))) { askFor.current = undefined; setAsk(null); return; }
        askedRef.current = { q, how: a.how };
        if (Object.keys(a.search).length) {
          const next = parseSearch(a.search);
          // Replaced, not merged: nothing the answer doesn't name lingers from the view before it
          // ("harlem vs east harlem" after a Brooklyn question). It replaces the history entry the
          // question opened, so Back goes to the question before.
          navUrl({ ...restoreSearch(a.search), q }, { push: false, fresh: true });
          // The map frames what the answer is about: the focused place, or the asked tract.
          const f = parseFocus(next.focus, places);
          const tr = next.sel[0]?.startsWith("tract:") ? places?.tract[next.sel[0].slice(6)] : undefined;
          // Places side by side ("Stuy Town vs the East Village"): frame them all (QA-168).
          const both = next.sel.length > 1 && places ? next.sel.map((x) => {
            const [kind, id] = x.split(":") as [string, string];
            const n = kind === "nta" ? places.nta[id] : undefined, t = kind === "tract" ? places.tract[id] : undefined;
            return n ? [n[2], n[3]] as const : t ? [t[3], t[4]] as const : kind === "zip" ? places.zip?.[id] : undefined;
          }).filter((x): x is readonly [number, number] => !!x) : [];
          if (f?.bbox && !next.rank) stage.current?.fitBox(f.bbox);
          else if (both.length > 1) {
            const xs = both.map((x) => x[0]), ys = both.map((x) => x[1]);
            stage.current?.fitBox([Math.min(...xs) - 0.03, Math.min(...ys) - 0.025, Math.max(...xs) + 0.03, Math.max(...ys) + 0.025]);
          }
          else if (tr) stage.current?.fly([tr[3], tr[4]], 13.3, "place");
        }
        // No dead ends: when Ask couldn't plan a view, offer the closest question the app answers
        // from its own data (lib/askShapes), named by the model or by the question's words, with
        // the place asked about or on screen. Never about a person.
        if ((a.refusal || a.how.route === "fallback") && a.refusal !== "private_person" && !deep) {
          void Promise.all([import("../../lib/askShapes"), import("../../lib/parse"), import("../../lib/namedPlaces")]).then(async ([{ closestShape, isShape }, { parseQuestion, trailingPlace }, names]) => {
            if (ctl.signal.aborted) return;
            const asked = parseQuestion(q, places).place;
            const shown = from.sel.length === 1 ? parseFocus(from.sel[0], places) : parseFocus(from.focus, places);
            const area = (p?: { kind: string; name: string }) => (p && (p.kind === "nta" || p.kind === "borough") ? p.name : undefined);
            // A place known by its name ("dog parks near Stuyvesant Town"): its neighborhood, framed on the
            // map, so an answer Ask can't write (the daily limit, a subject the data lacks) still lands
            // somewhere, with the closest question about that neighborhood to click (QA-249).
            // Named at the end, mid-sentence ("meeting a friend at Grand Central tonight, …"), or as the
            // whole question ("Brooklyn Bridge"). A name that holds the area's ("Brooklyn Bridge" holds
            // "Brooklyn") is the place meant, not the area (QA-275).
            const tail = places ? trailingPlace(q) : undefined;
            const index = places ? await names.loadNames(boot).catch(() => undefined) : undefined;
            const whole = q.replace(/[?.!\s]+$/, "");
            const found = index ? (tail ? names.findLeading(tail.name, index) : undefined) ?? names.namedPlaceOf(q, index) ?? (whole.split(/\s+/).length <= 4 ? names.findLeading(whole, index) : undefined) : undefined;
            const hoodName = area(asked)?.toLowerCase();
            const lead = found && (!hoodName || (found.name.length > hoodName.length && found.name.toLowerCase().includes(hoodName))) ? found : undefined;
            const tract = lead && places ? await names.tractOfName(lead.place, boot, places).catch(() => undefined) : undefined;
            const hoodId = tract ? places?.tract[tract]?.[1] : undefined;
            const hood = hoodId ? places?.nta[hoodId] : undefined;
            if (ctl.signal.aborted) return;
            if (lead) stage.current?.fly([lead.place.x, lead.place.y], 14, "place");
            else if (asked && "center" in asked && asked.center && (asked.kind === "nta" || asked.kind === "tract")) stage.current?.fly(asked.center as [number, number], 13.3, "place");
            const place = (lead ? undefined : area(asked)) ?? hood?.[0].replace(/\s*\(.*\)$/, "") ?? (/\b(my|this|here|our|around here|nearby)\b/i.test(q) ? area(shown) : undefined);
            // With nothing closer ("dog parks near Stuy Town"), the place's own profile, which always answers (QA-249).
            const closest = a.followups.find((f) => isShape(f) && (!place || f.toLowerCase().includes(place.toLowerCase()))) ?? closestShape(q, place) ?? (place ? `everything about ${place}` : undefined);
            // Offered, never swapped in: the question stays as typed, the answer says plainly what
            // Ask can't do, and the closest question it can answer is the first thing to click (QA-173, QA-174).
            const done = closest && closest.toLowerCase() !== q.toLowerCase() ? { ...a, followups: [closest, ...a.followups.filter((f) => f !== closest)].slice(0, 3) } : a;
            answers.current.set(q, { status: "done", answer: done });
            setAsk({ status: "done", answer: done });
          });
          return;
        }
        answers.current.set(q, { status: "done", answer: a });
        setAsk({ status: "done", answer: a });
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return;
        const fallback = builtIns.find((b) => b.ok);
        if (fallback && !(e instanceof ChallengeError)) { askFor.current = undefined; setAsk(null); fallback.show(); return; }
        if (kept) { askFor.current = undefined; setAsk(null); }
        else if (e instanceof ChallengeError) setAsk({ status: "checking", q, deep, sitekey: e.sitekey });
        else setAsk({ status: "error", q, error: e instanceof Error ? e.message : m.app_ask_failed() });
      });
  }, [navUrl, search, places]);
  const runAsk = useCallback((q: string, deep = false, turnstile?: string, via: AskVia = "typed", box?: BuiltIn, about = false) => {
    runAskRef.current = runAsk;
    askCtl.current?.abort();
    if (turnstile) return askModel(q, deep, turnstile, via, search, false, builtInsRef.current?.q === q ? builtInsRef.current.list : []);
    // A ranking of places by race: the built-in answer, with no model and no ranked view (lib/people).
    // A place named in it ("… in Astoria") is the one offered.
    if (ranksByRace(q)) {
      const ctl = (askCtl.current = new AbortController());
      askFor.current = q;
      if (search.q !== q) navUrl({ q }, { push: true, fresh: true });
      trackQuestion("parse", q);
      void import("../../lib/parse").then(({ parseQuestion }) => {
        if (ctl.signal.aborted) return;
        const named = places ? parseQuestion(q, places).place : undefined;
        const a = { ...raceRankAnswer(named && (named.kind === "nta" || named.kind === "tract") ? named.name : undefined), q };
        answers.current.set(q, { status: "done", answer: a });
        setAsk({ status: "done", answer: a });
      });
      return;
    }
    // A new question replaces the view at once: the old place, layers and panel go now, not when
    // the answer arrives, and Back returns to the view it was asked from.
    const from = search;
    const keepSimple = search.simple || guideRef.current;
    // Handed over from another page: a page this opens replaces the hand-off too, so Back returns to the page it was asked on.
    const handed0 = handing.current;
    if (search.q !== q) navUrl({ q }, { push: true, fresh: true });
    setBuilding(null);
    if (deep) return askModel(q, deep, turnstile, via, from);
    // "Everything about this tract", a building by its address, two to compare, or "this
    // building": answered from the screen and the address index, with no model call
    // (lib/askLocal, loaded on the first question). Anything else goes to the models.
    // A question about the page it was typed on reads that place as the one on screen.
    const lot = here?.ref.startsWith("bbl:") ? here.ref.slice(4) : undefined;
    const ctx = here && (about || aboutPage(q, here, places)) ? { ...from, sel: [here.ref], focus: undefined } : from;
    const ctl = (askCtl.current = new AbortController());
    askFor.current = q;
    const onStep = (text: string) => { if (!ctl.signal.aborted) setAsk({ status: "asking", q, deep, steps: [text] }); };
    // The map's reading of a panel answer loads beside the answer (lib/queryView).
    const qv = import("../../lib/queryView");
    // Where Ask's analysis recipes run, a question asking for a finding (a trend, a link between two
    // things, what buildings with a problem are like) goes to them, not to a built-in map (ADR 0039).
    // Where Ask picks among the built-in answers, the built-in answer is only offered, so it is
    // always looked up.
    const finding = askFlags.recipes && !askFlags.pick ? import("../../lib/questions").then((x) => x.findingAsked(q)).catch(() => false) : Promise.resolve(false);
    void finding
      .then((f) => (f ? undefined : import("../../lib/askLocal")))
      .then((x) => x?.localRoute(q, { search: ctx, boot, building: building?.bbl ?? (ctx !== from ? lot : undefined), buildingName: building?.bbl ? building.label : ctx !== from && lot ? here?.label : undefined, about: !building?.bbl && ctx !== from && !!lot, routes, signal: ctl.signal, onStep }))
      .catch(() => undefined)
      .then(async (r) => {
        if (ctl.signal.aborted) return;
        // A follow-up whose added words the built-in answer doesn't read ("…, at night", "why …")
        // would come back as the answer already on screen: the models answer it with those words.
        // The built-in answer stays on screen meanwhile, and stays if they can't (the daily limit).
        const same = r?.kind === "query" && !!from.query && from.q !== q && following.current === q && JSON.stringify(serializeQuery(r.query)) === JSON.stringify(serializeQuery(from.query));
        // A year, an hour or "is that normal" the built-in answer already speaks to (it names its
        // year, says crime has no by-hour figure, and sets the place against the typical one) stays
        // with that answer, so the models can't swap in a view about something else.
        const turn = same ? (await import("../../lib/followup")).turnOf(q.slice(q.lastIndexOf(", ") + 2))?.kind : undefined;
        if (same && turn !== "time" && turn !== "hour" && turn !== "normal") {
          const { viewOfQuery } = await qv;
          if (ctl.signal.aborted) return;
          navUrl({ ...viewOfQuery(r.query, boot.root.datasets), query: r.query, q }, { push: false, fresh: true });
          return askModel(q, deep, turnstile, via, ctx, true);
        }
        // Built-in answers found by the question's words are offered to Ask, which shows the one
        // that answers it or answers itself. A request for the building or place meant ("which
        // building?") is a question back, not an answer, so it shows at once. So does the answer to
        // a search that isn't phrased as a question ("Williamsburg vs Bushwick"): the words are what
        // was asked, and there is nothing for Ask to read into them.
        const need = r?.kind === "query" && r.query.measures.some((x) => "dataset" in x && x.dataset === "ask");
        const plain = !!r && !(await import("../../lib/askFit")).questionShaped(q);
        if (ctl.signal.aborted) return;
        if (askFlags.pick && !need && !plain) {
          const [{ describeQuery, describeHref, entityNamer, offered, overTimeOf, queryOverTime, readsBoth }, { answerFits, timeAsked }, { parseQuestion }, { addressesIn }] = await Promise.all([import("../../lib/askFits"), import("../../lib/askFit"), import("../../lib/parse"), import("../../lib/addresses")]);
          if (ctl.signal.aborted) return;
          // "Which year …" found a ranking of places: offered as the same counts year by year instead.
          const yearly = r?.kind === "query" && timeAsked(q) ? overTimeOf(r.query) : undefined;
          // Words that stack measures ("asthma and lots of trucks") are never offered one measure's answer (QA-429).
          const stacked = !(r?.kind === "query" && readsBoth(r.query)) && (await import("../../lib/chainRead")).stackAsked(q);
          const one = yearly ? { kind: "query" as const, query: yearly } : r;
          const loc = stacked ? undefined : one;
          const read = places ? parseQuestion(q, places).patch.layers?.find((l) => l !== "boro" && l !== "rent") : undefined;
          // A building is named by the address asked, else as its page names it, so Ask sees the answer is about it.
          const name = entityNamer(addressesIn(q)[0], building?.bbl ? building.label : lot ? here?.label : undefined, (id) => places?.nta[id]?.[0]);
          const list: BuiltIn[] = offered(q, [
            ...(loc && !(loc.kind === "href" && box?.words === describeHref(loc.href))
              ? [{ words: loc.kind === "query" ? describeQuery(loc.query, name) : describeHref(loc.href), ok: loc.kind === "query" ? answerFits(q, loc.query, read) : !timeAsked(q), overTime: loc.kind === "query" && queryOverTime(loc.query), show: () => void showLocal(loc, askCtl.current?.signal) }]
              : []),
            ...(box ? [box] : []),
          ]);
          builtInsRef.current = { q, list };
          // With none left that fits, Ask answers itself: the panel's answer isn't shown unchecked.
          if (list.length || r) return askModel(q, deep, turnstile, via, ctx, false, list);
        }
        if (!r) {
          if (await addressFallback(q, ctl.signal).catch(() => false)) return;
          if (ctl.signal.aborted) return;
          return askModel(q, deep, turnstile, via, ctx);
        }
        await showLocal(r);
      });
    // Answered here with no model: it still goes in the question log (ADR 0017).
    // `signal`: the request it answers. A built-in answer Ask picked is shown from Ask's own request,
    // which replaced this one (askModel aborts the controller before it), so it is checked against that.
    async function showLocal(r: { kind: "query"; query: Query } | { kind: "href"; href: string }, signal: AbortSignal = ctl.signal) {
      trackQuestion("parse", q);
      askFor.current = undefined;
      setAsk(null);
      // The map shows what the panel answers: its places selected, its one dataset drawn.
      if (r.kind === "query") {
        const { viewOfQuery } = await qv;
        if (signal.aborted) return;
        navUrl({ ...viewOfQuery(r.query, boot.root.datasets), query: r.query, q }, { push: false, fresh: true });
      } else { sent.hold(); openPage(keepSimple ? withSimple(r.href) : r.href, handed0); }
    }
  }, [navUrl, search, building, here, askModel, routes, addressFallback, boot, places, askFlags]);
  useEffect(() => {
    // The card belongs to one question. When the URL's question is another (a new search, Back,
    // Forward, a click that moves the subject), the card goes and anything still asking is
    // aborted; a question answered before brings its card back.
    if (search.q === askFor.current) return;
    askCtl.current?.abort();
    const again = search.q ? answers.current.get(search.q) : undefined;
    askFor.current = again ? search.q : undefined;
    setAsk(again ?? null);
  }, [search.q]);
  const selName = sel?.kind === "tract" && places?.tract[sel.id] ? `${places.tract[sel.id]![0].replace("Census tract", "Tract")}, ${places.nta[places.tract[sel.id]![1]]?.[0] ?? ""}` : undefined;
  const askValues = useMemo(() => (ask?.status === "done" && r ? slotValues({ search, r, fr, ev: evFrame, working: evWorking, placeName: focus?.name ?? selName, places, join: joined, ...(rankPer && ranked ? { rate: { per: rankPer, rows: ranked } } : {}) }) : {}),
    [ask, r, fr, evFrame, working, focus?.name, selName, places, search.rank, joined, rankPer, ranked]);
  // The answer's layout and its numbers, from the view on screen (lib/answer.ts).
  const answer = ask?.status === "done" ? ask.answer : undefined;
  const askLayout = answer ? layoutOf(answer) : undefined;
  // A trend answer reads every year of the drawn cube (one more fetch, only for that layout).
  const evSrc = askLayout === "trend" ? evFrame?.src : undefined;
  const evTrend = useAsync(
    evSrc ? async () => { const [ids, cube] = await Promise.all([loadIds(evSrc.ids), loadCube(evSrc.series)]); return yearlyTotals(cube, ids, evWorking, evSrc.scale, NO_VALUE); } : null,
    [evSrc?.series, evWorking],
  ).data;
  // Places side by side: each selected place as ids at the level the map draws.
  const compareSets = useMemo(() => {
    if (askLayout !== "compare" || !places || !r) return undefined;
    const lvl = evFrame?.level ?? r.info.level;
    return search.sel.map(parseSel).filter((x) => !!x && x.kind !== "nycha").map((x) => {
      const { kind, id } = x!;
      const name = kind === "borough" ? parseFocus(`borough:${id}`, places)?.name ?? id : areaName(places, id).name;
      if (kind === lvl) return { id, name, ids: new Set([id]) };
      const tracts = kind === "tract" ? new Set([id]) : kind === "nta" || kind === "borough" ? tractsIn({ kind, id }, places) : undefined;
      return { id, name, ids: withinAt(lvl as "tract" | "nta" | "zip", tracts, places) ?? new Set<string>() };
    });
  }, [askLayout, places, r?.info.level, evFrame?.level, search.sel.join()]);
  const nychaGroups = useMemo(() => {
    // A joined question splits into the areas the second dataset picks and every other area.
    if (join && joined && join.cmp !== "vs") {
      const ids = (primarySeries?.ids ?? []).filter((id) => !joined.lit.has(id) && (!inside || joined.level !== "tract" || inside.has(id)));
      const l = whereLabel(join, second?.label ?? joinName);
      return [{ label: m.app_group_lit({ areas: upperFirst(area(joined.level).many()), where: l }), ids: joined.lit }, { label: area(joined.level).everyOther(), ids: new Set(ids) }];
    }
    if (!measure || !setFile || !fr) return undefined;
    if (measure.rel === "compare") return [{ label: m.app_group_near_nycha(), ids: tractsFor(setFile, "around", fr.ids) }, { label: m.app_group_away_nycha(), ids: tractsFor(setFile, "outside", fr.ids) }];
    if (!stepTracts) return undefined;
    const rest = new Set(fr.ids.filter((id) => !stepTracts.has(id)));
    const lit = measure.rel === "inside" ? m.app_group_inside_nycha() : measure.rel === "outside" ? m.app_group_away_nycha() : m.app_group_near_nycha();
    return [{ label: lit, ids: stepTracts }, { label: m.app_every_other_tract(), ids: rest }];
  }, [measure?.rel, setFile, fr, stepTracts, join?.cmp, joined, primarySeries, second?.label, inside]);
  const borough = useMemo(() => boroughOf(focus, places), [focus?.id, places]);
  const askBody0 = useMemo(() => (answer && askLayout && r
    ? bodyData(askLayout, { search, r, fr, ev: evFrame, working: evWorking, placeName: focus?.name ?? selName, places, ranked, rankApart: rankedAll?.apart, rankPer, groups: nychaGroups, borough, trend: evTrend, rentTrend: focusTrend, compare: compareSets,
      join: joined && primarySeries && second ? { pairs: joined.pairs, rho: joined.rho, level: joined.level, a: primarySeries, b: second } : undefined })
    : undefined), [answer, askLayout, r, fr, evFrame, working, focus?.name, selName, places, ranked, nychaGroups, borough, joined, primarySeries, second, evTrend, focusTrend, compareSets]);
  // A ranking asked with people in it ("noise complaints … by ethnic demographic"): each place's
  // census mix beside its measure, as facts with their margins. The ranking stays the measure's.
  const peopleMix = useMemo((): Record<string, string> | undefined => {
    const q = answer?.q ?? search.q ?? "";
    if (!ranked?.length || !PEOPLE_RE.test(q) || !rates?.acs || !evFrame) return undefined;
    const level = rates.acs[evFrame.level as "tract" | "nta" | "zip"];
    if (!level) return undefined;
    const mix = Object.fromEntries(ranked.slice(0, 10).flatMap((x) => { const l = mixLine(rates.acs, level[x.id]); return l ? [[x.id, l]] : []; }));
    return Object.keys(mix).length ? mix : undefined;
  }, [ranked, answer?.q, search.q, rates, evFrame?.level]);
  const askBody = useMemo(() => (askBody0?.kind === "podium" && peopleMix ? { ...askBody0, mix: peopleMix } : askBody0), [askBody0, peopleMix]);
  const askNext = useMemo((): Next[] => {
    if (!answer) return [];
    if (askLayout === "closest")
      return answer.followups.map((f) => { const id = suggestedLayer(f, LAYER_INFO); return id ? { kind: "view" as const, label: f, patch: { layers: [id, "boro"], cat: undefined, rank: undefined, steps: [] } } : { kind: "ask" as const, label: f }; });
    const views = nextViews(search, { placeName: focus?.name, focus, ev: evFrame }).map((v) => ({ kind: "view" as const, ...v }));
    return [...views, ...modelFollowups(answer).map((f) => ({ kind: "ask" as const, label: f }))].slice(0, 4);
  }, [answer, askLayout, search, focus?.name, evFrame]);

  // Every change of the question is a step in the Casefile (camera moves are not).
  const serial = serializeSearch(search);
  const { z: _z, pitch: _p, bearing: _b, rail: _r, view: _v, ...questionPart } = serial;
  const stepKey = JSON.stringify(questionPart);
  const lastQ = useRef(search.q);
  // Every selected area by name ("Astoria (Central) vs Long Island City-Hunters Point"), so a compare
  // or a neighborhood step is never labeled "New York City". Recomputed when names load, which
  // relabels the step.
  const oneLot = search.query?.entities.length === 1 && search.query.entities[0]!.kind === "lot" ? search.query.entities[0]!.id : undefined;
  const where = useMemo(() => {
    if (focus?.name) return focus.name;
    // A one-building answer is about that building, not "New York City" (QA-90).
    if (oneLot) return paint?.kind === "points" && paint.title.includes(": ") ? paint.title.split(": ").slice(1).join(": ") : here?.ref === `bbl:${oneLot}` && here.label ? here.label : m.app_one_building();
    const names = search.sel.map((x) => {
      const [kind, id] = x.split(":") as [string, string];
      if (kind === "tract") { const t = places?.tract[id]; return t ? `${t[0].replace("Census tract", "Tract")}, ${places?.nta[t[1]]?.[0] ?? t[2]}` : undefined; }
      if (kind === "nta") return places?.nta[id]?.[0];
      if (kind === "zip") return m.app_zip_named({ zip: id });
      if (kind === "borough") return places?.borough[id]?.[0];
      if (kind === "nycha") return m.app_a_nycha_development();
      return undefined;
    });
    return names.every((n) => n) && names.length ? placeList(names as string[]) : names.length ? undefined : m.app_nyc();
  }, [focus?.name, search.sel.join(), places, oneLot, paint?.title, here]);
  useEffect(() => {
    // Wait for place names rather than record a step labeled with a raw id.
    if (!r || stepKey === "{}" || !where) return;
    // A panel answer names what it answers (its map's title, or its measures), never the rent under it.
    const askedWhat = search.query && !primaryDs && !several
      ? (oneLot && paint?.kind === "points" ? paint.title.split(": ")[0] : paint?.title) ?? [...new Set(search.query.measures.flatMap((m) => ("dataset" in m ? [m.dataset.split(".")[0]!] : [])))].map((d) => LAYER_INFO[d as keyof typeof LAYER_INFO]?.name ?? (d === "buildings" ? m.app_step_building_records() : d)).join(" + ")
      : "";
    const relRent = { around: m.app_step_rent_around, inside: m.app_step_rent_inside, outside: m.app_step_rent_outside, compare: m.app_step_rent_compare };
    const what = several ? m.app_step_side_by_side({ n: String(several.length) }) : askedWhat ? askedWhat : (primaryDs ? (search.cat ? m.app_word_with_cat({ name: LAYER_INFO[primaryDs]?.name ?? primaryDs, cat: search.cat.replace(/-/g, " ") }) : LAYER_INFO[primaryDs]?.name ?? primaryDs)
      : search.steps.some((x) => x.kind === "set") ? (measure ? relRent[measure.rel]() : m.app_nycha_developments()) : r.lens === "change" ? m.app_step_rent_change() : m.app_lens_rent())
      + (join ? `, ${m.app_group_lit({ areas: area(search.level).many(), where: whereLabel(join, joinName) })}` : "");
    const when = several ? m.app_last_three_years() : primaryDs || askedWhat ? (search.year ? String(search.year) : m.app_step_latest_year()) : per;
    const asked = askedRef.current && askedRef.current.q === search.q ? askedRef.current : null;
    const via = asked ? "ask" : search.q && search.q !== lastQ.current ? "typed" : "menu";
    lastQ.current = search.q;
    recordStep({ label: [what, where, when].join(" · "), ...(search.q ? { q: search.q } : {}), via, search: questionPart, ...(asked ? { ask: asked.how } : {}) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey, where, paint?.title]);

  const addHere = !ask && !search.query && focus && primaryDs && !sel ? <Suspense fallback={null}><AddMeasure kinds={(evFrame?.categories.length ?? 0) > 1} current={search.cat ? { dataset: primaryDs, cat: search.cat } : { dataset: primaryDs }} place={focus.name.replace(/\s*\(.*\)$/, "")} nav={nav} /></Suspense> : null;
  // A tract or neighborhood picked: a second measure can line up with the first in its neighborhood.
  // On a phone it follows the place's own lines, which the lowered sheet must show first.
  const addSel = !several && !search.net && search.sel.length < 2 && sel && (sel.kind === "tract" || sel.kind === "nta") && (sel.kind === "nta" || ntaOf(sel.id)) ? (
          <Suspense fallback={null}>
            <AddMeasure kinds={(evFrame?.categories.length ?? 0) > 1} current={primaryDs ? (search.cat ? { dataset: primaryDs, cat: search.cat } : { dataset: primaryDs }) : undefined}
              place={(places?.nta[sel.kind === "nta" ? sel.id : ntaOf(sel.id)!]?.[0] ?? m.app_this_neighborhood()).replace(/\s*\(.*\)$/, "")}
              nav={nav} at={{ focus: `nta:${sel.kind === "nta" ? sel.id : ntaOf(sel.id)}`, sel: [], rank: undefined }} />
          </Suspense>
        ) : null;
  // No timeline under the legend: on a phone its row closes up instead of leaving a gap.
  const noLanes = !!(paint || search.simple || solo || netView || (several && stack));
  const [around, setAround] = useState<AroundAt | null>(null);
  useEffect(() => { if (building && search.q !== (building.q ?? building.label)) setBuilding(null); }, [search.q]);
  const [sheetFull, setSheetFull] = useState(false);
  // A phone's map full screen: the header and the sheet step away until Done (or Escape).
  const [mapBig, setMapBig] = useState(false);
  useEscape(mapBig, () => setMapBig(false));
  // A panel that moves the map to a spot (parking's Find, Free help's places) lowers a phone's sheet
  // and closes its keyboard, so the spot it went to is in view (QA-372).
  const lowerSheet = () => {
    setSheetFull(false);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  // On a phone the key under the map starts short (title, words, ramp) so the map gets the screen.
  const [keyOpen, setKeyOpen] = useState(false);
  // An answer about one building is read, not looked at: on a phone the sheet opens on it, so the
  // verdict comes before the map (QA-86). The map still has the building ringed under it.
  const lotAnswer = search.query?.entities.length === 1 && search.query.entities[0]!.kind === "lot" ? search.query.entities[0]!.id : undefined;
  useEffect(() => { if (lotAnswer) setSheetFull(true); }, [lotAnswer]);
  // Any other answer opens half up on a phone: its first lines read above the fold and the map it
  // drew stays in view (QA-171). Before, a simple answer opened full and covered its own map.
  // Only a new question does this: adding a measure to the answer clears the question, and the
  // sheet the reader opened to add it stays open for the next one.
  useEffect(() => {
    if (search.simple && search.q && !lotAnswer) setSheetFull(false);
  }, [search.simple, search.q]);
  const selIndex = useMemo(() => (sel && fr ? fr.ids.indexOf(sel.id) : -1), [sel?.id, fr]);
  // A link naming a place at another level than the view's (a neighborhood on a tract view), or
  // under the wrong kind (tract:BK0401): the view moves to the place's own level, as a click does,
  // so the panel can read the place.
  const one = search.sel.length === 1 && sel && (sel.kind === "tract" || sel.kind === "nta" || sel.kind === "zip") ? sel : undefined;
  useEffect(() => {
    if (!one || !r) return;
    const kind = idLevel(one.id, one.kind) as "tract" | "nta" | "zip";
    if (kind !== one.kind) nav({ sel: [`${kind}:${one.id}`], level: kind });
    else if (kind !== search.level) nav({ level: kind });
  }, [one?.kind, one?.id, search.level, !!r]);

  // The rail can be hidden for more map: its button, or the \ key anywhere but a text field.
  // The answer on its own (ADR 0029): no rail, no chips, no timeline; the answer first on a phone.
  const simple = search.simple;
  // Under a simple answer the map's rent legend would describe something nobody asked about (QA-86):
  // a panel answer that draws nothing of its own over the default rent map shows no legend.
  // A simple answer about one place draws that place on a plain map: no rent under it, no legend
  // repeating the caption.
  const onePlace = paint?.kind === "points" && paint.points.length === 1;
  // An Ask answer that draws nothing (a refusal, the daily limit, a subject the data doesn't hold)
  // leaves the city plain, not the default rent map, which read as the answer.
  const askBlank = !!ask && (ask.status !== "done" || !Object.keys(ask.answer.search).length) && !paint && !search.query && !search.focus && !search.sel.length && search.layers.join() === "rent,boro";
  // "Who lives in Astoria" is answered by the People here block; there is no map of it, so the map
  // stays plain rather than showing rent nobody asked about (QA-172).
  const peopleAsked = !!search.q && CENSUS_RE.test(search.q) && !search.query && search.layers.join() === "rent,boro";
  const legendOff = askBlank || peopleAsked || pinsAlone || simple && onePlace || simple && !paint && !!search.query && !search.focus && !search.sel.length && search.layers.join() === "rent,boro";
  // There is no layers sidebar: the map's buttons turn on the subway, cameras, parking and free
  // help, the Measure, Where and When chips pick what is drawn, and Back undoes one step.
  // In simple mode an answer about named neighborhoods ("is Astoria noisy at night") frames and
  // outlines them on the map, so the place is plain to see without picking it (QA-128).
  // "The city" an answer is set against (a place verdict: Midtown against the typical neighborhood) is not framed.
  // A comparison of neighborhoods frames them in either mode, so "Astoria vs Harlem" isn't left citywide.
  const answerEs = (simple || search.query?.op === "compare") && !search.focus && search.query ? search.query.entities.filter((e) => e.kind !== "city") : undefined;
  const answerAtKey = answerEs?.length && answerEs.length <= MAX_SEL && answerEs.every((e) => e.kind === "nta") ? `nta:${answerEs.map((e) => e.id).join("+")}` : undefined;
  const answerAt = useMemo(() => (answerAtKey ? parseFocus(answerAtKey, places) : undefined), [answerAtKey, places]);
  // Follow-ups: the questions asked before stay above the answer as a short thread,
  // and the box under it asks the next one about the same place (lib/followup, features/ask/FollowUp).
  // A question typed in the search box starts a new thread; Back to an earlier question trims it.
  // Kept for the tab's session, so a reload on a follow-up keeps the questions before it (QA re-test 58).
  const [trail, setTrail] = useState<Asked[]>([]);
  const following = useRef<string | null>(null);
  // Read after the first paint, so the server's page and the first client render agree.
  useEffect(() => {
    const kept = readTrail(search.q);
    if (kept.length) { following.current = search.q ?? null; setTrail(kept); }
  }, []);
  useEffect(() => {
    try {
      if (trail.length && search.q) sessionStorage.setItem(TRAIL_KEY, JSON.stringify({ at: search.q, trail }));
      else sessionStorage.removeItem(TRAIL_KEY);
    } catch { /* storage off: the thread lasts until a reload */ }
  }, [trail, search.q]);
  useEffect(() => {
    if (!search.q) return;
    const back = trail.findIndex((x) => x.search.q === search.q);
    if (back >= 0) setTrail(trail.slice(0, back));
    else if (following.current !== search.q) setTrail([]);
    if (following.current !== search.q) following.current = null;
  }, [search.q]);
  const [about, setAbout] = useState<string | undefined>(undefined);
  const aboutAt = focus?.name ?? answerAt?.name;
  useEffect(() => {
    let live = true;
    if (!search.q) { setAbout(undefined); return; }
    // A comparison names every place it compares ("About Williamsburg and Bushwick."): a follow-up asks of all of them.
    void import("../../lib/followup").then(({ comparedOf, placeOf }) => {
      if (live) setAbout(comparedOf(search.q!, places) ?? placeOf(search.q!, places) ?? aboutAt);
    });
    return () => { live = false; };
  }, [search.q, places, aboutAt]);
  const followUp = useCallback(async (text: string) => {
    if (!search.q) return;
    const [{ followUp: read }, { readerFor }] = await Promise.all([import("../../lib/followup"), import("../search/route")]);
    const reader = await readerFor({ boot, places }).catch(() => undefined);
    // A follow-up typed in the page's language is read in the reader's words (lib/lang), shown as typed.
    const f = read(await readerWords(text, getLocale()), { q: search.q, place: about, query: search.query ?? queryOf(search), read: reader }, places);
    // Words it can't read as a follow-up go to the search as typed, which hands them to Ask with the answer on screen.
    if (f.say !== undefined) {
      dispatchEvent(new CustomEvent(RUN_EVENT, { detail: text }));
      return;
    }
    const said = ask?.status === "done" && ask.answer.headline ? fillHeadline(ask.answer.headline, askValues) : undefined;
    const was = typedAs(search.q)?.typed;
    setTrail((t) => [...t, { q: search.q!, ...(was ? { typed: was } : {}), ...(said ? { said } : {}), search }]);
    // Read with the question before, shown as typed (lib/typed).
    keepTyped(f.q, text, was ?? search.q);
    following.current = f.q;
    track("followup", "typed", answer?.how.qid);
    dispatchEvent(new CustomEvent(RUN_EVENT, { detail: f.q }));
  }, [search, about, places, ask, askValues, boot]);
  const openAsked = useCallback((i: number) => {
    const it = trail[i];
    if (!it) return;
    following.current = it.search.q ?? null;
    setTrail(trail.slice(0, i));
    nav(it.search, { push: true, fresh: true });
  }, [trail, nav]);
  // The search bar is the one box: a reply that only makes sense after the answer on screen ("what
  // about Harlem?", "at night?", "compare to Greenpoint") is read with it (lib/followup barTurn).
  const barFollow = useCallback(async (text: string) => {
    // A stack reads its own edits ("then rats", "only in Queens"): never a follow-up to another answer.
    if (!search.q || search.chain) return false;
    const [{ followUp: read, barTurn }, { readerFor }] = await Promise.all([import("../../lib/followup"), import("../search/route")]);
    const reader = await readerFor({ boot, places }).catch(() => undefined);
    const words = await readerWords(text, getLocale());
    if (!barTurn(words, read(words, { q: search.q, place: about, query: search.query ?? queryOf(search), read: reader }, places))) return false;
    void followUp(text);
    return true;
  }, [search, about, places, boot, followUp]);
  const shut = false;

  // A bare "/" opens on the guide (ADR 0027): any question, place, setting or explore=1 is the workspace.
  // Moving the quiet map (z, pitch, bearing) keeps the guide, but a link that arrives with a map
  // position is a shared view: it opens the map there (QA re-test 24).
  // Not when this tab showed the guide at this URL (Back, Forward or a reload): that is this visitor's
  // own home page with its map moved, and it opens on the guide as it was (QA-150).
  const sharedAt = useRef(serial.z && !ownEntry() ? serial.z : undefined);
  // Panning it keeps the workspace; "New question" (a bare "/") goes back to the guide.
  if (!serial.z) sharedAt.current = undefined;
  // A handed-over question that went to Ask keeps "Searching…" up until Ask has answered: on screen
  // (a panel, a card, a note) or by opening a page. Lifting it as soon as the question was sent
  // flashed the home page and the map before a building's answer opened its page again.
  const askingHanded = useRef(false);
  const ranHanded = useCallback(() => {
    if (!askFor.current) return doneWaiting();
    askingHanded.current = true;
    // A written answer streams for a while: its card shows rather than "Searching…" all along.
    setTimeout(doneWaiting, HANDED_WAIT_MS);
  }, [doneWaiting]);
  useEffect(() => {
    if (!waiting || !askingHanded.current) return;
    if (askFor.current && ask?.status !== "done" && ask?.status !== "error" && ask?.status !== "checking") return;
    askingHanded.current = false;
    doneWaiting();
  }, [waiting, ask, search, doneWaiting]);
  const guide = !waiting && !ask && !sharedAt.current && Object.keys(serial).every((k) => k === "z" || k === "pitch" || k === "bearing");
  // A search handed over from a report opens the way a question from the guide does (ADR 0029),
  // as it did when the guide showed behind it; "Searching…" now covers the page instead.
  guideRef.current = guide || waiting;
  // Remember the guide's own URL (its map moves write z), so Back to it opens the guide again (QA-150).
  useEffect(() => {
    if (!guide) return;
    try { sessionStorage.setItem(GUIDE_AT, location.search); } catch { /* storage off: a moved guide map reads as a shared view */ }
  });

  if (!r) return <main {...stylex.props(s.empty)}><h1 {...stylex.props(s.emptyH)}>{m.app_no_data()}{import.meta.env.DEV ? <> Run <code>bun pipeline all</code>.</> : ` ${m.app_no_data_later()}`}</h1></main>;

  return (
    <div {...stylex.props(s.app, shut ? s.appShut : null, s.norail, level0 ? s.onelane : null, simple ? s.simple : null, guide ? s.guided : null, mapBig && !guide && s.appBig)}>
      {waiting || sent.cover ? (
        <Searching q={sent.cover?.q ?? handed} leaving={!waiting && !!sent.cover?.leaving} held={!waiting}
          step={(ask?.status === "asking" ? ask.steps.at(-1) : undefined) ?? sent.cover?.step ?? m.app_searching_read()} />
      ) : null}
      {guide ? <Guide onExplore={() => nav({ explore: true, lens: "amount" }, { push: true })} datasets={boot.listed} goals={goalsFor(boot.root.datasets)} busy={sent.busy}
        updated={((t) => (t ? refreshDay(t) : undefined))(latestRefresh(boot.root.datasets))} /> : null}
      {guide ? <StoryShelf at="stage" /> : null}
      <div {...stylex.props(guide ? s.gone : s.contents, mapBig && !guide && s.phoneGone)}>
      {/* The first stop for a keyboard: past the command line and the map, straight to the numbers. */}
      <a href="#dossier" {...stylex.props(s.skip)}>{m.app_skip()}</a>
      <CommandLine boot={boot} search={search} r={r} nav={nav} places={places} simple={simple} pending={sent} guide={!!guide} follow={barFollow} onAsk={(q, deep, box, about) => { sent.toAsk(); runAsk(q, deep, undefined, "typed", box, about); }} asking={ask?.status === "asking"} ev={evFrame}
        {...(here ? { here } : {})} {...(handed ? { run: handed, onRan: ranHanded } : {})} {...(paint?.kind === "areas" ? { drawn: paint.title } : {})}
        onPlace={(p: Place, question?: Partial<ViewSearch>, at?: string) => {
          if (p.kind === "address") {
            void landAddress(p, question?.q, at);
            return;
          }
          if (p.kind === "tract") return select(p.id, "search", false, question ?? {});
          setFocus(`${p.kind}:${p.id}`, "search", question ?? {});
        }}
        onCompare={(pts) => {
          const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
          stage.current?.fitBox([Math.min(...xs) - 0.03, Math.min(...ys) - 0.025, Math.max(...xs) + 0.03, Math.max(...ys) + 0.025]);
        }}
      />
      </div>
      <Stage ref={stage} boot={boot} r={r} fr={fr} search={search} selected={sel && sel.kind !== "nycha" ? sel.id : null} onSelect={(id, add) => select(id, "map", add)} nav={nav}
        focus={focus ?? answerAt} inside={working} highlight={highlight} listHover={listHover} places={places} onListHover={setListHover} setFile={setFile} caption={caption} eventFrame={evFrame} paint={paint} marks={markLight} encoding={encoding} cameras={camOn ? cameras : undefined} pins={pinsOn ? { v: pins!, shade: pinShade && !!evRaw, onShade: evRaw ? setPinShade : undefined } : undefined} subway={subwayOn ? { file: subwayMap.data, failed: !!subwayMap.error } : undefined} neutral={paint?.kind === "marks" || !!solo || legendOff || !!evPending} stack={several ? stack?.layer : null}
        onAround={(a) => setAround({ ...a, level: (evFrame?.level ?? r.info.level) as AroundAt["level"] })} quiet={guide} simple={simple} big={mapBig} onBig={setMapBig} />
      {several && !guide ? <Suspense fallback={null}><StackFeed boot={boot} places={places} focusId={severalAt} refs={several} onStack={setStack} /></Suspense> : null}
      {several && !guide && STACK_SIDE ? <Suspense fallback={null}><MeasureStage boot={boot} places={places} focusId={severalAt} refs={several} /></Suspense> : null}
      <div {...stylex.props(guide ? s.gone : s.contents)}>

      <PresentBar nav={nav} />
      {around ? <Suspense fallback={null}><AroundMenu at={around} boot={boot} places={places} nav={nav} search={search} onClose={() => setAround(null)} /></Suspense> : null}
      {legendOff ? null : <section ref={lanesHeight} {...stylex.props(s.lanes, !keyOpen && s.lanesFold, noLanes && s.lanesOne, solo === "restrooms" && s.lanesPhoneOff)} aria-label={m.app_legend_label()}>
        <Legend fold={!keyOpen} r={r} fr={fr} search={search} nav={nav} rent={rent} keys={several && stack ? [] : keys} eventFrame={several && stack ? undefined : evFrame}
          neutral={neutralView || !!solo || !!(several && stack) || !!evPending} neutralText={several && stack ? { title: m.app_stack_title({ n: String(stack.measures.length) }), sub: m.app_stack_sub({ span: stack.span }) } : evPending ? { title: evPending, sub: m.app_loading_counts() } : solo ? SOLO_TEXT[solo](!!later) : netView ? NET_TEXT() : undefined} paint={several && stack ? undefined : paint} encoding={encoding} simple={simple}
          stack={several && stack ? stack.measures : undefined}
          corner={<button type="button" aria-expanded={keyOpen} onClick={() => setKeyOpen(!keyOpen)} {...stylex.props(s.keyBtn)}>{keyOpen ? m.app_key_less() : m.app_key_more()}</button>} />
        {noLanes ? null : <div {...stylex.props(s.lanesWrap, !keyOpen && s.lanesWrapFold)}><Lanes r={r} rent={rent} search={search} nav={nav} clock={evFrame && primaryDs ? { years: evFrame.change ? evFrame.fullYears : evFrame.years, year: evFrame.year, label: (y) => yearLabel(evFrame, y) } : undefined} maxEvents={keys.length ? 1 : 3} selId={r.info.level === "tract" && sel?.kind === "tract" ? sel.id : undefined} oneLane={level0}
          focus={focus && focusTrend && !sel ? { name: focus.name, trend: focusTrend, inside: inside! } : undefined}
          area={sel && (sel.kind === "nta" || sel.kind === "zip") && r.info.level === sel.kind ? { id: sel.id, kind: sel.kind, inside: selInside } : undefined} /></div>}
      </section>}
      <Sheet full={sheetFull} setFull={setSheetFull} away={mapBig && !guide}>
        {simple ? (
          <nav aria-label={m.app_this_answer()} {...stylex.props(s.simpleBar)}>
            <BackButton />
            <a href={localHref("/")} {...stylex.props(s.simpleLink)}>{m.app_new_question()}</a>
            <TextButton onClick={() => nav({ explore: true, simple: false }, { push: true })}>{m.app_explore()}</TextButton>
          </nav>
        ) : null}
        {/* A feature tapped on the map (a help place, a camera, a station) opens its card here. */}
        {guide ? null : <PickSlot />}
        {trail.length ? <Suspense fallback={null}><Thread trail={trail} onOpen={openAsked} /></Suspense> : null}
        {ask ? <Suspense fallback={null}><AnswerCard state={ask} values={askValues} asked={typedAs} layout={askLayout} body={askBody} next={askNext} pool={pool}
          onAsk={(q) => { track("followup", "ask", answer?.how.qid); runAsk(q, false, undefined, "followup"); }}
          onHow={() => track("how", answer?.how.route, answer?.how.qid)}
          onToken={(tok) => { if (ask.status === "checking") runAsk(ask.q, ask.deep, tok); }} onClose={() => { askCtl.current?.abort(); askFor.current = undefined; setAsk(null); }}
          onView={(v) => {
            if (!answer) return;
            track("followup", "view", answer.how.qid);
            const local = localAnswer(answer, v.label, { ...search, ...v.patch });
            // Clicks on the opened view still count toward the question that led to it.
            const a = { ...local, how: { ...local.how, ...(answer.how.qid ? { qid: answer.how.qid } : {}) } };
            askedRef.current = { q: a.q, how: a.how };
            askFor.current = a.q;
            answers.current.set(a.q, { status: "done", answer: a });
            nav({ ...v.patch, q: a.q }, { push: true });
            setAsk({ status: "done", answer: a });
          }} onHover={setListHover} onPick={(id) => { track("drill", askLayout, answer?.how.qid); select(id, "list"); }}
          report={(a) => <ReportView report={a.report!} how={a.how} boot={boot} places={places} search={search} nav={nav} />} /></Suspense> : null}
        {!ask && !search.q && !search.net && !search.focus && !sel && !search.steps.length && !search.chain && search.layers.join() === "rent,boro" ? <Brief datasets={boot.listed} help={!!boot.root.datasets.help} /> : null}
        {building && !ask ? (
          <div {...stylex.props(s.building)}>
            <span {...stylex.props(s.bKick)}>{m.app_address()}</span>
            <span {...stylex.props(s.bName)}>{building.label}</span>
            <span {...stylex.props(s.bGo)}>{boot.root.datasets.buildings
              ? m.app_no_lot()
              : m.app_no_building_records()}</span>
          </div>
        ) : null}
        {search.chain && !search.query ? <AnswerMap.Provider value={setPaint}><AnswerHover.Provider value={setListHover}><Suspense fallback={null}><ChainPanel chain={search.chain} boot={boot} places={places} nav={nav} sel={search.sel[0]} /></Suspense></AnswerHover.Provider></AnswerMap.Provider> : null}
        {search.query ? <AnswerMap.Provider value={setPaint}><AnswerHover.Provider value={setListHover}><AnswerMarks.Provider value={markLight}><Suspense fallback={null}><QueryPanel query={search.query} q={search.q} boot={boot} places={places} nav={nav} ask={runAsk} focus={severalAt} /></Suspense></AnswerMarks.Provider></AnswerHover.Provider></AnswerMap.Provider> : null}
        {simple ? null : addHere}
        {/* A tract or neighborhood picked under one measure ("highest noise", then a tract): adding a
            second lines both up in its neighborhood, block by block (ADR 0028). Not while comparing
            places: it would name only the first of them. */}
        {addSel ? <div {...stylex.props(s.notPhone)}>{addSel}</div> : null}
        {/* Keyed by what the dossier is about, so a new subject fades in (150 ms, kept under reduced motion).
            Under a panel answer with no place picked, the city's rent dossier would describe something
            the question didn't ask about, so it stays out until a place is chosen. */}
        {search.net && !sel ? (
          // An owner network's lots: the map draws them as rings, so the panel says so instead of
          // describing the city's rent under them.
          <a href={localHref(`/o/${search.net}`)} {...stylex.props(s.building)}>
            <span {...stylex.props(s.bKick)}>{m.app_owner_network()}</span>
            <span {...stylex.props(s.bName)}>{search.q ?? m.app_lots_title()}</span>
            <span {...stylex.props(s.bGo)}>{m.app_lots_go()}</span>
          </a>
        ) : null}
        {search.net && !sel ? <Suspense fallback={null}><NetLots boot={boot} id={search.net} /></Suspense> : null}
        {solo === "asp" && !search.query && !sel ? (
          // Street cleaning asked about alone: the panel finds the spot and lists the curbs around it.
          <Suspense fallback={null}>
            <ParkPanel boot={boot} q={search.q} at={search.z && search.z.zoom >= 15 ? [search.z.lon, search.z.lat] : undefined} onGo={(lon, lat) => { lowerSheet(); stage.current?.fly([lon, lat], 17.5, "place"); }} />
          </Suspense>
        ) : null}
        {solo === "priority" && !search.query && !sel ? (
          // The Streets Plan's priority streets asked about alone: the board named, or every board to pick.
          <Suspense fallback={null}>
            <PriorityPanel q={search.q} onGo={(lon, lat, zoom) => { lowerSheet(); stage.current?.fly([lon, lat], zoom, "place"); }} onBoard={(q) => nav({ q })} onLight={(b, n) => stage.current?.lightPriority(b, n)} />
          </Suspense>
        ) : null}
        {solo === "restrooms" && !search.query && !sel ? (
          // Free help asked about alone: the nearest places, not the rent under them.
          <Suspense fallback={null}>
            <HelpList boot={boot} view={search.z} onGo={(lon, lat) => { lowerSheet(); stage.current?.fly([lon, lat], 16.5, "place"); }} onFit={(b) => stage.current?.fitBox(b)} />
          </Suspense>
        ) : null}
        {/* In simple mode the answer is the whole panel: a dossier under it (rent, a comparison to
            shift-click) answered something nobody asked (QA-128). */}
        {search.chain || ((search.query || search.net || (solo && solo !== "cams")) && !sel && !search.focus) || several || (simple && search.query) || askBlank ? null : <div key={sel ? `sel:${sel.id}` : search.focus ? `focus:${search.focus}` : search.steps.length ? `steps:${search.steps.length}` : "city"} {...stylex.props(s.enter)}>
          <Dossier podium={askBody?.kind === "podium" ? askBody.rows.length : undefined} boot={boot} r={r} fr={fr} places={places} sel={sel} selIndex={selIndex} search={search} nav={nav}
            onSelect={(id) => select(id, "list")} focus={focus} inside={inside} onFocus={(f) => setFocus(f, "list")}
            linked={{ setHighlight, setListHover }} ranked={ranked} mix={peopleMix} setFile={setFile} stepTracts={stepTracts} eventFrame={evFrame} withFrame={withFrame?.dataset === withDs ? withFrame : undefined} pending={evPending} />
        </div>}
        {/* Asked from the guide, the answer comes first and stacking another measure follows it: on a
            phone the sheet opens half up, and its first lines must be the answer. */}
        {simple ? addHere : null}
        {addSel ? <div {...stylex.props(s.phoneOnly)}>{addSel}</div> : null}
      </Sheet>
      </div>
    </div>
  );
}

/** The phone sheet's lowered height, as in Sheet.tsx (StyleX needs it in this file too). */
const PEEK = `min(${layout.sheetPeek}, calc(3 * ${layout.touch}), max(calc(2 * ${layout.touch}), calc(100dvh - 11 * ${layout.touch})))`;
const fadeIn = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

const STAGE_FLOOR = "auto minmax(max(24dvh, calc(340px - 24dvh)),1fr) minmax(0,auto)";

const s = stylex.create({
  // One of two spots for the same control: before the place on a desktop panel, after it on a phone.
  notPhone: { display: { default: null, [media.phone]: "none" } },
  phoneOnly: { display: { default: "none", [media.phone]: "block" } },
  contents: { display: "contents" },
  // The phone's full-screen map: no header, no sheet; the map runs from the screen's top to its foot.
  phoneGone: { display: { default: "contents", [media.phone]: "none" } },
  appBig: {
    paddingTop: { default: 0, [media.phone]: "env(safe-area-inset-top, 0px)" },
    paddingBottom: { default: shape.gutter, [media.phone]: 0 },
  },
  gone: { display: "none" },
  // The guide beside a quiet map; on a phone, a strip of map above it.
  guided: {
    gridTemplateColumns: { default: "minmax(0, 30rem) minmax(0,1fr)", [media.phone]: "minmax(0,1fr)" },
    // On a phone the question comes first and the map waits for an answer.
    gridTemplateRows: { default: "minmax(0,1fr) auto", [media.phone]: "minmax(0,1fr) 0" },
    // The newest stories in a pane of their own under the map (stories/Shelf), so nothing covers it.
    gridTemplateAreas: { default: '"guide stage" "guide shelf"', [media.phone]: '"guide" "stage"' },
    // The guide sits on the window; the map is a pane beside it, with the window showing round it.
    paddingTop: { default: shape.gutter, [media.phone]: 0 },
    paddingBottom: { default: shape.gutter, [media.phone]: 0 },
  },
  // The answer on its own: the map and the answer column, a legend under the map, nothing else.
  simple: {
    gridTemplateColumns: {
      default: `minmax(0,1fr) minmax(${layout.dossier}, 32rem)`,
      [media.narrow]: `minmax(0,1fr) ${layout.dossierNarrow}`,
      [media.phone]: "minmax(0,1fr)",
    },
    gridTemplateRows: { default: "auto minmax(0,1fr) auto", [media.phone]: "auto minmax(0,1fr) auto" },
    gridTemplateAreas: { default: '"cmd cmd" "stage dos" "lanes dos"', [media.phone]: '"cmd" "stage" "lanes"' },
  },
  simpleBar: {
    display: "flex", alignItems: "center", justifyContent: "flex-start", gap: "20px",
    paddingBlock: "8px", paddingInline: "20px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, fontSize: t.sm,
  },
  simpleLink: { color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, textDecoration: "none", minHeight: layout.touch, display: "inline-flex", alignItems: "center" },
  building: {
    display: "grid", gap: "2px", paddingBlock: "14px", paddingInline: "20px", textDecoration: "none", color: color.fg,
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2, backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    transitionProperty: "background-color, scale", transitionDuration: motion.fade, animationName: fadeIn, animationDuration: motion.fade, animationTimingFunction: motion.easeOut,
  },
  bKick: { fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  bName: { fontSize: t.md, fontWeight: t.w500 },
  bGo: { fontSize: t.sm, color: color.fg3 },
  enter: {
    animationName: fadeIn,
    animationDuration: motion.fade,
    animationTimingFunction: motion.easeOut,
  },
  app: {
    height: "100%",
    display: "grid",
    gridTemplateColumns: {
      default: `${layout.rail} minmax(0,1fr) ${layout.dossier}`,
      [media.narrow]: `${layout.railNarrow} minmax(0,1fr) ${layout.dossierNarrow}`,
      [media.phone]: "minmax(0,1fr)",
    },
    // The legend and timeline row grows past its usual height when the legend needs a second line,
    // so the year axis and the play buttons are never cut off at the window's bottom. The header row is
    // as tall as the search box needs (one row, or two with the Explore chips), with even space around it.
    gridTemplateRows: {
      default: `auto minmax(0,1fr) minmax(${layout.lanes}, auto)`,
      // On a phone the map keeps about a quarter of the screen, so the key and the play controls fit
      // above the peeking sheet (QA-216); the legend under it scrolls in
      // what is left, instead of squeezing the map to nothing. On short phones (under about 700 px,
      // an iPhone SE) a quarter is too little once the strip and the map buttons take their share,
      // so the floor rises as the screen shrinks: 204 px of stage at 568 tall (QA-304).
      [media.phone]: STAGE_FLOOR,
    },
    gridTemplateAreas: {
      default: '"cmd cmd cmd" "rail stage dos" "rail lanes dos"',
      [media.phone]: '"cmd" "stage" "lanes"',
    },
    // Panes float on the window: a gutter between them and round the edge (none on a phone, where
    // the map runs edge to edge and the sheet rises over it).
    gap: { default: shape.gutter, [media.phone]: 0 },
    paddingLeft: { default: shape.gutter, [media.phone]: "env(safe-area-inset-left, 0px)" },
    paddingRight: { default: shape.gutter, [media.phone]: "env(safe-area-inset-right, 0px)" },
    paddingBottom: { default: shape.gutter, [media.phone]: PEEK },
  },
  // A hidden rail: its column shrinks to the strip that holds the show button. The command line
  // keeps its own columns, so the name and the search box stay where they were.
  appShut: {
    gridTemplateColumns: {
      default: `${layout.railShut} minmax(0,1fr) ${layout.dossier}`,
      [media.narrow]: `${layout.railShut} minmax(0,1fr) ${layout.dossierNarrow}`,
      [media.phone]: "minmax(0,1fr)",
    },
  },
  norail: {
    gridTemplateAreas: {
      default: '"cmd cmd cmd" "stage stage dos" "lanes lanes dos"',
      [media.phone]: '"cmd" "stage" "lanes"',
    },
  },
  onelane: {
    gridTemplateRows: {
      default: `auto minmax(0,1fr) minmax(${layout.lanes0}, auto)`,
      [media.phone]: STAGE_FLOOR,
    },
  },
  // On a phone the sheet under the map carries the restrooms' key, so the map gets the legend's room.
  lanesPhoneOff: { display: { default: null, [media.phone]: "none" } },
  lanesOne: { gridTemplateRows: { default: "auto", [media.phone]: "max-content" } },
  // On a phone the key starts short, with "Key details" in its top corner; the timeline joins it when opened.
  // Defaults repeat the lanes' own, since a null default would clear them off a phone.
  lanesFold: { gridTemplateRows: { default: "auto minmax(0,1fr)", [media.phone]: "max-content" }, overflowY: { default: "visible", [media.phone]: "hidden" } },
  lanesWrap: { display: { default: "contents", [media.phone]: "block" }, minWidth: 0, minHeight: 0 },
  lanesWrapFold: { display: { default: "contents", [media.phone]: "none" } },
  keyBtn: {
    // Sits at the end of the legend's title line (Legend's corner), so a longer label wraps the title
    // instead of covering it.
    display: { default: "none", [media.phone]: "inline-flex" }, alignItems: "center", flexShrink: 0, marginBlock: "-12px", marginRight: "-12px",
    minHeight: layout.touch, paddingInline: "12px", borderWidth: 0, backgroundColor: "transparent", color: color.fg2, fontSize: t.sm, cursor: "pointer", whiteSpace: "nowrap",
    textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "-4px",
  },
  lanes: {
    gridArea: "lanes",
    // A pane of its own under the map; on a phone a frosted card floating on the map's foot.
    backgroundColor: { default: color.panel, [media.phone]: color.glass },
    backdropFilter: { default: null, [media.phone]: depth.blur },
    WebkitBackdropFilter: { default: null, [media.phone]: depth.blur },
    borderRadius: shape.radiusLg,
    boxShadow: { default: depth.pane, [media.phone]: depth.float },
    marginInline: { default: 0, [media.phone]: space.s2 },
    marginBottom: { default: 0, [media.phone]: space.s2 },
    zIndex: 1,
    display: "grid",
    gridTemplateRows: { default: "auto minmax(0,1fr)", [media.phone]: "max-content 64px" },
    position: "relative",
    minWidth: 0,
    minHeight: 0,
    overflowY: { default: null, [media.phone]: "auto" },
  },
  skip: {
    position: "fixed", zIndex: 100, top: "8px", left: "8px", paddingInline: "12px", paddingBlock: "6px", fontSize: t.sm,
    color: color.fg, backgroundColor: color.panel, textDecoration: "none", outline: `1px solid ${color.ice}`,
    transform: { default: "translateY(-200%)", ":focus-visible": "none" },
  },
  empty: { display: "grid", placeContent: "center", height: "100%", color: color.fg2 },
  emptyH: { margin: 0, fontSize: "inherit", fontWeight: "inherit" },
});

/** On a phone the key floats over the map's foot: the map's own capsules sit above it, at its height. */
function lanesHeight(el: HTMLElement | null) {
  // The workspace's grid, past the display: contents wrapper the key sits in.
  let app = el?.parentElement;
  while (app && getComputedStyle(app).display === "contents") app = app.parentElement;
  if (!el || !app || typeof ResizeObserver === "undefined") return;
  const put = () => app.style.setProperty("--lanes-h", `${el.offsetHeight + (parseFloat(getComputedStyle(el).marginBottom) || 0)}px`);
  const ro = new ResizeObserver(put);
  ro.observe(el);
  put();
  return () => {
    ro.disconnect();
    app.style.removeProperty("--lanes-h");
  };
}

const GUIDE_AT = "bh-guide-at";
/** This tab showed the guide at this very URL before (Back, Forward or a reload): not a shared link. */
function ownEntry(): boolean {
  try {
    return typeof location !== "undefined" && sessionStorage.getItem(GUIDE_AT) === location.search;
  } catch {
    return false;
  }
}
