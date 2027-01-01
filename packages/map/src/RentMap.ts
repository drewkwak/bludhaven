// W2.E: the map. An imperative controller around MapLibre so React never re-renders the canvas.
// Values arrive as per-area classes through feature-state (promoteId geo_id), so a year change
// recolors without re-sending geometry. MapLibre itself is imported only by this module, which the
// app loads on idle after first paint.
import * as maplibregl from "maplibre-gl";
import type { Map as MLMap } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

maplibregl.setWorkerUrl(new URL(workerUrl, location.href).href);
import { PALETTES, solid, type Palette, type Scheme } from "@bludhaven/ui/tokens/ink";
import { EASE_IN_OUT, MOTION_MS } from "@bludhaven/ui/tokens/motion.stylex";
import { LABEL_GAP, LABEL_ZOOM, labelStyle } from "./labels";
import { bivariateRamp, fadeRamp, hexRamp } from "./fade";
import { crossStreets, type NamedRoad } from "./streets";
import { curbs } from "@bludhaven/ui/tokens/curb";
import { helps } from "@bludhaven/ui/tokens/help";

import { AREA_LAYERS, layersOverAreas } from "./areas";

const ROAD_KINDS = new Set(["highway", "major_road", "medium_road", "minor_road"]);

// The palette for the theme on screen, set when a map is made (MapOptions.scheme). One map draws at
// a time; the app makes a new one when the theme changes.
let P: Palette = PALETTES.dark;
let CURB = curbs.dark;
let HELP = helps.dark;
let LIGHT = false;
/** A color handed in by the app, which may be a light-dark() pair (tokens/ink): MapLibre takes one color. */
const one = (c: string) => solid(c, LIGHT ? "light" : "dark");
type GeoJSONData = Parameters<maplibregl.GeoJSONSource["setData"]>[0];
/** A parsed GeoJSON object (its `type` says which kind). */
const isGeoJSON = (x: object): x is Exclude<GeoJSONData, string> => "type" in x;

export interface TileLayer {
  url: string; // absolute URL template ending in /{z}/{x}/{y}.mvt
  minzoom: number;
  maxzoom: number;
}

/** Per-area drawing state. k: class 0..6, or -1 for no data. */
export interface AreaState {
  k: number;
  /** Within its margin of error: drawn neutral with a dot texture. */
  wm?: boolean;
  /** Top-coded at the source: drawn with horizontal lines. */
  tc?: boolean;
  /** Relief height in metres. */
  h?: number;
  /** Margin fade step 0 (sure) to 3 (rough), drawn when the fade mark is on (ADR 0019). */
  f?: number;
  /** Two-variable class 0..8 (a third × 3 + b third), drawn when the bivariate mark is on; -1 for none. */
  b?: number;
}

/** Cameras to draw: pins and, where the way it faces is known, a wedge; `op` indexes `colors`. */
export interface CameraLayer {
  points: { type: "FeatureCollection"; features: { type: "Feature"; id: number; properties: { op: number; mk?: number }; geometry: { type: "Point"; coordinates: [number, number] } }[] };
  wedges: { type: "FeatureCollection"; features: { type: "Feature"; properties: { op: number; mk?: number }; geometry: { type: "Polygon"; coordinates: [number, number][][] } }[] };
  colors: readonly string[];
}

/** Hex bins to draw (ADR 0019): cells with a count `v`, the class breaks, and the cell width in metres. */
export interface HexLayer {
  fc: { type: "FeatureCollection"; features: { type: "Feature"; id: number; properties: { v: number }; geometry: { type: "Polygon"; coordinates: [number, number][][] } }[] };
  breaks: readonly number[];
  width: number;
}

/** One dot per place where the measure happened (ADR 0031), `v` the count there. */
export interface DotsLayer {
  fc: { type: "FeatureCollection"; features: { type: "Feature"; id: number; properties: { v: number }; geometry: { type: "Point"; coordinates: [number, number] } }[] };
}

/**
 * Several measures on one map (stacked searches): the first colors its tracts, the second is a dot
 * at each tract's center sized by its rate, the third outlines the tracts in its top third. Each
 * carries its own color so the legend's numbered swatches match.
 */
export interface StackLayer {
  /** The tile source the tracts come from ("tract-2020"). */
  source: string;
  fill?: { colors: Record<string, string> };
  dots?: { color: string; points: [lon: number, lat: number, rate: number, id: string][] };
  outline?: { color: string; ids: string[] };
}

/** A touch screen (a phone or tablet): stations are drawn larger and reached from farther. */
const COARSE = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/** A map this narrow is a phone's, whatever points at it. */
const NARROW_PX = 600;

export interface MapOptions {
  container: HTMLElement;
  borough: TileLayer;
  /** Protomaps basemap (OpenStreetMap). Only its roads are drawn: hairlines above the data. */
  basemap?: TileLayer;
  layers: Record<string, TileLayer>;
  active: string;
  labels: [number, string, number, number][];
  camera: { center: [number, number]; zoom: number; pitch?: number; bearing?: number };
  /** The app's own text font file (woff2). With a basemap it sets street and place names on the map. */
  font?: string;
  /** cell: the count in the hex cell under the cursor, when hex bins are drawn. */
  onHover?: (h: { id: string; name: string; x: number; y: number; cell?: number } | null) => void;
  /** add: shift-click, which adds the area to a comparison instead of replacing the selection. */
  onSelect?: (id: string | null, add?: boolean) => void;
  /** Right-click (or long-press) on an area: the Around menu. x, y are relative to the map box. */
  onContext?: (id: string, x: number, y: number) => void;
  onMove?: (m: { zoom: number; lat: number; lon: number; bearing: number; pitch: number; cursor?: [number, number] }) => void;
  /** A click on a camera pin (setCameras): its index in the set, and the point in the map box; null when a click misses. */
  onCamera?: (c: { i: number; x: number; y: number; streets?: string[] } | null) => void;
  /** A click on a street cleaning curb (setCurbs): its feature id; null when a click misses. */
  onCurb?: (c: { i: number; x: number; y: number } | null) => void;
  /** The priority street or corner under the pointer (setPriority): its name, a street's ends, and 0 for an unsure corner; null off them. */
  onPriority?: (p: { name: string; from?: string; to?: string; sure?: boolean; x: number; y: number } | null) => void;
  /** A click on a public restroom (setRestrooms): its feature id; null when a click misses. */
  onRestroom?: (c: { i: number; x: number; y: number } | null) => void;
  /** A click on a place pin (setPins): its feature id; null when a click misses. */
  onPin?: (c: { i: number; x: number; y: number } | null) => void;
  /** A click on a numbered record mark (setMarks): its index in the list; null when a click misses. */
  onMark?: (i: number | null) => void;
  /** The record mark under the pointer (setMarks), or null when it leaves one. */
  onMarkHover?: (i: number | null) => void;
  /** A click on a subway station (setSubway): its index in the map file; null when a click misses. */
  onStation?: (c: { i: number; x: number; y: number } | null) => void;
  onMoveEnd?: (m: { zoom: number; lat: number; lon: number; bearing: number; pitch: number }) => void;
  reducedMotion?: boolean;
  /** The page's theme (light or dark); dark when left out. */
  scheme?: Scheme;
}

/** A class color drained to gray, dark on the dark map and pale on the light one, keeping its order. */
const grey = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  const y = 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  const l = LIGHT ? Math.min(240, y * 0.25 + 178) : y * 0.3 + 12;
  const v = Math.round(l).toString(16).padStart(2, "0");
  return "#" + v + v + Math.round(l + 6).toString(16).padStart(2, "0");
};

/** Mix toward the land color, so dimmed areas recede but keep their order. */
const dark = (h: string) => {
  const a = parseInt(h.slice(1), 16), b = parseInt(P.land.slice(1), 16);
  const mix = (sh: number) => Math.round(((a >> sh) & 255) * 0.62 + ((b >> sh) & 255) * 0.38);
  return "#" + [16, 8, 0].map((sh) => mix(sh).toString(16).padStart(2, "0")).join("");
};

function pattern(kind: "dots" | "lines" | "hatch", fg: string, bg?: string) {
  const s = kind === "dots" ? 7 : 6;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const g = c.getContext("2d")!;
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, s, s);
  }
  g.fillStyle = fg;
  if (kind === "dots") g.fillRect(3, 3, 1, 1);
  else if (kind === "lines") g.fillRect(0, 2, s, 1);
  else for (let i = 0; i < s; i++) g.fillRect(i, s - 1 - i, 1, 1);
  return g.getImageData(0, 0, s, s);
}

/** The basemap's place names: stations from z14, parks, schools and the like from z15.5. With the
 * Subway layer on, its own one-per-complex station names replace the basemap's, which name each
 * entrance and line and so showed "Times Square–42nd Street" three times (QA-278). */
function poiFilter(stations: boolean): maplibregl.FilterSpecification {
  const places: maplibregl.ExpressionSpecification = ["all", [">=", ["zoom"], 15.5], ["in", ["get", "kind"], ["literal", ["park", "school", "library", "hospital", "university", "college", "attraction", "museum"]]]];
  return ["all", ["has", "name"], stations ? ["any", ["==", ["get", "kind"], "station"], places] : places];
}

export class RentMap {
  readonly map: MLMap;
  private active: string;
  private states = new Map<string, AreaState>();
  private hovered: string | null = null;
  private listHovered: string | null = null;
  private selected: string | null = null;
  private relief = false;
  private ramp: string[] = P.change;
  private dimmed = false;
  private fade = false;
  private bi = false;
  private hexOn = false;
  private dotsOn = false;
  /** A mark (hex cells or dots) carries the measure; the areas under it are land. */
  private get overAreas() {
    return this.hexOn || this.dotsOn;
  }
  private hexTop = 1;
  private keyboard = false;
  private booted = false;
  private labelEls: { el: HTMLElement; borough: boolean; name: string; at: [number, number]; w: number; h: number }[] = [];
  private ready: Promise<void>;

  constructor(private o: MapOptions) {
    const sc = o.scheme ?? "dark";
    P = PALETTES[sc];
    CURB = curbs[sc];
    HELP = helps[sc];
    LIGHT = sc === "light";
    this.ramp = P.change;
    this.active = o.active;
    this.map = new maplibregl.Map({
      container: o.container,
      attributionControl: false,
      center: o.camera.center,
      zoom: o.camera.zoom,
      pitch: o.camera.pitch ?? 0,
      bearing: o.camera.bearing ?? 0,
      minZoom: 9,
      maxZoom: 16.5,
      maxPitch: 70,
      fadeDuration: 0,
      dragRotate: true,
      pitchWithRotate: true,
      style: {
        version: 8,
        ...(o.font ? { "font-faces": { Hanken: o.font } } : {}),
        sources: {},
        layers: [{ id: "bg", type: "background", paint: { "background-color": P.water } }],
      },
    });
    addEventListener("keydown", this.onKey, true);
    addEventListener("pointerdown", this.onPointer, true);
    this.ready = new Promise((res, rej) =>
      this.map.once("load", () => {
        try {
          this.build();
          res();
        } catch (e) {
          console.error("map build failed", e);
          rej(e);
        }
      }),
    );
  }

