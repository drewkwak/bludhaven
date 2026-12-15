// W3.B: the stage. The first view shows a picture of the map, drawn on the server from the same
// tiles and numbers (features/poster), and the live map starts only when someone reaches for it:
// a pointer over the stage, a wheel, a touch, a focus, or a question that moves the camera. It
// draws underneath, then fades in over the picture, which matches it pixel for pixel in color and
// place, so nothing jumps. Views the picture can't show (3D, a selection, a turned camera) start
// the live map once the main thread is quiet. Instruments sit in a strip docked under the map;
// nothing sits on the map except the hover readout.
import { letSwipeBack } from "../../lib/swipe";
import { afterPress } from "../../lib/afterPress";
import * as stylex from "@stylexjs/stylex";
import { GlideGroup } from "@bludhaven/ui";
import { withinAt } from "../../lib/join";
import { forwardRef, lazy, startTransition, Suspense, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { PALETTES } from "@bludhaven/ui/tokens/ink";
import { currentScheme, useScheme, useThemePick } from "../../lib/theme";
import { count, encodingOf, fadeOf, moeUsd, pct, span, usd, type ViewSearch } from "@bludhaven/schema";
import type { EncodingView } from "../../lib/encoding";
import type { CameraView } from "../../lib/cameras";
import type { PinView } from "../../lib/kinds";
import { LINE_HEX } from "@bludhaven/ui/tokens/lines.stylex";
import { station as stationOf, subwayFeatures, subwayHash, type MapStation, type SubwayMapFile } from "../../lib/subwayMap";
import type { AreaState } from "@bludhaven/map";
import type { Boot } from "../../lib/boot";
import { warmOn } from "./warmLayer";
import { afterPaint } from "../../lib/afterPaint";
import type { TripFiles } from "../subway/Trip";
import { headlineCube, loadCube, loadIds, loadLabels, loadManifest, loadPlaces } from "../../lib/data";
import { LAYER_INFO } from "@bludhaven/catalog";
import { breaksOf, heightOf, placeUse, type Frame, type Resolved } from "../../lib/view";
import { LABEL_ZOOM, labelStyle } from "@bludhaven/map/labels";
import { MOTION_MS } from "@bludhaven/ui/tokens/motion.stylex";
import { Skyline } from "../guide/Skyline";
import { offsetOf, POSTER_ZOOM, posterBox, posterSrc, skyView, tileSet, worldX, worldY } from "../poster/geometry";
import type { Focus } from "../../lib/stats";
import type { Places } from "../../lib/data";
import type { SetFile } from "../../lib/sets";
import type { EventFrame } from "../../lib/eventFrame";
import type { AnswerPaint, MarkLight } from "../../lib/answerMap";
import { title as titleCase } from "../../lib/titleCase";
import type { Nav } from "../shell/Workspace";
import { countNoun } from "../../lib/countNoun";
import { pickCurbAt } from "../park/store";
import { pickRestroomAt } from "../help/store";
// The page already preloads this file for its own text; the map sets street names in it too.
import fontUrl from "../../fonts/hanken-sub.woff2?url";
import { helpOn, isMapOverlay, withOverlay } from "../../lib/overlays";
import { KeyDockContext } from "../shell/KeyDock";
import { useEscape } from "../shell/useEscape";
import { locateMe, meLabel, useMe } from "../../lib/myLocation";

/**
 * The Skyline tilts the picture in 3D, and the browser draws a tilted layer at its own size, so the
 * near side, magnified by the perspective and the zoom, came out soft. Under the tilt the picture is
 * laid out at SHARP times its size and scaled back down, so it has the pixels to stay crisp.
 */
const SHARP = 2;
import { mark311 } from "../../lib/pill311";
import { intlLocale, localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

// The table (and its virtualizer) is a separate chunk: most visits never open it. Pointing at the
// Table button starts the download, so the switch is instant.
const loadTable = () => import("../table/Table");
const Cameras = lazy(() => import("./Cameras").then((m) => ({ default: m.Cameras })));
const Pins = lazy(() => import("./Pins").then((m) => ({ default: m.Pins })));
let prioFile: Promise<object | null> | undefined;
/** The priority streets' lines and corners, fetched once. */
const priorityStreets = () =>
  (prioFile ??= import("../priority-streets/mapFile").then((f) => f.loadPriorityMap()).catch(() => null));
const Curbs = lazy(() => import("../park/Curbs").then((m) => ({ default: m.Curbs })));
const SubwayMap = lazy(() => import("../subway/SubwayMap").then((m) => ({ default: m.SubwayMap })));
const Help = lazy(() => import("../help/Help").then((m) => ({ default: m.Help })));
const Table = lazy(() => loadTable().then((m) => ({ default: m.Table })));

export interface StageApi {
  fly: (center: [number, number], zoom: number, kind: "place" | "city") => void;
  fitBox: (b: [number, number, number, number]) => void;
  /** Fly to an address and return the area under it. */
  areaAt: (lon: number, lat: number) => Promise<string | null>;
  /** Lights one priority street or corner (by its name, in a board), as a row beside the map is hovered. */
  lightPriority: (board: string, name: string | null) => void;
}

type MapInst = InstanceType<Awaited<ReturnType<typeof import("@bludhaven/map").loadRentMap>>>;
/** Builds the live map, or answers undefined where the browser can't draw it (no WebGL2). */
function attempt<T>(make: () => T): T | undefined {
  try {
    return make();
  } catch (e) {
    console.warn("map", e instanceof Error ? e.message : e);
    return undefined;
  }
}

const MARK_WORD: Record<string, () => string> = { hex: m.app_mark_hex, fade: m.app_mark_fade, bivariate: m.app_mark_both, dots: m.app_mark_dots };
const MARK_TITLE: Record<string, () => string> = {
  hex: m.app_mark_hex_title,
  dots: m.app_mark_dots_title,
  fade: m.app_mark_fade_title,
  bivariate: m.app_mark_both_title,
  areas: m.app_mark_areas_title,
};
const THIRD = [m.app_third_low, m.app_third_middle, m.app_third_high];
const AREA_WORD: Record<string, () => string> = { tract: m.app_mark_tracts, nta: m.app_mark_areas, zip: m.app_mark_zips };
const LANDING = { center: [-73.94, 40.7] as [number, number], zoom: 10.2, phoneZoom: 9.35 };
const BORO_NTA: Record<string, string> = { "36061": "MN", "36005": "BX", "36047": "BK", "36081": "QN", "36085": "SI" };
const TILE_KEY: Record<string, string> = { tract: "tract-2020", nta: "nta-2020", zip: "zip-2020" };

/**
 * Starts the live map once the page's first frame is up and the main thread has a moment: with no
 * picture to show first (a view the start picture doesn't cover, such as a street-level link), the
 * map is all there is to see, so it does not wait for the page to go quiet as well.
 */
function afterFirstFrame(cb: () => void) {
  let live = true;
  const ric = (globalThis as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const frame = requestAnimationFrame(() => {
    if (!live) return;
    if (ric) ric(() => live && cb(), { timeout: 150 });
    else setTimeout(() => live && cb(), 0);
  });
  return () => {
    live = false;
    cancelAnimationFrame(frame);
  };
}

export const Stage = forwardRef<StageApi, {
  boot: Boot; r: Resolved; fr: Frame | undefined; search: ViewSearch; selected: string | null;
  onSelect: (id: string | null, add?: boolean) => void; nav: Nav;
  focus?: Focus; inside?: Set<string>; highlight: Set<string> | null; listHover: string | null;
  places?: Places; onListHover: (id: string | null) => void; setFile?: SetFile; caption?: string; eventFrame?: EventFrame;
  /** A panel answer's own map (lib/answerPaint), when no dataset layer draws the question. */
  paint?: AnswerPaint | null;
  /** The lit record of a marks answer, shared with its list (lib/answerMap AnswerMarks). */
  marks?: MarkLight;
  /** Right-click on an area, in page coordinates: the Around menu. */
  onAround?: (a: { id: string; x: number; y: number }) => void;
  /** The mark (ADR 0019): hex bins, the margin fade, the two-variable color, or plain areas. */
  encoding?: EncodingView;
  /** License-plate readers (the alpr layer), drawn over everything with their credit. */
  cameras?: CameraView;
  /** Places an answer is about, as dots (ADR 0030), with the area shading as an option. */
  pins?: { v: PinView; shade: boolean; onShade?: (on: boolean) => void };
  /** Stacked searches drawn on this map (features/place/stackLayer): color, dots, outline. */
  stack?: import("@bludhaven/map").StackLayer | null;
  /** The Subway layer (the subway set's map file): lines in their colors and stations to tap. */
  subway?: { file?: SubwayMapFile; failed: boolean };
  /** Draw the areas uncolored: cameras asked about alone, or an answer that paints nothing of its own over the rent map (QA-106). */
  neutral?: boolean;
  /** Beside the first-timer guide (ADR 0027): the city drawn plain, with no data colors and no controls. */
  quiet?: boolean;
  /** The answer on its own (ADR 0029): the strip keeps the scale and the credit, not the instruments. */
  simple?: boolean;
  /** A phone's full-screen map, and its switch. */
  big?: boolean;
  onBig?: (big: boolean) => void;
}>(function Stage({ boot, r, fr, search, selected, onSelect, nav, focus, inside, highlight, listHover, places, onListHover, setFile, caption, eventFrame, paint, marks, onAround, encoding, cameras, pins, stack, subway, neutral: plain, quiet = false, simple = false, big = false, onBig }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const stageEl = useRef<HTMLElement>(null);
  const mapRef = useRef<MapInst | null>(null);
  const [ready, setReady] = useState(false);
  // The browser can't draw the live map (no WebGL2, or it is turned off): say so instead of "Drawing map…".
  const [noGl, setNoGl] = useState(false);
  // The map takes plain colors: a theme change makes a new one where the last one was looking.
  const scheme = useScheme();
  const P = PALETTES[scheme];
  const lastCam = useRef<{ center: [number, number]; zoom: number; pitch: number; bearing: number } | null>(null);
  // The reader's spot, once they press Near me here or in a list: a dot on the map.
  const me = useMe();
  useEffect(() => {
    if (ready) mapRef.current?.setMe(me.at ? [me.at.lon, me.at.lat] : null);
  }, [ready, me.at]);
  // Beside the guide the picture is the Skyline, drawn only from the poster. A map position the
  // poster can't draw (zoomed in past its range, or turned or tilted, as a cleared search can leave
  // the URL) is set aside there, so the guide shows the city instead of a blank map that can't move.
  const sky = quiet ? skyView(search) : search;
  const poster = usePoster(boot, r, sky, eventFrame, quiet || !!plain);
  // Picture first: the live map waits for intent. `want` starts it; `shown` fades it in.
  const pictureFirst = useRef(!!poster).current;
  const [want, setWant] = useState(!poster);
  const pressing = useRef(false);
  const [posterOn, setPosterOn] = useState(!!poster);
  const [shown, setShown] = useState(!poster);
  const firstSrc = useRef(poster?.src);
  const pendingFly = useRef<{ center: [number, number]; zoom: number } | null>(null);
  const [hover, setHover] = useState<{ id: string; name: string; x: number; y: number; cell?: number } | null>(null);
  // The priority street or corner under the pointer (or tapped): its name and a street's ends.
  const [prioTip, setPrioTip] = useState<{ name: string; from?: string; to?: string; sure?: boolean; x: number; y: number } | null>(null);
  // The camera card: a clicked pin's index in the set, where it was clicked.
  const [sta, setSta] = useState<MapStation | null>(null);
  // The overlays' keys stack here (features/shell/KeyDock), instead of each covering the last.
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  const staRef = useRef<SubwayMapFile | undefined>(undefined);
  const [cam, setCam] = useState<{ i: number; x: number; y: number; streets?: string[] } | null>(null);
  const [pin, setPin] = useState<{ i: number; x: number; y: number } | null>(null);
  const [inst, setInst] = useState({ zoom: LANDING.zoom, lat: LANDING.center[1], lon: LANDING.center[0], bearing: 0, pitch: 0, cursor: undefined as [number, number] | undefined });
  const geo = boot.datasets.geo!;
  const frRef = useRef(fr);
  frRef.current = fr;
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  const marksRef = useRef(marks);
  marksRef.current = marks;
  const aroundRef = useRef(onAround);
  aroundRef.current = onAround;
  const navRef = useRef(nav);
  navRef.current = nav;
  const focusRef = useRef(focus);
  focusRef.current = focus;

  useImperativeHandle(ref, () => ({
    fly: (center, zoom, kind) => {
      const o = { center, zoom: matchMedia("(max-width: 899.98px)").matches ? zoom - 0.8 : zoom };
      if (mapRef.current) return mapRef.current.fly(o, kind);
      pendingFly.current = o;
      setWant(true);
    },
    fitBox: (b) => {
      if (mapRef.current) return mapRef.current.fitBox(b);
      pendingBox.current = b;
      setWant(true);
    },
    areaAt: async (lon, lat) => (mapRef.current ? mapRef.current.areaAt(lon, lat) : null),
    lightPriority: (board, name) => mapRef.current?.lightPriority(board, name),
  }), []);
  const pendingBox = useRef<[number, number, number, number] | null>(null);

  // A sideways trackpad swipe is the browser's Back, not a map move (lib/swipe).
  useEffect(() => (stageEl.current ? letSwipeBack(stageEl.current) : undefined), []);

  // A phone has no hover to give warning, so the first drag on the picture would only start the
  // live map and never move it (the map waits for that press to end). With the stage on screen, a
  // phone starts the map once the page is quiet instead, so the first drag pans.
  useEffect(() => {
    const el = stageEl.current;
    if (want || !el || quiet || !matchMedia("(pointer: coarse)").matches || typeof IntersectionObserver === "undefined") return;
    let stop: (() => void) | undefined;
    const io = new IntersectionObserver(([en]) => {
      if (!en?.isIntersecting || stop) return;
      stop = afterFirstFrame(() => startTransition(() => setWant(true)));
    });
    io.observe(el);
    return () => (io.disconnect(), stop?.());
  }, [want, quiet]);

  // Intent: anything that reaches for the map starts it. So does leaving the pictured view.
  useEffect(() => {
    const el = stageEl.current;
    // Beside the guide the picture is the Skyline, so nothing there starts the live map.
    if (want || !el || quiet) return;
    const go = (e: Event) => {
      // A press (a tap on a phone) is still going on: the map waits for it to end (afterPress).
      if (e.type === "pointerdown" || e.type === "touchstart") {
        pressing.current = true;
        // Ended before the map's code arrived: nothing to wait for then.
        const up = () => setTimeout(() => (pressing.current = false), 150);
        addEventListener("pointerup", up, { once: true, capture: true });
        addEventListener("pointercancel", up, { once: true, capture: true });
      }
      // A transition: the render it starts yields to the press's own paint.
      startTransition(() => setWant(true));
    };
    const evs = ["pointermove", "pointerdown", "wheel", "touchstart", "focusin"] as const;
    evs.forEach((e) => el.addEventListener(e, go, { passive: true }));
    return () => evs.forEach((e) => el.removeEventListener(e, go));
  }, [want, quiet]);
  useEffect(() => {
    if (!want && poster?.src !== firstSrc.current) setWant(true);
  }, [poster?.src, want]);

  // Create the map: at once when someone reached for it, or on idle after first paint.
  useEffect(() => {
    if (!want) return;
    let dead = false;
    const start = async () => {
      const [RentMap, labels] = await Promise.all([import("@bludhaven/map").then((m) => m.loadRentMap()), loadLabels(geo)]);
      if (dead || !box.current) return;
      // Building the map is one long task (about 250 ms on a mid-range phone). Inside the tap that
      // asked for it, it is that tap's delay before anything paints (INP); after it, it is not.
      await afterPress(pressing);
      if (dead || !box.current) return;
      const origin = location.origin;
      const tl = (k: string) => {
        const x = geo.tiles![k]!;
        return { url: `${origin}/pub/${x.url}`, minzoom: x.minzoom, maxzoom: x.maxzoom };
      };
      const phone = matchMedia("(max-width: 899.98px)").matches;
      const z = search.z;
      const el = box.current;
      const m = attempt(() => new RentMap({
        container: el,
        borough: tl("borough"),
        // The live map asks for its cut of the basemap: only the layers it draws (tiles handler, MAP_LAYERS).
        ...(geo.tiles!.basemap ? { basemap: (({ url, ...b }) => ({ ...b, url: url.replace(/\.mvt$/, ".map.mvt") }))(tl("basemap")) } : {}),
        layers: Object.fromEntries(Object.values(TILE_KEY).map((k) => [k, tl(k)])),
        active: TILE_KEY[r.info.level] ?? "tract-2020",
        labels,
        font: new URL(fontUrl, location.href).href,
        scheme,
        camera: lastCam.current ? lastCam.current
          : pendingFly.current ? pendingFly.current
          : z ? { center: [z.lon, z.lat], zoom: z.zoom, pitch: search.pitch ?? 0, bearing: search.bearing ?? 0 }
          : { center: LANDING.center, zoom: phone ? LANDING.phoneZoom : LANDING.zoom },
        reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
        onHover: setHover,
        onPriority: setPrioTip,
        onCamera: setCam,
        onCurb: (c) => pickCurbAt(c ? c.i : null),
        onPin: setPin,
        onMark: (i) => { if (i !== null) marksRef.current?.pick(i, "map"); },
        onMarkHover: (i) => marksRef.current?.light(i),
        onRestroom: (c) => pickRestroomAt(c ? c.i : null),
        onStation: (c) => {
          const f = staRef.current;
          setSta(c && f?.stations[c.i] ? stationOf(f.stations[c.i]!) : null);
        },
        onSelect: (id, add) => selectRef.current(id, add),
        onContext: (id, x, y) => {
          const b = box.current?.getBoundingClientRect();
          if (b) aroundRef.current?.({ id, x: b.left + x, y: b.top + y });
        },
        onMove: (mm) => {
          lastCam.current = { center: [mm.lon, mm.lat], zoom: mm.zoom, pitch: mm.pitch, bearing: mm.bearing };
          setInst((s) => ({ ...s, ...mm }));
        },
        // Always both keys: a map turned back north or flat clears them, so a reload or a shared link
        // doesn't open rotated, and the quick first picture (no bearing, no pitch) still applies.
        onMoveEnd: (mm) => navRef.current({ z: { zoom: mm.zoom, lat: mm.lat, lon: mm.lon }, bearing: mm.bearing || undefined, pitch: mm.pitch || undefined }),
      }));
      if (!m) return setNoGl(true);
      mapRef.current = m;
      if (import.meta.env.DEV) (window as unknown as { __map: unknown }).__map = m;
      m.map.on("error", (e) => console.error("map", e.error?.message ?? e));
      await m.whenReady();
      if (dead) return;
      setReady(true);
      if (pendingBox.current) m.fitBox(pendingBox.current);
      else if (!z && focusRef.current?.bbox) m.fitBox(focusRef.current.bbox);
    };
    const stop = pictureFirst ? (void start(), () => {}) : afterFirstFrame(() => void start());
    // [ and ] rotate only while the map has focus, so single-key shortcuts never fire from
    // elsewhere on the page (WCAG 2.1.4).
    const onKey = (e: KeyboardEvent) => {
      if (!box.current?.contains(document.activeElement)) return;
      if (e.key === "[" || e.key === "]") mapRef.current?.rotateBy(e.key === "]" ? 15 : -15);
    };
    addEventListener("keydown", onKey);
    return () => {
      dead = true;
      stop();
      removeEventListener("keydown", onKey);
      mapRef.current?.destroy();
      mapRef.current = null;
      // Everything drawn on the map is drawn again on the next one (the effects that wait for `ready`).
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, scheme]);

  // The camera follows the place in the URL, however it got there (a chip, Back, a saved case):
  // a new focus is framed, and removing it with nothing else open returns to the city. Paths that
  // frame something themselves (a search, a ranking, a click) still do; this only fills the gaps.
  const placeKey = focus?.id ?? "";
  const lastPlace = useRef(placeKey);
  useEffect(() => {
    const was = lastPlace.current;
    const m = mapRef.current;
    if (!m || !ready || was === placeKey) return;
    lastPlace.current = placeKey;
    if (focus?.bbox) m.fitBox(focus.bbox);
    else if (!placeKey && !search.rank && !search.sel.length) {
      const phone = matchMedia("(max-width: 899.98px)").matches;
      m.fly({ center: LANDING.center, zoom: phone ? LANDING.phoneZoom : LANDING.zoom }, "city");
    }
  }, [placeKey, ready]);

  // Push the frame into feature-state. Instant: year scrubbing and play never animate.
  // When the question is about a dataset and not rent, that dataset colors the map instead.
  const pf = !eventFrame && paint?.kind === "areas" ? paint.frame : undefined;
  const pLevel = pf && paint?.kind === "areas" ? paint.level : undefined;
  const F = eventFrame?.frame ?? pf ?? fr;
  const dim = !eventFrame && !pf && (paint?.kind === "points" || paint?.kind === "marks" || search.layers.some((l) => l !== "rent" && l !== "boro"));
  // An answer's own map (paint) takes the stage; the marks of ADR 0019 apply to the view's measure.
  const fade = encoding?.enc === "fade" && !eventFrame && !paint;
  const bi = encoding?.enc === "bivariate" && !paint ? encoding.bi : undefined;
  // After the press's own frame (lib/afterPaint): repainting every area is the map's heaviest work.
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready) return;
    return afterPaint(() => {
      if (mapRef.current !== m) return;
      m.setActive(TILE_KEY[eventFrame?.level ?? pLevel ?? r.info.level] ?? "tract-2020");
      m.setRamp(pf ? P.count : eventFrame ? (eventFrame.change ? P.change : P.count) : r.lens === "change" ? P.change : P.amount, dim);
      m.setFade(fade);
      m.setBivariate(!!bi);
      if (!F) return;
      const next = new Map<string, AreaState>();
      F.ids.forEach((id, i) => {
        const a = F.areas[i]!;
        const wm = !bi && (eventFrame ? !!eventFrame.change : !pf && r.lens === "change") && a.change != null && !a.clear;
        next.set(id, { k: a.k, wm, tc: a.top, h: eventFrame ? Math.min(420, Math.sqrt(a.value ?? 0) * 12) : pf ? (a.k + 1) * 40 : heightOf(r.lens, a), ...(fade ? { f: fadeOf(a.value, a.moe) } : {}), ...(bi ? { b: bi.classes.get(id) ?? -1 } : {}) });
      });
      m.setStates(next, !!pf);
    });
  }, [F, ready, r.lens, r.info.level, dim, eventFrame?.level, !!eventFrame?.change, pLevel, fade, bi]);

  // A panel's areas about one borough or neighborhood frame it (QA-424).
  const areaBoxes = useRef<[number, number, number, number] | undefined>(undefined);
  areaBoxes.current = paint?.kind === "areas" && !eventFrame ? paint.box : undefined;
  const areaBox = `${areaBoxes.current?.join() ?? ""}|${paint?.kind === "areas" ? (paint.fitKey ?? "") : ""}`;
  useEffect(() => {
    const m = mapRef.current;
    const b = areaBoxes.current;
    if (m && ready && b) m.fitBox(b);
  }, [areaBox, ready]);

  // License-plate readers: pins and wedges over the map; a new set closes any open card.
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready) return;
    m.setCameras(cameras ? { points: cameras.points, wedges: cameras.wedges, colors: cameras.colors } : null, !!plain);
    setCam(null);
  }, [cameras, ready, plain]);
  // A list answer's records as numbered marks, framed; nothing else of the dataset is drawn.
  const markSet = paint?.kind === "marks" ? paint : undefined;
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready) return;
    m.setMarks(markSet ? {
      type: "FeatureCollection",
      features: markSet.marks.flatMap((p, i) => (p ? [{ type: "Feature", id: i, properties: { n: i + 1 }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } }] : [])),
    } : null);
    if (markSet?.box) m.fitBox(markSet.box);
  }, [markSet, ready]);
  const markLit = markSet ? marks?.lit ?? null : null;
  useEffect(() => {
    if (ready) mapRef.current?.lightMark(markLit);
  }, [markLit, markSet, ready]);
  // A row picked in the list: the map goes to its mark, close enough to see the street.
  const markPick = marks?.picked;
  useEffect(() => {
    const m = mapRef.current;
    const p = markPick && markSet?.marks[markPick.i];
    if (!m || !ready || !p || markPick.from !== "list") return;
    m.fly({ center: [p.lon, p.lat], zoom: Math.max(m.map.getZoom(), 16) }, "place");
  }, [markPick, ready]);
  // Places as dots: a new list closes any open card.
  const pinV = pins?.v;
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready) return;
    m.setPins(pinV ? pinV.points : null, !!plain);
    setPin(null);
  }, [pinV, ready, plain]);
  useEscape(!!pin, () => setPin(null));
  // The Subway layer: the lines and stations; a link from a building page (#st=…&from=…) opens its
  // station and draws the walk to it.
  const subFile = subway?.file;
  staRef.current = subFile;
  const subFeatures = useMemo(() => (subFile ? subwayFeatures(subFile, LINE_HEX) : null), [subFile]);
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready) return;
    m.setSubway(subFeatures);
  }, [subFeatures, ready]);
  // The station a link names opens as soon as the subway file is in, not after the map's first draw,
  // which on a cold load comes seconds later (QA-331): its next trains don't need the map.
  useEffect(() => {
    if (!subFile) return setSta(null);
    const h = subwayHash(location.hash);
    const row = h.st ? subFile.stations.find((x) => x[0] === h.st) : undefined;
    if (row) setSta(stationOf(row));
  }, [subFile]);
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready) return;
    const h = subwayHash(location.hash);
