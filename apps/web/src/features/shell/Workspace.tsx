// W2.D: the docked console. Command line across the top, layer rail left (hidden at Level 0),
// the map stage in the middle with its instrument strip, legend and lanes under it, the dossier
// right. Panels sit flush, divided by hairlines; nothing floats. Below 900 px the dossier becomes
// a bottom sheet. Layout is chosen by CSS media queries only, so nothing shifts at hydration.
import { keepTyped, typedAs } from "../../lib/typed";
import { BackButton } from "./BackButton";
import { placeList } from "../../lib/placeNames";
import * as stylex from "@stylexjs/stylex";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { TextButton } from "@bludhaven/ui";
import {
  fillHeadline,
  NO_VALUE,
  parseSearch,
  parseSel,
  restoreSearch,
  serializeQuery,
  serializeSearch,
  whereStep,
  type AskVia,
  type ViewSearch,
} from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, loadPlaces, prefetchNeighbors, useAsync, type Places } from "../../lib/data";
import { eventFrame, frameFits } from "../../lib/eventFrame";
import { useEncoding } from "../../lib/encoding";
import { bivariate } from "../../lib/bivariate";
import type { CameraSet } from "../../lib/cameras";
import { LIVE_PATH, type TrafficCamsFile } from "../../lib/traffic";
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
import { Rail } from "./Rail";
import { Stage, type StageApi } from "../viewer/Stage";
import { Legend, type LegendKey } from "../legend/Legend";
import { Lanes } from "../timeline/Lanes";
import { Dossier } from "../place/Dossier";
import { Sheet } from "./Sheet";
import type { AskState, Next } from "../ask/AnswerCard";
import type { Parsed } from "../../lib/parse";

type AskDone = Extract<AskState, { status: "done" }>;
import type { AroundAt } from "../around/Around";
import { Brief, RUN_EVENT } from "../brief/Brief";
import { findingPath } from "@bludhaven/schema/finding";
import type { BusinessIndex, KindRow } from "@bludhaven/schema/businesses";
import type { FindingCard } from "@bludhaven/schema";
import { Spark } from "../place/Spark";
import type { StackView } from "../place/stackLayer";
import { PresentBar } from "../casefile/Present";
import { askQuestion, slotValues } from "../../lib/ask";
import { track, trackQuestion } from "../analytics/lazy";
import { ChallengeError, loadPool, type PoolStatus } from "../../lib/pool";
import { mixLine, PEOPLE_RE } from "../../lib/people";
import {
  areaName,
  bodyData,
  boroughOf,
  layoutOf,
  localAnswer,
  modelFollowups,
  nextViews,
  suggestedLayer,
  yearlyTotals,
} from "../../lib/answer";
import { recordStep } from "../../lib/casefile";
import { measuresOf, profileQuery } from "../../lib/profileRef";
import { useRouter } from "@tanstack/react-router";
import { isLeaving, pageLoad } from "../../lib/pageLoad";
import { withSimple } from "../../lib/viewState";

// The profile loads only when asked for (ADR 0015, "Profile").
const LiveList = lazy(() => import("../traffic/LiveList"));
const RestroomList = lazy(() => import("../restrooms/RestroomList"));
const ParkPanel = lazy(() => import("../park/ParkPanel"));
const StackFeed = lazy(() => import("../place/StackFeed"));
const STACK_SIDE = false;
const MeasureStage = lazy(() => import("../place/Measures").then((m) => ({ default: m.MeasureStage })));
const AddMeasure = lazy(() => import("../place/AddMeasure").then((m) => ({ default: m.AddMeasure })));
const QueryPanel = lazy(() => import("../place/QueryPanel").then((m) => ({ default: m.QueryPanel })));
// Shown only after a question or a right-click, so they stay out of the first view: the chunk loads
// beside the question's own request.
const AnswerCard = lazy(() => import("../ask/AnswerCard").then((m) => ({ default: m.AnswerCard })));
const Thread = lazy(() => import("../ask/FollowUp").then((m) => ({ default: m.Thread })));
const FollowUpBox = lazy(() => import("../ask/FollowUp").then((m) => ({ default: m.FollowUpBox })));
const ReportView = lazy(() => import("../ask/Report").then((m) => ({ default: m.ReportView })));
const AroundMenu = lazy(() => import("../around/Around").then((m) => ({ default: m.AroundMenu })));
import { bblForBin, type Building } from "../../lib/building";
import { lowerName } from "../../lib/lowerName";
import { AnswerHover, AnswerMap, paintOverDataset, type AnswerPaint } from "../../lib/answerMap";
import { Guide } from "../guide/Guide";
import { goalsFor } from "../guide/goals";
import { readHandoff, VIA, type Here } from "../../lib/handoff";
import { aboutPage } from "../../lib/aboutPage";
const NetLots = lazy(() => import("../owners/NetLots").then((m) => ({ default: m.NetLots })));

/** A finding's last 24 months under its sentence, so the panel shows the jump it claims (QA-66). */
function FoundMonths({ f }: { f: FindingCard }) {
  if (f.values.length < 2) return null;
  return (
    <span {...stylex.props(s.bGo)}>
      <Spark values={f.values} typical={f.typical} w={300} h={36} />
      Last {f.values.length} months. Solid: recorded. Dotted: expected from its earlier share.
    </span>
  );
}

interface AddressHit {
  label: string;
  lon: number;
  lat: number;
  tract: string | null;
  bin?: string | null;
}

const areaWord = (l: string, plural = false) =>
  (l === "nta" ? "neighborhood" : l === "zip" ? "ZIP code" : "tract") + (plural ? "s" : "");

/**
 * Moves the view. `fresh` marks a new question: the view is replaced, not patched (lib/viewState),
 * and any answer still on its way for an older question is dropped.
 */
export type Nav = (patch: Partial<ViewSearch>, opts?: { push?: boolean; fresh?: boolean }) => void;

type Place = NonNullable<Parsed["place"]>;

/** An owner network's lots (/?net=): the rings are the answer, so rent stays out of the legend (QA-58). */
const NET_TEXT = { title: "One landlord's lots", sub: "One ring per tax lot, sized by homes" };
const ASP_TEXT = {
  title: "Street cleaning",
  sub: "Green: no cleaning for 18+ hours. Yellow: within 18 hours. Red: cleaning now",
};
const RESTROOM_TEXT = { title: "Public restrooms", sub: "Teal: open now. Yellow: can't tell. Gray: closed now" };
const LIVE_TEXT = { title: "Live traffic cameras", sub: "Click a ring to watch it" };
const CAM_TEXT = { title: "License-plate readers", sub: "One dot per reader, from OpenStreetMap" };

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