  whenReady() {
    return this.ready;
  }

  private onKey = () => (this.keyboard = true);
  private onPointer = () => (this.keyboard = false);

  private build() {
    const m = this.map;
    m.setLight({ anchor: "viewport", color: P.relief.color, intensity: P.relief.intensity, position: P.relief.position as [number, number, number] });
    m.addImage("dots", pattern("dots", P.mapDot));
    m.addImage("lines", pattern("lines", P.topCodedLine));
    m.addImage("hatch", pattern("hatch", P.noDataHatch));
    const src = (t: TileLayer) => ({ type: "vector" as const, tiles: [t.url], minzoom: t.minzoom, maxzoom: t.maxzoom, promoteId: "geo_id" });
    m.addSource("borough", src(this.o.borough));
    for (const [k, t] of Object.entries(this.o.layers)) m.addSource(k, src(t));
    if (this.o.basemap) m.addSource("base", { type: "vector", tiles: [this.o.basemap.url], minzoom: 0, maxzoom: this.o.basemap.maxzoom });

    // Land beyond the five boroughs (New Jersey, Long Island): its own quiet tone between water and
    // the city's land, so the shoreline reads and the boroughs stay the subject.
    if (this.o.basemap) m.addLayer({ id: "region", type: "fill", source: "base", "source-layer": "earth", paint: { "fill-color": P.region } });
    m.addLayer({ id: "land", type: "fill", source: "borough", "source-layer": "geo", paint: { "fill-color": P.land } });
    m.addLayer({ id: "coast", type: "line", source: "borough", "source-layer": "geo",
      paint: { "line-color": P.coast, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.8, 14, 1.6] } });
    this.addAreaLayers();
    if (this.o.basemap) {
      // Roads as hairlines: 10% white from z13 for minor roads, a little earlier and firmer for major ones.
      m.addLayer({ id: "roads", type: "line", source: "base", "source-layer": "roads", minzoom: 11,
        filter: ["in", ["get", "kind"], ["literal", ["highway", "major_road", "medium_road", "minor_road"]]],
        paint: {
          "line-color": P.hover,
          "line-opacity": ["interpolate", ["linear"], ["zoom"], 11, ["match", ["get", "kind"], ["highway", "major_road"], 0.14, 0], 13, ["match", ["get", "kind"], ["highway", "major_road"], 0.2, 0.1], 16, ["match", ["get", "kind"], ["highway", "major_road"], 0.26, 0.15]],
          "line-width": ["interpolate", ["linear"], ["zoom"], 11, 0.4, 16, ["match", ["get", "kind"], ["highway", "major_road"], 1.6, 0.8]],
        } });
    }
    m.addLayer({ id: "bl", type: "line", source: "borough", "source-layer": "geo",
      paint: { "line-color": P.boroughLine, "line-width": 0.8, "line-opacity": 0.28, "line-dasharray": [3, 2] } });
    if (this.o.basemap && this.o.font) this.addNames();