m.setSubwayFocus(sta ? sta.at : null, sta && h.st === sta.id ? (h.from ?? null) : null);
    if (!sta) m.setSubwayLine(null);
  }, [sta, ready, subFeatures]);
  useEscape(!!sta, () => setSta(null));
  // A trip asked about from a place with no building page ("from Park Slope to Midtown") opens the
  // station nearest its start; the station's card plans the trip from that point.
  const tripFrom = sta ? (() => { const h = subwayHash(location.hash); return h.st === sta.id ? h.from : undefined; })() : undefined;
  const [tripFiles, setTripFiles] = useState<TripFiles | null>(null);
  useEffect(() => {
    if (!tripFrom || tripFiles || !boot.root.datasets.transit) return;
    let live = true;
    void Promise.all([
      loadManifest(boot.root, boot.datasets, "transit").catch(() => undefined),
      loadManifest(boot.root, boot.datasets, "placenames").catch(() => undefined),
    ]).then(([t, n]) => {
      if (live && t?.files?.graph) setTripFiles({ graph: t.files.graph, names: n?.files?.index ?? null, places: geo.files?.places ?? null });
    });
    return () => { live = false; };
  }, [tripFrom, tripFiles, boot, geo]);
  const subwayLayer = search.layers.includes("subwaymap");
  // Street cleaning curbs: drawn and explained by features/park/Curbs, loaded with the layer.
  const aspOn = search.layers.includes("asp") && !!boot.root.datasets.asp;
  // Free help (public restrooms among it): dots over whatever the map shows, drawn and explained by features/help.
  const rrOn = helpOn(search.layers) && !!(boot.root.datasets.restrooms || boot.root.datasets.help);
  // On alone, the side panel carries the key (shell/Workspace restroomsOnly).
  const rrAlone = rrOn && !!plain && !search.layers.some((l) => l === "rent" || l === "alpr" || l === "asp" || l === "subwaymap");
  // A question that names a maker ("flock cameras") keeps that maker's cameras bright (QA-121).
  const camFocus = useMemo(
    () => (cameras && /\b(de)?flock\b/i.test(search.q ?? "") ? cameras.set.makers.flatMap((mk, i) => (/flock/i.test(mk) ? [i] : [])) : []),
    [cameras, search.q],
  );
  useEffect(() => {
    if (ready && cameras) mapRef.current?.setCameraFocus(camFocus);
  }, [camFocus, cameras, ready, plain]);
  useEscape(!!cam, () => setCam(null));

  // Hex bins (ADR 0019): equal cells over the areas, for a count with a location.
  const hex = encoding?.enc === "hex" && !paint ? encoding.hex : undefined;
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready) return;
    // Each repaints the areas under it: after the press's frame, as the recolor above.
    return afterPaint(() => m.setHex(hex ? { fc: hex.fc, breaks: hex.breaks, width: hex.width } : null));
  }, [hex, ready]);
  // Stacked searches (ADR 0028): the measures in one place on this map, over neutral areas.
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready) return;
    // Each repaints the areas under it: after the press's frame, as the recolor above.
    return afterPaint(() => m.setStack(stack ?? null));
  }, [stack, ready]);
  // Dots (ADR 0031): one where each thing happened, for a small located set.
  const dots = encoding?.enc === "dots" && !paint ? encoding.dots : undefined;
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready) return;
    // Each repaints the areas under it: after the press's frame, as the recolor above.
    return afterPaint(() => m.setDots(dots ? { fc: dots.fc } : null));
  }, [dots, ready]);

  // The Streets Plan's priority streets (features/priority-streets): one file, fetched when the layer is first on.
  const prioOn = search.layers.includes("priority");
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready) return;
    if (!prioOn) return m.setPriority(null);
    let live = true;
    void priorityStreets().then((fc) => {
      if (live && fc) m.setPriority(fc);
    });
    return () => {
      live = false;
    };
  }, [prioOn, ready]);

  // An owner network (ADR 0013): its lots as rings sized by homes, framed. It takes the overlay's place.
  const [net, setNet] = useState<{ id: string; n: number; caption: string } | null>(null);
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready) return;
    if (!search.net || !boot.root.datasets.owners) return setNet(null);
    let live = true;
    const id = search.net;
    void import("../owners/onMap").then(({ showNetwork }) => showNetwork(boot, id, m, () => live)).then((n) => { if (live && n) setNet(n); });
    return () => {
      live = false;
    };
  }, [search.net, ready]);
  // The handoff: once the live map has drawn this frame (or someone moves it), it fades in over
  // the picture, and the picture goes when the fade is done.
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready || shown || !F) return;
    const show = () => setShown(true);
    m.map.once("idle", show);
    m.map.once("movestart", show);
    return () => {
      m.map.off("idle", show);
      m.map.off("movestart", show);
    };
  }, [ready, F, shown]);
  useEffect(() => {
    if (!shown || !posterOn) return;
    // The fade's end removes the picture; the timer covers a fade that never runs (reduced motion).
    const el = box.current;
    const end = (e: TransitionEvent) => e.target === el && setPosterOn(false);
    el?.addEventListener("transitionend", end);
    const t = setTimeout(() => setPosterOn(false), MOTION_MS.fade * 8);
    return () => {
      el?.removeEventListener("transitionend", end);
      clearTimeout(t);
    };
  }, [shown, posterOn]);

  // Overlay: one event dataset as rings at area centers, for the shown calendar year.
  const ovLayer = search.layers.find((l) => l !== "alpr" && LAYER_INFO[l]?.overlay && boot.root.datasets[LAYER_INFO[l].dataset!]);
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready || search.net) return;
    // A panel's points (the worst intersections): rings sized by its count, framed.
    if (paint?.kind === "marks") return m.setOverlay(null);
    if (paint?.kind === "points" && !eventFrame) {
      m.setOverlay(paint.points);
      m.rescaleOverlay(Math.max(1, ...paint.points.map((p) => p[2])));
      if (paint.box) m.fitBox(paint.box);
      return;
    }
    // An answer's own areas take the stage: no rings of the dataset over them.
    if (!ovLayer || eventFrame || paint?.kind === "areas") return m.setOverlay(null);
    let live = true;
    void (async () => {
      const ds = await loadManifest(boot.root, boot.datasets, LAYER_INFO[ovLayer]!.dataset!);
      const entry = ds ? headlineCube(ds) : undefined;
      if (!entry || !live) return;
      const ys = Object.keys(entry.slices).map(Number);
      if (!ys.length) return;
      const y = ys.includes(r.year) ? r.year : ys.reduce((a, b) => (Math.abs(b - r.year) < Math.abs(a - r.year) ? b : a));
      const [ids, cube, places] = await Promise.all([loadIds(entry.ids), loadCube(entry.slices[y]!.nominal ?? Object.values(entry.slices[y]!)[0]!), loadPlaces(geo)]);
      if (!live) return;
      const vals = cube.years[0]!.value;
      const pts: [number, number, number][] = [];
      ids.forEach((id, i) => {
        const c = entry.level === "zip" ? places.zip?.[id]
          : entry.level === "nta" ? (places.nta[id] ? ([places.nta[id][2], places.nta[id][3]] as [number, number]) : undefined)
          : places.tract[id] ? ([places.tract[id][3], places.tract[id][4]] as [number, number]) : undefined;
        if (c && vals[i] !== 65535) pts.push([c[0], c[1], vals[i]! * (entry.scale ?? 1)]);
      });
      m.setOverlay(pts);
      m.rescaleOverlay(Math.max(...pts.map((p) => p[2])));
    })();
    return () => {
      live = false;
    };
  }, [ovLayer, r.year, ready, !!eventFrame, search.net, paint?.kind === "points" ? paint : paint?.kind]);

  // Focus: dim everything outside the place and outline it.
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready || !fr) return;
    if (!inside) return m.setFocus(null, null);
    // The level actually drawn: an answer's own areas (neighborhoods) or a dataset's level, else the view's.
    // Lighting tract ids on a neighborhood map grayed it all (QA-89, "affordable in Brooklyn").
    const lvl = eventFrame?.level ?? pLevel ?? r.info.level;
    // A joined view's lit set is already in the drawn level's ids (tracts, NTAs or ZIP codes).
    if (search.steps.some((st) => st.kind === "where"))
      return m.setFocus(inside, focus ? { source: focus.kind === "nta" ? "nta-2020" : "borough", ids: focus.kind === "nta" ? focus.ids : [focus.boroughId] } : null);
    if (!focus) return m.setFocus(lvl === "tract" ? inside : null, null);
    const ins = lvl === "tract" ? inside : lvl === "nta" ? new Set(focus.kind === "nta" ? focus.ids : (F ?? fr).ids.filter((id) => BORO_NTA[focus.boroughId] === id.slice(0, 2))) : null;
    m.setFocus(ins, { source: focus.kind === "nta" ? "nta-2020" : "borough", ids: focus.kind === "nta" ? focus.ids : [focus.boroughId] });
  }, [focus?.id, inside, ready, F, r.info.level, pLevel, eventFrame?.level, search.steps.length]);

  // A named set on the map (NYCHA developments): ice fill and outline, above the data.
  const setLayer = search.steps.some((st) => st.kind === "set" && st.set === "nycha") ? boot.datasets.nycha?.tiles?.nycha : undefined;
  // Only a set with nothing measured yet is drawn neutral; a join step still colors its primary.
  // An owner network on the map is the question, so the rent colors step back too.
  const neutral = (search.steps.some((st) => st.kind === "set") && !search.steps.some((st) => st.kind === "measure")) || !!search.net || !!plain || quiet;
  useEffect(() => {
    if (ready) mapRef.current?.setNeutral(neutral);
  }, [neutral, ready]);
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready) return;
    m.setSetLayer(setLayer ? { url: `${location.origin}/pub/${setLayer.url}`, minzoom: setLayer.minzoom, maxzoom: setLayer.maxzoom } : null);
  }, [setLayer?.url, ready]);
  useEffect(() => {
    if (ready) mapRef.current?.setHighlight(highlight);
  }, [highlight, ready]);
  useEffect(() => {
    if (ready) mapRef.current?.hoverFromList(listHover);
  }, [listHover, ready]);

  useEffect(() => {
    if (ready) mapRef.current?.setRelief(search.relief, true);
  }, [search.relief, ready]);
  useEffect(() => {
    if (ready) mapRef.current?.setSelected(selected);
  }, [selected, ready, r.info.level]);
  useEffect(() => {
    if (!ready || !mapRef.current) return;
    const v = search.layers.includes("boro") ? "visible" : "none";
    if (mapRef.current.map.getLayer("bl")) mapRef.current.map.setLayoutProperty("bl", "visibility", v);
  }, [search.layers, ready]);

  // The hover readout reads the current frame, so it always matches the map.
  const ha = hover && F ? F.areas[F.ids.indexOf(hover.id)] : undefined;
  const per = (y: number) => r.info.entry.periods[y] ?? span(y);
  const lat = inst.cursor ? inst.cursor[1] : inst.lat;
  const lon = inst.cursor ? inst.cursor[0] : inst.lon;
  const mpp = (78271.517 * Math.cos((inst.lat * Math.PI) / 180)) / 2 ** inst.zoom;
  const steps = [100, 200, 500, 1000, 2000, 5000, 10000];
  let sc = steps[0]!;
  for (const st of steps) if (st / mpp <= 110) sc = st;
  const bearing = Math.round(((inst.bearing % 360) + 360) % 360);

  // The measure's own mark beside plain areas (ADR 0019); choosing areas writes enc=areas to the URL.
  const best = encoding?.options[0];
  const markBest = best && best !== "areas" && !plain && !paint && !(best === "fade" && eventFrame) ? best : undefined;
  const netCaption = net && search.net === net.id ? net.caption : undefined;
  const cap = netCaption ?? caption;
  // The strip's switches, also in the phone's view menu.
  const viewAs = <GlideGroup pill slide sx={s.mode} role="group" aria-label={m.app_map_view_as()}>
          {(["map", "table"] as const).map((v) => (
            <button key={v} type="button" title={v === "map" ? m.app_map_show_map() : m.app_map_show_table()} aria-pressed={search.view === v || (v === "map" && search.view === "chart")}
              onPointerEnter={v === "table" ? () => void loadTable() : undefined} onFocus={v === "table" ? () => void loadTable() : undefined}
              onClick={() => nav({ view: v }, { push: true })} {...stylex.props(s.modeBtn, (search.view === v) && s.modeOn)}>
              {v === "map" ? m.app_map_map() : m.app_map_table()}
            </button>
          ))}
        </GlideGroup>;
  const drawAs = markBest ? (
          <GlideGroup pill slide sx={s.mode} role="group" aria-label={m.app_map_draw_as()}>
            {([markBest, "areas"] as const).map((e) => {
              const on = (e === "areas") === (search.enc === "areas");
              return (
                <button key={e} type="button" aria-pressed={on} title={MARK_TITLE[e]?.()} onClick={() => nav({ enc: e === "areas" ? "areas" : undefined }, { push: true })}
                  {...stylex.props(s.modeBtn, on && s.modeOn)}>
                  {e === "areas" ? (AREA_WORD[eventFrame?.level ?? r.info.level] ?? m.app_mark_areas)() : MARK_WORD[e]?.()}
                </button>
              );
            })}
          </GlideGroup>
  ) : null;
  const reliefAs = (
        <GlideGroup pill slide sx={s.mode} role="group" aria-label={m.app_map_view()}>
          {[false, true].map((rel) => (
            <button key={String(rel)} type="button" aria-pressed={search.relief === rel} title={rel ? m.app_map_3d_title() : m.app_map_flat_title()} onClick={() => nav({ relief: rel }, { push: true })}
              {...stylex.props(s.modeBtn, search.relief === rel && s.modeOn)}>
              {rel ? "3D" : m.app_map_flat()}
            </button>
          ))}
        </GlideGroup>
  );
  return (
    <main ref={stageEl} {...stylex.props(s.stage, !quiet && s.bleed, !!cap && !netCaption && s.cardsUnderWide, !!cap && !!netCaption && s.cardsUnder)}>
      {cap ? (
        <p {...stylex.props(s.caption, !netCaption && s.capWide)} aria-live="polite" title={cap}>
          {mark311(cap)}
          {netCaption ? <> <a href={localHref(`/o/${net!.id}`)} {...stylex.props(s.capA)}>{m.app_map_every_lot()}</a> · <button type="button" onClick={() => nav({ net: undefined }, { push: true })} {...stylex.props(s.capB)}>{m.app_map_clear()}</button></> : null}
        </p>
      ) : null}
      {quiet && poster ? (
        <Skyline boot={boot} places={places} center={sky.z ? [sky.z.lon, sky.z.lat] : LANDING.center} zoom={sky.z ? sky.z.zoom : LANDING.zoom}>
          <Poster p={poster} under={false} free />
        </Skyline>
      ) : posterOn && poster ? (
        <Poster p={poster} under={!!cap} wide={!netCaption} />
      ) : null}
      <div ref={box} {...stylex.props(s.map, !quiet && s.mapBleed, cap ? (netCaption ? s.mapUnderCaption : s.mapUnderCapWide) : null, pictureFirst && (shown ? s.mapIn : s.mapWait))} role="application"
        aria-label={m.app_map_label()}
        inert={search.view === "table" || quiet ? true : undefined} />
      {!ready && !noGl && !posterOn && search.view !== "table" ? <div {...stylex.props(s.drawing)} aria-hidden="true">{m.app_map_drawing()}</div> : null}
      {noGl && search.view !== "table" ? <p role="status" {...stylex.props(s.drawing, s.noGl)}>{m.app_map_no_gl()}</p> : null}
      {search.view === "table" && fr ? (
        <Suspense fallback={null}>
          <Table r={r} fr={fr} places={places} inside={eventFrame ? withinAt(eventFrame.level, inside, places) : inside} ev={eventFrame} selected={selected} onSelect={(id) => onSelect(id)} onHover={onListHover} />
        </Suspense>
      ) : null}
      {prioTip && prioOn ? (
        <div {...stylex.props(s.tip)} style={{ left: prioTip.x, top: prioTip.y }} role="presentation">
          <div {...stylex.props(s.tipA)}>
            {prioTip.sure === false ? "≈ " : ""}
            {prioTip.name}
          </div>
          <div {...stylex.props(s.tipB)}>
            {prioTip.from === undefined
              ? m.ps_tip_corner()
              : `${m.ps_tip_corridor()} · ${m.ps_span({ from: prioTip.from || m.ps_edge(), to: (prioTip.to ?? "") || m.ps_edge() })}`}
          </div>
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
            {mark311(pf && paint?.kind === "areas" ? (
              <>{ha.value == null ? m.app_tip_no_value({ title: paint.title }) : `${paint.title}: ${ha.value.toFixed(paint.digits ?? 0)}`}</>
            ) : eventFrame && dots && hover.cell ? (
              <>{hover.cell === 1 ? m.app_tip_one_here({ period: eventFrame.period }) : m.app_tip_at_place({ what: counted(eventFrame, hover.cell), period: eventFrame.period })}{ha.value != null ? <><br />{wholeArea(eventFrame.level, count(ha.value))}</> : null}</>
            ) : eventFrame && hex && hover.cell ? (
              <>{m.app_tip_in_hex({ what: counted(eventFrame, hover.cell), period: eventFrame.period })}{ha.value != null ? <><br />{wholeArea(eventFrame.level, count(ha.value))}</> : null}</>
            ) : eventFrame ? (
              <>{ha.value == null ? m.app_tip_no_data({ period: eventFrame.period }) : `${counted(eventFrame, ha.value)}, ${eventFrame.period}`}</>
            ) : r.lens === "amount" ? (
              ha.value == null ? m.app_tip_no_estimate() : <>{ha.moe != null
                ? m.app_tip_rent_moe({ rent: `${usd(ha.value, ha.moe)}${ha.top ? "+" : ""}`, moe: moeUsd(ha.moe, ha.value), period: per(r.year) })
                : m.app_tip_rent({ rent: `${usd(ha.value, ha.moe)}${ha.top ? "+" : ""}`, period: per(r.year) })}{fade && fadeOf(ha.value, ha.moe) >= 2 ? `. ${m.app_tip_loose()}` : ""}</>
            ) : ha.change == null ? (
              ha.top ? m.app_tip_top_coded() : m.app_tip_no_both_years()
            ) : (
              <>{ha.clear ? m.app_tip_change({ change: pct(ha.change), since: per(r.from) }) : m.app_tip_change_unclear({ change: pct(ha.change), since: per(r.from) })}</>
            ))}
          </div>
          {/* A click opens the area's dossier: say so, since the shapes give no other sign of it. */}
          <div {...stylex.props(s.tipHint)}>{clickFor(eventFrame?.level ?? r.info.level)}</div>
          {(() => {
            // A park, an airport: say why rent is blank, or whose a count is.
            const use = placeUse(eventFrame?.level ?? r.info.level, hover.id, places);
            return use ? <div {...stylex.props(s.tipB)}>{m.app_tip_few_residents({ use })}</div> : null;
          })()}
          {bi && bi.classes.has(hover.id) ? (() => {
            const k = bi.classes.get(hover.id)!;
            return <div {...stylex.props(s.tipB)}>{m.app_tip_thirds({ first: THIRD[Math.floor(k / 3)]!(), a: bi.a, second: THIRD[k % 3]!().toLowerCase(), b: bi.b })}</div>;
          })() : null}
        </div>
      ) : null}
      {cameras ? <Suspense fallback={null}><Cameras v={cameras} cam={cam} focus={camFocus} onClose={() => setCam(null)} onStreet={(i) => {
        const c = cameras.set.cameras[i];
        if (c) mapRef.current?.showCamera(i, [c[0], c[1]]);
      }} /></Suspense> : null}
      {pins && !cameras ? <Suspense fallback={null}><Pins v={pins.v} pin={pin} shade={pins.shade} onShade={pins.onShade} onClose={() => setPin(null)} /></Suspense> : null}
      <div ref={setDock} {...stylex.props(s.dock, !quiet && s.dockBleed)} />
      <KeyDockContext.Provider value={dock}>
      {/* Not over the table (QA-258). */}
      {subway && search.view !== "table" ? <Suspense fallback={null}><SubwayMap stations={subFile?.stations.length} open={sta} failed={subway.failed}
        walk={sta && subwayHash(location.hash).st === sta.id ? subwayHash(location.hash).walk : undefined}
        trip={tripFrom && tripFiles ? { from: tripFrom, files: tripFiles } : undefined}
        onLine={(g) => mapRef.current?.setSubwayLine(g)} onClose={() => setSta(null)} /></Suspense> : null}
      {aspOn && ready && mapRef.current ? <Suspense fallback={null}><Curbs boot={boot} m={mapRef.current} view={search.z ? `${search.z.zoom}/${search.z.lat}/${search.z.lon}` : ""} under={!!cap} /></Suspense> : null}
      {rrOn && ready && mapRef.current && search.view !== "table" ? <Suspense fallback={null}><Help boot={boot} m={mapRef.current} keyless={rrAlone} listed={rrAlone && !search.query && search.sel.length === 0} restroomsOnly={search.layers.includes("restrooms") && !search.layers.includes("help")} /></Suspense> : null}
      </KeyDockContext.Provider>
      {quiet || search.view === "table" ? null : (
        // Map buttons, so not over the table (they covered its column headers).
        // The map's overlays (lib/overlays), one press each from any map, and any number on at once.
        // On the map's corner, not in the strip, which is full at laptop widths.
        <div {...stylex.props(s.corner, !!cap && (netCaption ? s.liveBtnUnder : s.liveBtnUnderWide))}>
          {/* Use my location: fly to the reader and mark them. The words say when location is off. */}
          <button type="button" aria-pressed={me.status === "here"} aria-live="polite"
            disabled={me.status === "asking"}
            onClick={() => void locateMe().then((at) => { if (at) mapRef.current?.fly({ center: [at.lon, at.lat], zoom: 16 }, "place"); })}
            aria-label={meLabel(me.status)} title={m.app_map_my_location()} {...stylex.props(s.modeBtn, s.liveBtn, me.status === "here" && s.modeOn)}>
            {/* On a phone the corner is narrow: the locate mark alone, as on any map app, until there is
                something to say (Locating…, Location off, Outside NYC). */}
            <span aria-hidden="true">⌖ </span>
            {me.status === "idle" || me.status === "here"
              ? <span {...stylex.props(s.liveMore)}>{meLabel(me.status)}</span>
              : meLabel(me.status)}
          </button>
          {/* Street cleaning (ADR 0033): every curb colored for "can I park here now", one press from any map. */}
          {boot.root.datasets.asp ? (
            <button type="button" aria-pressed={aspOn}
              onClick={() => nav(withOverlay(search, "asp"), { push: true })} {...warmOn(boot, "asp")}
              aria-label={m.app_map_parking_label()} {...stylex.props(s.modeBtn, s.liveBtn, aspOn && s.modeOn)}>
              <span aria-hidden="true" {...stylex.props(s.glyph)}>Ⓟ </span><span {...stylex.props(s.liveMore)}>{m.app_map_parking()}</span><span {...stylex.props(s.phoneCap)}>{m.app_map_parking_short()}</span>
            </button>
          ) : null}
          {/* The subway over whatever the map shows. */}
          <button type="button" aria-pressed={subwayLayer}
            onClick={() => nav(withOverlay(search, "subwaymap"), { push: true })} {...warmOn(boot, "subwaymap")}
            aria-label={m.app_map_subway_label()} {...stylex.props(s.modeBtn, s.liveBtn, subwayLayer && s.modeOn)}>
            {m.app_map_subway()}
          </button>
          {/* Free help over whatever the map shows: food, health, shelter, benefits, Wi-Fi, restrooms. */}
          {boot.root.datasets.restrooms || boot.root.datasets.help ? (
            <button type="button" aria-pressed={rrOn}
              onClick={() => nav(withOverlay(search, "help"), { push: true })} {...warmOn(boot, "help")}
              aria-label={boot.root.datasets.help ? m.app_map_help_label() : m.app_map_help_restrooms_label()} {...stylex.props(s.modeBtn, s.liveBtn, rrOn && s.modeOn)}>
              {/* "Help" on a phone, so the corner's buttons fit one line at 390 px. */}
              <span {...stylex.props(s.liveMore)}>{m.app_map_help()}</span>
              <span {...stylex.props(s.phoneCap)}>{m.app_map_help_short()}</span>
            </button>
          ) : null}
        </div>
      )}
      <div {...stylex.props(s.strip, !quiet && s.stripBleed, quiet && s.gone)}>
        {simple ? null : viewAs}
        <div {...stylex.props(s.scale)}>
          <div {...stylex.props(s.bar)} style={{ width: Math.round(sc / mpp) }} />
          {sc >= 1000 ? `${sc / 1000} km` : `${sc} m`}
        </div>
        {simple ? null : <div {...stylex.props(s.ro, markBest && s.roM)}>
          {(inst.cursor ? m.app_map_cursor : m.app_map_center)({ lat: lat.toFixed(4), lon: Math.abs(lon).toFixed(4) })}
        </div>}
        <span {...stylex.props(s.sp)} />
        {geo.tiles?.basemap ? <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" title={m.app_map_osm_credit()} {...stylex.props(s.attr)}>© <span {...stylex.props(s.attrLong, markBest && s.attrLongM)}>OpenStreetMap</span><span aria-hidden="true" {...stylex.props(s.attrShort, markBest && s.attrShortM)}>OSM</span></a> : null}
        {simple ? null : <>
        <div {...stylex.props(s.compass)}>
          <span {...stylex.props(s.brg, markBest && s.brgM)}>{m.app_map_bearing({ bearing, tilt: Math.round(inst.pitch) })}</span>
          <button type="button" aria-label={m.app_map_compass_label()} title={m.app_map_compass_title()} {...stylex.props(s.cmp)}
            onClick={() => mapRef.current?.north()}>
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
          {drawAs}
          </>
        ) : null}
        {reliefAs}
        </>}
      </div>
      {quiet ? null : (
        // A phone has no strip under the map: the map runs to the screen's foot, and the strip's
        // switches open from one capsule over the map that says what is showing ("Map · Flat").
        <div {...stylex.props(s.phoneFoot)}>
          {simple ? null : <ViewMenu label={[search.view === "table" ? m.app_map_table() : m.app_map_map(), search.relief ? "3D" : m.app_map_flat()].join(" · ")}>
            <div {...stylex.props(s.menuRow)}><span {...stylex.props(s.menuLab)}>{m.app_map_view_as()}</span>{viewAs}</div>
            {markBest ? <div {...stylex.props(s.menuRow)}><span {...stylex.props(s.menuLab)}>{m.app_map_draw_as()}</span>{drawAs}</div> : null}
            <div {...stylex.props(s.menuRow)}><span {...stylex.props(s.menuLab)}>{m.app_map_view()}</span>{reliefAs}</div>
          </ViewMenu>}
          <span {...stylex.props(s.sp)} />
          {geo.tiles?.basemap && search.view !== "table" ? <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" title={m.app_map_osm_credit()} {...stylex.props(s.footCredit)}>© OSM</a> : null}
          {onBig ? (
            // Full screen and back from the same spot, so the finger that opened it finds Done.
            <button type="button" aria-pressed={big} aria-label={big ? m.app_map_full_done_label() : m.app_map_full_label()} title={big ? m.app_map_full_done_label() : m.app_map_full_label()}
              onClick={() => onBig(!big)} {...stylex.props(vm.btn, s.bigBtn, big && s.bigOn)}>
              <svg viewBox="0 0 24 24" aria-hidden="true" {...stylex.props(vm.icon)}>
                {big ? <path d="M19.5 9.5h-5v-5M4.5 14.5h5v5M14.5 9.5l5.5-5.5M9.5 14.5L4 20" /> : <path d="M14.5 4.5h5v5M9.5 19.5h-5v-5M19.5 4.5l-6 6M4.5 19.5l6-6" />}
              </svg>
              {big ? m.app_map_full_done() : null}
            </button>
          ) : null}
        </div>
      )}
    </main>
  );
});