export function Workspace({
  boot,
  search,
  nav: navProp,
  handoff,
}: {
  boot: Boot;
  search: ViewSearch;
  nav: Nav;
  handoff?: boolean;
}) {
  // A question asked from the guide opens as the answer on its own (simple, ADR 0029). Moving the
  // quiet map behind the guide is not a question, and "Explore the data" says which it wants.
  const guideRef = useRef(false);
  const fromGuide = (patch: Partial<ViewSearch>) =>
    guideRef.current &&
    !("explore" in patch) &&
    Object.keys(patch).some((k) => k !== "z" && k !== "pitch" && k !== "bearing");
  // A question handed over from another page (lib/handoff) answers in place of the hand-off entry,
  // so Back returns to the page it was typed on, not to an empty home page in between.
  const handing = useRef(false);
  const navUrl = useCallback<Nav>(
    (patch, opts) => {
      const step = Object.keys(patch).some((k) => k !== "z" && k !== "pitch" && k !== "bearing");
      const o = handing.current && step && opts?.push ? { ...opts, push: false } : opts;
      if (step) handing.current = false;
      navProp(fromGuide(patch) ? { ...patch, simple: true } : patch, o);
    },
    [navProp],
  );
  // Ask: questions the local parser can't read go to the server; the answer is a view plus a
  // headline whose slots are filled here, from what the map draws. The card belongs to one
  // question (askFor): when the URL's question is another, the card goes, and a request still
  // running for it is aborted, so a late answer never lands on a newer question.
  const [ask, setAsk] = useState<AskState | null>(null);
  // What a panel answer draws (lib/answerPaint): set by the panel while it shows.
  const [paintRaw, setPaint] = useState<AnswerPaint | null>(null);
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
  const nav = useCallback<Nav>(
    (patch, opts) => {
      if (opts?.fresh) {
        askCtl.current?.abort();
        askFor.current = undefined;
        setAsk(null);
        setBuilding(null);
      }
      if (patch.sel?.length || patch.focus) setHere(null);
      navUrl(patch, opts);
    },
    [navUrl],
  );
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
          const [ids, cur, base] = await Promise.all([
            loadIds(entry.ids),
            loadCube(curPath),
            basePath ? loadCube(basePath) : undefined,
          ]);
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
  const level0 =
    !search.rail &&
    search.sel.length === 0 &&
    !search.q &&
    !search.focus &&
    !search.steps.length &&
    search.layers.join() === "rent,boro";

  // The level the map is drawn at: a measure published by ZIP (311) is clicked as a ZIP, not as the
  // tract the rent layer would use. Set below, once the measure's frame is known.
  const shownLevel = useRef<string | undefined>(undefined);
  const select = useCallback(
    (id: string | null, how: "map" | "list" | "search" = "map", add = false, question?: Partial<ViewSearch>) => {
      if (!id)
        return add
          ? undefined
          : nav({ sel: [], ...(search.query?.op === "profile" ? { query: undefined } : {}) }, { push: true });
      // Shift-click: add the area to a comparison (up to four), or take it out again.
      if (add && !id.startsWith("nycha:")) {
        const key = `${shownLevel.current ?? r?.info.level ?? "tract"}:${id}`;
        const same = search.sel.filter((x) => x.split(":")[0] === key.split(":")[0]);
        return nav(
          { sel: same.includes(key) ? same.filter((x) => x !== key) : [...same, key].slice(-4) },
          { push: true },
        );
      }
      if (id.startsWith("nycha:")) return nav({ sel: [id] }, { push: true });
      // A searched tract is a new question: the view starts over at the tract level.
      if (question) nav({ ...question, level: "tract", sel: [`tract:${id}`] }, { push: true, fresh: true });
      else {
        const lv = shownLevel.current ?? r?.info.level ?? "tract";
        // An open profile follows the selection: "this tract" is whichever tract is picked. Any other
        // panel answered a question about other places, so a click on the map moves the subject to
        // the clicked place and the panel goes with it, rather than describing something else.
        const follow =
          search.query?.op === "profile" && (lv === "tract" || lv === "nta" || lv === "zip")
            ? { query: profileQuery({ kind: lv, id }) }
            : search.query && how === "map"
              ? { query: undefined, q: undefined }
              : {};
        // The panel reads the place at the map's level, so a ZIP clicked on a ZIP map moves the view there.
        const level =
          lv !== r?.info.level && (lv === "tract" || lv === "nta" || lv === "zip")
            ? { level: lv as "tract" | "nta" | "zip" }
            : {};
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
  const inside = useMemo(
    () => (focus && places ? tractsIn(focus, places) : undefined),
    [focus?.kind, focus?.id, places],
  );
  const selNta = sel?.kind === "nta" ? sel.id : undefined;
  const selInside = useMemo(
    () => (selNta && places ? tractsIn({ kind: "nta", id: selNta }, places) : undefined),
    [selNta, places],
  );
  const setFocus = useCallback(
    (f: string | undefined, _how: "search" | "list" = "search", question?: Partial<ViewSearch>) => {
      // A question keeps its own level ("cheapest neighborhood in Manhattan" ranks neighborhoods, QA-57).
      if (question)
        nav({ ...question, focus: f, sel: [], level: question.level ?? "tract" }, { push: true, fresh: true });
      else
        nav(
          { focus: f, sel: [], ...(f && r?.info.level !== "tract" ? { level: "tract" as const } : {}) },
          { push: true },
        );
      const ff = parseFocus(f, places);
      if (ff?.bbox) stage.current?.fitBox(ff.bbox);
    },
    [nav, places, r?.info.level],
  );
  // Stacked questions: a named set and the tracts the last step relates to it.
  const { measure, set: setId } = activeMeasure(search.steps);
  const setManifest = boot.datasets.nycha;
  const setFile = useAsync(setId && setManifest ? () => loadSet(setManifest) : null, [
    setId,
    setManifest?.version,
  ]).data;
  const stepTracts = useMemo(
    () => (measure && setFile && fr ? tractsFor(setFile, measure.rel, fr.ids) : undefined),
    [measure?.rel, setFile, fr],
  );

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
  const primaryDs = !search.layers.includes("rent")
    ? search.layers.find((l) => LAYER_INFO[l]?.overlay && boot.root.datasets[l])
    : undefined;
  const evf = useAsync(
    // A dataset has its own years: the asked year, else its latest full year (not rent's).
    primaryDs && r
      ? async () => {
          const m = await loadManifest(boot.root, boot.datasets, primaryDs);
          return m
            ? eventFrame(
                m,
                search.year ?? 9999,
                search.cat,
                search.lens === "change" ? search.from : undefined,
                joinView ? search.level : undefined,
              )
            : undefined;
        }
      : null,
    [primaryDs, search.year, search.cat, search.lens, search.from, joinView ? search.level : ""],
  ).data;
  // A panel whose number isn't the dataset's count (a rank per resident) draws its own map over it.
  const paintOver = paintOverDataset(!!search.query, paintRaw);
  const evRaw = !paintOver && primaryDs && evf?.dataset === primaryDs && frameFits(evf, search.cat) ? evf : undefined;
  // Colored on classes cut from the areas in view (the focused place, else the city): lib/countScale.
  const evFrame = useMemo(
    () => (evRaw ? fitCounts(evRaw, withinAt(evRaw.level, inside, places)) : undefined),
    [evRaw, inside, places],
  );
  shownLevel.current = evFrame?.level ?? r?.info.level;
  const paint = search.query && !evRaw ? paintRaw : null;
  // A dataset asked beside rent ("rent and crime in Bushwick"): rent colors the map, the dataset's rings
  // sit on it, and the panel answers both, so its counts load too.
  const withDs = search.layers.includes("rent")
    ? search.layers.find((l) => l !== "rent" && l !== "boro" && LAYER_INFO[l]?.overlay && boot.root.datasets[l])
    : undefined;
  const withFrame = useAsync(
    withDs
      ? async () => {
          const m = await loadManifest(boot.root, boot.datasets, withDs);
          return m ? eventFrame(m, 9999) : undefined;
        }
      : null,
    [withDs],
  ).data;
  // A joined question (ADR 0012): the second dataset picks the tracts, the primary colors them.
  const join = whereStep(search.steps);
  const primarySeries = useMemo<Series | undefined>(() => {
    if (!join) return undefined;
    if (evFrame)
      return {
        level: evFrame.level,
        ids: evFrame.frame.ids,
        values: evFrame.frame.areas.map((a) => a.value),
        kind: "count",
        label: evFrame.unit,
        period: evFrame.period,
      };
    if (primaryDs || !fr || !r) return undefined;
    return {
      level: r.info.level as Series["level"],
      ids: fr.ids,
      values: fr.ids.map((_, i) => metricOf(r, fr, i)),
      kind: "rent",
      label: r.lens === "change" ? "rent change" : "median rent",
    };
  }, [!!join, evFrame, fr, r?.lens, primaryDs]);
  const second = useAsync(
    join && primarySeries ? () => loadSecond(boot, search, join, primarySeries.level, places) : null,
    [join?.dataset, join?.x, primarySeries?.level, search.year, !!places],
  ).data;
  const joined = useMemo(
    () =>
      join && primarySeries && second
        ? joinStats(primarySeries, second, join.cmp, withinAt(primarySeries.level, inside, places))
        : undefined,
    [join?.cmp, primarySeries, second, inside, places],
  );
  const joinLit = joined && join?.cmp !== "vs" ? joined.lit : undefined;
  // The mark (ADR 0019): hex bins for a located count, the margin fade for rent, the two-variable
  // color for a "vs" join, else plain areas.
  const biA = evFrame
    ? `${evFrame.catLabel ? `${evFrame.catLabel.toLowerCase()} ` : ""}${(primaryDs && LAYER_INFO[primaryDs]?.name.toLowerCase()) ?? evFrame.unit}`
    : (primarySeries?.label ?? "");
  const bi = useMemo(
    () =>
      joined && join?.cmp === "vs" && primarySeries && second ? bivariate(joined.pairs, biA, second.label) : undefined,
    [joined, join?.cmp, biA, second?.label],
  );
  const encoding = useEncoding(boot, search, r, fr, evFrame, bi);
  // Cameras asked about alone: the tracts stay uncolored under them, as for NYCHA developments.
  const camOnly =
    search.layers.includes("alpr") && !search.layers.includes("rent") && !evFrame && !paint && !search.steps.length;
  const liveOnly =
    search.layers.includes("trafficcams") &&
    !search.layers.includes("rent") &&
    !evFrame &&
    !paint &&
    !search.steps.length;
  const subwayOnly =
    search.layers.includes("subwaymap") &&
    !search.layers.includes("rent") &&
    !evFrame &&
    !paint &&
    !search.steps.length;
  const restroomsOnly =
    search.layers.includes("restrooms") &&
    !search.layers.some(
      (l) => l === "rent" || l === "alpr" || l === "trafficcams" || l === "asp" || l === "subwaymap",
    ) &&
    !evFrame &&
    !paint &&
    !search.steps.length &&
    !!boot.root.datasets.restrooms;
  // Street cleaning curbs (ADR 0033): the curbs are the question, so the areas under them stay plain.
  const aspOnly =
    search.layers.includes("asp") &&
    !search.layers.includes("rent") &&
    !evFrame &&
    !paint &&
    !search.steps.length &&
    !!boot.root.datasets.asp;
  // License-plate readers: a layer of pins, not areas, so it draws over whatever the map shows.
  const camOn = search.layers.includes("alpr") && !!boot.root.datasets.alpr;
  const cameras = useAsync(
    camOn
      ? async () => {
          const [{ cameraView }, m] = await Promise.all([
            import("../../lib/cameras"),
            loadManifest(boot.root, boot.datasets, "alpr"),
          ]);
          return m?.files?.set ? cameraView(await pubJson<CameraSet>(m.files.set)) : undefined;
        }
      : null,
    [camOn],
  ).data;
  // A DCWP license category asked about ("smoke shops in Bed-Stuy") is a list of places, so its
  // businesses draw as dots and the areas stay plain unless shading is asked for (ADR 0030).
  const pinCat = search.layers[0] === "dcwp" && search.cat && boot.root.datasets.businesses ? search.cat : undefined;
  const [pinShade, setPinShade] = useState(false);
  // Murders or shootings asked about ("where did the murders happen in Bed-Stuy") draw as dots the same way.
  const m0 = search.query?.op === "records" ? search.query.measures[0] : undefined;
  const violenceT =
    m0 && "dataset" in m0 && m0.dataset === "violence" && (m0.cat === "murder" || m0.cat === "shooting")
      ? m0.cat
      : undefined;
  const violenceAt = violenceT ? search.query!.entities : undefined;
  const violenceKey = violenceAt && `${violenceT}:${violenceAt.map((e) => `${e.kind}:${e.id}`).join()}`;
  const violencePinsV = useAsync(
    violenceT && violenceAt
      ? async () => {
          const [{ violenceIn }, { ntasOf, placeName }, { violencePins, placeAsked }] = await Promise.all([
            import("../place/Violence"),
            import("../place/CrimeKinds"),
            import("../../lib/crime"),
          ]);
          const at = placeAsked(violenceAt, search.q, places);
          const d = await violenceIn(boot, violenceT, ntasOf(at, places));
          const name = placeName(at, places);
          return d
            ? violencePins(d.rows, violenceT, name === "the city" ? "citywide" : `in ${name}`, d.from)
            : undefined;
        }
      : null,
    [violenceKey, search.q, !!places],
  ).data;
  const pins0 = useAsync(
    pinCat
      ? async () => {
          const m = await loadManifest(boot.root, boot.datasets, "businesses");
          const f = m?.files;
          if (!f?.index || !f.kinds) return undefined;
          const [{ kindOf, pinView }, index] = await Promise.all([
            import("../../lib/kinds"),
            pubJson<BusinessIndex>(f.index),
          ]);
          const k = kindOf(index.kinds, pinCat);
          return k ? pinView(k[1], await pubJson<KindRow[]>(`${f.kinds}${k[0]}.json`)) : undefined;
        }
      : null,
    [pinCat],
  ).data;
  const pins = pinCat ? pins0 : violenceAt ? violencePinsV : undefined;
  const pinsOn = (!!pinCat || !!violenceAt) && !!pins;
  // NYC DOT's live traffic cameras: read from DOT through this site when the layer is on.
  const liveOn = search.layers.includes("trafficcams");
  const live = useAsync(
    liveOn
      ? async () => {
          const r = await fetch(LIVE_PATH);
          if (!r.ok) throw new Error("NYC DOT's cameras didn't answer");
          return (await r.json()) as TrafficCamsFile;
        }
      : null,
    [liveOn],
  );
  // The Subway layer: the subway set's map file (lines and stations), drawn over whatever the map shows.
  const subwayOn = search.layers.includes("subwaymap");
  const subwayMap = useAsync(
    subwayOn
      ? async () => {
          const m = await loadManifest(boot.root, boot.datasets, "subwayfacts");
          if (!m?.files?.map) throw new Error("no subway map in this build");
          return pubJson<SubwayMapFile>(m.files.map);
        }
      : null,
    [subwayOn],
  );
  const working = joinLit ?? inside ?? stepTracts;
  // Several measures lined up in one place (ADR 0028): small maps take the stage, the panel says how they pair.
  const several = measuresOf(search.query);
  const [stack, setStack] = useState<StackView | null>(null);
  const severalAt = several
    ? (search.focus ??
      (search.query!.entities[0] && search.query!.entities[0].kind === "nta"
        ? `nta:${search.query!.entities[0].id}`
        : undefined))
    : undefined;
  // Brushing and list hover in the dossier light areas on the map.
  const [highlight, setHighlight] = useState<Set<string> | null>(null);
  const [listHover, setListHover] = useState<string | null>(null);
  // Superlative questions: the ten highest or lowest tracts (inside the focus, if any) are lit.
  // A dataset drawn by neighborhood or ZIP code is ranked at its own level; a focus becomes the
  // areas at that level that its tracts fall in.
  const evWorking = useMemo(
    () => (evFrame && !joinLit ? withinAt(evFrame.level, working, places) : working),
    [evFrame?.level, working, joinLit, places],
  );
  // Ranks of counts are per 1,000 residents or homes (lib/rates, loaded with the first rank).
  const rates = useAsync(
    search.rank && evFrame && boot.root.datasets.acs
      ? async () => {
          const m = await import("../../lib/rates");
          const acs = await m.loadAcs(boot);
          return acs ? { acs, m } : null;
        }
      : null,
    [!!search.rank && !!evFrame],
  ).data;
  const rankPer = search.rank && evFrame && rates ? rates.m.perFor(domainOfId(evFrame.dataset)) : undefined;
  // Per resident, a place whose rate dwarfs every other's (repeat reports from one spot) is set
  // apart from the ranking and named under it (lib/rates setApart).
  const rankedAll = useMemo(():
    | {
        rows: { id: string; v: number | null; n?: number; per?: string; capped?: boolean }[];
        apart?: { id: string; v: number; n: number }[];
      }
    | undefined => {
    if (search.rank && evFrame) {
      // Areas the quality step held (a pileup, a burst) stay drawn but are not ranked (ADR 0019);
      // a source too coarse for this level (county records on five tracts) is not ranked at all.
      if (!evFrame.rankable) return { rows: [] };
      const xs = evFrame.frame.ids
        .map((id, i) => ({ id, v: inRank(evFrame.frame.areas[i]!) ? evFrame.frame.areas[i]!.value : null }))
        .filter(
          (x): x is { id: string; v: number } =>
            x.v != null && x.v > 0 && (!evWorking || evWorking.has(x.id)) && rankablePlace(evFrame.level, x.id, ntaOf),
        );
      // Per resident, ranked by the rate the list shows (Ask audit: a list ordered by a weighed score
      // but showing the plain rate read as unsorted). Places too small to carry a rate are left out
      // (lib/rates), and one that dwarfs the rest is set apart under the list.
      if (rates && rankPer) {
        const all = rates.m.ratesPer(rates.acs, evFrame.level, rankPer, xs);
        const { kept, apart } = search.rank === "top" ? rates.m.setApart(all) : { kept: all, apart: [] };
        const rows = rankTop(
          kept.map(({ id, v, n }) => ({ id, v, n, per: rankPer })),
          search.rank,
        ).rows;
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
    const xs = fr.ids.flatMap((id, i) => {
      const v = metricOf(r, fr, i),
        a = fr.areas[i]!;
      return v != null &&
        inRank(a) &&
        rankablePlace(r.info.level, id, ntaOf) &&
        (!within || within.has(id)) &&
        (r.lens !== "change" || a.clear)
        ? [{ id, v, capped: r.lens === "amount" && a.top }]
        : [];
    });
    return { rows: rankTop(xs, search.rank).rows };
  }, [search.rank, fr, inside, r?.lens, r?.info.level, evFrame, evWorking, rates, rankPer, places]);
  const ranked = rankedAll?.rows;
  useEffect(() => {
    const compared = search.sel.length >= 2 ? search.sel.map((x) => x.split(":")[1]!) : null;
    setHighlight(compared ? new Set(compared) : ranked ? new Set(ranked.map((x) => x.id)) : null);
  }, [search.focus, search.sel.join(), r?.year, r?.lens, ranked]);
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
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]);
    stage.current?.fitBox([
      Math.min(...xs) - 0.01,
      Math.min(...ys) - 0.008,
      Math.max(...xs) + 0.01,
      Math.max(...ys) + 0.008,
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rankedKey, places]);

  // One plain sentence saying what the map shows right now, and the legend keys for it.
  const per = r ? (r.info.entry.periods[r.year] ?? String(r.year)) : "";
  const measureWord =
    r?.lens === "change" ? `rent change since ${r.info.entry.periods[r.from] ?? r.from}` : `median rent, ${per}`;
  // A chosen category says which part, so the dataset's ", day and night" would repeat it.
  const dsName = primaryDs ? LAYER_INFO[primaryDs]?.name : undefined;
  const evName = evFrame?.catLabel ? dsName?.replace(/, day and night$/, "") : dsName;
  const areaWords = r?.info.level === "nta" ? "neighborhoods" : r?.info.level === "zip" ? "ZIP codes" : "tracts";
  const joinName = join ? (join.dataset === "rent" ? "rent" : (LAYER_INFO[join.dataset]?.name ?? join.dataset)) : "";
  const primaryWord =
    evFrame && evName
      ? `${lowerName(evName)}${evFrame.catLabel ? ` (${lowerName(evFrame.catLabel)})` : ""}, ${evFrame.period}`
      : measureWord;
  // A mostly empty map says so in words: blank tracts read as missing data, not as none.
  const share = evFrame && !evFrame.change ? anyShare(evFrame, withinAt(evFrame.level, inside, places)) : undefined;
  const areaPl = evFrame?.level === "nta" ? "neighborhoods" : evFrame?.level === "zip" ? "ZIP codes" : "tracts";
  const emptyWords = evFrame?.before
    ? `No records for ${evFrame.year}. Data starts ${evFrame.before}.`
    : !share || !share.of
      ? undefined
      : share.any === 0
        ? `None anywhere here: every one of the ${share.of.toLocaleString("en-US")} ${areaPl} has 0.`
        : share.any / share.of < 0.4
          ? `${share.any.toLocaleString("en-US")} of ${share.of.toLocaleString("en-US")} ${areaPl} have any. Gray is 0.`
          : undefined;
  // Dots alone: the caption and legend are about the dots, not a tract shading that isn't drawn (QA-167).
  const pinsAlone = pinsOn && (!pinShade || !evRaw);
  const caption = !r
    ? undefined
    : pinsAlone
      ? (pins!.caption ?? `${pins!.label}: one dot per business, bright if licensed now.`)
      : several && stack
        ? `${stack.measures.length} measures, by tract.${focus ? ` Gray: outside ${focus.name}.` : ""}`
        : restroomsOnly
          ? "Colored for right now. Tap a dot for hours."
          : aspOnly
            ? "Street cleaning by curb, right now."
            : liveOnly && !camOnly
              ? "NYC DOT traffic cameras · live still, every 2s"
              : camOnly
                ? "License-plate readers, mapped by OpenStreetMap volunteers. Colored by operator."
                : paint
                  ? paint.kind === "points"
                    ? paint.points.length === 1
                      ? search.simple
                        ? `${paint.title}, ringed on the map.`
                        : `${paint.title}, ${paint.unit}. Rent is grayed under it.`
                      : `${paint.title}: ${paint.unit}. Rent is grayed under them.`
                    : `${[paint.title, ...paint.unit.split(", ").filter((u) => !paint.title.includes(u))].join(", ")}. Lighter is ${paint.high}, darker is ${paint.low}; hatched has no value.`
                  : join && joined
                    ? join.cmp === "vs" && encoding.bi
                      ? `Amber: more ${encoding.bi.a}. Ice: more ${encoding.bi.b}. White: both high${joined.rho != null ? `. Correlation: ${corrWords(joined.rho)}` : ""}.${focus ? ` Gray: outside ${focus.name}.` : ""}`
                      : join.cmp === "vs"
                        ? `${primaryWord} vs ${second?.label ?? lowerName(joinName)}, by ${areaWord(joined.level)}${joined.rho != null ? `: ${corrWords(joined.rho)} correlation` : ""}.${focus ? ` Gray: outside ${focus.name}.` : ""}`
                        : `Lit: ${joined.inN.toLocaleString("en-US")} ${areaWord(joined.level, true)} ${whereLabel(join, joinName)}${focus ? ` in ${focus.name}` : ""}, colored by ${primaryWord}. Gray: every other ${areaWord(joined.level)}.`
                    : measure && stepTracts
                      ? `${stepTracts.size.toLocaleString("en-US")} tracts ${measure.rel === "inside" ? "mostly NYCHA land" : measure.rel === "outside" ? "over 800 m from NYCHA" : "within 400 m of NYCHA"}, by ${primaryWord}. Blue: NYCHA.`
                      : evFrame && evName && encoding.dots
                        ? `${evName}${evFrame.catLabel ? ` (${lowerName(evFrame.catLabel)})` : ""}, ${evFrame.period}: one dot where each one is${focus ? "" : `, ${encoding.dots.total.toLocaleString("en-US")} in all`}. Bigger dot: several at one address.${focus ? ` Gray: outside ${focus.name}.` : ""}`
                        : evFrame && evName
                          ? `${evName}${evFrame.catLabel ? ` (${lowerName(evFrame.catLabel)})` : ""}, ${evFrame.period}: ${evFrame.change ? `change since ${evFrame.change.fromPeriod}` : "count"} per ${encoding.hex ? `${encoding.hex.width} m hexagon` : evFrame.level === "nta" ? "neighborhood" : evFrame.level === "zip" ? "ZIP code" : "census tract"}.${ranked ? ` Outlined: the ${ranked.length} ${evFrame.level === "nta" ? "neighborhoods" : evFrame.level === "zip" ? "ZIP codes" : "tracts"} with the ${search.rank === "top" ? "most" : "fewest"}.` : ""}${focus ? ` Gray: outside ${focus.name}.` : ""}${evFrame.change ? " Violet fell, amber rose; dotted is within chance." : encoding.hex ? " Equal hexagons: brighter is more." : ` ${emptyWords ?? "Darker blue is fewer, lighter is more."}`}`
                          : search.steps.some((x) => x.kind === "set")
                            ? `Blue: NYCHA's ${Object.keys(setFile?.items ?? {}).length || ""} public housing developments.`
                            : ranked && focus
                              ? `Outlined: ${search.rank === "top" ? "top" : "bottom"} ${ranked.length} ${areaWords} by ${r.lens === "change" ? "rent change" : "rent"} in ${focus.name}.`
                              : ranked
                                ? `Outlined: ${search.rank === "top" ? "top" : "bottom"} ${ranked.length} ${areaWords} by ${r.lens === "change" ? "rent change" : "rent"}.`
                                : focus && inside
                                  ? // "Who lives in Astoria": the map is plain, so the caption names the place only (QA-172).
                                    search.q &&
                                    PEOPLE_RE.test(search.q) &&
                                    !search.query &&
                                    search.layers.join() === "rent,boro"
                                    ? `Outlined: ${focus.name}.`
                                    : `${focus.name}: ${inside.size} tracts, by ${measureWord}.`
                                  : undefined;
  const keys: LegendKey[] = [];
  if (search.steps.some((x) => x.kind === "set")) keys.push({ kind: "set", label: "NYCHA development" });
  if (working) keys.push({ kind: "gray", label: "Outside your question" });
  if (ranked) keys.push({ kind: "outline", label: `${search.rank === "top" ? "Highest" : "Lowest"} ${ranked.length}` });
  // The cameras are pins with their own key on the map, never rings.
  const ov = search.layers.find(
    (l) => l !== "alpr" && LAYER_INFO[l]?.overlay && boot.root.datasets[LAYER_INFO[l]!.dataset!],
  );
  if (ov && !evFrame && paint?.kind !== "areas")
    keys.push({ kind: "rings", label: `${LAYER_INFO[ov]!.name}, sized by count` });
  const netView = !!search.net && !search.query;
  const neutralView =
    (search.steps.some((x) => x.kind === "set") && !search.steps.some((x) => x.kind === "measure")) || netView;
  // Until the frame loads, both rent keys hold their line (unseen), so the timeline under the
  // legend does not jump when they appear (CLS).
  const pending = !fr;
  if (
    !neutralView &&
    !several &&
    !camOnly &&
    !liveOnly &&
    !aspOnly &&
    !restroomsOnly &&
    !evFrame &&
    !paint &&
    (pending || fr.areas.some((a) => a.top))
  )
    keys.push({ kind: "lines", label: "Lined: top-coded, the true median is above the survey's cap", pending });
  if (
    !neutralView &&
    !several &&
    !camOnly &&
    !liveOnly &&
    !aspOnly &&
    !restroomsOnly &&
    !evFrame &&
    !paint &&
    (pending || fr.areas.some((a) => a.k === -1))
  )
    keys.push({ kind: "hatch", label: "Hatched: no estimate (too few renters, or a park or airport)", pending });

  const found = search.q ? (boot.found ?? []).find((f) => f.text === search.q) : undefined;
  const askedRef = useRef<{ q: string; how: { route: string; models: string[]; cost: number } } | null>(null);
  // The shared question pool, read after each answer (never on the first view).
  const [pool, setPool] = useState<PoolStatus | undefined>(undefined);
  // The home view (/compare) ships separately; building questions route there once it exists.
  const routes = useRouter().routesByPath as unknown as Record<string, unknown>;
  // An address lands on its building: the building page when building records are published and the
  // address has a tax lot; otherwise an address card over the tract it sits in, never a bare tract.
  const landAddress = (
    p: { id: string; name: string; center: [number, number]; bin?: string; bbl?: string },
    q?: string,
  ) => {
    const toTract = () => {
      // One step in history: the question, the address and its tract, as a fresh view.
      const asked = q ?? p.name;
      // From our index the tract is known; from GeoSearch, read it off the map under the pin.
      if (/^\d{11}$/.test(p.id)) {
        nav({ q: asked, level: "tract", sel: [`tract:${p.id}`] }, { push: true, fresh: true });
        void stage.current?.areaAt(p.center[0], p.center[1]);
      } else {
        nav({ q: asked, level: "tract" }, { push: true, fresh: true });
        void stage.current
          ?.areaAt(p.center[0], p.center[1])
          .then((id) => id && navUrl({ sel: [`tract:${id}`] }, { push: false }));
      }
      // The map goes to the spot itself, a corner or an address with no tax lot, not just its tract's
      // outline on the whole city (QA-276).
      stage.current?.fly(p.center, 16, "place");
      // After the fresh navigation, which clears the last address card.
      setBuilding({ label: p.name, ...(q ? { q } : {}) });
    };
    // Only when building pages are published, so the page never says "not built yet".
    if (!boot.root.datasets.buildings || !("/b/$bbl" in routes)) return toTract();
    // The address as picked goes along: the page names the building by it when the lot is listed under another.
    const open = (bbl: string | undefined) =>
      bbl ? pageLoad(`/b/${bbl}?a=${encodeURIComponent(p.name)}#home-report`, handing.current) : toTract();
    if (p.bbl) return open(p.bbl);
    // Returned, so a handed-over search keeps "Searching…" up until the building page is on its way.
    if (p.bin) return bblForBin(boot, p.bin).then(open, toTract);
    toTract();
  };
  // A sentence with one address in it ("is 1 Stuyvesant Oval a good building?") that nothing local
  // answers still lands on the address, rather than on a model guess about the whole city.
  const addressFallback = useCallback(
    async (q: string, signal: AbortSignal) => {
      const { addressesIn } = await import("../../lib/askLocal");
      const [a, more] = addressesIn(q);
      if (!a || more) return false;
      const hit = await fetch(`/api/v1/search?v=2&q=${encodeURIComponent(a)}`, { signal })
        .then((r) => (r.ok ? (r.json() as Promise<{ data?: AddressHit[] }>) : { data: [] }))
        .then(
          (j) => j.data?.[0],
          () => undefined,
        );
      if (!hit || signal.aborted) return false;
      askCtl.current = null;
      trackQuestion("address", "[address]", hit.tract ? `tract:${hit.tract}` : undefined);
      void landAddress(
        { id: hit.tract ?? "", name: hit.label, center: [hit.lon, hit.lat], ...(hit.bin ? { bin: hit.bin } : {}) },
        q,
      );
      return true;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [boot, routes, nav],
  );
  // The model path: the Ask Worker decides, compiles and streams its steps.
  // The view goes with a follow-up, and with "my neighborhood" or "here" when a place is selected,
  // so the model reads which place is meant.
  const runAskRef = useRef<((q: string, deep?: boolean, turnstile?: string, via?: AskVia) => void) | null>(null);
  // `kept`: a built-in answer already on screen for a follow-up; when the models can't add to it (the
  // daily limit, no plan, an error), that answer stays, with no card over it, so a follow-up never dead-ends.
  const askModel = useCallback(
    (q: string, deep = false, turnstile?: string, via: AskVia = "typed", from: ViewSearch = search, kept = false) => {
      askCtl.current?.abort();
      if (deep && !turnstile) track("deep");
      const ctl = (askCtl.current = new AbortController());
      askFor.current = q;
      setAsk({ status: "asking", q, deep, steps: [] });
      const onStep = (text: string) => {
        if (!ctl.signal.aborted)
          setAsk((a) => (a?.status === "asking" && a.q === q ? { ...a, steps: [...a.steps, text] } : a));
      };
      // The view the question was asked from goes with a follow-up or a "here", so the model reads which place is meant.
      askQuestion(
        q,
        (from.q || (/\b(my|this|here|our|nearby|near me)\b/i.test(q) && (from.sel.length || from.focus))) && !deep
          ? serializeSearch(from)
          : {},
        ctl.signal,
        deep,
        onStep,
        turnstile,
        turnstile ? "retry" : via,
      )
        .then((a) => {
          if (ctl.signal.aborted) return;
          void loadPool(ctl.signal).then((p) => {
            if (p) setPool(p);
          });
          if (kept && (a.refusal || a.how.route === "fallback")) {
            askFor.current = undefined;
            setAsk(null);
            return;
          }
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
            const both =
              next.sel.length > 1 && places
                ? next.sel
                    .map((x) => {
                      const [kind, id] = x.split(":") as [string, string];
                      const n = kind === "nta" ? places.nta[id] : undefined,
                        t = kind === "tract" ? places.tract[id] : undefined;
                      return n
                        ? ([n[2], n[3]] as const)
                        : t
                          ? ([t[3], t[4]] as const)
                          : kind === "zip"
                            ? places.zip?.[id]
                            : undefined;
                    })
                    .filter((x): x is readonly [number, number] => !!x)
                : [];
            if (f?.bbox && !next.rank) stage.current?.fitBox(f.bbox);
            else if (both.length > 1) {
              const xs = both.map((x) => x[0]),
                ys = both.map((x) => x[1]);
              stage.current?.fitBox([
                Math.min(...xs) - 0.03,
                Math.min(...ys) - 0.025,
                Math.max(...xs) + 0.03,
                Math.max(...ys) + 0.025,
              ]);
            } else if (tr) stage.current?.fly([tr[3], tr[4]], 13.3, "place");
          }
          // No dead ends: when Ask couldn't plan a view, offer the closest question the app answers
          // from its own data (lib/askShapes), named by the model or by the question's words, with
          // the place asked about or on screen. Never about a person.
          if ((a.refusal || a.how.route === "fallback") && a.refusal !== "private_person" && !deep) {
            void Promise.all([
              import("../../lib/askShapes"),
              import("../../lib/parse"),
              import("../../lib/namedPlaces"),
            ]).then(async ([{ closestShape, isShape }, { parseQuestion, trailingPlace }, names]) => {
              if (ctl.signal.aborted) return;
              const asked = parseQuestion(q, places).place;
              const shown = from.sel.length === 1 ? parseFocus(from.sel[0], places) : parseFocus(from.focus, places);
              const area = (p?: { kind: string; name: string }) =>
                p && (p.kind === "nta" || p.kind === "borough") ? p.name : undefined;
              // A place known by its name ("dog parks near Stuyvesant Town"): its neighborhood, framed on the
              // map, so an answer Ask can't write (the daily limit, a subject the data lacks) still lands
              // somewhere, with the closest question about that neighborhood to click (QA-249).
              // Named at the end, mid-sentence ("meeting a friend at Grand Central tonight, …"), or as the
              // whole question ("Brooklyn Bridge"). A name that holds the area's ("Brooklyn Bridge" holds
              // "Brooklyn") is the place meant, not the area (QA-275).
              const tail = places ? trailingPlace(q) : undefined;
              const index = places ? await names.loadNames(boot).catch(() => undefined) : undefined;
              const whole = q.replace(/[?.!\s]+$/, "");
              const found = index
                ? ((tail ? names.findLeading(tail.name, index) : undefined) ??
                  names.namedPlaceOf(q, index) ??
                  (whole.split(/\s+/).length <= 4 ? names.findLeading(whole, index) : undefined))
                : undefined;
              const hoodName = area(asked)?.toLowerCase();
              const lead =
                found &&
                (!hoodName || (found.name.length > hoodName.length && found.name.toLowerCase().includes(hoodName)))
                  ? found
                  : undefined;
              const tract =
                lead && places ? await names.tractOfName(lead.place, boot, places).catch(() => undefined) : undefined;
              const hoodId = tract ? places?.tract[tract]?.[1] : undefined;
              const hood = hoodId ? places?.nta[hoodId] : undefined;
              if (ctl.signal.aborted) return;
              if (lead) stage.current?.fly([lead.place.x, lead.place.y], 14, "place");
              else if (asked && "center" in asked && asked.center && (asked.kind === "nta" || asked.kind === "tract"))
                stage.current?.fly(asked.center as [number, number], 13.3, "place");
              const place =
                (lead ? undefined : area(asked)) ??
                hood?.[0].replace(/\s*\(.*\)$/, "") ??
                (/\b(my|this|here|our|around here|nearby)\b/i.test(q) ? area(shown) : undefined);
              // With nothing closer ("dog parks near Stuy Town"), the place's own profile, which always answers (QA-249).
              const closest =
                a.followups.find((f) => isShape(f) && (!place || f.toLowerCase().includes(place.toLowerCase()))) ??
                closestShape(q, place) ??
                (place ? `everything about ${place}` : undefined);
              // Offered, never swapped in: the question stays as typed, the answer says plainly what
              // Ask can't do, and the closest question it can answer is the first thing to click (QA-173, QA-174).
              const done =
                closest && closest.toLowerCase() !== q.toLowerCase()
                  ? { ...a, followups: [closest, ...a.followups.filter((f) => f !== closest)].slice(0, 3) }
                  : a;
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
          if (kept) {
            askFor.current = undefined;
            setAsk(null);
          } else if (e instanceof ChallengeError) setAsk({ status: "checking", q, deep, sitekey: e.sitekey });
          else setAsk({ status: "error", q, error: e instanceof Error ? e.message : "Ask failed" });
        });
    },
    [navUrl, search, places],
  );
  const runAsk = useCallback(
    (q: string, deep = false, turnstile?: string, via: AskVia = "typed") => {
      runAskRef.current = runAsk;
      askCtl.current?.abort();
      if (turnstile) return askModel(q, deep, turnstile, via);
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
      const ctx = here && aboutPage(q, here, places) ? { ...from, sel: [here.ref], focus: undefined } : from;
      const ctl = (askCtl.current = new AbortController());
      askFor.current = q;
      const onStep = (text: string) => {
        if (!ctl.signal.aborted) setAsk({ status: "asking", q, deep, steps: [text] });
      };
      // The map's reading of a panel answer loads beside the answer (lib/queryView).
      const qv = import("../../lib/queryView");
      void import("../../lib/askLocal")
        .then(({ localRoute }) =>
          localRoute(q, {
            search: ctx,
            boot,
            building: building?.bbl ?? (ctx !== from ? lot : undefined),
            buildingName: building?.bbl ? building.label : ctx !== from && lot ? here?.label : undefined,
            about: !building?.bbl && ctx !== from && !!lot,
            routes,
            signal: ctl.signal,
            onStep,
          }),
        )
        .catch(() => undefined)
        .then(async (r) => {
          if (ctl.signal.aborted) return;
          // A follow-up whose added words the built-in answer doesn't read ("…, at night", "why …")
          // would come back as the answer already on screen: the models answer it with those words.
          // The built-in answer stays on screen meanwhile, and stays if they can't (the daily limit).
          const same =
            r?.kind === "query" &&
            !!from.query &&
            from.q !== q &&
            following.current === q &&
            JSON.stringify(serializeQuery(r.query)) === JSON.stringify(serializeQuery(from.query));
          // A year, an hour or "is that normal" the built-in answer already speaks to (it names its
          // year, says crime has no by-hour figure, and sets the place against the typical one) stays
          // with that answer, so the models can't swap in a view about something else.
          const turn = same
            ? (await import("../../lib/followup")).turnOf(q.slice(q.lastIndexOf(", ") + 2))?.kind
            : undefined;
          if (same && turn !== "time" && turn !== "hour" && turn !== "normal") {
            const { viewOfQuery } = await qv;
            if (ctl.signal.aborted) return;
            navUrl({ ...viewOfQuery(r.query, boot.root.datasets), query: r.query, q }, { push: false, fresh: true });
            return askModel(q, deep, turnstile, via, ctx, true);
          }
          if (!r) {
            if (await addressFallback(q, ctl.signal).catch(() => false)) return;
            if (ctl.signal.aborted) return;
            return askModel(q, deep, turnstile, via, ctx);
          }
          // Answered here with no model: it still goes in the question log (ADR 0017).
          trackQuestion("parse", q);
          askFor.current = undefined;
          setAsk(null);
          // The map shows what the panel answers: its places selected, its one dataset drawn.
          if (r.kind === "query") {
            const { viewOfQuery } = await qv;
            if (ctl.signal.aborted) return;
            navUrl({ ...viewOfQuery(r.query, boot.root.datasets), query: r.query, q }, { push: false, fresh: true });
          } else pageLoad(keepSimple ? withSimple(r.href) : r.href, handed0);
        });
    },
    [navUrl, search, building, here, askModel, routes, addressFallback, boot, places],
  );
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
  const selName =
    sel?.kind === "tract" && places?.tract[sel.id]
      ? `${places.tract[sel.id]![0].replace("Census tract", "Tract")}, ${places.nta[places.tract[sel.id]![1]]?.[0] ?? ""}`
      : undefined;
  const askValues = useMemo(
    () =>
      ask?.status === "done" && r
        ? slotValues({
            search,
            r,
            fr,
            ev: evFrame,
            working: evWorking,
            placeName: focus?.name ?? selName,
            places,
            join: joined,
            ...(rankPer && ranked ? { rate: { per: rankPer, rows: ranked } } : {}),
          })
        : {},
    [ask, r, fr, evFrame, working, focus?.name, selName, places, search.rank, joined, rankPer, ranked],
  );
  // The answer's layout and its numbers, from the view on screen (lib/answer.ts).
  const answer = ask?.status === "done" ? ask.answer : undefined;
  const askLayout = answer ? layoutOf(answer) : undefined;
  // A trend answer reads every year of the drawn cube (one more fetch, only for that layout).
  const evSrc = askLayout === "trend" ? evFrame?.src : undefined;
  const evTrend = useAsync(
    evSrc
      ? async () => {
          const [ids, cube] = await Promise.all([loadIds(evSrc.ids), loadCube(evSrc.series)]);
          return yearlyTotals(cube, ids, evWorking, evSrc.scale, NO_VALUE);
        }
      : null,
    [evSrc?.series, evWorking],
  ).data;
  // Places side by side: each selected place as ids at the level the map draws.
  const compareSets = useMemo(() => {
    if (askLayout !== "compare" || !places || !r) return undefined;
    const lvl = evFrame?.level ?? r.info.level;
    return search.sel
      .map(parseSel)
      .filter((x) => !!x && x.kind !== "nycha")
      .map((x) => {
        const { kind, id } = x!;
        const name = kind === "borough" ? (parseFocus(`borough:${id}`, places)?.name ?? id) : areaName(places, id).name;
        if (kind === lvl) return { id, name, ids: new Set([id]) };
        const tracts =
          kind === "tract"
            ? new Set([id])
            : kind === "nta" || kind === "borough"
              ? tractsIn({ kind, id }, places)
              : undefined;
        return { id, name, ids: withinAt(lvl as "tract" | "nta" | "zip", tracts, places) ?? new Set<string>() };
      });
  }, [askLayout, places, r?.info.level, evFrame?.level, search.sel.join()]);
  const nychaGroups = useMemo(() => {
    // A joined question splits into the areas the second dataset picks and every other area.
    if (join && joined && join.cmp !== "vs") {
      const ids = (primarySeries?.ids ?? []).filter(
        (id) => !joined.lit.has(id) && (!inside || joined.level !== "tract" || inside.has(id)),
      );
      const l = whereLabel(join, second?.label ?? joinName);
      return [
        {
          label: `${areaWord(joined.level, true)[0]!.toUpperCase()}${areaWord(joined.level, true).slice(1)} ${l}`,
          ids: joined.lit,
        },
        { label: `Every other ${areaWord(joined.level)}`, ids: new Set(ids) },
      ];
    }
    if (!measure || !setFile || !fr) return undefined;
    if (measure.rel === "compare")
      return [
        { label: "Near NYCHA", ids: tractsFor(setFile, "around", fr.ids) },
        { label: "Away from NYCHA", ids: tractsFor(setFile, "outside", fr.ids) },
      ];
    if (!stepTracts) return undefined;
    const rest = new Set(fr.ids.filter((id) => !stepTracts.has(id)));
    const lit =
      measure.rel === "inside" ? "Inside NYCHA" : measure.rel === "outside" ? "Away from NYCHA" : "Near NYCHA";
    return [
      { label: lit, ids: stepTracts },
      { label: "Every other tract", ids: rest },
    ];
  }, [measure?.rel, setFile, fr, stepTracts, join?.cmp, joined, primarySeries, second?.label, inside]);
  const borough = useMemo(() => boroughOf(focus, places), [focus?.id, places]);
  const askBody0 = useMemo(
    () =>
      answer && askLayout && r
        ? bodyData(askLayout, {
            search,
            r,
            fr,
            ev: evFrame,
            working: evWorking,
            placeName: focus?.name ?? selName,
            places,
            ranked,
            rankApart: rankedAll?.apart,
            rankPer,
            groups: nychaGroups,
            borough,
            trend: evTrend,
            rentTrend: focusTrend,
            compare: compareSets,
            join:
              joined && primarySeries && second
                ? { pairs: joined.pairs, rho: joined.rho, level: joined.level, a: primarySeries, b: second }
                : undefined,
          })
        : undefined,
    [
      answer,
      askLayout,
      r,
      fr,
      evFrame,
      working,
      focus?.name,
      selName,
      places,
      ranked,
      nychaGroups,
      borough,
      joined,
      primarySeries,
      second,
      evTrend,
      focusTrend,
      compareSets,
    ],
  );
  // A ranking asked with people in it ("noise complaints … by ethnic demographic"): each place's
  // census mix beside its measure, as facts with their margins. The ranking stays the measure's.
  const peopleMix = useMemo((): Record<string, string> | undefined => {
    const q = answer?.q ?? search.q ?? "";
    if (!ranked?.length || !PEOPLE_RE.test(q) || !rates?.acs || !evFrame) return undefined;
    const level = rates.acs[evFrame.level as "tract" | "nta" | "zip"];
    if (!level) return undefined;
    const mix = Object.fromEntries(
      ranked.slice(0, 10).flatMap((x) => {
        const l = mixLine(rates.acs, level[x.id]);
        return l ? [[x.id, l]] : [];
      }),
    );
    return Object.keys(mix).length ? mix : undefined;
  }, [ranked, answer?.q, search.q, rates, evFrame?.level]);
  const askBody = useMemo(
    () => (askBody0?.kind === "podium" && peopleMix ? { ...askBody0, mix: peopleMix } : askBody0),
    [askBody0, peopleMix],
  );
  const askNext = useMemo((): Next[] => {
    if (!answer) return [];
    if (askLayout === "closest")
      return answer.followups.map((f) => {
        const id = suggestedLayer(f, LAYER_INFO);
        return id
          ? {
              kind: "view" as const,
              label: f,
              patch: { layers: [id, "boro"], cat: undefined, rank: undefined, steps: [] },
            }
          : { kind: "ask" as const, label: f };
      });
    const views = nextViews(search, { placeName: focus?.name, focus, ev: evFrame }).map((v) => ({
      kind: "view" as const,
      ...v,
    }));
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
  const oneLot =
    search.query?.entities.length === 1 && search.query.entities[0]!.kind === "lot"
      ? search.query.entities[0]!.id
      : undefined;
  const where = useMemo(() => {
    if (focus?.name) return focus.name;
    // A one-building answer is about that building, not "New York City" (QA-90).
    if (oneLot)
      return paint?.kind === "points" && paint.title.includes(": ")
        ? paint.title.split(": ").slice(1).join(": ")
        : here?.ref === `bbl:${oneLot}` && here.label
          ? here.label
          : "one building";
    const names = search.sel.map((x) => {
      const [kind, id] = x.split(":") as [string, string];
      if (kind === "tract") {
        const t = places?.tract[id];
        return t ? `${t[0].replace("Census tract", "Tract")}, ${places?.nta[t[1]]?.[0] ?? t[2]}` : undefined;
      }
      if (kind === "nta") return places?.nta[id]?.[0];
      if (kind === "zip") return `ZIP ${id}`;
      if (kind === "borough") return places?.borough[id]?.[0];
      if (kind === "nycha") return "a NYCHA development";
      return undefined;
    });
    return names.every((n) => n) && names.length
      ? placeList(names as string[])
      : names.length
        ? undefined
        : "New York City";
  }, [focus?.name, search.sel.join(), places, oneLot, paint?.title, here]);
  useEffect(() => {
    // Wait for place names rather than record a step labeled with a raw id.
    if (!r || stepKey === "{}" || !where) return;
    // A panel answer names what it answers (its map's title, or its measures), never the rent under it.
    const askedWhat =
      search.query && !primaryDs && !several
        ? ((oneLot && paint?.kind === "points" ? paint.title.split(": ")[0] : paint?.title) ??
          [...new Set(search.query.measures.flatMap((m) => ("dataset" in m ? [m.dataset.split(".")[0]!] : [])))]
            .map((d) => LAYER_INFO[d as keyof typeof LAYER_INFO]?.name ?? (d === "buildings" ? "Building records" : d))
            .join(" + "))
        : "";
    const what = several
      ? `${several.length} measures side by side`
      : askedWhat
        ? askedWhat
        : (primaryDs
            ? `${LAYER_INFO[primaryDs]?.name ?? primaryDs}${search.cat ? ` (${search.cat.replace(/-/g, " ")})` : ""}`
            : search.steps.some((x) => x.kind === "set")
              ? measure
                ? `Rent, ${measure.rel} NYCHA`
                : "NYCHA developments"
              : r.lens === "change"
                ? "Rent change"
                : "Rent") + (join ? `, ${areaWord(search.level, true)} ${whereLabel(join, joinName)}` : "");
    const when = several
      ? "last three full years"
      : primaryDs || askedWhat
        ? search.year
          ? String(search.year)
          : "latest year"
        : per;
    const asked = askedRef.current && askedRef.current.q === search.q ? askedRef.current : null;
    const via = asked ? "ask" : search.q && search.q !== lastQ.current ? "typed" : "menu";
    lastQ.current = search.q;
    recordStep({
      label: [what, where, when].join(" · "),
      ...(search.q ? { q: search.q } : {}),
      via,
      search: questionPart,
      ...(asked ? { ask: asked.how } : {}),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey, where, paint?.title]);

  const addHere =
    !ask && !search.query && focus && primaryDs && !sel ? (
      <Suspense fallback={null}>
        <AddMeasure
          kinds={(evFrame?.categories.length ?? 0) > 1}
          current={search.cat ? { dataset: primaryDs, cat: search.cat } : { dataset: primaryDs }}
          place={focus.name.replace(/\s*\(.*\)$/, "")}
          nav={nav}
        />
      </Suspense>
    ) : null;
  // No timeline under the legend: on a phone its row closes up instead of leaving a gap.
  const noLanes = !!(
    paint ||
    search.simple ||
    camOnly ||
    liveOnly ||
    aspOnly ||
    restroomsOnly ||
    netView ||
    (several && stack)
  );
  const [around, setAround] = useState<AroundAt | null>(null);
  useEffect(() => {
    if (building && search.q !== (building.q ?? building.label)) setBuilding(null);
  }, [search.q]);
  const [sheetFull, setSheetFull] = useState(false);
  // On a phone the key under the map starts short (title, words, ramp) so the map gets the screen.
  const [keyOpen, setKeyOpen] = useState(false);
  // An answer about one building is read, not looked at: on a phone the sheet opens on it, so the
  // verdict comes before the map (QA-86). The map still has the building ringed under it.
  const lotAnswer =
    search.query?.entities.length === 1 && search.query.entities[0]!.kind === "lot"
      ? search.query.entities[0]!.id
      : undefined;
  useEffect(() => {
    if (lotAnswer) setSheetFull(true);
  }, [lotAnswer]);
  // Any other answer opens half up on a phone: its first lines read above the fold and the map it
  // drew stays in view (QA-171). Before, a simple answer opened full and covered its own map.
  useEffect(() => {
    if (search.simple && !lotAnswer) setSheetFull(false);
  }, [search.simple, search.q]);
  const selIndex = useMemo(() => (sel && fr ? fr.ids.indexOf(sel.id) : -1), [sel?.id, fr]);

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
  const askBlank =
    !!ask &&
    (ask.status !== "done" || !Object.keys(ask.answer.search).length) &&
    !paint &&
    !search.query &&
    !search.focus &&
    !search.sel.length &&
    search.layers.join() === "rent,boro";
  // "Who lives in Astoria" is answered by the People here block; there is no map of it, so the map
  // stays plain rather than showing rent nobody asked about (QA-172).
  const peopleAsked = !!search.q && PEOPLE_RE.test(search.q) && !search.query && search.layers.join() === "rent,boro";
  const legendOff =
    askBlank ||
    peopleAsked ||
    pinsAlone ||
    (simple && onePlace) ||
    (simple && !paint && !!search.query && !search.focus && !search.sel.length && search.layers.join() === "rent,boro");
  // The casefile sidebar is gone from the workspace, as clutter: Back
  // undoes one step and the map's chips show what is on it. It opens only when asked for (the
  // "Layers" link, a phone's sheet), for the data catalog and saved cases.
  const hasRail = !!search.rail && !simple;
  // In simple mode an answer about named neighborhoods ("is Astoria noisy at night") frames and
  // outlines them on the map, so the place is plain to see without picking it (QA-128).
  // "The city" an answer is set against (a place verdict: Midtown against the typical neighborhood) is not framed.
  const answerEs =
    simple && !search.focus && search.query ? search.query.entities.filter((e) => e.kind !== "city") : undefined;
  const answerAtKey =
    answerEs?.length && answerEs.length <= 4 && answerEs.every((e) => e.kind === "nta")
      ? `nta:${answerEs.map((e) => e.id).join("+")}`
      : undefined;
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
    if (kept.length) {
      following.current = search.q ?? null;
      setTrail(kept);
    }
  }, []);
  useEffect(() => {
    try {
      if (trail.length && search.q) sessionStorage.setItem(TRAIL_KEY, JSON.stringify({ at: search.q, trail }));
      else sessionStorage.removeItem(TRAIL_KEY);
    } catch {
      /* storage off: the thread lasts until a reload */
    }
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
    if (!search.q) {
      setAbout(undefined);
      return;
    }
    void import("../../lib/followup").then(({ placeOf }) => {
      if (live) setAbout(placeOf(search.q!, places) ?? aboutAt);
    });
    return () => {
      live = false;
    };
  }, [search.q, places, aboutAt]);
  const followUp = useCallback(
    async (text: string) => {
      if (!search.q) return;
      const { followUp: read } = await import("../../lib/followup");
      const f = read(text, { q: search.q, place: about }, places);
      const said =
        ask?.status === "done" && ask.answer.headline ? fillHeadline(ask.answer.headline, askValues) : undefined;
      const was = typedAs(search.q)?.typed;
      setTrail((t) => [...t, { q: search.q!, ...(was ? { typed: was } : {}), ...(said ? { said } : {}), search }]);
      // Read with the question before, shown as typed (lib/typed).
      keepTyped(f.q, text, was ?? search.q);
      following.current = f.q;
      track("followup", "typed", answer?.how.qid);
      dispatchEvent(new CustomEvent(RUN_EVENT, { detail: f.q }));
    },
    [search, about, places, ask, askValues],
  );
  const openAsked = useCallback(
    (i: number) => {
      const it = trail[i];
      if (!it) return;
      following.current = it.search.q ?? null;
      setTrail(trail.slice(0, i));
      nav(it.search, { push: true, fresh: true });
    },
    [trail, nav],
  );
  const followBox =
    search.q && (!ask || ask.status === "done" || ask.status === "error") ? (
      <Suspense fallback={null}>
        <FollowUpBox
          about={about}
          onAsk={(x) => {
            void followUp(x);
          }}
        />
      </Suspense>
    ) : null;
  const shut = false;

  // A bare "/" opens on the guide (ADR 0027): any question, place, setting or explore=1 is the workspace.
  // Moving the quiet map (z, pitch, bearing) keeps the guide, but a link that arrives with a map
  // position is a shared view: it opens the map there (QA re-test 24).
  // Not when this tab showed the guide at this URL (Back, Forward or a reload): that is this visitor's
  // own home page with its map moved, and it opens on the guide as it was (QA-150).
  const sharedAt = useRef(serial.z && !ownEntry() ? serial.z : undefined);
  // Panning it keeps the workspace; "New question" (a bare "/") goes back to the guide.
  if (!serial.z) sharedAt.current = undefined;
  const guide =
    !waiting &&
    !ask &&
    !sharedAt.current &&
    Object.keys(serial).every((k) => k === "z" || k === "pitch" || k === "bearing");
  // A search handed over from a report opens the way a question from the guide does (ADR 0029),
  // as it did when the guide showed behind it; "Searching…" now covers the page instead.
  guideRef.current = guide || waiting;
  // Remember the guide's own URL (its map moves write z), so Back to it opens the guide again (QA-150).
  useEffect(() => {
    if (!guide) return;
    try {
      sessionStorage.setItem(GUIDE_AT, location.search);
    } catch {
      /* storage off: a moved guide map reads as a shared view */
    }
  });

  if (!r)
    return (
      <main {...stylex.props(s.empty)}>
        <h1 {...stylex.props(s.emptyH)}>
          No rent data is published yet.
          {import.meta.env.DEV ? (
            <>
              {" "}
              Run <code>bun pipeline all</code>.
            </>
          ) : (
            " Check back shortly."
          )}
        </h1>
      </main>
    );

  return (
    <div
      {...stylex.props(
        s.app,
        shut ? s.appShut : null,
        level0 || !hasRail ? s.norail : null,
        level0 ? s.onelane : null,
        simple ? s.simple : null,
        guide ? s.guided : null,
      )}
    >
      {waiting ? (
        <div role="status" {...stylex.props(s.waiting)}>
          {handed ? `Searching for “${handed}”…` : "Searching…"}
        </div>
      ) : null}
      {guide ? (
        <Guide
          onExplore={() => nav({ explore: true, lens: "amount" }, { push: true })}
          datasets={Object.keys(boot.root.datasets).length}
          goals={goalsFor(boot.root.datasets)}
          updated={
            boot.datasets.rent?.refreshed_at
              ? new Date(boot.datasets.rent.refreshed_at).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  timeZone: "America/New_York",
                })
              : undefined
          }
        />
      ) : null}
      <div {...stylex.props(guide ? s.gone : s.contents)}>
        {/* The first stop for a keyboard: past the command line and the map, straight to the numbers. */}
        <a href="#dossier" {...stylex.props(s.skip)}>
          Skip to the dossier
        </a>
        <CommandLine
          boot={boot}
          search={search}
          r={r}
          nav={nav}
          places={places}
          level0={level0}
          simple={simple}
          onAsk={runAsk}
          asking={ask?.status === "asking"}
          ev={evFrame}
          {...(here ? { here } : {})}
          {...(handed ? { run: handed, onRan: doneWaiting } : {})}
          {...(paint?.kind === "areas" ? { drawn: paint.title } : {})}
          onPlace={(p: Place, question?: Partial<ViewSearch>) => {
            if (p.kind === "address") return landAddress(p, question?.q);
            if (p.kind === "tract") return select(p.id, "search", false, question ?? {});
            setFocus(`${p.kind}:${p.id}`, "search", question ?? {});
          }}
          onCompare={(pts) => {
            const xs = pts.map((p) => p[0]),
              ys = pts.map((p) => p[1]);
            stage.current?.fitBox([
              Math.min(...xs) - 0.03,
              Math.min(...ys) - 0.025,
              Math.max(...xs) + 0.03,
              Math.max(...ys) + 0.025,
            ]);
          }}
        />
        {hasRail ? <Rail search={search} r={r} nav={nav} live={Object.keys(boot.root.datasets)} /> : null}
      </div>
      <Stage
        ref={stage}
        boot={boot}
        r={r}
        fr={fr}
        search={search}
        selected={sel && sel.kind !== "nycha" ? sel.id : null}
        onSelect={(id, add) => select(id, "map", add)}
        nav={nav}
        focus={focus ?? answerAt}
        inside={working}
        highlight={highlight}
        listHover={listHover}
        places={places}
        onListHover={setListHover}
        setFile={setFile}
        caption={caption}
        eventFrame={evFrame}
        paint={paint}
        encoding={encoding}
        cameras={camOn ? cameras : undefined}
        pins={pinsOn ? { v: pins!, shade: pinShade && !!evRaw, onShade: evRaw ? setPinShade : undefined } : undefined}
        live={liveOn ? { file: live.data, failed: !!live.error } : undefined}
        subway={subwayOn ? { file: subwayMap.data, failed: !!subwayMap.error } : undefined}
        neutral={camOnly || liveOnly || subwayOnly || restroomsOnly || aspOnly || legendOff}
        stack={several ? stack?.layer : null}
        onAround={(a) => setAround({ ...a, level: (evFrame?.level ?? r.info.level) as AroundAt["level"] })}
        quiet={guide}
        simple={simple}
      />
      {several && !guide ? (
        <Suspense fallback={null}>
          <StackFeed boot={boot} places={places} focusId={severalAt} refs={several} onStack={setStack} />
        </Suspense>
      ) : null}
      {several && !guide && STACK_SIDE ? (
        <Suspense fallback={null}>
          <MeasureStage boot={boot} places={places} focusId={severalAt} refs={several} />
        </Suspense>
      ) : null}
      <div {...stylex.props(guide ? s.gone : s.contents)}>
        <PresentBar nav={nav} />
        {around ? (
          <Suspense fallback={null}>
            <AroundMenu
              at={around}
              boot={boot}
              places={places}
              nav={nav}
              search={search}
              onClose={() => setAround(null)}
            />
          </Suspense>
        ) : null}
        {legendOff ? null : (
          <section
            {...stylex.props(s.lanes, !keyOpen && s.lanesFold, noLanes && s.lanesOne, restroomsOnly && s.lanesPhoneOff)}
            aria-label="Legend and timeline"
          >
            <Legend
              fold={!keyOpen}
              r={r}
              fr={fr}
              search={search}
              nav={nav}
              rent={rent}
              keys={several && stack ? [] : keys}
              eventFrame={several && stack ? undefined : evFrame}
              neutral={neutralView || camOnly || liveOnly || aspOnly || restroomsOnly || !!(several && stack)}
              neutralText={
                several && stack
                  ? { title: `${stack.measures.length} measures on one map`, sub: `Per tract, ${stack.span}` }
                  : camOnly
                    ? CAM_TEXT
                    : aspOnly
                      ? ASP_TEXT
                      : restroomsOnly
                        ? RESTROOM_TEXT
                        : liveOnly
                          ? LIVE_TEXT
                          : netView
                            ? NET_TEXT
                            : undefined
              }
              paint={several && stack ? undefined : paint}
              encoding={encoding}
              simple={simple}
              stack={several && stack ? stack.measures : undefined}
            />
            <button
              type="button"
              aria-expanded={keyOpen}
              onClick={() => setKeyOpen(!keyOpen)}
              {...stylex.props(s.keyBtn)}
            >
              {keyOpen ? "Less" : "Key details"}
            </button>
            {noLanes ? null : (
              <div {...stylex.props(s.lanesWrap, !keyOpen && s.lanesWrapFold)}>
                <Lanes
                  r={r}
                  rent={rent}
                  search={search}
                  nav={nav}
                  clock={
                    evFrame && primaryDs
                      ? {
                          years: evFrame.fullYears.length ? evFrame.fullYears : evFrame.years,
                          year: evFrame.year,
                          label: (y) => (y === evFrame.year ? evFrame.period : String(y)),
                        }
                      : undefined
                  }
                  maxEvents={keys.length ? 1 : 3}
                  selId={r.info.level === "tract" && sel?.kind === "tract" ? sel.id : undefined}
                  oneLane={level0}
                  focus={
                    focus && focusTrend && !sel ? { name: focus.name, trend: focusTrend, inside: inside! } : undefined
                  }
                  area={
                    sel && (sel.kind === "nta" || sel.kind === "zip") && r.info.level === sel.kind
                      ? { id: sel.id, kind: sel.kind, inside: selInside }
                      : undefined
                  }
                />
              </div>
            )}
          </section>
        )}
        <Sheet full={sheetFull} setFull={setSheetFull}>
          {simple ? (
            <nav aria-label="This answer" {...stylex.props(s.simpleBar)}>
              <BackButton />
              <a href="/" {...stylex.props(s.simpleLink)}>
                New question
              </a>
              <TextButton onClick={() => nav({ explore: true, simple: false }, { push: true })}>
                Explore the data
              </TextButton>
            </nav>
          ) : null}
          {trail.length ? (
            <Suspense fallback={null}>
              <Thread trail={trail} onOpen={openAsked} />
            </Suspense>
          ) : null}
          {ask ? (
            <Suspense fallback={null}>
              <AnswerCard
                state={ask}
                values={askValues}
                asked={typedAs}
                layout={askLayout}
                body={askBody}
                next={askNext}
                pool={pool}
                onAsk={(q) => {
                  track("followup", "ask", answer?.how.qid);
                  runAsk(q, false, undefined, "followup");
                }}
                onHow={() => track("how", answer?.how.route, answer?.how.qid)}
                onToken={(tok) => {
                  if (ask.status === "checking") runAsk(ask.q, ask.deep, tok);
                }}
                onClose={() => {
                  askCtl.current?.abort();
                  askFor.current = undefined;
                  setAsk(null);
                }}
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
                }}
                onHover={setListHover}
                onPick={(id) => {
                  track("drill", askLayout, answer?.how.qid);
                  select(id, "list");
                }}
                report={(a) => (
                  <ReportView report={a.report!} how={a.how} boot={boot} places={places} search={search} nav={nav} />
                )}
              />
            </Suspense>
          ) : null}
          {!ask &&
          !search.q &&
          !search.net &&
          !search.focus &&
          !sel &&
          !search.steps.length &&
          search.layers.join() === "rent,boro" ? (
            <Brief nav={nav} rent={rent} found={boot.found ?? []} datasets={Object.keys(boot.root.datasets).length} />
          ) : null}
          {building && !ask ? (
            <div {...stylex.props(s.building)}>
              <span {...stylex.props(s.bKick)}>Address</span>
              <span {...stylex.props(s.bName)}>{building.label}</span>
              <span {...stylex.props(s.bGo)}>
                {boot.root.datasets.buildings
                  ? "No tax lot found. Showing its census tract."
                  : "No building records here yet. Showing its census tract."}
              </span>
            </div>
          ) : null}
          {found && !ask ? (
            // A finding opened from the Brief: its claim, what it does not show, and its own page, above the data behind it.
            <a href={findingPath(found.id)} {...stylex.props(s.building)}>
              <span {...stylex.props(s.bKick)}>Finding</span>
              <span {...stylex.props(s.bName)}>{found.text}</span>
              <FoundMonths f={found} />
              <span {...stylex.props(s.bGo)}>{found.caveat} The evidence and the test it passed →</span>
            </a>
          ) : null}
          {search.query ? (
            <AnswerMap.Provider value={setPaint}>
              <AnswerHover.Provider value={setListHover}>
                <Suspense fallback={null}>
                  <QueryPanel
                    query={search.query}
                    q={search.q}
                    boot={boot}
                    places={places}
                    nav={nav}
                    ask={runAsk}
                    focus={severalAt}
                  />
                </Suspense>
              </AnswerHover.Provider>
            </AnswerMap.Provider>
          ) : null}
          {simple ? null : addHere}
          {/* A tract or neighborhood picked under one measure ("highest noise", then a tract): adding a
            second lines both up in its neighborhood, block by block (ADR 0028). */}
          {!several &&
          !search.net &&
          sel &&
          (sel.kind === "tract" || sel.kind === "nta") &&
          (sel.kind === "nta" || ntaOf(sel.id)) ? (
            <Suspense fallback={null}>
              <AddMeasure
                kinds={(evFrame?.categories.length ?? 0) > 1}
                current={
                  primaryDs
                    ? search.cat
                      ? { dataset: primaryDs, cat: search.cat }
                      : { dataset: primaryDs }
                    : undefined
                }
                place={(places?.nta[sel.kind === "nta" ? sel.id : ntaOf(sel.id)!]?.[0] ?? "this neighborhood").replace(
                  /\s*\(.*\)$/,
                  "",
                )}
                nav={nav}
                at={{ focus: `nta:${sel.kind === "nta" ? sel.id : ntaOf(sel.id)}`, sel: [], rank: undefined }}
              />
            </Suspense>
          ) : null}
          {/* Keyed by what the dossier is about, so a new subject fades in (150 ms, kept under reduced motion).
            Under a panel answer with no place picked, the city's rent dossier would describe something
            the question didn't ask about, so it stays out until a place is chosen. */}
          {search.net && !sel ? (
            // An owner network's lots: the map draws them as rings, so the panel says so instead of
            // describing the city's rent under them.
            <a href={`/o/${search.net}`} {...stylex.props(s.building)}>
              <span {...stylex.props(s.bKick)}>Owner network</span>
              <span {...stylex.props(s.bName)}>{search.q ?? "One landlord's lots"}</span>
              <span {...stylex.props(s.bGo)}>One ring per lot, sized by homes. Every lot →</span>
            </a>
          ) : null}
          {search.net && !sel ? (
            <Suspense fallback={null}>
              <NetLots boot={boot} id={search.net} />
            </Suspense>
          ) : null}
          {aspOnly && !search.query && !sel ? (
            // Street cleaning asked about alone: the panel finds the spot and lists the curbs around it.
            <Suspense fallback={null}>
              <ParkPanel
                boot={boot}
                q={search.q}
                at={search.z && search.z.zoom >= 15 ? [search.z.lon, search.z.lat] : undefined}
                onGo={(lon, lat) => stage.current?.fly([lon, lat], 17.5, "place")}
              />
            </Suspense>
          ) : null}
          {restroomsOnly && !search.query && !sel ? (
            // Public restrooms asked about alone: the nearest ones, not the rent under them.
            <Suspense fallback={null}>
              <RestroomList
                boot={boot}
                at={search.z && search.z.zoom >= 13 ? [search.z.lon, search.z.lat] : undefined}
                onGo={(lon, lat) => stage.current?.fly([lon, lat], 16.5, "place")}
              />
            </Suspense>
          ) : null}
          {liveOnly && !search.query && !sel ? (
            // NYC DOT's live cameras asked about alone: the panel is about them, not the rent under them (QA-137).
            <Suspense fallback={null}>
              <LiveList
                file={live.data}
                failed={!!live.error}
                at={search.z ? [search.z.lon, search.z.lat] : undefined}
              />
            </Suspense>
          ) : null}
          {/* In simple mode the answer is the whole panel: a dossier under it (rent, a comparison to
            shift-click) answered something nobody asked (QA-128). */}
          {((search.query || search.net || liveOnly || aspOnly || restroomsOnly) && !sel && !search.focus) ||
          several ||
          (simple && search.query) ||
          askBlank ? null : (
            <div
              key={
                sel
                  ? `sel:${sel.id}`
                  : search.focus
                    ? `focus:${search.focus}`
                    : search.steps.length
                      ? `steps:${search.steps.length}`
                      : "city"
              }
              {...stylex.props(s.enter)}
            >
              <Dossier
                podium={askBody?.kind === "podium" ? askBody.rows.length : undefined}
                boot={boot}
                r={r}
                fr={fr}
                places={places}
                sel={sel}
                selIndex={selIndex}
                search={search}
                nav={nav}
                onSelect={(id) => select(id, "list")}
                focus={focus}
                inside={inside}
                onFocus={(f) => setFocus(f, "list")}
                linked={{ setHighlight, setListHover }}
                ranked={ranked}
                mix={peopleMix}
                setFile={setFile}
                stepTracts={stepTracts}
                eventFrame={evFrame}
                withFrame={withFrame?.dataset === withDs ? withFrame : undefined}
                finding={!!found && !ask}
              />
            </div>
          )}
          {/* Asked from the guide, the answer comes first and stacking another measure follows it: on a
            phone the sheet opens half up, and its first lines must be the answer. */}
          {simple ? addHere : null}
          {/* Last, and held at the sheet's foot as it scrolls: the answer stays the first thing read. */}
          {followBox}
        </Sheet>
      </div>
    </div>
  );
}

/** The phone sheet's lowered height, as in Sheet.tsx (StyleX needs it in this file too). */
const PEEK = `min(${layout.sheetPeek}, calc(4 * ${layout.touch}))`;
const fadeIn = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

const s = stylex.create({
  contents: { display: "contents" },
  gone: { display: "none" },
  // The guide beside a quiet map; on a phone, a strip of map above it.
  guided: {
    gridTemplateColumns: { default: "minmax(0, 30rem) minmax(0,1fr)", [media.phone]: "minmax(0,1fr)" },
    // On a phone the question comes first and the map waits for an answer.
    gridTemplateRows: { default: "minmax(0,1fr)", [media.phone]: "minmax(0,1fr) 0" },
    gridTemplateAreas: { default: '"guide stage"', [media.phone]: '"guide" "stage"' },
    paddingBottom: 0,
  },
  // The answer on its own: the map and the answer column, a legend under the map, nothing else.
  simple: {
    gridTemplateColumns: {
      default: `minmax(0,1fr) minmax(${layout.dossier}, 32rem)`,
      [media.narrow]: `minmax(0,1fr) ${layout.dossierNarrow}`,
      [media.phone]: "minmax(0,1fr)",
    },
    gridTemplateRows: { default: `${layout.cmd} minmax(0,1fr) auto`, [media.phone]: "auto minmax(0,1fr) auto" },
    gridTemplateAreas: { default: '"cmd cmd" "stage dos" "lanes dos"', [media.phone]: '"cmd" "stage" "lanes"' },
  },
  simpleBar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: "20px",
    paddingBlock: "8px",
    paddingInline: "20px",
    borderBottom: `1px solid ${color.rule}`,
    fontSize: t.sm,
  },
  simpleLink: {
    color: { default: color.fg2, ":hover": color.fg },
    textDecoration: "none",
    minHeight: layout.touch,
    display: "inline-flex",
    alignItems: "center",
  },
  building: {
    display: "grid",
    gap: "2px",
    paddingBlock: "14px",
    paddingInline: "20px",
    textDecoration: "none",
    color: color.fg,
    borderBottom: `1px solid ${color.rule2}`,
    backgroundColor: { default: "transparent", ":hover": color.raise },
    transitionProperty: "background-color",
    transitionDuration: motion.fade,
    animationName: fadeIn,
    animationDuration: motion.fade,
    animationTimingFunction: motion.easeOut,
  },
  bKick: { fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  bName: { fontSize: t.md, fontWeight: t.w500 },
  bGo: { fontSize: t.sm, color: color.fg3 },
  strip: {
    gridArea: "rail",
    backgroundColor: color.panel,
    borderRight: `1px solid ${color.rule}`,
    paddingTop: "8px",
    display: { default: "flex", [media.phone]: "none" },
    flexDirection: "column",
    alignItems: "center",
  },
  stripBtn: {
    display: "grid",
    placeItems: "center",
    width: layout.touch,
    height: layout.touch,
    padding: 0,
    borderWidth: 0,
    cursor: "pointer",
    backgroundColor: { default: "transparent", ":hover": color.raise },
    color: { default: color.fg2, ":hover": color.fg },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    outlineOffset: "-4px",
    animationName: fadeIn,
    animationDuration: motion.fade,
    animationTimingFunction: motion.easeOut,
  },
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
    // so the year axis and the play buttons are never cut off at the window's bottom.
    gridTemplateRows: {
      default: `${layout.cmd} minmax(0,1fr) minmax(${layout.lanes}, auto)`,
      // On a phone the map keeps about a quarter of the screen, so the key and the play controls fit
      // above the peeking sheet (QA-216); the legend under it scrolls in
      // what is left, instead of squeezing the map to nothing.
      [media.phone]: "auto minmax(24dvh,1fr) minmax(0,auto)",
    },
    gridTemplateAreas: {
      default: '"cmd cmd cmd" "rail stage dos" "rail lanes dos"',
      [media.phone]: '"cmd" "stage" "lanes"',
    },
    paddingLeft: "env(safe-area-inset-left, 0px)",
    paddingRight: "env(safe-area-inset-right, 0px)",
    paddingBottom: { default: 0, [media.phone]: PEEK },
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
      default: `${layout.cmd} minmax(0,1fr) minmax(${layout.lanes0}, auto)`,
      [media.phone]: "auto minmax(24dvh,1fr) minmax(0,auto)",
    },
  },
  // On a phone the sheet under the map carries the restrooms' key, so the map gets the legend's room.
  lanesPhoneOff: { display: { default: null, [media.phone]: "none" } },
  lanesOne: { gridTemplateRows: { default: "auto", [media.phone]: "max-content" } },
  // On a phone the key starts short, with "Key details" in its top corner; the timeline joins it when opened.
  // Defaults repeat the lanes' own, since a null default would clear them off a phone.
  lanesFold: {
    gridTemplateRows: { default: "auto minmax(0,1fr)", [media.phone]: "max-content" },
    overflowY: { default: "visible", [media.phone]: "hidden" },
  },
  lanesWrap: { display: { default: "contents", [media.phone]: "block" }, minWidth: 0, minHeight: 0 },
  lanesWrapFold: { display: { default: "contents", [media.phone]: "none" } },
  keyBtn: {
    display: { default: "none", [media.phone]: "inline-flex" },
    alignItems: "center",
    position: "absolute",
    top: 0,
    right: 0,
    zIndex: 1,
    minHeight: layout.touch,
    paddingInline: "12px",
    borderWidth: 0,
    backgroundColor: "transparent",
    color: color.fg2,
    fontSize: t.sm,
    cursor: "pointer",
    whiteSpace: "nowrap",
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    outlineOffset: "-4px",
  },
  lanes: {
    gridArea: "lanes",
    backgroundColor: color.panel,
    borderTop: `1px solid ${color.rule}`,
    display: "grid",
    gridTemplateRows: { default: "auto minmax(0,1fr)", [media.phone]: "max-content 64px" },
    position: "relative",
    minWidth: 0,
    minHeight: 0,
    overflowY: { default: null, [media.phone]: "auto" },
  },
  skip: {
    position: "fixed",
    zIndex: 100,
    top: "8px",
    left: "8px",
    paddingInline: "12px",
    paddingBlock: "6px",
    fontSize: t.sm,
    color: color.fg,
    backgroundColor: color.panel,
    textDecoration: "none",
    outline: `1px solid ${color.ice}`,
    transform: { default: "translateY(-200%)", ":focus-visible": "none" },
  },
  empty: { display: "grid", placeContent: "center", height: "100%", color: color.fg2 },
  waiting: {
    position: "fixed",
    inset: 0,
    zIndex: 40,
    display: "grid",
    placeContent: "center",
    backgroundColor: color.void,
    color: color.fg2,
  },
  emptyH: { margin: 0, fontSize: "inherit", fontWeight: "inherit" },
});

const GUIDE_AT = "bh-guide-at";
/** This tab showed the guide at this very URL before (Back, Forward or a reload): not a shared link. */
function ownEntry(): boolean {
  try {
    return typeof location !== "undefined" && sessionStorage.getItem(GUIDE_AT) === location.search;
  } catch {
    return false;
  }
}