    for (const [isB, name, x, y] of this.o.labels) {
      const wrap = document.createElement("div");
      const el = document.createElement("span");
      Object.assign(el.style, labelStyle(isB === 1));
      el.textContent = name;
      wrap.appendChild(el);
      new maplibregl.Marker({ element: wrap }).setLngLat([x, y]).addTo(m);
      this.labelEls.push({ el, borough: isB === 1, name, at: [x, y], w: 0, h: 0 });
    }
    m.on("move", this.emitMove);
    m.on("zoom", this.syncLabels);
    m.on("moveend", this.syncLabels);
    m.on("moveend", () => {
      const c = m.getCenter();
      this.o.onMoveEnd?.({ zoom: m.getZoom(), lat: c.lat, lon: c.lng, bearing: m.getBearing(), pitch: m.getPitch() });
    });
    this.syncLabels();
    this.bindPointer();
    this.booted = true;
    // A map opened at a URL's view hasn't moved yet: report where it is, so the scale and center
    // readouts don't keep the landing view's (QA-110: "5 km" at street zoom).
    this.emitMove();
  }

  /**
   * Street and landmark names, so a street-level view says where it is: avenues and major roads
   * from z13, every named street from z15, stations from z14 and parks, schools and libraries from
   * z15.5. Quiet grey type with the map-label halo, under the data marks drawn later.
   */
  private addNames() {
    const m = this.map;
    const major: maplibregl.ExpressionSpecification = ["in", ["get", "kind"], ["literal", ["highway", "major_road"]]];
    const station: maplibregl.ExpressionSpecification = ["==", ["get", "kind"], "station"];
    m.addLayer({ id: "road-names", type: "symbol", source: "base", "source-layer": "roads", minzoom: 13,
      filter: ["all", ["has", "name"], ["any", major, ["all", ["==", ["get", "kind"], "minor_road"], [">=", ["zoom"], 15]]]],
      layout: {
        "symbol-placement": "line",
        "symbol-spacing": 280,
        "text-field": ["get", "name"],
        "text-font": ["Hanken"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 13, ["case", major, 10, 9], 16, ["case", major, 12.5, 11.5]],
        "text-max-angle": 30,
        "text-padding": 6,
        "text-letter-spacing": 0.02,
      },
      paint: {
        "text-color": ["interpolate", ["linear"], ["zoom"], 13, P.labelBoroughSolid, 15, P.labelSolid],
        "text-opacity": ["interpolate", ["linear"], ["zoom"], 13, ["case", major, 0.75, 0], 15, ["case", major, 0.85, 0.7]],
        "text-halo-color": P.labelHalo,
        "text-halo-width": 1.6,
      } });
    m.addLayer({ id: "poi-names", type: "symbol", source: "base", "source-layer": "pois", minzoom: 14,
      filter: poiFilter(true),
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Hanken"],
        // Station names are what people look for on this map: larger and brighter than the parks and
        // schools, and set beside their point so a station's dot or ring doesn't cover them (QA-271).
        "text-size": ["interpolate", ["linear"], ["zoom"], 14, ["case", station, 10.5, 9.5], 16, ["case", station, 12.5, 11]],
        "text-variable-anchor": ["left", "right", "top", "bottom"],
        "text-radial-offset": ["case", station, 0.9, 0],
        "text-justify": "auto",
        "text-max-width": 9,
        "text-padding": 8,
        "symbol-sort-key": ["match", ["get", "kind"], "station", 0, "park", 1, 2],
      },
      paint: {
        "text-color": ["case", station, P.labelSolid, P.labelBoroughSolid],
        "text-opacity": ["case", station, 0.95, 0.8],
        "text-halo-color": P.labelHalo,
        "text-halo-width": 1.6,
      } });
  }

  private addAreaLayers() {
    const m = this.map;
    const id = this.active;
    const before = m.getLayer("bl") ? "bl" : undefined;
    // Flat, the areas are a plain fill: an extrusion at zero height still draws walls and a depth
    // pass, which on a mid-range phone was the whole difference between a smooth and a juddering pan.
    // The extrusion shows only while the relief is up (or easing down).
    m.addLayer({ id: "tf", type: "fill", source: id, "source-layer": "geo",
      layout: { visibility: this.relief ? "none" : "visible" },
      paint: { "fill-color": this.colorExpr() as maplibregl.ExpressionSpecification, "fill-opacity": 0.97, "fill-color-transition": { duration: 0, delay: 0 } } }, before);
    m.addLayer({ id: "tx", type: "fill-extrusion", source: id, "source-layer": "geo",
      layout: { visibility: this.relief ? "visible" : "none" },
      paint: {
        "fill-extrusion-color": this.colorExpr() as maplibregl.ExpressionSpecification,
        "fill-extrusion-height": ["coalesce", ["feature-state", "h"], 0],
        "fill-extrusion-opacity": 0.97,
        "fill-extrusion-vertical-gradient": true,
        "fill-extrusion-color-transition": { duration: 0, delay: 0 },
        "fill-extrusion-height-transition": { duration: 0, delay: 0 },
      } }, before);
    const pat = (lid: string, img: string, key: string) =>
      m.addLayer({ id: lid, type: "fill", source: id, "source-layer": "geo",
        paint: { "fill-pattern": img, "fill-opacity": ["case", ["boolean", ["feature-state", key], false], 1, 0], "fill-opacity-transition": { duration: 0 } } }, before);
    pat("p-wm", "dots", "wm");
    pat("p-tc", "lines", "tc");
    pat("p-nd", "hatch", "nd");
    m.addLayer({ id: "edges", type: "line", source: id, "source-layer": "geo",
      paint: { "line-color": P.water, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.2, 14, 0.8] } }, before);
    m.addLayer({ id: "hov", type: "line", source: id, "source-layer": "geo",
      // A place pointed at in a list is drawn bolder than one under the pointer: the eye is on the list.
      paint: {
        "line-color": P.hover, "line-width": ["case", ["boolean", ["feature-state", "lh"], false], 3, 1],
        "line-opacity": ["case", ["boolean", ["feature-state", "lh"], false], 1, ["boolean", ["feature-state", "hov"], false], 0.7, 0],
      } });
    m.addLayer({ id: "selg", type: "line", source: id, "source-layer": "geo",
      paint: { "line-color": P.water, "line-width": 5, "line-opacity": ["case", ["boolean", ["feature-state", "sel"], false], 0.9, 0] } });
    m.addLayer({ id: "hl", type: "line", source: id, "source-layer": "geo",
      paint: { "line-color": P.overlay, "line-width": 1.5, "line-opacity": ["case", ["boolean", ["feature-state", "hl"], false], 1, 0] } });
    m.addLayer({ id: "sel", type: "line", source: id, "source-layer": "geo",
      paint: { "line-color": P.selection, "line-width": 2, "line-opacity": ["case", ["boolean", ["feature-state", "sel"], false], 1, 0] } });
    this.applyReliefVisibility();
  }

  private neutral = false;
  private stackOn = false;
  private flatTimer: ReturnType<typeof setTimeout> | undefined;

  /** The area layer that is drawn now, for hit tests: hidden layers aren't queryable. */
  private areaLayer() {
    return this.map.getLayoutProperty("tx", "visibility") === "visible" ? "tx" : "tf";
  }

  /** Repaint both area layers with the current color expression. */
  private recolor() {
    const c = this.colorExpr() as maplibregl.ExpressionSpecification;
    this.map.setPaintProperty("tf", "fill-color", c);
    this.map.setPaintProperty("tx", "fill-extrusion-color", c);
  }

  /** Raised areas draw as an extrusion; flat ones as a fill, swapped once the heights have settled. */
  private extrude(on: boolean, ms: number) {
    clearTimeout(this.flatTimer);
    const set = (x: boolean) => {
      this.map.setLayoutProperty("tx", "visibility", x ? "visible" : "none");
      this.map.setLayoutProperty("tf", "visibility", x ? "none" : "visible");
    };
    if (on || !ms) set(on);
    else this.flatTimer = setTimeout(() => this.booted && !this.relief && set(false), ms);
  }

  /** No measure asked: every area one quiet color, no textures, so the set on top is the subject. */
  setNeutral(on: boolean) {
    if (on === this.neutral || !this.booted) {
      this.neutral = on;
      return;
    }
    this.neutral = on;
    this.recolor();
    for (const l of ["p-wm", "p-tc", "p-nd"]) if (this.map.getLayer(l)) this.map.setLayoutProperty(l, "visibility", on || this.relief ? "none" : "visible");
  }

  private colorExpr() {
    // A flat color stays a feature-state expression: the area tiles were bucketed with a data-driven
    // color, and swapping in a constant while feature state is being set makes MapLibre evaluate the
    // constant as an expression (TypeError: this.expression.evaluate is not a function).
    const flat = (c: string) => ["case", ["boolean", ["feature-state", "wm"], false], c, c];
    if (this.neutral || this.stackOn) return flat(P.neutral);
    // Hex bins carry the measure; the areas under them become land, still there to hover and click.
    if (this.overAreas) return flat(P.land);
    const ramp = this.dimmed ? this.ramp.map(grey) : this.ramp;
    const neutral = this.dimmed ? grey(P.neutral) : P.neutral;
    let expr: unknown[] = ["match", ["coalesce", ["feature-state", "k"], -1]];
    ramp.forEach((c, i) => expr.push(i, c));
    expr.push(-2, neutral, P.noData);
    if (this.bi) {
      // The two-variable color: the class pairs both measures' thirds; areas without both are no data.
      expr = ["match", ["coalesce", ["feature-state", "b"], -1]];
      bivariateRamp(P).forEach((c, i) => expr.push(i, c));
      expr.push(P.noData);
    } else if (this.fade && !this.dimmed) {
      // k × 4 + f: each class at four strengths, mixed toward neutral as the margin widens.
      expr = ["match", ["+", ["*", ["coalesce", ["feature-state", "k"], -1], 4], ["coalesce", ["feature-state", "f"], 0]]];
      fadeRamp(ramp, P.neutral).forEach((c, i) => expr.push(i, c));
      expr.push(-8, neutral, -7, neutral, -6, neutral, -5, neutral, P.noData);
    }
    // Outside a focused place: the same class at matched lightness, pushed down toward the land.
    const outExpr: unknown[] = ["match", ["coalesce", ["feature-state", "k"], -1]];
    ramp.forEach((c, i) => outExpr.push(i, dark(grey(c))));
    outExpr.push(-2, dark(grey(P.neutral)), P.noData);
    const base = ["case",
      ["any", ["boolean", ["feature-state", "out"], false], ["boolean", ["feature-state", "unlit"], false]], ["case", ["boolean", ["feature-state", "wm"], false], dark(grey(P.neutral)), outExpr],
      ["boolean", ["feature-state", "wm"], false], neutral, expr];
    return this.relief ? ["case", ["boolean", ["feature-state", "sel"], false], P.selection, base] : base;
  }

  private emitMove = () => {
    const m = this.map;
    const c = m.getCenter();
    this.o.onMove?.({ zoom: m.getZoom(), lat: c.lat, lon: c.lng, bearing: m.getBearing(), pitch: m.getPitch() });
  };

  private labelFrame = 0;
  /** Borough names below one zoom, neighborhood names above another. A neighborhood name that would
   * overlap one already placed, or repeat a name already on the screen, stays hidden, so dense
   * parts of the city read as a set of names rather than a pile. */
  private syncLabels = () => {
    if (this.labelFrame) return;
    this.labelFrame = requestAnimationFrame(() => {
      this.labelFrame = 0;
      const m = this.map;
      const z = m.getZoom();
      const c = m.getContainer();
      const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
      const named = new Set<string>();
      const live = z > LABEL_ZOOM.placeAbove;
      for (const l of this.labelEls) {
        if (l.borough) {
          l.el.style.opacity = z > LABEL_ZOOM.boroughBelow ? "0" : "1";
          continue;
        }
        let show = live;
        if (show) {
          const p = m.project(l.at);
          const w = (l.w ||= l.el.offsetWidth) / 2 + LABEL_GAP;
          const h = (l.h ||= l.el.offsetHeight) / 2 + LABEL_GAP;
          const r = { x0: p.x - w, y0: p.y - h, x1: p.x + w, y1: p.y + h };
          const inView = r.x1 > 0 && r.y1 > 0 && r.x0 < c.clientWidth && r.y0 < c.clientHeight;
          show = inView && !named.has(l.name) && !placed.some((q) => r.x0 < q.x1 && q.x0 < r.x1 && r.y0 < q.y1 && q.y0 < r.y1);
          if (show) {
            placed.push(r);
            named.add(l.name);
          }
        }
        l.el.style.opacity = show ? "1" : "0";
      }
    });
  };

  private bindPointer() {
    const m = this.map;
    let frame = 0;
    let last: maplibregl.MapMouseEvent | null = null;
    const flush = () => {
      frame = 0;
      if (!last) return;
      const e = last;
      // A set shape (NYCHA development) under the cursor wins the readout; the tract under it stays outlined.
      const dev = m.getLayer("set-fill") ? m.queryRenderedFeatures(e.point, { layers: ["set-fill"] })[0] : undefined;
      const mark = this.camAt(e.point, false, "marks");
      const mi = mark ? Number(mark.id) : null;
      if (mi !== this.markOver) {
        this.markOver = mi;
        this.o.onMarkHover?.(mi);
      }
      const cam = mark ?? this.camAt(e.point) ?? this.camAt(e.point, false, "pins") ?? this.curbAt(e.point) ?? this.camAt(e.point, false, "sub-st");
      const f = m.queryRenderedFeatures(e.point, { layers: [this.areaLayer()] })[0];
      const id = f ? String(f.id ?? f.properties.geo_id) : null;
      const cell = this.overAreas ? m.queryRenderedFeatures(e.point, { layers: [this.hexOn ? "hx" : "dt"] })[0] : undefined;
      // Anything a click opens shows the hand: a pin or camera, or an area (its dossier).
      m.getCanvas().style.cursor = dev || cam || this.prioAt(e.point) || (id && !this.camOnly && !this.pinsOnly && !this.curbsOn) ? "pointer" : "";
      // Over a hexagon, the hexagon is outlined instead of the tract it falls in.
      const hexCell = this.hexOn && cell ? cell.id : undefined;
      if (m.getLayer("hx-hov")) m.setFilter("hx-hov", ["==", ["id"], hexCell ?? -1]);
      const outline = hexCell === undefined ? id : null;
      if (outline !== this.hovered) {
        if (this.hovered) m.setFeatureState({ source: this.active, sourceLayer: "geo", id: this.hovered }, { hov: false });
        if (outline) m.setFeatureState({ source: this.active, sourceLayer: "geo", id: outline }, { hov: true });
        this.hovered = outline;
      }
      const prio = this.prioAt(e.point);
      this.o.onPriority?.(prio ? { ...prio, x: e.point.x, y: e.point.y } : null);
      if (dev) this.o.onHover?.({ id: `nycha:${String(dev.properties.geo_id)}`, name: String(dev.properties.name ?? ""), x: e.point.x, y: e.point.y });
      else this.o.onHover?.(id ? { id, name: String(f!.properties.name ?? ""), x: e.point.x, y: e.point.y, ...(this.overAreas ? { cell: cell ? Number(cell.properties.v) : 0 } : {}) } : null);
      const c = e.lngLat;
      const mm = m.getCenter();
      this.o.onMove?.({ zoom: m.getZoom(), lat: mm.lat, lon: mm.lng, bearing: m.getBearing(), pitch: m.getPitch(), cursor: [c.lng, c.lat] });
    };
    m.on("mousemove", (e) => {
      last = e;
      if (!frame) frame = requestAnimationFrame(flush);
    });
    m.getCanvas().addEventListener("mouseleave", () => {
      last = null;
      if (this.markOver !== null) {
        this.markOver = null;
        this.o.onMarkHover?.(null);
      }
      if (m.getLayer("hx-hov")) m.setFilter("hx-hov", ["==", ["id"], -1]);
      if (this.hovered) m.setFeatureState({ source: this.active, sourceLayer: "geo", id: this.hovered }, { hov: false });
      this.hovered = null;
      this.o.onHover?.(null);
      this.emitMove();
    });
    m.on("contextmenu", (e) => {
      const f = m.queryRenderedFeatures(e.point, { layers: [this.areaLayer()] })[0];
      if (!f) return;
      e.preventDefault();
      this.o.onContext?.(String(f.id ?? f.properties.geo_id), e.point.x, e.point.y);
    });
    m.on("click", (e) => {
      // A camera pin opens its card and keeps the selection; any other click closes the card.
      // A finger, or a phone-sized map (a click there is as rough as a tap; QA-291): reach farther.
      const touch = (e.originalEvent as PointerEvent).pointerType === "touch" || COARSE || m.getContainer().clientWidth < NARROW_PX;
      // Points before lines: a pin first, then a subway station, then a curb. A tap's slack around a curb line otherwise caught every
      // camera or station standing on a street with street cleaning on.
      // A numbered record mark first: it sits over everything and stands for a row of the list beside the map.
      const mark = this.camAt(e.point, touch, "marks");
      if (this.marksOn) this.o.onMark?.(mark ? Number(mark.id) : null);
      if (mark) return;
      // A restroom next: its dots sit over the areas and the subway.
      const rr = this.camAt(e.point, touch, "rr");
      this.o.onRestroom?.(rr ? { i: Number(rr.id), x: e.point.x, y: e.point.y } : null);
      if (rr) return;
      const pin = this.camAt(e.point, touch, "pins");
      this.o.onPin?.(pin ? { i: Number(pin.id), x: e.point.x, y: e.point.y } : null);
      const sta = pin ? undefined : this.camAt(e.point, touch, "sub-st");
      this.o.onStation?.(sta ? { i: Number(sta.id), x: e.point.x, y: e.point.y } : null);
      const prio = pin || sta ? undefined : this.prioAt(e.point, touch);
      this.o.onPriority?.(prio ? { ...prio, x: e.point.x, y: e.point.y } : null);
      if (prio) return;
      const curbHit = pin || sta ? undefined : this.curbAt(e.point, touch);
      this.o.onCurb?.(curbHit !== undefined ? { i: curbHit, x: e.point.x, y: e.point.y } : null);
      if (sta || curbHit !== undefined) return;
      const cam = pin ? undefined : this.camAt(e.point, touch);
      this.o.onCamera?.(cam ? { i: Number(cam.id), x: e.point.x, y: e.point.y, streets: this.streetsAt((cam.geometry as { coordinates: [number, number] }).coordinates) } : null);
      // With street cleaning on, a click off a curb, camera or station selects nothing: at street level
      // an area's dossier opening would cover what was tapped near.
      if (pin || cam || this.camOnly || this.pinsOnly || this.curbsOn) return;
      const dev = m.getLayer("set-fill") ? m.queryRenderedFeatures(e.point, { layers: ["set-fill"] })[0] : undefined;
      if (dev) return this.o.onSelect?.(`nycha:${String(dev.properties.geo_id)}`);
      const f = m.queryRenderedFeatures(e.point, { layers: [this.areaLayer()] })[0];
      // The hexagon clicked keeps an outline while its tract is open, so the eye can find it again.
      const hx = this.hexOn && f ? m.queryRenderedFeatures(e.point, { layers: ["hx"] })[0] : undefined;
      this.pickHex(typeof hx?.id === "number" ? hx.id : -1);
      this.o.onSelect?.(f ? String(f.id ?? f.properties.geo_id) : null, e.originalEvent.shiftKey);
    });
  }

  /** The named streets at a point, from the basemap tiles already loaded (empty without a basemap). */
  private streetsAt(p: [number, number]): string[] {
    if (!this.o.basemap) return [];
    const box = 0.005; // about 400 m around the point
    const roads: NamedRoad[] = [];
    for (const f of this.map.querySourceFeatures("base", { sourceLayer: "roads" })) {
      const name = f.properties.name;
      if (typeof name !== "string" || !ROAD_KINDS.has(String(f.properties.kind))) continue;
      const g = f.geometry;
      const lines = g.type === "LineString" ? [g.coordinates as [number, number][]] : g.type === "MultiLineString" ? (g.coordinates as [number, number][][]) : [];
      const near = lines.filter((l) => l.some((v) => Math.abs(v[0] - p[0]) < box && Math.abs(v[1] - p[1]) < box));
      if (near.length) roads.push({ name, lines: near });
    }
    return crossStreets(p, roads);
  }

  private curbsOn = false;

  /**
   * Street cleaning curbs: a line through each stretch's signs (a dot for a stretch with one sign),
   * colored by `t` (0 cleaning now, 1 soon, 2 free), cased dark so they read over the streets. The
   * `picked` id is ringed white. null removes them. While they're on, a click selects no area.
   */
  setCurbs(fc: object | null, picked: number | null = null) {
    if (!this.booted) return;
    const m = this.map;
    this.curbsOn = !!fc;
    const src = m.getSource("curb") as maplibregl.GeoJSONSource | undefined;
    const isPicked: maplibregl.ExpressionSpecification = ["==", ["id"], picked ?? -1];
    const color: maplibregl.ExpressionSpecification = ["match", ["get", "t"], 0, CURB.tone[0]!, 1, CURB.tone[1]!, CURB.tone[2]!];
    // The picked curb keeps its color, ringed white and drawn over the rest.
    const casing: maplibregl.ExpressionSpecification = ["case", isPicked, CURB.picked, CURB.casing];
    const caseW: maplibregl.DataDrivenPropertyValueSpecification<number> = ["interpolate", ["linear"], ["zoom"],
      15, ["case", isPicked, 8, 5], 17, ["case", isPicked, 13, 9], 19, ["case", isPicked, 19, 15]];
    const sort: maplibregl.DataDrivenPropertyValueSpecification<number> = ["case", isPicked, 1, 0];
    if (src && fc) void src.setData(fc as GeoJSONData);
    else if (fc) {
      m.addSource("curb", { type: "geojson", data: fc as GeoJSONData });
      const lines: maplibregl.FilterSpecification = ["==", ["geometry-type"], "LineString"];
      const dots: maplibregl.FilterSpecification = ["==", ["geometry-type"], "Point"];
      // Each side is drawn off the street's middle toward its own side (`o`, lib/curbs), wider apart closer in.
      const offset: maplibregl.DataDrivenPropertyValueSpecification<number> = ["interpolate", ["linear"], ["zoom"],
        15, ["*", 3, ["get", "o"]], 17, ["*", 8, ["get", "o"]], 19, ["*", 20, ["get", "o"]]];
      // Thick, round-capped and cased dark: the curbs are what the map is about at street level.
      m.addLayer({ id: "curb-case", type: "line", source: "curb", filter: lines, layout: { "line-cap": "round", "line-sort-key": sort },
        paint: { "line-color": casing, "line-offset": offset, "line-width": caseW } });
      m.addLayer({ id: "curb-l", type: "line", source: "curb", filter: lines, layout: { "line-cap": "round", "line-sort-key": sort },
        paint: { "line-color": color, "line-offset": offset, "line-width": ["interpolate", ["linear"], ["zoom"], 15, 3, 17, 6, 19, 11] } });
      m.addLayer({ id: "curb-p", type: "circle", source: "curb", filter: dots,
        paint: { "circle-color": color, "circle-radius": ["interpolate", ["linear"], ["zoom"], 15, 3, 17, 5, 19, 7],
          "circle-stroke-color": casing, "circle-stroke-width": 2 } });
    }
    if (fc) {
      m.setPaintProperty("curb-case", "line-color", casing);
      m.setPaintProperty("curb-case", "line-width", caseW);
      m.setLayoutProperty("curb-case", "line-sort-key", sort);
      m.setLayoutProperty("curb-l", "line-sort-key", sort);
      m.setPaintProperty("curb-p", "circle-stroke-color", casing);
    }
    for (const id of ["curb-case", "curb-l", "curb-p"]) if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", fc ? "visible" : "none");
  }

  /**
   * The Streets Plan's priority streets (apps/web features/priority-streets): its corridors as lines
   * and its intersections as dots, in the curbs' "move now" tone, cased dark. A corner the tracing
   * could not pin down (`k` 0) is drawn hollow. null removes them.
   */
  private prioOn = false;

  /** The priority street or corner at a point, a corner first, within a finger's reach on touch. */
  private prioAt(pt: maplibregl.Point, touch = false): { name: string; from?: string; to?: string; sure?: boolean } | undefined {
    if (!this.prioOn) return undefined;
    const r = touch ? 14 : 5;
    const box: [maplibregl.PointLike, maplibregl.PointLike] = [[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]];
    const dot = this.map.queryRenderedFeatures(box, { layers: ["prio-p"] })[0];
    if (dot) return { name: String(dot.properties.n ?? ""), sure: dot.properties.k === 1 };
    const line = this.map.queryRenderedFeatures(box, { layers: ["prio-l"] })[0];
    if (!line) return undefined;
    return { name: String(line.properties.s ?? ""), from: String(line.properties.f ?? ""), to: String(line.properties.t ?? "") };
  }

  setPriority(fc: object | null) {
    if (!this.booted || (fc && !isGeoJSON(fc))) return;
    const m = this.map;
    this.prioOn = !!fc;
    const red = CURB.tone[0] ?? CURB.casing;
    const sure: maplibregl.ExpressionSpecification = ["==", ["get", "k"], 1];
    const src = m.getSource<maplibregl.GeoJSONSource>("prio");
    if (src && fc) void src.setData(fc);
    else if (fc) {
      m.addSource("prio", { type: "geojson", data: fc });
      const lines: maplibregl.FilterSpecification = ["!=", ["geometry-type"], "Point"];
      const dots: maplibregl.FilterSpecification = ["==", ["geometry-type"], "Point"];
      m.addLayer({ id: "prio-case", type: "line", source: "prio", filter: lines, layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": CURB.casing, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 3, 14, 7, 17, 12] } });
      m.addLayer({ id: "prio-l", type: "line", source: "prio", filter: lines, layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": red, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.5, 14, 4, 17, 8] } });
      m.addLayer({ id: "prio-p", type: "circle", source: "prio", filter: dots,
        paint: { "circle-color": ["case", sure, red, CURB.casing],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3, 14, 6, 17, 9],
          "circle-stroke-color": ["case", sure, CURB.casing, red], "circle-stroke-width": 2 } });
      // One street or corner lit from the list beside the map (lightPriority).
      const none: maplibregl.FilterSpecification = ["==", ["get", "b"], ""];
      m.addLayer({ id: "prio-hi", type: "line", source: "prio", filter: none, layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": CURB.picked, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 4, 14, 8, 17, 14] } });
      m.addLayer({ id: "prio-hi-p", type: "circle", source: "prio", filter: none,
        paint: { "circle-color": red, "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 6, 14, 10, 17, 14],
          "circle-stroke-color": CURB.picked, "circle-stroke-width": 3 } });
    }
    for (const id of ["prio-case", "prio-l", "prio-p", "prio-hi", "prio-hi-p"]) if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", fc ? "visible" : "none");
  }

  /** Lights the priority street (`s`) or corner (`n`) of that name in one board; null lights none. */
  lightPriority(board: string, name: string | null) {
    const m = this.map;
    if (!m.getLayer("prio-hi")) return;
    const inBoard: maplibregl.ExpressionSpecification = ["==", ["get", "b"], name === null ? "" : board];
    m.setFilter("prio-hi", ["all", ["!=", ["geometry-type"], "Point"], inBoard, ["==", ["get", "s"], name ?? ""]]);
    m.setFilter("prio-hi-p", ["all", ["==", ["geometry-type"], "Point"], inBoard, ["==", ["get", "n"], name ?? ""]]);
  }

  /** The curb nearest a point, within a finger's reach. */
  private curbAt(pt: maplibregl.Point, touch = false): number | undefined {
    if (!this.curbsOn) return undefined;
    const r = touch ? 16 : 8;
    const hits = this.map.queryRenderedFeatures([[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]], { layers: ["curb-l", "curb-p"] });
    let best: number | undefined;
    let bestD = Infinity;
    // The lines are drawn pushed off the street's middle (the layer's line-offset): measure to where they're drawn.
    const z = this.map.getZoom();
    const px = z <= 15 ? 3 : z <= 17 ? 3 + ((z - 15) / 2) * 5 : Math.min(20, 8 + ((z - 17) / 2) * 12);
    for (const h of hits) {
      const g = h.geometry;
      const cs = (g.type === "LineString" ? g.coordinates : g.type === "Point" ? [g.coordinates] : []) as [number, number][];
      const o = Number(h.properties.o ?? 0) * px;
      for (let i = 0; i < cs.length; i++) {
        const a0 = this.map.project(cs[i]!);
        const b0 = this.map.project(cs[i + 1] ?? cs[i]!);
        const len = Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1;
        const [nx, ny] = [(-(b0.y - a0.y) / len) * o, ((b0.x - a0.x) / len) * o];
        const a = { x: a0.x + nx, y: a0.y + ny };
        const b = { x: b0.x + nx, y: b0.y + ny };
        const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
        const t = l ? Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / l)) : 0;
        const d = Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
        if (d < bestD) { bestD = d; best = Number(h.id); }
      }
    }
    return best;
  }

  private camOn = false;
  /** Cameras are the question on screen (asked about alone): a click that misses a pin selects nothing. */
  private camOnly = false;
  private pinsOn = false;
  private pinsOnly = false;

  /**
   * Places an answer is about, one pin each (ADR 0030: a list of places draws as dots): features with
   * an id and `on` (1 bright, 0 dim, for a lapsed license). Drawn under the camera layers. null removes them.
   */
  setPins(points: object | null, only = false) {
    const fc = points ? (points as GeoJSONData) : null;
    if (!this.booted) return;
    const m = this.map;
    this.pinsOn = !!points;
    this.pinsOnly = !!points && only;
    const src = m.getSource("pins") as maplibregl.GeoJSONSource | undefined;
    if (src && fc) void src.setData(fc);
    else if (fc) {
      m.addSource("pins", { type: "geojson", data: fc });
      m.addLayer({ id: "pins", type: "circle", source: "pins",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 2.5, 12, 4.5, 16, 7],
          "circle-color": ["case", ["==", ["get", "on"], 1], P.overlay, P.mapDot],
          "circle-stroke-color": P.labelHalo,
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 9, 0.5, 13, 1],
          "circle-opacity": ["case", ["==", ["get", "on"], 1], 1, 0.55],
        } }, m.getLayer("camw") ? "camw" : undefined);
    }
    if (m.getLayer("pins")) m.setLayoutProperty("pins", "visibility", fc ? "visible" : "none");
  }

  private marksOn = false;
  private markOver: number | null = null;
  private markLit: number | null = null;

  /**
   * The records a list answer names, one numbered mark each (feature id = the row's index, `n` its
   * number), drawn over everything so each row of the list has its place. null removes them.
   */
  setMarks(points: object | null) {
    if (!this.booted) return;
    const m = this.map;
    const fc = points ? (points as GeoJSONData) : null;
    this.marksOn = !!fc;
    this.markLit = null;
    const src = m.getSource("marks") as maplibregl.GeoJSONSource | undefined;
    if (src && fc) void src.setData(fc);
    else if (fc) {
      m.addSource("marks", { type: "geojson", data: fc });
      const lit: maplibregl.ExpressionSpecification = ["boolean", ["feature-state", "lit"], false];
      m.addLayer({ id: "marks", type: "circle", source: "marks",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, ["case", lit, 10, 7], 14, ["case", lit, 12, 9], 16, ["case", lit, 14, 11]],
          "circle-color": ["case", lit, P.selection, P.overlay],
          "circle-stroke-color": P.labelHalo,
          "circle-stroke-width": 1.5,
        } });
      m.addLayer({ id: "marks-n", type: "symbol", source: "marks",
        layout: {
          "text-field": ["to-string", ["get", "n"]],
          "text-font": ["Hanken"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 10, 9, 14, 11, 16, 12],
          "text-allow-overlap": true,
          "text-ignore-placement": true,
          "symbol-sort-key": ["get", "n"],
        },
        paint: { "text-color": P.labelHalo } });
    }
    for (const l of ["marks", "marks-n"]) if (m.getLayer(l)) m.setLayoutProperty(l, "visibility", fc ? "visible" : "none");
  }

  /** Light one record mark (a row hovered or picked in the list); null puts it back. */
  lightMark(i: number | null) {
    if (!this.booted || !this.map.getSource("marks")) return;
    if (this.markLit !== null) this.map.setFeatureState({ source: "marks", id: this.markLit }, { lit: false });
    if (i !== null) this.map.setFeatureState({ source: "marks", id: i }, { lit: true });
    this.markLit = i;
  }

  private rrOn = false;

  /**
   * Free help (the Help layer, restrooms among it): a dot each, colored by kind `k` (HELP_KINDS
   * order). `t` is the state now: 0 open, 1 can't tell, 2 closed now, 3 listed closed; closed is
   * drawn as a ring of the kind's color. `s` 1 is a small point (LinkNYC kiosks), drawn under the
   * rest. The `picked` id draws white and larger. Over everything. null removes them.
   */
  setRestrooms(fc: object | null, picked: number | null = null) {
    if (!this.booted) return;
    const m = this.map;
    this.rrOn = !!fc;
    const src = m.getSource("rr") as maplibregl.GeoJSONSource | undefined;
    const kind: maplibregl.ExpressionSpecification = ["match", ["get", "k"], ...HELP.kind.slice(0, -1).flatMap((c, i) => [i, c]), HELP.kind[HELP.kind.length - 1]!] as unknown as maplibregl.ExpressionSpecification;
    const isPicked: maplibregl.ExpressionSpecification = ["==", ["id"], picked ?? -1];
    const shut: maplibregl.ExpressionSpecification = [">=", ["get", "t"], 2];
    const small: maplibregl.ExpressionSpecification = ["==", ["get", "s"], 1];
    const fill: maplibregl.ExpressionSpecification = ["case", isPicked, HELP.picked, shut, HELP.casing, kind];
    const stroke: maplibregl.ExpressionSpecification = ["case", isPicked, HELP.casing, shut, kind, HELP.casing];
    const radius: maplibregl.ExpressionSpecification = ["interpolate", ["linear"], ["zoom"],
      10, ["case", isPicked, 5, small, 0.8, 2.5], 13, ["case", isPicked, 7, small, 1.4, 4], 16, ["case", isPicked, 10, small, 3, 6.5]];
    // Zoom must lead the expression: interpolate on the outside, the small-point case inside.
    const width: maplibregl.ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 10, ["case", small, 0, 1], 14, ["case", small, 0, 1.5]];
    if (src && fc) void src.setData(fc as GeoJSONData);
    else if (fc) {
      m.addSource("rr", { type: "geojson", data: fc as GeoJSONData });
      m.addLayer({ id: "rr", type: "circle", source: "rr", layout: { "circle-sort-key": ["case", small, 0, 1] },
        paint: { "circle-radius": radius, "circle-color": fill, "circle-stroke-color": stroke, "circle-stroke-width": width,
          "circle-opacity": ["case", small, 0.6, 1] } });
    }
    if (fc) {
      m.setPaintProperty("rr", "circle-color", fill);
      m.setPaintProperty("rr", "circle-stroke-color", stroke);
      m.setPaintProperty("rr", "circle-radius", radius);
    }
    if (m.getLayer("rr")) m.setLayoutProperty("rr", "visibility", fc ? "visible" : "none");
  }

  private subOn = false;

  /**
   * The subway (ADR 0033 addendum): each route's track in its line color (`c` on each feature), and
   * the stations as small rings over it, bigger as you zoom in. Drawn over the areas and under the
   * pins and cameras. null removes them.
   */
  setSubway(d: { lines: object; stations: object } | null) {
    if (!this.booted) return;
    const m = this.map;
    this.subOn = !!d;
    const before = ["pins", "camw"].find((l) => m.getLayer(l));
    if (d) {
      const ls = m.getSource("sub-l") as maplibregl.GeoJSONSource | undefined;
      if (ls) {
        void ls.setData(d.lines as GeoJSONData);
        void (m.getSource("sub-s") as maplibregl.GeoJSONSource).setData(d.stations as GeoJSONData);
      } else {
        m.addSource("sub-l", { type: "geojson", data: d.lines as GeoJSONData });
        m.addSource("sub-s", { type: "geojson", data: d.stations as GeoJSONData });
        m.addSource("sub-f", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        // Dark line colors (A C E, J Z, 1 2 3, 7, the railway) are under 3:1 on the dark land, so they get
        // a pale casing; the rest keep a dark one that parts them from the streets.
        m.addLayer({ id: "sub-casing", type: "line", source: "sub-l", layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": ["case", ["==", ["get", "dk"], 1], P.labelBoroughSolid, P.water],
            "line-width": ["interpolate", ["linear"], ["zoom"], 9, 3.2, 13, 5.5, 16, 9.5],
            "line-opacity": ["case", ["boolean", ["feature-state", "dim"], false], 0.2, ["==", ["get", "dk"], 1], 0.75, 1] } }, before);
        m.addLayer({ id: "sub-l", type: "line", source: "sub-l", layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": ["get", "c"], "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1.6, 13, 3, 16, 6],
            "line-opacity": ["case", ["boolean", ["feature-state", "dim"], false], 0.2, 1] } }, before);
        m.addLayer({ id: "sub-walk", type: "line", source: "sub-f", filter: ["==", ["geometry-type"], "LineString"],
          layout: { "line-cap": "round" },
          paint: { "line-color": P.selection, "line-width": 2.5, "line-dasharray": [1, 2] } }, before);
        m.addLayer({ id: "sub-st", type: "circle", source: "sub-s",
          paint: {
            // Bigger on a touch screen, so a station reads as something to tap.
            "circle-radius": COARSE
              ? ["interpolate", ["linear"], ["zoom"], 9, 2.5, 12, 4.5, 14, 7, 16, 9]
              : ["interpolate", ["linear"], ["zoom"], 9, 1.5, 12, 3, 14, 5, 16, 7],
            "circle-color": P.selection,
            "circle-stroke-color": P.labelHalo,
            "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 9, 0.5, 13, 1.5],
          } }, before);
        m.addLayer({ id: "sub-home", type: "circle", source: "sub-f", filter: ["==", ["get", "home"], 1],
          paint: { "circle-radius": 5, "circle-color": P.overlay, "circle-stroke-color": P.labelHalo, "circle-stroke-width": 1.5 } }, before);
        m.addLayer({ id: "sub-here", type: "circle", source: "sub-f", filter: ["all", ["==", ["geometry-type"], "Point"], ["!=", ["get", "home"], 1]],
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 6, 14, 11, 16, 15],
            "circle-opacity": 0,
            "circle-stroke-color": P.overlay,
            "circle-stroke-width": 2.5,
          } }, before);
        // One name per station complex, over the lines and dots, beside its dot (QA-271, QA-278).
        m.addLayer({ id: "sub-names", type: "symbol", source: "sub-s", minzoom: 13.5,
          layout: {
            "text-field": ["get", "name"],
            "text-font": ["Hanken"],
            "text-size": ["interpolate", ["linear"], ["zoom"], 13.5, 10.5, 16, 12.5],
            "text-variable-anchor": ["left", "right", "top", "bottom"],
            "text-radial-offset": 0.9,
            "text-justify": "auto",
            "text-max-width": 9,
            "text-padding": 6,
          },
          paint: { "text-color": P.labelSolid, "text-opacity": 0.95, "text-halo-color": P.labelHalo, "text-halo-width": 1.6 } }, before);
        if (m.getLayer("poi-names")) m.moveLayer("poi-names", before);
      }
    }
    for (const l of ["sub-casing", "sub-l", "sub-walk", "sub-st", "sub-home", "sub-here", "sub-names"])
      if (m.getLayer(l)) m.setLayoutProperty(l, "visibility", d ? "visible" : "none");
    if (m.getLayer("poi-names")) m.setFilter("poi-names", poiFilter(!d));
  }

  /** A station ringed and, from a building, the walk to it as a dotted line; null clears them. */
  setSubwayFocus(at: [number, number] | null, from: [number, number] | null = null) {
    const src = this.booted ? (this.map.getSource("sub-f") as maplibregl.GeoJSONSource | undefined) : undefined;
    if (!src) return;
    const features: object[] = [];
    if (at) features.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: at } });
    if (at && from) {
      features.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [from, at] } });
      features.push({ type: "Feature", properties: { home: 1 }, geometry: { type: "Point", coordinates: from } });
    }
    void src.setData({ type: "FeatureCollection", features } as GeoJSONData);
  }

  /** One line group bright and the rest faded (hovering a line in a station card); null shows them all. */
  setSubwayLine(group: string | null) {
    if (!this.booted || !this.map.getLayer("sub-l")) return;
    this.map.setPaintProperty("sub-l", "line-opacity", group ? ["case", ["==", ["get", "group"], group], 1, 0.15] : 1);
    // The casing fades with its line, or a pale casing would outline the faded ones.
    const casing: maplibregl.ExpressionSpecification = ["case", ["==", ["get", "dk"], 1], 0.75, 1];
    this.map.setPaintProperty("sub-casing", "line-opacity", group ? ["case", ["==", ["get", "group"], group], casing, 0.15] : casing);
  }

  /** The camera pin nearest a point, within a finger's reach (QA-111: small dots were hard to hit at the neighborhood zoom). */
  private camAt(pt: maplibregl.Point, touch = false, layer: "camp" | "pins" | "sub-st" | "rr" | "marks" = "camp") {
    if (!(layer === "camp" ? this.camOn : layer === "sub-st" ? this.subOn : layer === "rr" ? this.rrOn : layer === "marks" ? this.marksOn : this.pinsOn)) return undefined;
    // A station or restroom on a phone gets a fingertip's reach (about 9 mm): the dots are small and
    // sit close, and a miss used to select the tract under it instead.
    const r = touch ? (layer === "sub-st" || layer === "rr" ? 32 : 22) : 14;
    const hits = this.map.queryRenderedFeatures([[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]], { layers: [layer] });
    let best: (typeof hits)[number] | undefined;
    let bd = Infinity;
    for (const h of hits) {
      const g = h.geometry as { type: string; coordinates: [number, number] };
      if (g.type !== "Point") continue;
      const p = this.map.project(g.coordinates);
      const d = Math.hypot(p.x - pt.x, p.y - pt.y);
      if (d <= r && d < bd) {
        best = h;
        bd = d;
      }
    }
    return best;
  }

  /**
   * Cameras over everything: wedges (from street zoom, faint) under 1 px-ringed pins, colored by
   * who runs each. null removes them.
   */
  setCameras(c: CameraLayer | null, only = false) {
    if (!this.booted) return;
    const m = this.map;
    this.camOn = !!c;
    this.camOnly = !!c && only;
    const empty = { type: "FeatureCollection" as const, features: [] };
    const color: unknown[] = ["match", ["get", "op"]];
    (c?.colors ?? []).forEach((x, i) => color.push(i, one(x)));
    color.push(P.mapDot);
    const colorExpr = color as maplibregl.ExpressionSpecification;
    const ws = m.getSource("camw") as maplibregl.GeoJSONSource | undefined;
    const ps = m.getSource("camp") as maplibregl.GeoJSONSource | undefined;
    if (ws && ps) {
      void ws.setData((c?.wedges ?? empty) as GeoJSONData);
      void ps.setData((c?.points ?? empty) as GeoJSONData);
      if (c) {
        m.setPaintProperty("camw", "fill-color", colorExpr);
        m.setPaintProperty("camp", "circle-color", colorExpr);
      }
    } else if (c) {
      m.addSource("camw", { type: "geojson", data: c.wedges as GeoJSONData });
      m.addSource("camp", { type: "geojson", data: c.points as GeoJSONData });
      m.addLayer({ id: "camw", type: "fill", source: "camw", minzoom: 12.5, paint: { "fill-color": colorExpr, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 12.5, 0, 14, 0.32] } });
      m.addLayer({
        id: "camp", type: "circle", source: "camp",
        paint: {
          "circle-color": colorExpr,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 2.5, 12, 4.5, 16, 7],
          "circle-stroke-color": P.labelHalo, "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 9, 0.5, 13, 1],
        },
      });
    }
    for (const l of ["camw", "camp"]) if (m.getLayer(l)) m.setLayoutProperty(l, "visibility", c ? "visible" : "none");
  }

  /**
   * Cameras by the makers a question names stay bright and the rest dim, so "flock cameras" shows
   * which dots are Flock (QA-121). An empty list shows every camera at full strength.
   */
  setCameraFocus(makers: readonly number[]) {
    const m = this.map;
    if (!m.getLayer("camp")) return;
    const on = makers.length ? (["in", ["get", "mk"], ["literal", [...makers]]] as maplibregl.ExpressionSpecification) : true;
    const pick = (a: number, b: number) => (makers.length ? (["case", on, a, b] as maplibregl.ExpressionSpecification) : a);
    m.setPaintProperty("camp", "circle-opacity", pick(1, 0.22));
    m.setPaintProperty("camp", "circle-stroke-opacity", pick(1, 0.22));
    m.setPaintProperty("camw", "fill-opacity", makers.length
      ? (["interpolate", ["linear"], ["zoom"], 12.5, 0, 14, ["case", on, 0.32, 0.06]] as maplibregl.ExpressionSpecification)
      : (["interpolate", ["linear"], ["zoom"], 12.5, 0, 14, 0.32] as maplibregl.ExpressionSpecification));
  }

  /** The two-variable color on the areas (ADR 0019), by each area's `b`. */
  setBivariate(on: boolean) {
    if (on === this.bi) return;
    this.bi = on;
    if (this.booted) this.recolor();
  }

  /** The margin fade on the areas (ADR 0019): class colors at four strengths by each area's `f`. */
  setFade(on: boolean) {
    if (on === this.fade) return;
    this.fade = on;
    if (this.booted) this.recolor();
  }

  /**
   * Hex bins over the areas (ADR 0019): equal cells in the count ramp, flat, or raised by count in
   * 3D (capped at the 98th percentile, like area relief). The areas below turn to land and keep
   * their hover and click, so the dossier still opens on a tract. null puts the areas back.
   */
  setHex(h: HexLayer | null) {
    const on = !!h;
    if (!this.booted) {
      this.hexOn = on;
      return;
    }
    const m = this.map;
    const was = this.hexOn;
    this.hexOn = on;
    if (h) {
      const vs = h.fc.features.map((f) => f.properties.v).sort((a, b) => a - b);
      this.hexTop = Math.max(1, vs[Math.floor(0.98 * (vs.length - 1))] ?? 1);
      const ramp = hexRamp(P);
      const color = ["step", ["get", "v"], ramp[0], ...h.breaks.flatMap((b, i) => [b, ramp[Math.min(ramp.length - 1, i + 1)]])];
      const src = m.getSource("hex") as maplibregl.GeoJSONSource | undefined;
      if (src) void src.setData(h.fc);
      else m.addSource("hex", { type: "geojson", data: h.fc, tolerance: 0, generateId: true });
      if (!m.getLayer("hx"))
        m.addLayer({ id: "hx", type: "fill-extrusion", source: "hex",
          paint: {
            "fill-extrusion-color": color as maplibregl.ExpressionSpecification,
            "fill-extrusion-height": this.hexHeight(),
            "fill-extrusion-opacity": 0.97,
            "fill-extrusion-vertical-gradient": true,
            "fill-extrusion-height-transition": { duration: 0, delay: 0 },
          } }, m.getLayer("hov") ? "hov" : undefined);
      else m.setPaintProperty("hx", "fill-extrusion-color", color as maplibregl.ExpressionSpecification);
      // The hexagon under the pointer gets its own outline, so the highlight lines up with what the
      // eye is on (the tract's outline cut across the grid and read as a mismatch).
      if (!m.getLayer("hx-sel"))
        m.addLayer({ id: "hx-sel", type: "line", source: "hex", filter: ["==", ["id"], -1],
          paint: { "line-color": P.selection, "line-width": 3 } }, m.getLayer("hov") ? "hov" : undefined);
      if (!m.getLayer("hx-hov"))
        m.addLayer({ id: "hx-hov", type: "line", source: "hex", filter: ["==", ["id"], -1],
          paint: { "line-color": P.hover, "line-width": 2 } }, m.getLayer("hov") ? "hov" : undefined);
      m.setLayoutProperty("hx", "visibility", "visible");
      this.edgesOverHex();
      m.setLayoutProperty("hx-hov", "visibility", "visible");
      m.setLayoutProperty("hx-sel", "visibility", "visible");
      // New cells, new ids: the old pick would point at another hexagon.
      this.pickHex(-1);
    } else if (m.getLayer("hx")) {
      for (const l of ["hx", "hx-hov", "hx-sel"]) if (m.getLayer(l)) m.setLayoutProperty(l, "visibility", "none");
      this.edgesOverHex();
    }
    if (was !== on) this.areasUnder();
  }

  /**
   * The area outlines ride over the hexagons: the grid ignores place lines, so without them a
   * hexagon map has no neighborhoods or tracts to read it by. Under the picked and hovered cell.
   */
  private edgesOverHex() {
    const m = this.map;
    if (!m.getLayer("edges")) return;
    if (m.getLayer("hx")) m.moveLayer("edges", m.getLayer("hx-sel") ? "hx-sel" : "hov");
    // Over the cells the lines are light, so they read on the darkest and brightest hexagon alike;
    // over the area fills they stay the water-colored hairline that separates neighbors.
    m.setPaintProperty("edges", "line-color", this.hexOn ? P.boroughLine : P.water);
    m.setPaintProperty("edges", "line-opacity", this.hexOn ? 0.45 : 1);
    m.setPaintProperty("edges", "line-width", ["interpolate", ["linear"], ["zoom"], 10, this.hexOn ? 0.4 : 0.2, 14, this.hexOn ? 1.2 : 0.8]);
  }

  /** Outline one hexagon as picked; -1 clears it. */
  private pickHex(id: number) {
    if (this.map.getLayer("hx-sel")) this.map.setFilter("hx-sel", ["==", ["id"], id]);
  }

  /** Repaint the areas after a mark over them came or went. */
  private areasUnder() {
    const m = this.map;
    this.recolor();
    for (const l of ["p-wm", "p-tc", "p-nd"]) if (m.getLayer(l)) m.setLayoutProperty(l, "visibility", this.overAreas || this.relief || this.neutral ? "none" : "visible");
    const prev = this.states;
    this.states = new Map();
    this.setStates(prev);
    if (this.selected) this.setSelected(this.selected);
  }

  /**
   * Dots where things happened (ADR 0031): one solid dot per place in the count ramp's brightest
   * color with a dark rim, so neighbors stay apart; a place with more grows by the square root,
   * capped, and every dot grows as the map zooms in. The areas below turn to land and keep their
   * hover and click. null puts the areas back.
   */
  setDots(d: DotsLayer | null) {
    const on = !!d;
    if (!this.booted) {
      this.dotsOn = on;
      return;
    }
    const m = this.map;
    const was = this.dotsOn;
    this.dotsOn = on;
    if (d) {
      const src = m.getSource("dots") as maplibregl.GeoJSONSource | undefined;
      if (src) void src.setData(d.fc);
      else m.addSource("dots", { type: "geojson", data: d.fc });
      const grow = ["min", ["sqrt", ["get", "v"]], 4];
      if (!m.getLayer("dt"))
        m.addLayer({ id: "dt", type: "circle", source: "dots",
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, ["*", grow, 1.6], 12, ["*", grow, 3], 16, ["*", grow, 6]] as unknown as maplibregl.ExpressionSpecification,
            "circle-color": hexRamp(P).at(-1)!,
            "circle-opacity": 0.92,
            "circle-stroke-color": P.land,
            "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 10, 0.5, 14, 1.5] as maplibregl.ExpressionSpecification,
            "circle-radius-transition": { duration: 0 },
          } }, m.getLayer("hov") ? "hov" : undefined);
      m.setLayoutProperty("dt", "visibility", "visible");
    } else if (m.getLayer("dt")) m.setLayoutProperty("dt", "visibility", "none");
    if (was !== on) this.areasUnder();
  }

  private hexHeight(): maplibregl.ExpressionSpecification | number {
    return this.relief ? ["*", ["min", ["/", ["get", "v"], this.hexTop], 1.1], 1500] : 0;
  }

  /**
   * Stacked measures (StackLayer). The areas underneath go neutral while it's up; null takes the
   * stack away and gives the areas back their own colors.
   */
  setStack(st: StackLayer | null) {
    if (!this.booted) return;
    const m = this.map;
    if (!st && !this.stackOn) return;
    for (const l of ["sk-fill", "sk-line-under", "sk-line", "sk-dot"]) if (m.getLayer(l)) m.removeLayer(l);
    if (m.getSource("sk-dots")) m.removeSource("sk-dots");
    this.stackOn = !!st;
    this.recolor();
    for (const l of ["p-wm", "p-tc", "p-nd"]) if (m.getLayer(l)) m.setLayoutProperty(l, "visibility", st || this.neutral || this.relief ? "none" : "visible");
    if (!st) return;
    const below = m.getLayer("hov") ? "hov" : undefined;
    const fillIds = Object.keys(st.fill?.colors ?? {});
    if (st.fill && fillIds.length) {
      const color = ["match", ["get", "geo_id"], ...Object.entries(st.fill.colors).flatMap(([k, c]) => [k, one(c)]), P.neutral];
      m.addLayer({ id: "sk-fill", type: "fill", source: st.source, "source-layer": "geo",
        filter: ["in", ["get", "geo_id"], ["literal", fillIds]] as maplibregl.FilterSpecification,
        paint: { "fill-color": color as unknown as maplibregl.ExpressionSpecification, "fill-opacity": 0.92 } }, below);
    }
    if (st.outline?.ids.length) {
      const filter = ["in", ["get", "geo_id"], ["literal", st.outline.ids]] as maplibregl.FilterSpecification;
      m.addLayer({ id: "sk-line-under", type: "line", source: st.source, "source-layer": "geo", filter,
        paint: { "line-color": P.water, "line-width": 5, "line-opacity": 0.85 } });
      m.addLayer({ id: "sk-line", type: "line", source: st.source, "source-layer": "geo", filter,
        paint: { "line-color": one(st.outline.color), "line-width": 2.5 } });
    }
    if (st.dots?.points.length) {
      const max = Math.max(...st.dots.points.map((p) => p[2]), 0) || 1;
      m.addSource("sk-dots", { type: "geojson", data: {
        type: "FeatureCollection",
        features: st.dots.points.filter((p) => p[2] > 0).map(([x, y, v, id]) => ({ type: "Feature", properties: { v: v / max, id }, geometry: { type: "Point", coordinates: [x, y] } })),
      } });
      // Area by rate: the place's highest is about 14 px across at z13.
      m.addLayer({ id: "sk-dot", type: "circle", source: "sk-dots",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, ["*", ["sqrt", ["get", "v"]], 4], 13, ["*", ["sqrt", ["get", "v"]], 7], 16, ["*", ["sqrt", ["get", "v"]], 14]] as unknown as maplibregl.ExpressionSpecification,
          "circle-color": one(st.dots.color), "circle-opacity": 0.95,
          "circle-stroke-color": P.water, "circle-stroke-width": 1.5,
        } });
    }
  }

  /**
   * An overlay dataset as rings at area centers, area proportional to count: a 1 px ice stroke over
   * a 22% ice fill, no blur or glow (UI plan, "Overlay density and points"). null removes it.
   */
  setOverlay(points: [number, number, number][] | null) {
    if (!this.booted) return;
    const m = this.map;
    const data = {
      type: "FeatureCollection" as const,
      features: (points ?? []).filter((p) => p[2] > 0).map(([x, y, v]) => ({ type: "Feature" as const, properties: { v }, geometry: { type: "Point" as const, coordinates: [x, y] } })),
    };
    const src = m.getSource("ov") as maplibregl.GeoJSONSource | undefined;
    if (src) void src.setData(data);
    else {
      m.addSource("ov", { type: "geojson", data });
      const max = Math.max(1, ...data.features.map((f) => f.properties.v));
      const k = 11 / Math.sqrt(max);
      m.addLayer({
        id: "ov", type: "circle", source: "ov",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, ["*", ["sqrt", ["get", "v"]], k * 0.55], 13, ["*", ["sqrt", ["get", "v"]], k * 2.4]],
          "circle-color": P.overlay, "circle-opacity": P.overlayFillAlpha,
          "circle-stroke-color": P.overlay, "circle-stroke-width": 1, "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 9, 0.45, 12, 0.85],
          "circle-radius-transition": { duration: 0 },
        },
      });
    }
    m.setLayoutProperty("ov", "visibility", points ? "visible" : "none");
  }

  /** Rescale overlay rings when the dataset changes (the largest ring stays about 15 px at z10). */
  rescaleOverlay(max: number) {
    if (!this.booted || !this.map.getLayer("ov")) return;
    const k = 11 / Math.sqrt(Math.max(1, max));
    this.map.setPaintProperty("ov", "circle-radius", ["interpolate", ["linear"], ["zoom"], 9, ["*", ["sqrt", ["get", "v"]], k * 0.55], 13, ["*", ["sqrt", ["get", "v"]], k * 2.4]]);
  }

  private outside = new Set<string>();
  private lit = new Set<string>();

  /**
   * Focus a place: areas outside `inside` recede, the place gets a white outline (2 px over a 5 px
   * dark under-stroke) drawn from its own boundary layer, and the camera frames it.
   */
  setFocus(inside: Set<string> | null, outline: { source: string; ids: string[] } | null) {
    if (!this.booted) return;
    const m = this.map;
    const next = new Set<string>();
    if (inside) for (const id of this.states.keys()) if (!inside.has(id)) next.add(id);
    for (const id of this.outside) if (!next.has(id)) m.setFeatureState({ source: this.active, sourceLayer: "geo", id }, { out: false });
    for (const id of next) if (!this.outside.has(id)) m.setFeatureState({ source: this.active, sourceLayer: "geo", id }, { out: true });
    this.outside = next;
    for (const l of ["fo-under", "fo"]) if (m.getLayer(l)) m.removeLayer(l);
    if (outline) {
      const filter = ["in", ["get", "geo_id"], ["literal", outline.ids]] as maplibregl.FilterSpecification;
      m.addLayer({ id: "fo-under", type: "line", source: outline.source, "source-layer": "geo", filter, paint: { "line-color": P.water, "line-width": 5, "line-opacity": 0.9 } });
      m.addLayer({ id: "fo", type: "line", source: outline.source, "source-layer": "geo", filter, paint: { "line-color": P.selection, "line-width": 2 } });
    }
  }

  private unlit = new Set<string>();

  /** Brushed areas from the dossier: a 1.5 px ice outline, and the rest of the focus recedes. */
  setHighlight(ids: Set<string> | null) {
    if (!this.booted) return;
    const m = this.map;
    const next = ids ?? new Set<string>();
    const dim = new Set<string>();
    if (ids) for (const id of this.states.keys()) if (!ids.has(id) && !this.outside.has(id)) dim.add(id);
    for (const id of this.unlit) if (!dim.has(id)) m.setFeatureState({ source: this.active, sourceLayer: "geo", id }, { unlit: false });
    for (const id of dim) if (!this.unlit.has(id)) m.setFeatureState({ source: this.active, sourceLayer: "geo", id }, { unlit: true });
    this.unlit = dim;
    for (const id of this.lit) if (!next.has(id)) m.setFeatureState({ source: this.active, sourceLayer: "geo", id }, { hl: false });
    for (const id of next) if (!this.lit.has(id)) m.setFeatureState({ source: this.active, sourceLayer: "geo", id }, { hl: true });
    this.lit = new Set(next);
  }

  /** Hover driven from a list row, so map and dossier stay linked. */
  hoverFromList(id: string | null) {
    if (!this.booted) return;
    if (this.listHovered) this.map.setFeatureState({ source: this.active, sourceLayer: "geo", id: this.listHovered }, { lh: false });
    this.listHovered = id;
    if (id) this.map.setFeatureState({ source: this.active, sourceLayer: "geo", id }, { lh: true });
  }

  /** A named set (NYCHA developments) drawn as ice shapes over the data. null removes it. */
  setSetLayer(t: TileLayer | null) {
    if (!this.booted) return;
    const m = this.map;
    for (const l of ["set-fill", "set-line"]) if (m.getLayer(l)) m.removeLayer(l);
    if (m.getSource("set")) m.removeSource("set");
    if (!t) return;
    m.addSource("set", { type: "vector", tiles: [t.url], minzoom: t.minzoom, maxzoom: t.maxzoom });
    const before = m.getLayer("hov") ? "hov" : undefined;
    m.addLayer({ id: "set-fill", type: "fill", source: "set", "source-layer": "geo", paint: { "fill-color": P.overlay, "fill-opacity": 0.4 } }, before);
    m.addLayer({ id: "set-line", type: "line", source: "set", "source-layer": "geo",
      paint: { "line-color": P.overlay, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1, 15, 2], "line-opacity": 1 } }, before);
  }

  private pin: maplibregl.Marker | null = null;

  /** Fly to a point (an address), mark it, and resolve to the area under it once tiles are drawn. */
  async areaAt(lon: number, lat: number, zoom = 14.2): Promise<string | null> {
    const m = this.map;
    this.pin?.remove();
    const el = document.createElement("div");
    el.style.cssText = `width:12px;height:12px;border-radius:50%;border:2px solid ${P.selection};box-shadow:0 0 0 2px ${P.water};pointer-events:none`;
    this.pin = new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).addTo(m);
    this.fly({ center: [lon, lat], zoom }, "place");
    await new Promise<void>((res) => m.once("idle", () => res()));
    const f = m.queryRenderedFeatures(m.project([lon, lat]), { layers: [this.areaLayer()] })[0];
    return f ? String(f.id ?? f.properties.geo_id) : null;
  }

  clearPin() {
    this.pin?.remove();
    this.pin = null;
  }

  private me: maplibregl.Marker | null = null;

  /** The reader's own spot ("Near me"): a filled dot with a halo, unlike the ring an address pin draws. null removes it. */
  setMe(at: [number, number] | null) {
    if (!at) {
      this.me?.remove();
      this.me = null;
      return;
    }
    if (this.me) {
      this.me.setLngLat(at);
      return;
    }
    const el = document.createElement("div");
    el.setAttribute("aria-hidden", "true");
    el.dataset.me = "";
    el.style.cssText = `width:14px;height:14px;border-radius:50%;background:${P.overlay};border:2px solid ${P.water};box-shadow:0 0 0 6px ${P.overlay}40;pointer-events:none`;
    this.me = new maplibregl.Marker({ element: el }).setLngLat(at).addTo(this.map);
  }

  /** Frame a box. Pointer-triggered moves fly; keyboard and reduced motion jump. */
  fitBox(b: [number, number, number, number]) {
    // A short map (a phone with the legend under it) gets a smaller margin: 48 px on each side of a
    // 140 px map leaves no room, and the map would not move at all.
    const c = this.map.getContainer();
    const padding = Math.max(8, Math.min(48, Math.floor(Math.min(c.clientWidth, c.clientHeight) * 0.12)));
    const o = { padding, pitch: this.relief ? 42 : 0, bearing: this.relief ? -20 : 0, maxZoom: 14.5 };
    if (this.o.reducedMotion || this.keyboard || !this.booted) this.map.fitBounds(b, { ...o, duration: 0 });
    else this.map.fitBounds(b, { ...o, duration: MOTION_MS.place, easing: EASE_IN_OUT });
  }

  /** Swap the colored geography (tract, NTA, ZIP). */
  setActive(layer: string) {
    if (layer === this.active || !this.booted) {
      this.active = layer;
      return;
    }
    // Layers drawn over the areas (hexagons, dots, stacked measures, a housing set) sit just under
    // the hover line. The areas are re-added under the borough lines, so without this they would end up
    // above those layers and the opaque fill would hide them everywhere but the water.
    const over = layersOverAreas(this.map.getStyle().layers.map((l) => l.id));
    for (const l of AREA_LAYERS) this.map.removeLayer(l);
    this.active = layer;
    this.hovered = null;
    this.listHovered = null;
    this.addAreaLayers();
    for (const l of over) if (this.map.getLayer(l)) this.map.moveLayer(l, "hov");
    this.edgesOverHex();
    const prev = this.states;
    this.states = new Map();
    this.setStates(prev);
    if (this.selected) this.map.setFeatureState({ source: layer, sourceLayer: "geo", id: this.selected }, { sel: true });
  }

  setRamp(colors: string[], dimmed = false) {
    this.ramp = colors;
    this.dimmed = dimmed;
    if (this.booted) this.recolor();
  }

  /**
   * Recolor through feature-state only. Areas missing from `next` become no data, or with `blank`
   * (a panel's set, where missing means not in the set) look as if never painted.
   */
  setStates(next: Map<string, AreaState>, blank = false) {
    if (!this.booted) {
      this.states = next;
      return;
    }
    const m = this.map;
    const source = this.active;
    for (const [id, st] of next) {
      const prev = this.states.get(id);
      if (prev && prev.k === st.k && prev.wm === st.wm && prev.tc === st.tc && prev.h === st.h && prev.f === st.f && prev.b === st.b) continue;
      m.setFeatureState({ source, sourceLayer: "geo", id }, { k: st.k, wm: !!st.wm, tc: !!st.tc, nd: st.k === -1, f: st.f ?? 0, b: st.b ?? -1, h: this.relief && !this.overAreas ? (st.h ?? 0) + (id === this.selected ? 320 : 0) : 0 });
    }
    for (const id of this.states.keys()) if (!next.has(id)) m.setFeatureState({ source, sourceLayer: "geo", id }, { k: -1, wm: false, tc: false, nd: !blank, b: -1, h: 0 });
    this.states = next;
  }

  setSelected(id: string | null) {
    const m = this.map;
    if (!this.booted) {
      this.selected = id;
      return;
    }
    if (this.selected) m.setFeatureState({ source: this.active, sourceLayer: "geo", id: this.selected }, { sel: false, h: this.heightOf(this.selected, false) });
    this.selected = id;
    if (id) m.setFeatureState({ source: this.active, sourceLayer: "geo", id }, { sel: true, h: this.heightOf(id, true) });
    else this.pickHex(-1);
    // Over hexagons the tract's line is dashed: the grid is the same everywhere and does not follow
    // tract lines, so a solid line across it read as hexagons that failed to line up.
    if (m.getLayer("sel")) m.setPaintProperty("sel", "line-dasharray", this.hexOn ? [2, 1.5] : undefined);
    if (m.getLayer("selg")) m.setPaintProperty("selg", "line-width", this.hexOn ? 0 : 5);
  }

  private heightOf(id: string, sel: boolean) {
    return this.relief && !this.overAreas ? (this.states.get(id)?.h ?? 0) + (sel ? 320 : 0) : 0;
  }

  private applyReliefVisibility() {
    const flat = this.relief ? "none" : "visible";
    for (const l of ["p-wm", "p-tc", "p-nd", "edges", "hov", "hl", "selg", "sel"]) if (this.map.getLayer(l)) this.map.setLayoutProperty(l, "visibility", flat);
  }

  setRelief(on: boolean, animate: boolean) {
    if (on === this.relief || !this.booted) {
      this.relief = on;
      return;
    }
    this.relief = on;
    const ms = animate && !this.o.reducedMotion && !this.keyboard ? MOTION_MS.relief : 0;
    this.map.setPaintProperty("tx", "fill-extrusion-height-transition", { duration: ms, delay: 0 });
    if (this.map.getLayer("hx")) {
      this.map.setPaintProperty("hx", "fill-extrusion-height-transition", { duration: ms, delay: 0 });
      this.map.setPaintProperty("hx", "fill-extrusion-height", this.hexHeight());
    }
    this.recolor();
    const prev = this.states;
    this.states = new Map();
    this.setStates(prev);
    if (this.selected) this.setSelected(this.selected);
    this.applyReliefVisibility();
    this.extrude(on, ms);
    const cam = { pitch: on ? 42 : 0, bearing: on ? -20 : 0 };
    if (ms) this.map.easeTo({ ...cam, duration: ms, easing: EASE_IN_OUT });
    else this.map.jumpTo(cam);
  }

  /** A pointer-triggered camera move flies (spatial context); keyboard and reduced motion jump. */
  fly(o: { center: [number, number]; zoom: number }, kind: "place" | "city") {
    const pitch = this.relief ? 42 : 0;
    const bearing = this.relief ? -20 : 0;
    if (this.o.reducedMotion || this.keyboard || !this.booted) return this.map.jumpTo({ ...o, pitch, bearing });
    this.map.flyTo({ ...o, pitch, bearing, duration: MOTION_MS[kind], easing: EASE_IN_OUT, curve: 1.2, essential: true });
  }

  /**
   * Brings a camera pin to street level, where the street names are drawn and the basemap has every
   * street, then reopens its card there with the cross streets.
   */
  showCamera(i: number, at: [number, number]) {
    this.map.once("idle", () => {
      const pt = this.map.project(at);
      this.o.onCamera?.({ i, x: pt.x, y: pt.y, streets: this.streetsAt(at) });
    });
    this.fly({ center: at, zoom: Math.max(this.map.getZoom(), 16) }, "place");
  }

  rotateBy(deg: number) {
    this.map.setBearing(this.map.getBearing() + deg);
  }
  north() {
    const o = { bearing: 0, pitch: this.relief ? this.map.getPitch() : 0 };
    if (this.o.reducedMotion || this.keyboard) this.map.jumpTo(o);
    else this.map.easeTo({ ...o, duration: MOTION_MS.relief, easing: EASE_IN_OUT });
  }

  resize() {
    this.map.resize();
  }

  destroy() {
    removeEventListener("keydown", this.onKey, true);
    removeEventListener("pointerdown", this.onPointer, true);
    this.map.remove();
  }
}