// Container widths at which the map strip drops its least needed readouts. tokens-allow: layout breakpoints for this one bar.
const STRIP_NO_CURSOR = "@container strip (max-width: 839.98px)";
const STRIP_NO_BEARING = "@container strip (max-width: 679.98px)";
const STRIP_SHORT_CREDIT = "@container strip (max-width: 579.98px)";
// With the Draw as switch (ADR 0019) the strip holds about 120 px more, so the same things give way sooner.
const STRIP_M_NO_CURSOR = "@container strip (max-width: 959.98px)";
const STRIP_M_NO_BEARING = "@container strip (max-width: 799.98px)";
const STRIP_M_SHORT_CREDIT = "@container strip (max-width: 699.98px)";
// The smallest phones (320 px): the switch buttons give up most of their side padding so every
// button stays on screen; the 44 px tap area around each one is unchanged.
const STRIP_TIGHT = "@container strip (max-width: 339.98px)";
const NARROW_PHONE = "@media (max-width: 379.98px)";

/** "1,593 in the whole neighborhood": one sentence per level, so each language words it its own way. */
function wholeArea(level: string, n: string): string {
  return (level === "tract" ? m.app_tip_whole_tract : level === "nta" ? m.app_tip_whole_nta : level === "zip" ? m.app_tip_whole_zip : m.app_tip_whole_area)({ n });
}
/** "Click for this neighborhood's details". */
function clickFor(level: string): string {
  return (level === "tract" ? m.app_tip_click_tract : level === "nta" ? m.app_tip_click_nta : level === "zip" ? m.app_tip_click_zip : m.app_tip_click_area)();
}
/** "1,593 service requests to 311 about noise", "12 building permits". */
function counted(ev: EventFrame, n: number): string {
  return `${count(n)} ${countNoun(LAYER_INFO[ev.dataset]?.name ?? ev.dataset, ev.catLabel)}`;
}

