// W3.B: the map stage. Shows a server-drawn poster first and boots MapLibre on intent,
// syncing feature states, overlays, hover readouts, corner overlay buttons, and the bottom strip.
import * as stylex from "@stylexjs/stylex";
import { GlideGroup } from "@bludhaven/ui";
import { forwardRef, lazy, startTransition, Suspense, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion, MOTION_MS } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { PALETTES } from "@bludhaven/ui/tokens/ink";
import { LINE_HEX } from "@bludhaven/ui/tokens/lines.stylex";
import { count, encodingOf, fadeOf, moeUsd, pct, span, usd, type ViewSearch } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import type { AreaState, StackLayer } from "@bludhaven/map";
import { LABEL_ZOOM, labelStyle } from "@bludhaven/map/labels";
import { letSwipeBack } from "../../lib/swipe";
import { afterPress } from "../../lib/afterPress";
import { afterPaint } from "../../lib/afterPaint";
import { withinAt } from "../../lib/join";
import { currentScheme, useScheme, useThemePick } from "../../lib/theme";
import type { EncodingView } from "../../lib/encoding";
import type { CameraView } from "../../lib/cameras";
import type { PinView } from "../../lib/kinds";
import { station as stationOf, subwayFeatures, subwayHash, type MapStation, type SubwayMapFile } from "../../lib/subwayMap";
import type { Boot } from "../../lib/boot";
import { headlineCube, loadCube, loadIds, loadLabels, loadManifest, loadPlaces, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { breaksOf, heightOf, placeUse, type Frame, type Resolved } from "../../lib/view";
import type { Focus } from "../../lib/stats";
import type { SetFile } from "../../lib/sets";
import type { EventFrame } from "../../lib/eventFrame";
import type { AnswerPaint, MarkLight } from "../../lib/answerMap";
import { title as titleCase } from "../../lib/titleCase";
import { countNoun } from "../../lib/countNoun";
import { helpOn, isMapOverlay, withOverlay } from "../../lib/overlays";
import { locateMe, meLabel, useMe } from "../../lib/myLocation";
import { mark311 } from "../../lib/pill311";
import { intlLocale, localHref } from "../../lib/i18n";
import { Skyline } from "../guide/Skyline";
import { offsetOf, POSTER_ZOOM, posterBox, posterSrc, tileSet, worldX, worldY } from "../poster/geometry";
import type { Nav } from "../shell/Workspace";
import { KeyDockContext } from "../shell/KeyDock";
import { useEscape } from "../shell/useEscape";
import { pickCurbAt } from "../park/store";
import { pickRestroomAt } from "../help/store";
import type { TripFiles } from "../subway/Trip";
import fontUrl from "../../fonts/hanken-sub.woff2?url";
import { m } from "../../paraglide/messages.js";

const loadTable = () => import("../table/Table");
const Cameras = lazy(() => import("./Overlays").then((x) => ({ default: x.Cameras })));
const Pins = lazy(() => import("./Overlays").then((x) => ({ default: x.Pins })));
const Curbs = lazy(() => import("../park/Curbs").then((x) => ({ default: x.Curbs })));
const SubwayMap = lazy(() => import("../subway/SubwayMap").then((x) => ({ default: x.SubwayMap })));
const Help = lazy(() => import("../help/Help").then((x) => ({ default: x.Help })));
const Table = lazy(() => loadTable().then((x) => ({ default: x.Table })));

let prioFile: Promise<object | null> | undefined;
const priorityStreets = () => (prioFile ??= import("../priority-streets/mapFile").then((f) => f.loadPriorityMap()).catch(() => null));

type WarmLayer = "asp" | "subwaymap" | "help";
const warmed = new Set<WarmLayer>();
const quietRun = (p: Promise<unknown>) => void p.catch(() => undefined);
function warmOn(boot: Boot, layer: WarmLayer) {
  const go = () => {
    if (warmed.has(layer)) return;
    warmed.add(layer);
    if (layer === "asp") { quietRun(import("../park/Curbs")); quietRun(import("../park/load").then((x) => x.curbsAsOf(boot))); }
    else if (layer === "subwaymap") {
      quietRun(import("../subway/SubwayMap"));
      quietRun(loadManifest(boot.root, boot.datasets, "subwayfacts").then((x) => (x?.files?.map ? pubJson(x.files.map) : undefined)));
    } else {
      quietRun(import("../help/Help"));
      for (const id of ["restrooms", "help"]) if (boot.root.datasets[id]) quietRun(loadManifest(boot.root, boot.datasets, id));
    }
  };
  return { onPointerEnter: go, onTouchStart: go, onFocus: go };
}

export interface StageApi {
  fly: (center: [number, number], zoom: number, kind: "place" | "city") => void;
  fitBox: (b: [number, number, number, number]) => void;
  areaAt: (lon: number, lat: number) => Promise<string | null>;
  lightPriority: (board: string, name: string | null) => void;
}

type MapInst = InstanceType<Awaited<ReturnType<typeof import("@bludhaven/map").loadRentMap>>>;
const SHARP = 2;
const MARK_WORD: Record<string, () => string> = { hex: m.app_mark_hex, fade: m.app_mark_fade, bivariate: m.app_mark_both, dots: m.app_mark_dots };
const MARK_TITLE: Record<string, () => string> = { hex: m.app_mark_hex_title, dots: m.app_mark_dots_title, fade: m.app_mark_fade_title, bivariate: m.app_mark_both_title, areas: m.app_mark_areas_title };
const THIRD = [m.app_third_low, m.app_third_middle, m.app_third_high];
const AREA_WORD: Record<string, () => string> = { tract: m.app_mark_tracts, nta: m.app_mark_areas, zip: m.app_mark_zips };
const LANDING = { center: [-73.94, 40.7] as [number, number], zoom: 10.2, phoneZoom: 9.35 };
const BORO_NTA: Record<string, string> = { "36061": "MN", "36005": "BX", "36047": "BK", "36081": "QN", "36085": "SI" };
const TILE_KEY: Record<string, string> = { tract: "tract-2020", nta: "nta-2020", zip: "zip-2020" };
const SCALE_STEPS = [100, 200, 500, 1000, 2000, 5000, 10000];

function afterFirstFrame(cb: () => void) {
  let live = true;
  const ric = (globalThis as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const frame = requestAnimationFrame(() => {
    if (!live) return;
    if (ric) ric(() => live && cb(), { timeout: 150 });
    else setTimeout(() => live && cb(), 0);
  });
  return () => { live = false; cancelAnimationFrame(frame); };
}

export const Stage = forwardRef<StageApi, {
  boot: Boot; r: Resolved; fr: Frame | undefined; search: ViewSearch; selected: string | null;
  onSelect: (id: string | null, add?: boolean) => void; nav: Nav;
  focus?: Focus; inside?: Set<string>; highlight: Set<string> | null; listHover: string | null;
  places?: Places; onListHover: (id: string | null) => void; setFile?: SetFile; caption?: string; eventFrame?: EventFrame;
  paint?: AnswerPaint | null; marks?: MarkLight; onAround?: (a: { id: string; x: number; y: number }) => void;
  encoding?: EncodingView; cameras?: CameraView; pins?: { v: PinView; shade: boolean; onShade?: (on: boolean) => void };
  stack?: StackLayer | null; subway?: { file?: SubwayMapFile; failed: boolean };
  neutral?: boolean; quiet?: boolean; simple?: boolean;
}>(function Stage({ boot, r, fr, search, selected, onSelect, nav, focus, inside, highlight, listHover, places, onListHover, setFile, caption, eventFrame, paint, marks, onAround, encoding, cameras, pins, stack, subway, neutral: plain, quiet = false, simple = false }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const stageEl = useRef<HTMLElement>(null);
  const mapRef = useRef<MapInst | null>(null);
  const [ready, setReady] = useState(false);
  const scheme = useScheme();
  const P = PALETTES[scheme];
  const lastCam = useRef<{ center: [number, number]; zoom: number; pitch: number; bearing: number } | null>(null);
  const me = useMe();
  const poster = usePoster(boot, r, search, eventFrame, quiet || !!plain);
  const pictureFirst = useRef(!!poster).current;
  const [want, setWant] = useState(!poster);
  const pressing = useRef(false);
  const [posterOn, setPosterOn] = useState(!!poster);
  const [shown, setShown] = useState(!poster);
  const firstSrc = useRef(poster?.src);
  const pendingFly = useRef<{ center: [number, number]; zoom: number } | null>(null);
  const pendingBox = useRef<[number, number, number, number] | null>(null);

  const [hover, setHover] = useState<{ id: string; name: string; x: number; y: number; cell?: number } | null>(null);
  const [prioTip, setPrioTip] = useState<{ name: string; from?: string; to?: string; sure?: boolean; x: number; y: number } | null>(null);
  const [sta, setSta] = useState<MapStation | null>(null);
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  const staRef = useRef<SubwayMapFile | undefined>(undefined);
  const [cam, setCam] = useState<{ i: number; x: number; y: number; streets?: string[] } | null>(null);
  const [pin, setPin] = useState<{ i: number; x: number; y: number } | null>(null);
  const [inst, setInst] = useState({ zoom: LANDING.zoom, lat: LANDING.center[1], lon: LANDING.center[0], bearing: 0, pitch: 0, cursor: undefined as [number, number] | undefined });
  const geo = boot.datasets.geo!;

  const cbRef = useRef({ onSelect, marks, onAround, nav, focus });
  cbRef.current = { onSelect, marks, onAround, nav, focus };

  useImperativeHandle(ref, () => ({
    fly: (center, zoom, kind) => {
      const o = { center, zoom: matchMedia("(max-width: 899.98px)").matches ? zoom - 0.8 : zoom };
      if (mapRef.current) return mapRef.current.fly(o, kind);
      pendingFly.current = o;
      setWant(true);
    },
    fitBox: (b) => { if (mapRef.current) return mapRef.current.fitBox(b); pendingBox.current = b; setWant(true); },
    areaAt: async (lon, lat) => (mapRef.current ? mapRef.current.areaAt(lon, lat) : null),
    lightPriority: (board, name) => mapRef.current?.lightPriority(board, name),
  }), []);

  useEffect(() => (stageEl.current ? letSwipeBack(stageEl.current) : undefined), []);

  useEffect(() => {
    const el = stageEl.current;
    if (want || !el || quiet) return;
    const go = (e: Event) => {
      if (e.type === "pointerdown" || e.type === "touchstart") {
        pressing.current = true;
        const up = () => setTimeout(() => (pressing.current = false), 150);
        addEventListener("pointerup", up, { once: true, capture: true });
        addEventListener("pointercancel", up, { once: true, capture: true });
      }
      startTransition(() => setWant(true));
    };
    const evs = ["pointermove", "pointerdown", "wheel", "touchstart", "focusin"] as const;
    evs.forEach((e) => el.addEventListener(e, go, { passive: true }));
    return () => evs.forEach((e) => el.removeEventListener(e, go));
  }, [want, quiet]);
  useEffect(() => { if (!want && poster?.src !== firstSrc.current) setWant(true); }, [poster?.src, want]);

  useEffect(() => {
    if (!want) return;
    let dead = false;
    const start = async () => {
      const [RentMap, labels] = await Promise.all([import("@bludhaven/map").then((x) => x.loadRentMap()), loadLabels(geo)]);
      if (dead || !box.current) return;
      await afterPress(pressing);
      if (dead || !box.current) return;
      const origin = location.origin;
      const tl = (k: string) => { const x = geo.tiles![k]!; return { url: `${origin}/pub/${x.url}`, minzoom: x.minzoom, maxzoom: x.maxzoom }; };
      const phone = matchMedia("(max-width: 899.98px)").matches;
      const z = search.z;
      const instMap = new RentMap({
        container: box.current,
        borough: tl("borough"),
        ...(geo.tiles!.basemap ? { basemap: (({ url, ...b }) => ({ ...b, url: url.replace(/\.mvt$/, ".map.mvt") }))(tl("basemap")) } : {}),
        layers: Object.fromEntries(Object.values(TILE_KEY).map((k) => [k, tl(k)])),
        active: TILE_KEY[r.info.level] ?? "tract-2020",
        labels, font: new URL(fontUrl, location.href).href, scheme,
        camera: lastCam.current ?? pendingFly.current ?? (z ? { center: [z.lon, z.lat], zoom: z.zoom, pitch: search.pitch ?? 0, bearing: search.bearing ?? 0 } : { center: LANDING.center, zoom: phone ? LANDING.phoneZoom : LANDING.zoom }),
        reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
        onHover: setHover, onPriority: setPrioTip, onCamera: setCam,
        onCurb: (c) => pickCurbAt(c ? c.i : null), onPin: setPin,
        onMark: (i) => { if (i !== null) cbRef.current.marks?.pick(i, "map"); },
        onMarkHover: (i) => cbRef.current.marks?.light(i),
        onRestroom: (c) => pickRestroomAt(c ? c.i : null),
        onStation: (c) => { const f = staRef.current; setSta(c && f?.stations[c.i] ? stationOf(f.stations[c.i]!) : null); },
        onSelect: (id, add) => cbRef.current.onSelect(id, add),
        onContext: (id, x, y) => { const b = box.current?.getBoundingClientRect(); if (b) cbRef.current.onAround?.({ id, x: b.left + x, y: b.top + y }); },
        onMove: (mm) => { lastCam.current = { center: [mm.lon, mm.lat], zoom: mm.zoom, pitch: mm.pitch, bearing: mm.bearing }; setInst((st) => ({ ...st, ...mm })); },
        onMoveEnd: (mm) => cbRef.current.nav({ z: { zoom: mm.zoom, lat: mm.lat, lon: mm.lon }, bearing: mm.bearing || undefined, pitch: mm.pitch || undefined }),
      });
      mapRef.current = instMap;
      if (import.meta.env.DEV) (window as unknown as { __map: unknown }).__map = instMap;
      instMap.map.on("error", (e) => console.error("map", e.error?.message ?? e));
      await instMap.whenReady();
      if (dead) return;
      setReady(true);
      if (pendingBox.current) instMap.fitBox(pendingBox.current);
      else if (!z && cbRef.current.focus?.bbox) instMap.fitBox(cbRef.current.focus.bbox);
    };
    const stop = pictureFirst ? (void start(), () => {}) : afterFirstFrame(() => void start());
    const onKey = (e: KeyboardEvent) => {
      if (box.current?.contains(document.activeElement) && (e.key === "[" || e.key === "]"))
        mapRef.current?.rotateBy(e.key === "]" ? 15 : -15);
    };
    addEventListener("keydown", onKey);
    return () => { dead = true; stop(); removeEventListener("keydown", onKey); mapRef.current?.destroy(); mapRef.current = null; setReady(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, scheme]);

  // Camera follow when URL focus changes.
  const placeKey = focus?.id ?? "";
  const lastPlace = useRef(placeKey);
  useEffect(() => {
    const instMap = mapRef.current;
    if (!instMap || !ready || lastPlace.current === placeKey) return;
    lastPlace.current = placeKey;
    if (focus?.bbox) instMap.fitBox(focus.bbox);
    else if (!placeKey && !search.rank && !search.sel.length)
      instMap.fly({ center: LANDING.center, zoom: matchMedia("(max-width: 899.98px)").matches ? LANDING.phoneZoom : LANDING.zoom }, "city");
  }, [placeKey, ready, focus?.bbox, search.rank, search.sel.length]);

  // Primary area coloring & encoding sync.
  const pf = !eventFrame && paint?.kind === "areas" ? paint.frame : undefined;
  const pLevel = pf && paint?.kind === "areas" ? paint.level : undefined;
  const F = eventFrame?.frame ?? pf ?? fr;
  const dim = !eventFrame && !pf && (paint?.kind === "points" || paint?.kind === "marks" || search.layers.some((l) => l !== "rent" && l !== "boro"));
  const fade = encoding?.enc === "fade" && !eventFrame && !paint;
  const bi = encoding?.enc === "bivariate" && !paint ? encoding.bi : undefined;
  useEffect(() => {
    const instMap = mapRef.current;
    if (!instMap || !ready) return;
    return afterPaint(() => {
      if (mapRef.current !== instMap) return;
      instMap.setActive(TILE_KEY[eventFrame?.level ?? pLevel ?? r.info.level] ?? "tract-2020");
      instMap.setRamp(pf ? P.count : eventFrame ? (eventFrame.change ? P.change : P.count) : r.lens === "change" ? P.change : P.amount, dim);
      instMap.setFade(fade);
      instMap.setBivariate(!!bi);
      if (!F) return;
      const next = new Map<string, AreaState>();
      F.ids.forEach((id, i) => {
        const a = F.areas[i]!;
        const wm = !bi && (eventFrame ? !!eventFrame.change : !pf && r.lens === "change") && a.change != null && !a.clear;
        next.set(id, { k: a.k, wm, tc: a.top, h: eventFrame ? Math.min(420, Math.sqrt(a.value ?? 0) * 12) : pf ? (a.k + 1) * 40 : heightOf(r.lens, a), ...(fade ? { f: fadeOf(a.value, a.moe) } : {}), ...(bi ? { b: bi.classes.get(id) ?? -1 } : {}) });
      });
      instMap.setStates(next, !!pf);
    });
  }, [F, ready, r.lens, r.info.level, dim, eventFrame?.level, !!eventFrame?.change, pLevel, fade, bi, P, pf, eventFrame]);

  // Declarative sync for lightweight map properties (me, neutral, highlight, hover, relief, selected, boro, setLayer).
  const setLayer = search.steps.some((st) => st.kind === "set" && st.set === "nycha") ? boot.datasets.nycha?.tiles?.nycha : undefined;
  const neutral = (search.steps.some((st) => st.kind === "set") && !search.steps.some((st) => st.kind === "measure")) || !!search.net || !!plain || quiet;
  const boroOn = search.layers.includes("boro");
  useEffect(() => { if (ready) mapRef.current?.setMe(me.at ? [me.at.lon, me.at.lat] : null); }, [ready, me.at]);
  useEffect(() => { if (ready) mapRef.current?.setNeutral(neutral); }, [ready, neutral]);
  useEffect(() => { if (ready) mapRef.current?.setHighlight(highlight); }, [ready, highlight]);
  useEffect(() => { if (ready) mapRef.current?.hoverFromList(listHover); }, [ready, listHover]);
  useEffect(() => { if (ready) mapRef.current?.setRelief(search.relief, true); }, [ready, search.relief]);
  useEffect(() => { if (ready) mapRef.current?.setSelected(selected); }, [ready, selected, r.info.level]);
  useEffect(() => { if (ready && mapRef.current?.map.getLayer("bl")) mapRef.current.map.setLayoutProperty("bl", "visibility", boroOn ? "visible" : "none"); }, [ready, boroOn]);
  useEffect(() => { if (ready) mapRef.current?.setSetLayer(setLayer ? { url: `${location.origin}/pub/${setLayer.url}`, minzoom: setLayer.minzoom, maxzoom: setLayer.maxzoom } : null); }, [ready, setLayer]);

  // Heavy mark layers (hex, stack, dots) run after paint.
  const hex = encoding?.enc === "hex" && !paint ? encoding.hex : undefined;
  const dots = encoding?.enc === "dots" && !paint ? encoding.dots : undefined;
  useEffect(() => (ready && mapRef.current ? afterPaint(() => mapRef.current?.setHex(hex ? { fc: hex.fc, breaks: hex.breaks, width: hex.width } : null)) : undefined), [hex, ready]);
  useEffect(() => (ready && mapRef.current ? afterPaint(() => mapRef.current?.setStack(stack ?? null)) : undefined), [stack, ready]);
  useEffect(() => (ready && mapRef.current ? afterPaint(() => mapRef.current?.setDots(dots ? { fc: dots.fc } : null)) : undefined), [dots, ready]);

  // Paint area box, marks, cameras, pins, subway, priority streets, owner network, ring overlay, focus.
  const areaBoxes = useRef<[number, number, number, number] | undefined>(undefined);
  areaBoxes.current = paint?.kind === "areas" && !eventFrame ? paint.box : undefined;
  const areaBox = `${areaBoxes.current?.join() ?? ""}|${paint?.kind === "areas" ? (paint.fitKey ?? "") : ""}`;
  useEffect(() => { if (ready && areaBoxes.current) mapRef.current?.fitBox(areaBoxes.current); }, [areaBox, ready]);

  const markSet = paint?.kind === "marks" ? paint : undefined;
  useEffect(() => {
    const instMap = mapRef.current;
    if (!instMap || !ready) return;
    instMap.setMarks(markSet ? { type: "FeatureCollection", features: markSet.marks.flatMap((p, i) => (p ? [{ type: "Feature", id: i, properties: { n: i + 1 }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } }] : [])) } : null);
    if (markSet?.box) instMap.fitBox(markSet.box);
  }, [markSet, ready]);
  const markLit = markSet ? marks?.lit ?? null : null;
  useEffect(() => { if (ready) mapRef.current?.lightMark(markLit); }, [markLit, markSet, ready]);
  const markPick = marks?.picked;
  useEffect(() => {
    const instMap = mapRef.current, p = markPick && markSet?.marks[markPick.i];
    if (instMap && ready && p && markPick.from === "list") instMap.fly({ center: [p.lon, p.lat], zoom: Math.max(instMap.map.getZoom(), 16) }, "place");
  }, [markPick, ready, markSet]);

  const camFocus = useMemo(() => (cameras && /\b(de)?flock\b/i.test(search.q ?? "") ? cameras.set.makers.flatMap((mk, i) => (/flock/i.test(mk) ? [i] : [])) : []), [cameras, search.q]);
  useEffect(() => { if (ready) { mapRef.current?.setCameras(cameras ? { points: cameras.points, wedges: cameras.wedges, colors: cameras.colors } : null, !!plain); setCam(null); } }, [cameras, ready, plain]);
  useEffect(() => { if (ready && cameras) mapRef.current?.setCameraFocus(camFocus); }, [camFocus, cameras, ready, plain]);
  useEscape(!!cam, () => setCam(null));

  const pinV = pins?.v;
  useEffect(() => { if (ready) { mapRef.current?.setPins(pinV ? pinV.points : null, !!plain); setPin(null); } }, [pinV, ready, plain]);
  useEscape(!!pin, () => setPin(null));

  const subFile = subway?.file;
  staRef.current = subFile;
  const subFeatures = useMemo(() => (subFile ? subwayFeatures(subFile, LINE_HEX) : null), [subFile]);
  useEffect(() => { if (ready) mapRef.current?.setSubway(subFeatures); }, [subFeatures, ready]);
  useEffect(() => {
    if (!subFile) return setSta(null);
    const h = subwayHash(location.hash);
    const row = h.st ? subFile.stations.find((x) => x[0] === h.st) : undefined;
    if (row) setSta(stationOf(row));
  }, [subFile]);
  useEffect(() => {
    const instMap = mapRef.current;
    if (!instMap || !ready) return;
    const h = subwayHash(location.hash);
    instMap.setSubwayFocus(sta ? sta.at : null, sta && h.st === sta.id ? (h.from ?? null) : null);
    if (!sta) instMap.setSubwayLine(null);
  }, [sta, ready, subFeatures]);
  useEscape(!!sta, () => setSta(null));

  const tripFrom = sta ? (() => { const h = subwayHash(location.hash); return h.st === sta.id ? h.from : undefined; })() : undefined;
  const [tripFiles, setTripFiles] = useState<TripFiles | null>(null);
  useEffect(() => {
    if (!tripFrom || tripFiles || !boot.root.datasets.transit) return;
    let live = true;
    void Promise.all([loadManifest(boot.root, boot.datasets, "transit").catch(() => undefined), loadManifest(boot.root, boot.datasets, "placenames").catch(() => undefined)])
      .then(([tr, nm]) => { if (live && tr?.files?.graph) setTripFiles({ graph: tr.files.graph, names: nm?.files?.index ?? null, places: geo.files?.places ?? null }); });
    return () => { live = false; };
  }, [tripFrom, tripFiles, boot, geo]);

  const prioOn = search.layers.includes("priority");
  useEffect(() => {
    const instMap = mapRef.current;
    if (!instMap || !ready) return;
    if (!prioOn) return instMap.setPriority(null);
    let live = true;
    void priorityStreets().then((fc) => { if (live && fc) instMap.setPriority(fc); });
    return () => { live = false; };
  }, [prioOn, ready]);

  const [net, setNet] = useState<{ id: string; n: number; caption: string } | null>(null);
  useEffect(() => {
    const instMap = mapRef.current;
    if (!instMap || !ready) return;
    if (!search.net || !boot.root.datasets.owners) return setNet(null);
    let live = true;
    void import("../owners/onMap").then(({ showNetwork }) => showNetwork(boot, search.net!, instMap, () => live)).then((n) => { if (live && n) setNet(n); });
    return () => { live = false; };
  }, [search.net, ready, boot]);

  // Poster-to-live handoff.
  useEffect(() => {
    const instMap = mapRef.current;
    if (!instMap || !ready || shown || !F) return;
    const show = () => setShown(true);
    instMap.map.once("idle", show);
    instMap.map.once("movestart", show);
    return () => { instMap.map.off("idle", show); instMap.map.off("movestart", show); };
  }, [ready, F, shown]);
  useEffect(() => {
    if (!shown || !posterOn) return;
    const el = box.current;
    const end = (e: TransitionEvent) => e.target === el && setPosterOn(false);
    el?.addEventListener("transitionend", end);
    const t = setTimeout(() => setPosterOn(false), MOTION_MS.fade * 8);
    return () => { el?.removeEventListener("transitionend", end); clearTimeout(t); };
  }, [shown, posterOn]);

  // Ring overlay or paint points.
  const ovLayer = search.layers.find((l) => l !== "alpr" && LAYER_INFO[l]?.overlay && boot.root.datasets[LAYER_INFO[l].dataset!]);
  useEffect(() => {
    const instMap = mapRef.current;
    if (!instMap || !ready || search.net) return;
    if (paint?.kind === "marks") return instMap.setOverlay(null);
    if (paint?.kind === "points" && !eventFrame) {
      instMap.setOverlay(paint.points);
      instMap.rescaleOverlay(Math.max(1, ...paint.points.map((p) => p[2])));
      if (paint.box) instMap.fitBox(paint.box);
      return;
    }
    if (!ovLayer || eventFrame || paint?.kind === "areas") return instMap.setOverlay(null);
    let live = true;
    void (async () => {
      const ds = await loadManifest(boot.root, boot.datasets, LAYER_INFO[ovLayer]!.dataset!);
      const entry = ds ? headlineCube(ds) : undefined;
      if (!entry || !live) return;
      const ys = Object.keys(entry.slices).map(Number);
      if (!ys.length) return;
      const y = ys.includes(r.year) ? r.year : ys.reduce((a, b) => (Math.abs(b - r.year) < Math.abs(a - r.year) ? b : a));
      const [ids, cube, pl] = await Promise.all([loadIds(entry.ids), loadCube(entry.slices[y]!.nominal ?? Object.values(entry.slices[y]!)[0]!), loadPlaces(geo)]);
      if (!live) return;
      const vals = cube.years[0]!.value;
      const pts: [number, number, number][] = [];
      ids.forEach((id, i) => {
        const c = entry.level === "zip" ? pl.zip?.[id] : entry.level === "nta" ? (pl.nta[id] ? ([pl.nta[id][2], pl.nta[id][3]] as [number, number]) : undefined) : pl.tract[id] ? ([pl.tract[id][3], pl.tract[id][4]] as [number, number]) : undefined;
        if (c && vals[i] !== 65535) pts.push([c[0], c[1], vals[i]! * (entry.scale ?? 1)]);
      });
      instMap.setOverlay(pts);
      instMap.rescaleOverlay(Math.max(...pts.map((p) => p[2])));
    })();
    return () => { live = false; };
  }, [ovLayer, r.year, ready, !!eventFrame, search.net, paint?.kind === "points" ? paint : paint?.kind, boot, geo]);

  // Focus mask & outline.
  useEffect(() => {
    const instMap = mapRef.current;
    if (!instMap || !ready || !fr) return;
    if (!inside) return instMap.setFocus(null, null);
    const lvl = eventFrame?.level ?? pLevel ?? r.info.level;
    const outline = focus ? { source: focus.kind === "nta" ? "nta-2020" : "borough", ids: focus.kind === "nta" ? focus.ids : [focus.boroughId] } : null;
    if (search.steps.some((st) => st.kind === "where")) return instMap.setFocus(inside, outline);
    if (!focus) return instMap.setFocus(lvl === "tract" ? inside : null, null);
    const ins = lvl === "tract" ? inside : lvl === "nta" ? new Set(focus.kind === "nta" ? focus.ids : (F ?? fr).ids.filter((id) => BORO_NTA[focus.boroughId] === id.slice(0, 2))) : null;
    instMap.setFocus(ins, outline);
  }, [focus?.id, inside, ready, F, fr, r.info.level, pLevel, eventFrame?.level, search.steps.length, focus]);

  const subwayLayer = search.layers.includes("subwaymap");
  const aspOn = search.layers.includes("asp") && !!boot.root.datasets.asp;
  const rrOn = helpOn(search.layers) && !!(boot.root.datasets.restrooms || boot.root.datasets.help);
  const rrAlone = rrOn && !!plain && !search.layers.some((l) => l === "rent" || l === "alpr" || l === "asp" || l === "subwaymap");

  const ha = hover && F ? F.areas[F.ids.indexOf(hover.id)] : undefined;
  const per = (y: number) => r.info.entry.periods[y] ?? span(y);
  const lat = inst.cursor ? inst.cursor[1] : inst.lat;
  const lon = inst.cursor ? inst.cursor[0] : inst.lon;
  const mpp = (78271.517 * Math.cos((inst.lat * Math.PI) / 180)) / 2 ** inst.zoom;
  const sc = SCALE_STEPS.reduce((best, st) => (st / mpp <= 110 ? st : best), SCALE_STEPS[0]!);
  const bearing = Math.round(((inst.bearing % 360) + 360) % 360);
  const best = encoding?.options[0];
  const markBest = best && best !== "areas" && !plain && !paint && !(best === "fade" && eventFrame) ? best : undefined;
  const netCaption = net && search.net === net.id ? net.caption : undefined;
  const cap = netCaption ?? caption;
  const hoverLevel = eventFrame?.level ?? r.info.level;

  return (
    <main ref={stageEl} {...stylex.props(s.stage, !!cap && !netCaption && s.cardsUnderWide, !!cap && !!netCaption && s.cardsUnder)}>
      {cap ? (
        <p {...stylex.props(s.caption, !netCaption && s.capWide)} aria-live="polite" title={cap}>
          {mark311(cap)}
          {netCaption ? <> <a href={localHref(`/o/${net!.id}`)} {...stylex.props(s.capA)}>{m.app_map_every_lot()}</a> · <button type="button" onClick={() => nav({ net: undefined }, { push: true })} {...stylex.props(s.capB)}>{m.app_map_clear()}</button></> : null}
        </p>
      ) : null}
      {quiet && poster ? (
        <Skyline boot={boot} places={places} center={search.z ? [search.z.lon, search.z.lat] : LANDING.center} zoom={search.z ? search.z.zoom : LANDING.zoom}>
          <Poster p={poster} free />
        </Skyline>
      ) : posterOn && poster ? <Poster p={poster} /> : null}
      <div ref={box} {...stylex.props(s.map, pictureFirst && (shown ? s.mapIn : s.mapWait))} role="application" aria-label={m.app_map_label()} inert={search.view === "table" || quiet ? true : undefined} />
      {!ready && !posterOn && search.view !== "table" ? <div {...stylex.props(s.drawing)} aria-hidden="true">{m.app_map_drawing()}</div> : null}
      {search.view === "table" && fr ? (
        <Suspense fallback={null}>
          <Table r={r} fr={fr} places={places} inside={eventFrame ? withinAt(eventFrame.level, inside, places) : inside} ev={eventFrame} selected={selected} onSelect={(id) => onSelect(id)} onHover={onListHover} />
        </Suspense>
      ) : null}
      {prioTip && prioOn ? (
        <div {...stylex.props(s.tip)} style={{ left: prioTip.x, top: prioTip.y }} role="presentation">
          <div {...stylex.props(s.tipA)}>{prioTip.sure === false ? "≈ " : ""}{prioTip.name}</div>
          <div {...stylex.props(s.tipB)}>{prioTip.from === undefined ? m.ps_tip_corner() : `${m.ps_tip_corridor()} · ${m.ps_span({ from: prioTip.from || m.ps_edge(), to: (prioTip.to ?? "") || m.ps_edge() })}`}</div>
        </div>
      ) : null}
      {hover && hover.id.startsWith("nycha:") ? (
        <div {...stylex.props(s.tip)} style={{ left: hover.x, top: hover.y }} role="presentation">
          <div {...stylex.props(s.tipA)}>{titleCase(hover.name)}</div>
          <div {...stylex.props(s.tipB)}>
            {m.app_tip_nycha()}
            {(() => {
              const it = setFile?.items[hover.id.slice(6)];
              return it ? <>{it[2] != null ? ` · ${m.app_tip_nycha_homes({ count: it[2], n: it[2].toLocaleString(intlLocale()) })}` : ""}{it[4] != null ? ` · ${m.app_tip_nycha_rent({ rent: usd(it[4]) })}` : ""}</> : null;
            })()}
          </div>
        </div>
      ) : hover && ha && !plain ? (
        <div {...stylex.props(s.tip)} style={{ left: hover.x, top: hover.y }} role="presentation">
          <div {...stylex.props(s.tipA)}>{hover.name}</div>
          <div {...stylex.props(s.tipB)}>
            {mark311(pf && paint?.kind === "areas"
              ? (ha.value == null ? m.app_tip_no_value({ title: paint.title }) : `${paint.title}: ${ha.value.toFixed(paint.digits ?? 0)}`)
              : eventFrame && dots && hover.cell
                ? <>{hover.cell === 1 ? m.app_tip_one_here({ period: eventFrame.period }) : m.app_tip_at_place({ what: counted(eventFrame, hover.cell), period: eventFrame.period })}{ha.value != null ? <><br />{wholeArea(eventFrame.level, count(ha.value))}</> : null}</>
              : eventFrame && hex && hover.cell
                ? <>{m.app_tip_in_hex({ what: counted(eventFrame, hover.cell), period: eventFrame.period })}{ha.value != null ? <><br />{wholeArea(eventFrame.level, count(ha.value))}</> : null}</>
              : eventFrame
                ? (ha.value == null ? m.app_tip_no_data({ period: eventFrame.period }) : `${counted(eventFrame, ha.value)}, ${eventFrame.period}`)
              : r.lens === "amount"
                ? (ha.value == null ? m.app_tip_no_estimate() : <>{ha.moe != null ? m.app_tip_rent_moe({ rent: `${usd(ha.value, ha.moe)}${ha.top ? "+" : ""}`, moe: moeUsd(ha.moe, ha.value), period: per(r.year) }) : m.app_tip_rent({ rent: `${usd(ha.value, ha.moe)}${ha.top ? "+" : ""}`, period: per(r.year) })}{fade && fadeOf(ha.value, ha.moe) >= 2 ? `. ${m.app_tip_loose()}` : ""}</>)
              : ha.change == null ? (ha.top ? m.app_tip_top_coded() : m.app_tip_no_both_years())
              : (ha.clear ? m.app_tip_change : m.app_tip_change_unclear)({ change: pct(ha.change), since: per(r.from) }))}
          </div>
          <div {...stylex.props(s.tipHint)}>{clickFor(hoverLevel)}</div>
          {(() => { const use = placeUse(hoverLevel, hover.id, places); return use ? <div {...stylex.props(s.tipB)}>{m.app_tip_few_residents({ use })}</div> : null; })()}
          {bi && bi.classes.has(hover.id) ? (() => { const k = bi.classes.get(hover.id)!; return <div {...stylex.props(s.tipB)}>{m.app_tip_thirds({ first: THIRD[Math.floor(k / 3)]!(), a: bi.a, second: THIRD[k % 3]!().toLowerCase(), b: bi.b })}</div>; })() : null}
        </div>
      ) : null}
      {cameras ? <Suspense fallback={null}><Cameras v={cameras} cam={cam} focus={camFocus} onClose={() => setCam(null)} onStreet={(i) => { const c = cameras.set.cameras[i]; if (c) mapRef.current?.showCamera(i, [c[0], c[1]]); }} /></Suspense> : null}
      {pins && !cameras ? <Suspense fallback={null}><Pins v={pins.v} pin={pin} shade={pins.shade} onShade={pins.onShade} onClose={() => setPin(null)} /></Suspense> : null}
      <div ref={setDock} {...stylex.props(s.dock)} />
      <KeyDockContext.Provider value={dock}>
        {subway && search.view !== "table" ? (
          <Suspense fallback={null}>
            <SubwayMap stations={subFile?.stations.length} open={sta} failed={subway.failed}
              walk={sta && subwayHash(location.hash).st === sta.id ? subwayHash(location.hash).walk : undefined}
              trip={tripFrom && tripFiles ? { from: tripFrom, files: tripFiles } : undefined}
              onLine={(g) => mapRef.current?.setSubwayLine(g)} onClose={() => setSta(null)} />
          </Suspense>
        ) : null}
        {aspOn && ready && mapRef.current ? <Suspense fallback={null}><Curbs boot={boot} m={mapRef.current} view={search.z ? `${search.z.zoom}/${search.z.lat}/${search.z.lon}` : ""} under={!!cap} /></Suspense> : null}
        {rrOn && ready && mapRef.current && search.view !== "table" ? <Suspense fallback={null}><Help boot={boot} m={mapRef.current} keyless={rrAlone} listed={rrAlone && !search.query && !search.sel.length} restroomsOnly={search.layers.includes("restrooms") && !search.layers.includes("help")} /></Suspense> : null}
      </KeyDockContext.Provider>
      {quiet || search.view === "table" ? null : (
        <div {...stylex.props(s.corner, !!cap && (netCaption ? s.liveBtnUnder : s.liveBtnUnderWide))}>
          <button type="button" aria-pressed={me.status === "here"} aria-live="polite" disabled={me.status === "asking"}
            onClick={() => void locateMe().then((at) => { if (at) mapRef.current?.fly({ center: [at.lon, at.lat], zoom: 16 }, "place"); })}
            aria-label={meLabel(me.status)} title={m.app_map_my_location()} {...stylex.props(s.modeBtn, s.liveBtn, me.status === "here" && s.modeOn)}>
            <span aria-hidden="true">⌖ </span>
            {me.status === "idle" || me.status === "here" ? <span {...stylex.props(s.liveMore)}>{meLabel(me.status)}</span> : meLabel(me.status)}
          </button>
          {boot.root.datasets.asp ? (
            <button type="button" aria-pressed={aspOn} onClick={() => nav(withOverlay(search, "asp"), { push: true })} {...warmOn(boot, "asp")}
              aria-label={m.app_map_parking_label()} {...stylex.props(s.modeBtn, s.liveBtn, aspOn && s.modeOn)}>
              <span aria-hidden="true" {...stylex.props(s.glyph)}>Ⓟ </span><span {...stylex.props(s.liveMore)}>{m.app_map_parking()}</span><span {...stylex.props(s.phoneCap)}>{m.app_map_parking_short()}</span>
            </button>
          ) : null}
          <button type="button" aria-pressed={subwayLayer} onClick={() => nav(withOverlay(search, "subwaymap"), { push: true })} {...warmOn(boot, "subwaymap")}
            aria-label={m.app_map_subway_label()} {...stylex.props(s.modeBtn, s.liveBtn, subwayLayer && s.modeOn)}>
            {m.app_map_subway()}
          </button>
          {boot.root.datasets.restrooms || boot.root.datasets.help ? (
            <button type="button" aria-pressed={rrOn} onClick={() => nav(withOverlay(search, "help"), { push: true })} {...warmOn(boot, "help")}
              aria-label={boot.root.datasets.help ? m.app_map_help_label() : m.app_map_help_restrooms_label()} {...stylex.props(s.modeBtn, s.liveBtn, rrOn && s.modeOn)}>
              <span {...stylex.props(s.liveMore)}>{m.app_map_help()}</span><span {...stylex.props(s.phoneCap)}>{m.app_map_help_short()}</span>
            </button>
          ) : null}
        </div>
      )}
      <div {...stylex.props(s.strip, quiet && s.gone)}>
        {simple ? null : (
          <GlideGroup pill slide sx={s.mode} role="group" aria-label={m.app_map_view_as()}>
            {(["map", "table"] as const).map((v) => (
              <button key={v} type="button" title={v === "map" ? m.app_map_show_map() : m.app_map_show_table()} aria-pressed={search.view === v || (v === "map" && search.view === "chart")}
                onPointerEnter={v === "table" ? () => void loadTable() : undefined} onFocus={v === "table" ? () => void loadTable() : undefined}
                onClick={() => nav({ view: v }, { push: true })} {...stylex.props(s.modeBtn, search.view === v && s.modeOn)}>
                {v === "map" ? m.app_map_map() : m.app_map_table()}
              </button>
            ))}
          </GlideGroup>
        )}
        <div {...stylex.props(s.scale)}>
          <div {...stylex.props(s.bar)} style={{ width: Math.round(sc / mpp) }} />
          {sc >= 1000 ? `${sc / 1000} km` : `${sc} m`}
        </div>
        {simple ? null : <div {...stylex.props(s.ro, markBest && s.roM)}>{(inst.cursor ? m.app_map_cursor : m.app_map_center)({ lat: lat.toFixed(4), lon: Math.abs(lon).toFixed(4) })}</div>}
        <span {...stylex.props(s.sp)} />
        {geo.tiles?.basemap ? <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" title={m.app_map_osm_credit()} {...stylex.props(s.attr)}>© <span {...stylex.props(s.attrLong, markBest && s.attrLongM)}>OpenStreetMap</span><span aria-hidden="true" {...stylex.props(s.attrShort, markBest && s.attrShortM)}>OSM</span></a> : null}
        {simple ? null : (
          <>
            <div {...stylex.props(s.compass)}>
              <span {...stylex.props(s.brg, markBest && s.brgM)}>{m.app_map_bearing({ bearing, tilt: Math.round(inst.pitch) })}</span>
              <button type="button" aria-label={m.app_map_compass_label()} title={m.app_map_compass_title()} {...stylex.props(s.cmp)} onClick={() => mapRef.current?.north()}>
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style={{ transform: `rotate(${-bearing}deg)` }}>
                  <circle cx="8" cy="8" r="7.5" fill="none" stroke={P.noDataHatch} />
                  <path d="M8 2 10 8H6z" fill={P.hover} />
                  <path d="M8 14 6 8h4z" fill={P.noDataHatch} />
                </svg>
              </button>
            </div>
            {markBest ? (
              <>
                <span {...stylex.props(s.modeLab)} aria-hidden="true">{m.app_map_draw_as()}</span>
                <GlideGroup pill slide sx={s.mode} role="group" aria-label={m.app_map_draw_as()}>
                  {([markBest, "areas"] as const).map((e) => {
                    const on = (e === "areas") === (search.enc === "areas");
                    return (
                      <button key={e} type="button" aria-pressed={on} title={MARK_TITLE[e]?.()} onClick={() => nav({ enc: e === "areas" ? "areas" : undefined }, { push: true })} {...stylex.props(s.modeBtn, on && s.modeOn)}>
                        {e === "areas" ? (AREA_WORD[hoverLevel] ?? m.app_mark_areas)() : MARK_WORD[e]?.()}
                      </button>
                    );
                  })}
                </GlideGroup>
              </>
            ) : null}
            <GlideGroup pill slide sx={s.mode} role="group" aria-label={m.app_map_view()}>
              {[false, true].map((rel) => (
                <button key={String(rel)} type="button" aria-pressed={search.relief === rel} title={rel ? m.app_map_3d_title() : m.app_map_flat_title()} onClick={() => nav({ relief: rel }, { push: true })} {...stylex.props(s.modeBtn, search.relief === rel && s.modeOn)}>
                  {rel ? "3D" : m.app_map_flat()}
                </button>
              ))}
            </GlideGroup>
          </>
        )}
      </div>
    </main>
  );
});

const wholeArea = (level: string, n: string) =>
  (level === "tract" ? m.app_tip_whole_tract : level === "nta" ? m.app_tip_whole_nta : level === "zip" ? m.app_tip_whole_zip : m.app_tip_whole_area)({ n });
const clickFor = (level: string) =>
  (level === "tract" ? m.app_tip_click_tract : level === "nta" ? m.app_tip_click_nta : level === "zip" ? m.app_tip_click_zip : m.app_tip_click_area)();
const counted = (ev: EventFrame, n: number) => `${count(n)} ${countNoun(LAYER_INFO[ev.dataset]?.name ?? ev.dataset, ev.catLabel)}`;

// Layout breakpoints for the bottom strip. tokens-allow
const STRIP_NO_CURSOR = "@container strip (max-width: 839.98px)";
const STRIP_NO_BEARING = "@container strip (max-width: 679.98px)";
const STRIP_SHORT_CREDIT = "@container strip (max-width: 579.98px)";
const STRIP_M_NO_CURSOR = "@container strip (max-width: 959.98px)";
const STRIP_M_NO_BEARING = "@container strip (max-width: 799.98px)";
const STRIP_M_SHORT_CREDIT = "@container strip (max-width: 699.98px)";
const STRIP_TIGHT = "@container strip (max-width: 339.98px)";
const NARROW_PHONE = "@media (max-width: 379.98px)";

const s = stylex.create({
  gone: { display: "none" },
  stage: { gridArea: "stage", position: "relative", minWidth: 0, minHeight: 0, backgroundColor: color.void, overflow: "hidden", contain: "paint", isolation: "isolate", borderRadius: { default: shape.radiusLg, [media.phone]: 0 }, boxShadow: { default: depth.pane, [media.phone]: null } },
  map: { overflow: "hidden", position: "absolute", top: 0, left: 0, right: 0, bottom: { default: layout.strip, [media.phone]: layout.stripTouch } },
  mapFree: { overflow: "visible", bottom: { default: 0, [media.phone]: 0 } },
  caption: { position: "absolute", top: "12px", left: "12px", zIndex: 4, margin: 0, maxWidth: "calc(100% - 24px)", boxSizing: "border-box", height: "28px", lineHeight: "26px", paddingInline: "12px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontSize: t.sm, color: color.fg2, backgroundColor: color.glass, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule, borderRadius: shape.round, cornerShape: "round", boxShadow: depth.float },
  capWide: { display: { default: "block", [media.phone]: "none" } },
  capA: { color: color.fg, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
  capB: { backgroundColor: "transparent", borderWidth: 0, borderStyle: "none", padding: 0, color: color.fg, fontSize: "inherit", cursor: "pointer", textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
  mapWait: { opacity: 0 },
  mapIn: { opacity: 1, transitionProperty: "opacity", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut },
  posterImg: { position: "absolute", maxWidth: "none", left: { default: "calc(50% + var(--px))", [media.phone]: "calc(50% + var(--qx))" }, top: { default: "calc(50% + var(--py))", [media.phone]: "calc(50% + var(--qy))" }, width: { default: "var(--pw)", [media.phone]: "var(--qw)" }, height: { default: "var(--ph)", [media.phone]: "var(--qh)" } },
  posterLabelSharp: { transform: `translate(-50%,-50%) scale(${SHARP})` },
  posterLabel: { position: "absolute", transform: "translate(-50%,-50%)", left: { default: "calc(50% + var(--px))", [media.phone]: "calc(50% + var(--qx))" }, top: { default: "calc(50% + var(--py))", [media.phone]: "calc(50% + var(--qy))" } },
  drawing: { position: "absolute", left: "50%", top: "45%", transform: "translate(-50%,-50%)", fontSize: t.sm, color: color.fg3, pointerEvents: "none" },
  tip: { position: "absolute", zIndex: 5, pointerEvents: "none", transform: "translate(14px,14px)", backgroundColor: color.glass, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule, boxShadow: depth.float, borderRadius: shape.radiusMd, paddingBlock: "8px", paddingInline: "12px", minWidth: "190px", maxWidth: "320px" },
  tipA: { fontWeight: t.w500 },
  tipB: { fontSize: t.sm, color: color.fg2, marginTop: "2px", fontVariantNumeric: "tabular-nums" },
  tipHint: { fontSize: t.xs, color: color.fg3, marginTop: "4px" },
  strip: { position: "absolute", left: 0, right: 0, bottom: 0, height: { default: layout.strip, [media.phone]: layout.stripTouch }, display: "flex", alignItems: "center", gap: { default: "20px", [media.narrow]: "12px", [media.phone]: "4px", [STRIP_TIGHT]: "2px" }, paddingInline: { default: "8px", [media.phone]: "8px 4px" }, borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, backgroundColor: color.panel, fontSize: t.sm, fontVariantNumeric: "tabular-nums", color: color.fg2, zIndex: 3, whiteSpace: "nowrap", containerType: "inline-size", containerName: "strip" },
  scale: { display: { default: "flex", [media.phone]: "none" }, alignItems: "center", gap: "8px", flexShrink: 0 },
  bar: { height: "5px", borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.fg3, borderTopWidth: 0 },
  ro: { color: color.fg3, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", display: { default: "block", [STRIP_NO_CURSOR]: "none" } },
  brg: { display: { default: "inline", [STRIP_NO_BEARING]: "none" } },
  roM: { display: { default: "block", [STRIP_M_NO_CURSOR]: "none" } },
  brgM: { display: { default: "inline", [STRIP_M_NO_BEARING]: "none" } },
  attrShortM: { display: { default: "none", [STRIP_M_SHORT_CREDIT]: "inline" } },
  attrLongM: { display: { default: "inline", [STRIP_M_SHORT_CREDIT]: "none" } },
  sp: { flex: 1 },
  attr: { color: color.fg3, textDecoration: "none", ":hover": { color: color.fg2 }, flexShrink: 0 },
  attrShort: { display: { default: "none", [STRIP_SHORT_CREDIT]: "inline" } },
  attrLong: { display: { default: "inline", [STRIP_SHORT_CREDIT]: "none" } },
  compass: { display: { default: "flex", [media.phone]: "none" }, alignItems: "center", gap: "8px", flexShrink: 0 },
  cmp: { flexShrink: 0, borderRadius: shape.round, cornerShape: "round", borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } }, padding: 0, width: layout.hit, height: layout.hit, display: "grid", placeItems: "center", color: color.fg, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  mode: { display: "flex", gap: "2px", padding: "3px", borderRadius: shape.round, cornerShape: "round", backgroundColor: color.window, boxShadow: `inset 0 0 0 1px ${color.edge}`, flexShrink: 0 },
  modeLab: { fontSize: t.sm, color: color.fg3, flexShrink: 0, display: { default: "inline", [media.phone]: "none" } },
  modeBtn: { position: "relative", borderWidth: 0, borderRadius: shape.round, cornerShape: "round", backgroundColor: "transparent", paddingInline: { default: "11px", [media.phone]: "9px", [STRIP_TIGHT]: "4px" }, paddingBlock: 0, minHeight: { default: "24px", [media.phone]: "32px" }, fontSize: t.sm, color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, transitionProperty: "transform", transitionDuration: motion.press, transitionTimingFunction: motion.easeOut, transform: { default: null, ":active:not(:focus-visible)": "scale(0.97)" }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  corner: { position: "absolute", zIndex: 3, top: "12px", left: "12px", right: "12px", display: "flex", flexWrap: "wrap", gap: { default: "6px", [NARROW_PHONE]: "4px" }, pointerEvents: "none" },
  dock: { position: "absolute", zIndex: 5, right: { default: "12px", [media.phone]: "8px" }, bottom: { default: `calc(${layout.strip} + 12px)`, [media.phone]: `calc(${layout.stripTouch} + 2px)` }, paddingBlock: { default: 0, [media.phone]: "6px" }, display: "flex", flexDirection: "column-reverse", alignItems: { default: "stretch", [media.phone]: "flex-end" }, gap: { default: "8px", [media.phone]: "6px" }, width: { default: "300px", [media.phone]: "auto" }, maxWidth: { default: "340px", [media.phone]: "calc(100% - 16px)" }, maxHeight: { default: `calc(100% - ${layout.strip} - 64px)`, [media.phone]: `calc(100% - ${layout.stripTouch} - ${layout.touch} - 12px)` }, overflowY: "auto", pointerEvents: "none" },
  liveBtn: { minHeight: { default: "28px", [media.phone]: layout.touch }, whiteSpace: "nowrap", pointerEvents: "auto", backgroundColor: { default: color.glass, [media.hover]: { default: color.glass, ":hover": color.select } }, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, borderRadius: shape.round, cornerShape: "round", borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule, boxShadow: depth.float, cursor: "pointer", paddingInline: { default: "12px", [NARROW_PHONE]: "9px" } },
  glyph: { display: { default: "inline", [NARROW_PHONE]: "none" } },
  liveBtnUnder: { top: "48px" },
  cardsUnder: { "--map-card-top": "calc(48px + 28px + 8px)" },
  cardsUnderWide: { "--map-card-top": { default: "calc(48px + 28px + 8px)", [media.phone]: null } },
  liveBtnUnderWide: { top: { default: "48px", [media.phone]: "12px" } },
  liveMore: { display: { default: "inline", [media.phone]: "none" } },
  phoneCap: { display: { default: "none", [media.phone]: "inline" } },
  modeOn: { color: { default: color.fg, [media.hover]: { default: color.fg, ":hover": color.fg } }, backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": "transparent" } } },
});

interface PosterView { src: string; phoneSrc: string; light: { src: string; phoneSrc: string }; vars: Record<string, string>; labels: { name: string; vars: Record<string, string> }[] }

function usePoster(boot: Boot, r: Resolved, search: ViewSearch, eventFrame: EventFrame | undefined, quiet: boolean): PosterView | undefined {
  const geo = boot.datasets.geo!, rent = boot.datasets.rent!;
  const tk = TILE_KEY[r.info.level];
  const area = tk ? geo.tiles?.[tk] : undefined, land = geo.tiles?.borough, bounds = area?.bounds;
  const cur = r.info.entry.slices[r.year]?.[r.basis];
  const base = r.lens === "change" ? r.info.entry.slices[r.from]?.[r.basis] : undefined;
  const z = search.z;
  const plain = search.view === "map" && !search.relief && !search.net && !search.rank && !search.q && !search.sel.length && !search.focus && !search.steps.length && !search.chain && !eventFrame && search.layers.every((l) => l === "rent" || l === "boro" || isMapOverlay(l)) && !search.bearing && !search.pitch;
  if (!plain || !area || !land || !bounds || bounds.length !== 4 || !cur || (r.lens === "change" && !base) || (z && (z.zoom < POSTER_ZOOM[0] || z.zoom > POSTER_ZOOM[1]))) return undefined;
  const fade = encodingOf({ unit: "usd", uncertainty: "moe", hex: false, change: r.lens !== "amount", joined: false, ...(search.enc ? { asked: search.enc } : {}) }) === "fade";
  const bb = bounds as unknown as [number, number, number, number];
  const center: [number, number] = z ? [z.lon, z.lat] : LANDING.center;
  const at = (zoom: number, light = false) => ({
    src: posterSrc({ ...(light ? { light } : {}), z: zoom, bounds: bb, area: tileSet(area, zoom), land: tileSet(land, zoom), ids: r.info.entry.ids, cur, ...(base ? { base } : {}), lens: r.lens, breaks: [...breaksOf(rent, r.info.level, r.lens, r.basis)], boro: search.layers.includes("boro"), ...(fade && !quiet ? { fade: true } : {}), ...(quiet ? { neutral: true } : {}) }),
    box: posterBox(bb, zoom), zoom,
  });
  const d = at(z ? z.zoom : LANDING.zoom), q = at(z ? z.zoom : LANDING.phoneZoom);
  const px = (n: number) => `${Math.round(n * 100) / 100}px`;
  const vars = {
    "--px": px(d.box.x0 - worldX(center[0], d.zoom)), "--py": px(d.box.y0 - worldY(center[1], d.zoom)), "--pw": px(d.box.w), "--ph": px(d.box.h),
    "--qx": px(q.box.x0 - worldX(center[0], q.zoom)), "--qy": px(q.box.y0 - worldY(center[1], q.zoom)), "--qw": px(q.box.w), "--qh": px(q.box.h),
  };
  const labels = d.zoom > LABEL_ZOOM.boroughBelow ? [] : boot.boroughLabels.map(([name, lon, lat]) => {
    const [dx, dy] = offsetOf(lon, lat, center, d.zoom), [qx, qy] = offsetOf(lon, lat, center, q.zoom);
    return { name, vars: { "--px": px(dx), "--py": px(dy), "--qx": px(qx), "--qy": px(qy) } };
  });
  return { src: d.src, phoneSrc: q.src, light: { src: at(d.zoom, true).src, phoneSrc: at(q.zoom, true).src }, vars, labels };
}

const BOROUGH_LABEL = labelStyle(true);
const sharpened = (vars: Record<string, string>) =>
  Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, v.endsWith("px") ? `${Math.round(parseFloat(v) * SHARP * 100) / 100}px` : v]));

function Poster({ p: next, free = false }: { p: PosterView; free?: boolean }) {
  const [p, setP] = useState(next);
  const pick = useThemePick();
  useEffect(() => {
    if (next.src === p.src && next.phoneSrc === p.phoneSrc) return setP(next);
    let live = true;
    const img = new Image();
    const set = currentScheme() === "light" ? next.light : next;
    img.src = matchMedia("(max-width: 899.98px)").matches ? set.phoneSrc : set.src;
    const swap = () => live && setP(next);
    img.decode().then(swap, swap);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next]);
  return (
    <div {...stylex.props(s.map, free && s.mapFree)} aria-hidden="true">
      <picture>
        {pick === null ? <source media="(max-width: 899.98px) and (prefers-color-scheme: light)" srcSet={p.light.phoneSrc} /> : null}
        <source media="(max-width: 899.98px)" srcSet={pick === "light" ? p.light.phoneSrc : p.phoneSrc} />
        {pick === null ? <source media="(prefers-color-scheme: light)" srcSet={p.light.src} /> : null}
        <img src={pick === "light" ? p.light.src : p.src} alt="" fetchPriority="high" decoding="async" {...stylex.props(s.posterImg)} style={free ? sharpened(p.vars) : p.vars} />
      </picture>
      {p.labels.map((l) => (
        <span key={l.name} {...stylex.props(s.posterLabel, free && s.posterLabelSharp)} style={(free ? sharpened(l.vars) : l.vars) as React.CSSProperties}>
          <span style={BOROUGH_LABEL}>{l.name}</span>
        </span>
      ))}
    </div>
  );
}