const s = stylex.create({
  gone: { display: "none" },
  // The stage clips everything the map draws, DOM labels included, so nothing ever sits on a panel.
  stage: {
    gridArea: "stage", position: "relative", minWidth: 0, minHeight: 0, backgroundColor: color.void, overflow: "hidden", contain: "paint", isolation: "isolate",
    // The map is a pane: round corners and a soft shadow on the window (edge to edge on a phone).
    borderRadius: { default: shape.radiusLg, [media.phone]: 0 },
    boxShadow: { default: depth.pane, [media.phone]: null },
  },
  map: { overflow: "hidden", position: "absolute", top: 0, left: 0, right: 0, bottom: { default: layout.strip, [media.phone]: layout.stripTouch } },
  // The Skyline places its marks from the center of the whole stage, so its picture fills the whole
  // stage too: with the live map's bottom strip left out, the land sat half a strip north of the dots.
  mapFree: { overflow: "visible", bottom: { default: 0, [media.phone]: 0 } },
  caption: {
    // A frosted capsule in the map's top-left corner, the buttons in a row under it (rule 19).
    position: "absolute", top: "12px", left: "12px", zIndex: 4, margin: 0, maxWidth: "calc(100% - 24px)", boxSizing: "border-box", height: "28px", lineHeight: "26px",
    paddingInline: "12px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontSize: t.sm, color: color.fg2,
    backgroundColor: color.glass, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule,
    borderRadius: shape.round, cornerShape: "round", boxShadow: depth.float,
  },
  mapUnderCaption: { top: 0 },
  // On a phone the caption repeats the key's title right under the map, so it gives its row to
  // the map (a lots caption stays: it carries "Every lot" and "Clear").
  capWide: { display: { default: "block", [media.phone]: "none" } },
  mapUnderCapWide: { top: 0 },
  capA: { color: color.fg, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
  capB: { backgroundColor: "transparent", borderWidth: 0, borderStyle: "none", padding: 0, color: color.fg, fontSize: "inherit", cursor: "pointer", textDecoration: "underline",
    textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
  // Picture first: the live map draws unseen, then fades in over the picture.
  mapWait: { opacity: 0 },
  mapIn: { opacity: 1, transitionProperty: "opacity", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut },
  // The picture and its labels sit where MapLibre would put them: offsets from the box's center,
  // one set per zoom (desktop, phone), passed in as custom properties.
  posterImg: {
    position: "absolute", maxWidth: "none",
    left: { default: "calc(50% + var(--px))", [media.phone]: "calc(50% + var(--qx))" },
    top: { default: "calc(50% + var(--py))", [media.phone]: "calc(50% + var(--qy))" },
    width: { default: "var(--pw)", [media.phone]: "var(--qw)" },
    height: { default: "var(--ph)", [media.phone]: "var(--qh)" },
  },
  posterLabelSharp: { transform: `translate(-50%,-50%) scale(${SHARP})` },
  posterLabel: {
    position: "absolute", transform: "translate(-50%,-50%)",
    left: { default: "calc(50% + var(--px))", [media.phone]: "calc(50% + var(--qx))" },
    top: { default: "calc(50% + var(--py))", [media.phone]: "calc(50% + var(--qy))" },
  },
  drawing: {
    position: "absolute", left: "50%", top: "45%", transform: "translate(-50%,-50%)", fontSize: t.sm, color: color.fg3,
    pointerEvents: "none",
  },
  noGl: {
    zIndex: 1, margin: 0, maxWidth: "min(22rem, calc(100% - 32px))", textAlign: "center", color: color.fg2,
    paddingBlock: space.s2, paddingInline: space.s3, borderRadius: shape.radiusMd, backgroundColor: color.glass,
    backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, boxShadow: depth.float,
  },
  tip: {
    position: "absolute", zIndex: 5, pointerEvents: "none", transform: "translate(14px,14px)",
    backgroundColor: color.glass, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule, boxShadow: depth.float, borderRadius: shape.radiusMd, paddingBlock: "8px", paddingInline: "12px", minWidth: "190px", maxWidth: "320px",
  },
  tipA: { fontWeight: t.w500 },
  tipB: { fontSize: t.sm, color: color.fg2, marginTop: "2px", fontVariantNumeric: "tabular-nums" },
  tipHint: { fontSize: t.xs, color: color.fg3, marginTop: "4px" },
  strip: {
    position: "absolute", left: 0, right: 0, bottom: 0, height: { default: layout.strip, [media.phone]: layout.stripTouch },
    display: "flex", alignItems: "center", gap: { default: "20px", [media.narrow]: "12px", [media.phone]: "4px", [STRIP_TIGHT]: "2px" }, paddingInline: { default: "8px", [media.phone]: "8px 4px" },
    borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, backgroundColor: color.panel, fontSize: t.sm, fontVariantNumeric: "tabular-nums",
    color: color.fg2, zIndex: 3, whiteSpace: "nowrap", containerType: "inline-size", containerName: "strip",
  },
  // On a phone the workspace's map runs from under the search bar to the screen's foot, under the
  // key, which floats on it (Workspace sets --lanes-h to the key's height).
  bleed: { gridArea: { default: "stage", [media.phone]: "2 / 1 / -1 / -1" } },
  mapBleed: { bottom: { default: layout.strip, [media.phone]: 0 } },
  stripBleed: { display: { default: "flex", [media.phone]: "none" } },
  dockBleed: {
    bottom: { default: `calc(${layout.strip} + 12px)`, [media.phone]: `calc(var(--lanes-h, 0px) + ${layout.touch} + 14px)` },
    maxHeight: { default: `calc(100% - ${layout.strip} - 64px)`, [media.phone]: `calc(100% - var(--lanes-h, 0px) - 2 * ${layout.touch} - 26px)` },
  },
  // The view capsule and the map credit, in the map's bottom-left corner just above the key.
  phoneFoot: {
    display: { default: "none", [media.phone]: "flex" }, alignItems: "flex-end", justifyContent: "space-between", gap: "10px",
    position: "absolute", zIndex: 6, left: "8px", right: "8px", bottom: "calc(var(--lanes-h, 0px) + 8px)", pointerEvents: "none",
  },
  // Small, as map apps print it: the credit must show, but it is not something to read.
  footCredit: {
    pointerEvents: "auto", fontSize: t.xs, color: color.fg3, textDecoration: "none", paddingInline: "6px", borderRadius: shape.round, cornerShape: "round",
    backgroundColor: color.glass, lineHeight: "18px", alignSelf: "center",
  },
  bigBtn: { pointerEvents: "auto", paddingInline: "12px", minWidth: layout.touch, justifyContent: "center" },
  bigOn: { backgroundColor: color.solid, color: color.onSolid, borderColor: "transparent" },
  menuRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", minHeight: layout.touch },
  menuLab: { fontSize: t.sm, color: color.fg2 },
  // Priority when the strip is short (it narrows with the panels, not only the window): the cursor
  // readout goes first, then the bearing, then the credit shortens to "© OSM"; the view buttons, the
  // scale and the compass always stay.
  scale: { display: { default: "flex", [media.phone]: "none" }, alignItems: "center", gap: "8px", flexShrink: 0 },
  bar: { height: "5px", borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.fg3, borderTopWidth: 0 },
  ro: { color: color.fg3, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", display: { default: "block", [STRIP_NO_CURSOR]: "none" } },
  brg: { display: { default: "inline", [STRIP_NO_BEARING]: "none" } },
  roM: { display: { default: "block", [STRIP_M_NO_CURSOR]: "none" } },
  brgM: { display: { default: "inline", [STRIP_M_NO_BEARING]: "none" } },
  attrShortM: { display: { default: "none", [STRIP_M_SHORT_CREDIT]: "inline" } },
  attrLongM: { display: { default: "inline", [STRIP_M_SHORT_CREDIT]: "none" } },
  sp: { flex: 1 },
  attr: { color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg2 } }, textDecoration: "none",  flexShrink: 0 },
  attrShort: { display: { default: "none", [STRIP_SHORT_CREDIT]: "inline" } },
  attrLong: { display: { default: "inline", [STRIP_SHORT_CREDIT]: "none" } },
  compass: { display: { default: "flex", [media.phone]: "none" }, alignItems: "center", gap: "8px", flexShrink: 0 },
  // Instruments read as controls: a 1 px frame, the chosen side filled, labels at body contrast.
  cmp: { flexShrink: 0, borderRadius: shape.round, cornerShape: "round", borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    padding: 0, width: layout.hit, height: layout.hit, display: "grid", placeItems: "center", color: color.fg,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  // A segmented pill: the chosen side a raised capsule inside a sunken track.
  mode: { display: "flex", gap: "2px", padding: "3px", borderRadius: shape.round, cornerShape: "round", backgroundColor: color.window, boxShadow: `inset 0 0 0 1px ${color.edge}`, flexShrink: 0 },
  modeLab: { fontSize: t.sm, color: color.fg3, flexShrink: 0, display: { default: "inline", [media.phone]: "none" } },
  modeBtn: {
    position: "relative", borderWidth: 0, borderRadius: shape.round, cornerShape: "round", backgroundColor: "transparent",
    paddingInline: { default: "11px", [media.phone]: "9px", [STRIP_TIGHT]: "4px" }, paddingBlock: 0, minHeight: { default: "24px", [media.phone]: "32px" },
    fontSize: t.sm, color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    transitionProperty: "scale", transitionDuration: motion.press, transitionTimingFunction: motion.easeOut,
    scale: { default: null, ":active:not(:focus-visible)": motion.pressScale },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  // Whole buttons wrap to a second row if the map is narrower still; a label never breaks inside.
  corner: { position: "absolute", zIndex: 3, top: "12px", left: "12px", right: "12px", display: "flex", flexWrap: "wrap", gap: { default: "6px", [NARROW_PHONE]: "4px" }, pointerEvents: "none" },
  // The overlays' keys, one column in the map's bottom-right corner, newest on top. It never grows
  // past the map: with several keys it scrolls rather than reaching the buttons in the top corner.
  dock: {
    position: "absolute", zIndex: 5, right: { default: "12px", [media.phone]: "8px" },
    // On a phone it reaches 6 px past its keys, top and bottom, so its scroll box doesn't clip the
    // 44 px tap area around a key's one-line Hide (the padding itself lets taps through to the map).
    bottom: { default: `calc(${layout.strip} + 12px)`, [media.phone]: `calc(${layout.stripTouch} + 2px)` },
    paddingBlock: { default: 0, [media.phone]: "6px" },
    display: "flex", flexDirection: "column-reverse", alignItems: { default: "stretch", [media.phone]: "flex-end" }, gap: { default: "8px", [media.phone]: "6px" },
    width: { default: "300px", [media.phone]: "auto" }, maxWidth: { default: "340px", [media.phone]: "calc(100% - 16px)" },
    maxHeight: { default: `calc(100% - ${layout.strip} - 64px)`, [media.phone]: `calc(100% - ${layout.stripTouch} - ${layout.touch} - 12px)` },
    overflowY: "auto", pointerEvents: "none",
  },
  liveBtn: { minHeight: { default: "28px", [media.phone]: layout.touch }, whiteSpace: "nowrap", pointerEvents: "auto",
    // Frosted capsules over the map.
    backgroundColor: { default: color.glass, [media.hover]: { default: color.glass, ":hover": color.select } }, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur,
    borderRadius: shape.round, cornerShape: "round", borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule, boxShadow: depth.float, cursor: "pointer",
    paddingInline: { default: "12px", [NARROW_PHONE]: "9px" } },
  // On the narrowest phones (360 px) the Spanish words left "Ayuda" alone on a second line over the
  // map: there the capsules are a little tighter and Live and Parking drop their marks.
  glyph: { display: { default: "inline", [NARROW_PHONE]: "none" } },
  // Under the caption capsule (12 + 28 + 8) when there is one.
  liveBtnUnder: { top: "48px" },
  // A map card (shell/MapCard) opens below the corner buttons, which move down under a caption.
  cardsUnder: { "--map-card-top": "calc(48px + 28px + 8px)" },
  cardsUnderWide: { "--map-card-top": { default: "calc(48px + 28px + 8px)", [media.phone]: null } },
  liveBtnUnderWide: { top: { default: "48px", [media.phone]: "12px" } },
  liveMore: { display: { default: "inline", [media.phone]: "none" } },
  phoneCap: { display: { default: "none", [media.phone]: "inline" } },
  // The chosen mode's fill is the group's slide mark, which travels between the modes.
  modeOn: { color: { default: color.fg, [media.hover]: { default: color.fg, ":hover": color.fg } }, backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": "transparent" } } },
});

interface PosterView {
  src: string;
  phoneSrc: string;
  /** The same pictures in the light theme's palette. */
  light: { src: string; phoneSrc: string };
  vars: Record<string, string>;
  labels: { name: string; vars: Record<string, string> }[];
}

/** The map picture for this view, or undefined when the picture can't show it as the map would. */
/**
 * The quick first picture of the map, drawn by the server, until the live map is ready. `quiet` draws
 * the areas uncolored: beside the guide, and under an overlay shown alone (parking, cameras, the
 * subway), so turning one on keeps a city on screen while the map's code loads instead of a blank.
 */
function usePoster(boot: Boot, r: Resolved, search: ViewSearch, eventFrame: EventFrame | undefined, quiet: boolean): PosterView | undefined {
  const geo = boot.datasets.geo!;
  const rent = boot.datasets.rent!;
  const tk = TILE_KEY[r.info.level];
  const area = tk ? geo.tiles?.[tk] : undefined;
  const land = geo.tiles?.borough;
  const bounds = area?.bounds;
  const cur = r.info.entry.slices[r.year]?.[r.basis];
  const base = r.lens === "change" ? r.info.entry.slices[r.from]?.[r.basis] : undefined;
  const z = search.z;
  const plain = search.view === "map" && !search.relief && !search.net && !search.rank && !search.q && !search.sel.length && !search.focus && !search.steps.length && !search.chain && !eventFrame &&
    search.layers.every((l) => l === "rent" || l === "boro" || isMapOverlay(l)) && !search.bearing && !search.pitch;
  const inRange = (zoom: number) => zoom >= POSTER_ZOOM[0] && zoom <= POSTER_ZOOM[1];
  // The same mark the live map will draw (ADR 0019), so the handoff doesn't change a color.
  const fade = encodingOf({ unit: "usd", uncertainty: "moe", hex: false, change: r.lens !== "amount", joined: false, ...(search.enc ? { asked: search.enc } : {}) }) === "fade";
  if (!plain || !area || !land || !bounds || bounds.length !== 4 || !cur || (r.lens === "change" && !base) || (z && !inRange(z.zoom))) return undefined;
  const bb = bounds as unknown as [number, number, number, number];
  const center: [number, number] = z ? [z.lon, z.lat] : LANDING.center;
  const at = (zoom: number, light = false) => ({
    src: posterSrc({ ...(light ? { light } : {}), z: zoom, bounds: bb, area: tileSet(area, zoom), land: tileSet(land, zoom), ids: r.info.entry.ids, cur, ...(base ? { base } : {}),
      lens: r.lens, breaks: [...breaksOf(rent, r.info.level, r.lens, r.basis)], boro: search.layers.includes("boro"), ...(fade && !quiet ? { fade: true } : {}), ...(quiet ? { neutral: true } : {}) }),
    box: posterBox(bb, zoom),
    zoom,
  });
  const d = at(z ? z.zoom : LANDING.zoom);
  const q = at(z ? z.zoom : LANDING.phoneZoom);
  const px = (n: number) => `${Math.round(n * 100) / 100}px`;
  const vars = (a: typeof d, b: typeof q) => ({
    "--px": px(a.box.x0 - worldX(center[0], a.zoom)), "--py": px(a.box.y0 - worldY(center[1], a.zoom)), "--pw": px(a.box.w), "--ph": px(a.box.h),
    "--qx": px(b.box.x0 - worldX(center[0], b.zoom)), "--qy": px(b.box.y0 - worldY(center[1], b.zoom)), "--qw": px(b.box.w), "--qh": px(b.box.h),
  });
  const labels = d.zoom > LABEL_ZOOM.boroughBelow ? [] : boot.boroughLabels.map(([name, lon, lat]) => {
    const [dx, dy] = offsetOf(lon, lat, center, d.zoom);
    const [qx, qy] = offsetOf(lon, lat, center, q.zoom);
    return { name, vars: { "--px": px(dx), "--py": px(dy), "--qx": px(qx), "--qy": px(qy) } };
  });
  const dl = at(z ? z.zoom : LANDING.zoom, true), ql = at(z ? z.zoom : LANDING.phoneZoom, true);
  return { src: d.src, phoneSrc: q.src, light: { src: dl.src, phoneSrc: ql.src }, vars: vars(d, q), labels };
}

const BOROUGH_LABEL = labelStyle(true);

const sharpened = (vars: Record<string, string>) =>
  Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, v.endsWith("px") ? `${Math.round(parseFloat(v) * SHARP * 100) / 100}px` : v]));

/** The picture, under the live map's box, with the borough names the map would set on it. */
/** `free`: the Skyline tilts the picture, so it isn't cut to the stage; its edges would show as a box. */
function Poster({ p: next, under, wide = false, free = false }: { p: PosterView; under: boolean; wide?: boolean; free?: boolean }) {
  // A new picture (an overlay turned on draws the city uncolored) replaces the old one once it has
  // loaded, so the map never goes blank between the two.
  const [p, setP] = useState(next);
  // A theme picked with the switch shows that theme's picture; otherwise the device's setting picks.
  const pick = useThemePick();
  useEffect(() => {
    if (next.src === p.src && next.phoneSrc === p.phoneSrc) return setP(next);
    let live = true;
    const img = new Image();
    const set = currentScheme() === "light" ? next.light : next;
    img.src = matchMedia("(max-width: 899.98px)").matches ? set.phoneSrc : set.src;
    const swap = () => live && setP(next);
    img.decode().then(swap, swap);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next]);
  return (
    <div {...stylex.props(s.map, under ? (wide ? s.mapUnderCapWide : s.mapUnderCaption) : null, free && s.mapFree)} aria-hidden="true">
      <picture>
        {pick === null ? <source media="(max-width: 899.98px) and (prefers-color-scheme: light)" srcSet={p.light.phoneSrc} /> : null}
        <source media="(max-width: 899.98px)" srcSet={pick === "light" ? p.light.phoneSrc : p.phoneSrc} />
        {pick === null ? <source media="(prefers-color-scheme: light)" srcSet={p.light.src} /> : null}
        <img src={pick === "light" ? p.light.src : p.src} alt="" fetchPriority="high" decoding="async" {...stylex.props(s.posterImg)} style={(free ? sharpened(p.vars) : p.vars)} />
      </picture>
      {p.labels.map((l) => (
        <span key={l.name} {...stylex.props(s.posterLabel, free && s.posterLabelSharp)} style={(free ? sharpened(l.vars) : l.vars) as React.CSSProperties}>
          <span style={BOROUGH_LABEL}>{l.name}</span>
        </span>
      ))}
    </div>
  );
}

/** The phone's view menu: a capsule over the map that names the view, opening the strip's switches above it. */
function ViewMenu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const el = useRef<HTMLDivElement>(null);
  useEscape(open, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!(e.target instanceof Node && el.current?.contains(e.target))) setOpen(false);
    };
    addEventListener("pointerdown", away, true);
    return () => removeEventListener("pointerdown", away, true);
  }, [open]);
  return (
    <div ref={el} {...stylex.props(vm.wrap)}>
      {open ? <div role="group" aria-label={m.app_map_view()} {...stylex.props(vm.card)}>{children}</div> : null}
      <button type="button" aria-expanded={open} aria-label={`${m.app_map_view()}: ${label}`} onClick={() => setOpen(!open)} {...stylex.props(vm.btn, open && vm.btnOn)}>
        <svg viewBox="0 0 24 24" aria-hidden="true" {...stylex.props(vm.icon)}>
          <path d="M12 3.5l8.5 4.5-8.5 4.5L3.5 8z" />
          <path d="M3.5 12l8.5 4.5 8.5-4.5" />
          <path d="M3.5 16l8.5 4.5 8.5-4.5" opacity=".55" />
        </svg>
        {label}
        <svg viewBox="0 0 10 10" aria-hidden="true" {...stylex.props(vm.chev, open && vm.chevUp)}><path d="M2.5 4l2.5 2.5L7.5 4" /></svg>
      </button>
    </div>
  );
}

const pop = stylex.keyframes({ from: { opacity: 0, transform: `scale(${motion.popScale})` }, to: { opacity: 1, transform: "scale(1)" } });

const vm = stylex.create({
  wrap: { position: "relative", pointerEvents: "auto" },
  btn: {
    display: "inline-flex", alignItems: "center", gap: "7px", minHeight: layout.touch, paddingInline: "12px 10px", borderRadius: shape.round, cornerShape: "round",
    borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule, boxShadow: depth.float, cursor: "pointer", whiteSpace: "nowrap",
    backgroundColor: color.glass, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, color: color.fg, fontSize: t.sm, fontWeight: t.w500,
    transitionProperty: "scale", transitionDuration: motion.press, transitionTimingFunction: motion.easeOut,
    scale: { default: null, ":active:not(:focus-visible)": motion.pressScale },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  btnOn: { backgroundColor: color.panel },
  icon: { width: "18px", height: "18px", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round", flexShrink: 0 },
  chev: { width: "10px", height: "10px", fill: "none", stroke: color.fg3, strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round",
    transitionProperty: "rotate", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut },
  chevUp: { rotate: "180deg" },
  // Grows out of the capsule under it.
  card: {
    position: "absolute", left: 0, bottom: `calc(100% + ${space.s2})`, width: "max-content", minWidth: "15rem", maxWidth: "calc(100vw - 16px)",
    display: "grid", paddingBlock: space.s1, paddingInline: space.s3, borderRadius: shape.radiusLg,
    backgroundColor: color.glass, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule, boxShadow: depth.float,
    transformOrigin: "bottom left", animationName: pop, animationDuration: motion.fade, animationTimingFunction: motion.easeOut,
  },
});
