// W2.E: the map. An imperative controller around MapLibre so React never re-renders the canvas.
// Values arrive as per-area classes through feature-state (promoteId geo_id), so a year change
// recolors without re-sending geometry. MapLibre itself is imported only by this module, which the
// app loads on idle after first paint.
import * as maplibregl from "maplibre-gl";
import type { Map as MLMap } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

maplibregl.setWorkerUrl(new URL(workerUrl, location.href).href);
import type { Scheme } from "@bludhaven/ui/tokens/ink";
import { EASE_IN_OUT, MOTION_MS } from "@bludhaven/ui/tokens/motion.stylex";
import { LABEL_GAP, LABEL_ZOOM, labelStyle } from "./labels";
import { bivariateRamp, fadeRamp, mixHex } from "./fade";
import { crossStreets, type NamedRoad } from "./streets";
import {
  AREA_LAYERS,
  COARSE,
  layersOverAreas,
  MapOverlays,
  mapTheme,
  poiFilter,
  type CameraLayer,
  type DotsLayer,
  type HexLayer,
  type MapTheme,
  type OverlayCallbacks,
  type StackLayer,
} from "./overlays";

export type { CameraLayer, DotsLayer, HexLayer, StackLayer } from "./overlays";

const ROAD_KINDS = new Set(["highway", "major_road", "medium_road", "minor_road"]);

/** A map this narrow is a phone's, whatever points at it. */
const NARROW_PX = 600;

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

export interface MapOptions extends OverlayCallbacks {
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
  onMoveEnd?: (m: { zoom: number; lat: number; lon: number; bearing: number; pitch: number }) => void;
  reducedMotion?: boolean;
  /** The page's theme (light or dark); dark when left out. */
  scheme?: Scheme;
}

/** A class color drained to gray, dark on the dark map and pale on the light one, keeping its order. */
function grey(h: string, light: boolean) {
  const n = parseInt(h.slice(1), 16);
  const y = 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  const l = light ? Math.min(240, y * 0.25 + 178) : y * 0.3 + 12;
  const v = Math.round(l).toString(16).padStart(2, "0");
  return "#" + v + v + Math.round(l + 6).toString(16).padStart(2, "0");
}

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

export class RentMap {
  readonly map: MLMap;
  private readonly theme: MapTheme;
  private readonly overlays: MapOverlays;
  private active: string;
  private states = new Map<string, AreaState>();
  private hovered: string | null = null;
  private listHovered: string | null = null;
  private selected: string | null = null;
  private relief = false;
  private ramp: string[];
  private dimmed = false;
  private fade = false;
  private bi = false;
  private neutral = false;
  private keyboard = false;
  private booted = false;
  private flatTimer: ReturnType<typeof setTimeout> | undefined;
  private labelFrame = 0;
  private labelEls: { el: HTMLElement; borough: boolean; name: string; at: [number, number]; w: number; h: number }[] = [];
  private outside = new Set<string>();
  private lit = new Set<string>();
  private unlit = new Set<string>();
  private pin: maplibregl.Marker | null = null;
  private me: maplibregl.Marker | null = null;
  private ready: Promise<void>;

  constructor(private o: MapOptions) {
    this.theme = mapTheme(o.scheme ?? "dark");
    this.ramp = this.theme.P.change;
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
        layers: [{ id: "bg", type: "background", paint: { "background-color": this.theme.P.water } }],
      },
    });
    this.overlays = new MapOverlays(this.map, this.theme, () => this.relief);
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
    const { P } = this.theme;
    m.setLight({ anchor: "viewport", color: P.relief.color, intensity: P.relief.intensity, position: P.relief.position as [number, number, number] });
    m.addImage("dots", pattern("dots", P.mapDot));
    m.addImage("lines", pattern("lines", P.topCodedLine));
    m.addImage("hatch", pattern("hatch", P.noDataHatch));
    const src = (t: TileLayer) => ({ type: "vector" as const, tiles: [t.url], minzoom: t.minzoom, maxzoom: t.maxzoom, promoteId: "geo_id" });
    m.addSource("borough", src(this.o.borough));
    for (const [k, t] of Object.entries(this.o.layers)) m.addSource(k, src(t));
    if (this.o.basemap) m.addSource("base", { type: "vector", tiles: [this.o.basemap.url], minzoom: 0, maxzoom: this.o.basemap.maxzoom });

    if (this.o.basemap) m.addLayer({ id: "region", type: "fill", source: "base", "source-layer": "earth", paint: { "fill-color": P.region } });
    m.addLayer({ id: "land", type: "fill", source: "borough", "source-layer": "geo", paint: { "fill-color": P.land } });
    m.addLayer({ id: "coast", type: "line", source: "borough", "source-layer": "geo",
      paint: { "line-color": P.coast, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.8, 14, 1.6] } });
    this.addAreaLayers();
    if (this.o.basemap) {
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
    this.emitMove();
  }

  private addNames() {
    const m = this.map;
    const { P } = this.theme;
    const major: maplibregl.ExpressionSpecification = ["in", ["get", "kind"], ["literal", ["highway", "major_road"]]];
    const station: maplibregl.ExpressionSpecification = ["==", ["get", "kind"], "station"];
    m.addLayer({ id: "road-names", type: "symbol", source: "base", "source-layer": "roads", minzoom: 13,
      filter: ["all", ["has", "name"], ["any", major, ["all", ["==", ["get", "kind"], "minor_road"], [">=", ["zoom"], 15]]]],
      layout: {
        "symbol-placement": "line", "symbol-spacing": 280, "text-field": ["get", "name"], "text-font": ["Hanken"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 13, ["case", major, 10, 9], 16, ["case", major, 12.5, 11.5]],
        "text-max-angle": 30, "text-padding": 6, "text-letter-spacing": 0.02,
      },
      paint: {
        "text-color": ["interpolate", ["linear"], ["zoom"], 13, P.labelBoroughSolid, 15, P.labelSolid],
        "text-opacity": ["interpolate", ["linear"], ["zoom"], 13, ["case", major, 0.75, 0], 15, ["case", major, 0.85, 0.7]],
        "text-halo-color": P.labelHalo, "text-halo-width": 1.6,
      } });
    m.addLayer({ id: "poi-names", type: "symbol", source: "base", "source-layer": "pois", minzoom: 14,
      filter: poiFilter(true),
      layout: {
        "text-field": ["get", "name"], "text-font": ["Hanken"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 14, ["case", station, 10.5, 9.5], 16, ["case", station, 12.5, 11]],
        "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": ["case", station, 0.9, 0],
        "text-justify": "auto", "text-max-width": 9, "text-padding": 8,
        "symbol-sort-key": ["match", ["get", "kind"], "station", 0, "park", 1, 2],
      },
      paint: {
        "text-color": ["case", station, P.labelSolid, P.labelBoroughSolid],
        "text-opacity": ["case", station, 0.95, 0.8],
        "text-halo-color": P.labelHalo, "text-halo-width": 1.6,
      } });
  }

  private addAreaLayers() {
    const m = this.map;
    const { P } = this.theme;
    const id = this.active;
    const before = m.getLayer("bl") ? "bl" : undefined;
    m.addLayer({ id: "tf", type: "fill", source: id, "source-layer": "geo",
      layout: { visibility: this.relief ? "none" : "visible" },
      paint: { "fill-color": this.colorExpr() as maplibregl.ExpressionSpecification, "fill-opacity": 0.97, "fill-color-transition": { duration: 0, delay: 0 } } }, before);
    m.addLayer({ id: "tx", type: "fill-extrusion", source: id, "source-layer": "geo",
      layout: { visibility: this.relief ? "visible" : "none" },
      paint: {
        "fill-extrusion-color": this.colorExpr() as maplibregl.ExpressionSpecification,
        "fill-extrusion-height": ["coalesce", ["feature-state", "h"], 0],
        "fill-extrusion-opacity": 0.97, "fill-extrusion-vertical-gradient": true,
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

  private areaLayer() {
    return this.map.getLayoutProperty("tx", "visibility") === "visible" ? "tx" : "tf";
  }

  private recolor() {
    const c = this.colorExpr() as maplibregl.ExpressionSpecification;
    this.map.setPaintProperty("tf", "fill-color", c);
    this.map.setPaintProperty("tx", "fill-extrusion-color", c);
  }

  private extrude(on: boolean, ms: number) {
    clearTimeout(this.flatTimer);
    const set = (x: boolean) => {
      this.map.setLayoutProperty("tx", "visibility", x ? "visible" : "none");
      this.map.setLayoutProperty("tf", "visibility", x ? "none" : "visible");
    };
    if (on || !ms) set(on);
    else this.flatTimer = setTimeout(() => this.booted && !this.relief && set(false), ms);
  }

  private syncPatternVisibility() {
    const hide = this.overlays.overAreas || this.overlays.stackOn || this.neutral || this.relief;
    for (const l of ["p-wm", "p-tc", "p-nd"])
      if (this.map.getLayer(l)) this.map.setLayoutProperty(l, "visibility", hide ? "none" : "visible");
  }

  setNeutral(on: boolean) {
    if (on === this.neutral || !this.booted) {
      this.neutral = on;
      return;
    }
    this.neutral = on;
    this.recolor();
    this.syncPatternVisibility();
  }

  private colorExpr() {
    const { P, light } = this.theme;
    const flat = (c: string) => ["case", ["boolean", ["feature-state", "wm"], false], c, c];
    if (this.neutral || this.overlays.stackOn) return flat(P.neutral);
    if (this.overlays.overAreas) return flat(P.land);
    const toGrey = (c: string) => grey(c, light);
    const dim = (c: string) => mixHex(toGrey(c), P.land, 0.62);
    const ramp = this.dimmed ? this.ramp.map(toGrey) : this.ramp;
    const neutral = this.dimmed ? toGrey(P.neutral) : P.neutral;
    let expr: unknown[] = ["match", ["coalesce", ["feature-state", "k"], -1]];
    ramp.forEach((c, i) => expr.push(i, c));
    expr.push(-2, neutral, P.noData);
    if (this.bi) {
      expr = ["match", ["coalesce", ["feature-state", "b"], -1]];
      bivariateRamp(P).forEach((c, i) => expr.push(i, c));
      expr.push(P.noData);
    } else if (this.fade && !this.dimmed) {
      expr = ["match", ["+", ["*", ["coalesce", ["feature-state", "k"], -1], 4], ["coalesce", ["feature-state", "f"], 0]]];
      fadeRamp(ramp, P.neutral).forEach((c, i) => expr.push(i, c));
      expr.push(-8, neutral, -7, neutral, -6, neutral, -5, neutral, P.noData);
    }
    const outExpr: unknown[] = ["match", ["coalesce", ["feature-state", "k"], -1]];
    ramp.forEach((c, i) => outExpr.push(i, dim(c)));
    outExpr.push(-2, dim(P.neutral), P.noData);
    const base = [
      "case",
      ["any", ["boolean", ["feature-state", "out"], false], ["boolean", ["feature-state", "unlit"], false]],
      ["case", ["boolean", ["feature-state", "wm"], false], dim(P.neutral), outExpr],
      ["boolean", ["feature-state", "wm"], false],
      neutral,
      expr,
    ];
    return this.relief ? ["case", ["boolean", ["feature-state", "sel"], false], P.selection, base] : base;
  }

  private emitMove = () => {
    const m = this.map;
    const c = m.getCenter();
    this.o.onMove?.({ zoom: m.getZoom(), lat: c.lat, lon: c.lng, bearing: m.getBearing(), pitch: m.getPitch() });
  };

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
      const dev = m.getLayer("set-fill") ? m.queryRenderedFeatures(e.point, { layers: ["set-fill"] })[0] : undefined;
      const hitOverlay = this.overlays.handleHover(e.point, this.o);
      const f = m.queryRenderedFeatures(e.point, { layers: [this.areaLayer()] })[0];
      const id = f ? String(f.id ?? f.properties.geo_id) : null;
      const cell = this.overlays.overAreas
        ? m.queryRenderedFeatures(e.point, { layers: [this.overlays.hex.on ? "hx" : "dt"] })[0]
        : undefined;
      m.getCanvas().style.cursor = dev || hitOverlay || (id && !this.overlays.blocksAreaClick) ? "pointer" : "";
      const hexCell = this.overlays.hex.on && cell ? cell.id : undefined;
      if (m.getLayer("hx-hov")) m.setFilter("hx-hov", ["==", ["id"], hexCell ?? -1]);
      const outline = hexCell === undefined ? id : null;
      if (outline !== this.hovered) {
        if (this.hovered) m.setFeatureState({ source: this.active, sourceLayer: "geo", id: this.hovered }, { hov: false });
        if (outline) m.setFeatureState({ source: this.active, sourceLayer: "geo", id: outline }, { hov: true });
        this.hovered = outline;
      }
      if (dev) this.o.onHover?.({ id: `nycha:${String(dev.properties.geo_id)}`, name: String(dev.properties.name ?? ""), x: e.point.x, y: e.point.y });
      else this.o.onHover?.(id ? { id, name: String(f!.properties.name ?? ""), x: e.point.x, y: e.point.y, ...(this.overlays.overAreas ? { cell: cell ? Number(cell.properties.v) : 0 } : {}) } : null);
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
      if (this.overlays.markOver !== null) {
        this.overlays.markOver = null;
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
      const touch = (e.originalEvent as PointerEvent).pointerType === "touch" || COARSE || m.getContainer().clientWidth < NARROW_PX;
      if (this.overlays.handleClick(e.point, touch, this.o, (p) => this.streetsAt(p))) return;
      const dev = m.getLayer("set-fill") ? m.queryRenderedFeatures(e.point, { layers: ["set-fill"] })[0] : undefined;
      if (dev) return this.o.onSelect?.(`nycha:${String(dev.properties.geo_id)}`);
      const f = m.queryRenderedFeatures(e.point, { layers: [this.areaLayer()] })[0];
      const hx = this.overlays.hex.on && f ? m.queryRenderedFeatures(e.point, { layers: ["hx"] })[0] : undefined;
      this.overlays.pickHex(typeof hx?.id === "number" ? hx.id : -1);
      this.o.onSelect?.(f ? String(f.id ?? f.properties.geo_id) : null, e.originalEvent.shiftKey);
    });
  }

  private streetsAt(p: [number, number]): string[] {
    if (!this.o.basemap) return [];
    const box = 0.005;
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

  // Overlay delegations
  setCurbs(fc: object | null, picked: number | null = null) { if (this.booted) this.overlays.setCurbs(fc, picked); }
  setPriority(fc: object | null) { if (this.booted) this.overlays.setPriority(fc); }
  lightPriority(board: string, name: string | null) { this.overlays.lightPriority(board, name); }
  setPins(points: object | null, only = false) { if (this.booted) this.overlays.setPins(points, only); }
  setMarks(points: object | null) { if (this.booted) this.overlays.setMarks(points); }
  lightMark(i: number | null) { if (this.booted) this.overlays.lightMark(i); }
  setRestrooms(fc: object | null, picked: number | null = null) { if (this.booted) this.overlays.setRestrooms(fc, picked); }
  setSubway(d: { lines: object; stations: object } | null) { if (this.booted) this.overlays.setSubway(d); }
  setSubwayFocus(at: [number, number] | null, from: [number, number] | null = null) { if (this.booted) this.overlays.setSubwayFocus(at, from); }
  setSubwayLine(group: string | null) { if (this.booted) this.overlays.setSubwayLine(group); }
  setCameras(c: CameraLayer | null, only = false) { if (this.booted) this.overlays.setCameras(c, only); }
  setCameraFocus(makers: readonly number[]) { this.overlays.setCameraFocus(makers); }
  setOverlay(points: [number, number, number][] | null) { if (this.booted) this.overlays.setOverlay(points); }
  rescaleOverlay(max: number) { if (this.booted) this.overlays.rescaleOverlay(max); }
  setSetLayer(t: TileLayer | null) { if (this.booted) this.overlays.setSetLayer(t); }

  setBivariate(on: boolean) {
    if (on === this.bi) return;
    this.bi = on;
    if (this.booted) this.recolor();
  }

  setFade(on: boolean) {
    if (on === this.fade) return;
    this.fade = on;
    if (this.booted) this.recolor();
  }

  setHex(h: HexLayer | null) {
    if (!this.booted) {
      this.overlays.hex.on = !!h;
      return;
    }
    if (this.overlays.setHex(h)) this.areasUnder();
  }

  setDots(d: DotsLayer | null) {
    if (!this.booted) {
      this.overlays.dots.on = !!d;
      return;
    }
    if (this.overlays.setDots(d)) this.areasUnder();
  }

  setStack(st: StackLayer | null) {
    if (!this.booted || (!st && !this.overlays.stackOn)) return;
    this.overlays.setStack(st);
    this.recolor();
    this.syncPatternVisibility();
  }

  private areasUnder() {
    this.recolor();
    this.syncPatternVisibility();
    const prev = this.states;
    this.states = new Map();
    this.setStates(prev);
    if (this.selected) this.setSelected(this.selected);
  }

  private syncFlag(prev: Set<string>, next: Set<string>, key: "out" | "unlit" | "hl"): Set<string> {
    const src = { source: this.active, sourceLayer: "geo" };
    for (const id of prev) if (!next.has(id)) this.map.setFeatureState({ ...src, id }, { [key]: false });
    for (const id of next) if (!prev.has(id)) this.map.setFeatureState({ ...src, id }, { [key]: true });
    return next;
  }

  setFocus(inside: Set<string> | null, outline: { source: string; ids: string[] } | null) {
    if (!this.booted) return;
    const next = new Set<string>();
    if (inside) for (const id of this.states.keys()) if (!inside.has(id)) next.add(id);
    this.outside = this.syncFlag(this.outside, next, "out");
    this.overlays.setFocusOutline(outline);
  }

  setHighlight(ids: Set<string> | null) {
    if (!this.booted) return;
    const next = new Set(ids ?? []);
    const dim = new Set<string>();
    if (ids) for (const id of this.states.keys()) if (!ids.has(id) && !this.outside.has(id)) dim.add(id);
    this.unlit = this.syncFlag(this.unlit, dim, "unlit");
    this.lit = this.syncFlag(this.lit, next, "hl");
  }

  hoverFromList(id: string | null) {
    if (!this.booted) return;
    if (this.listHovered) this.map.setFeatureState({ source: this.active, sourceLayer: "geo", id: this.listHovered }, { lh: false });
    this.listHovered = id;
    if (id) this.map.setFeatureState({ source: this.active, sourceLayer: "geo", id }, { lh: true });
  }

  async areaAt(lon: number, lat: number, zoom = 14.2): Promise<string | null> {
    const m = this.map;
    const { P } = this.theme;
    this.pin?.remove();
    const el = document.createElement("div");
    el.style.cssText = `width:12px;height:12px;border-radius:50%;border:2px solid ${P.selection};box-shadow:0 0 0 2px ${P.water};pointer-events:none`;
    this.pin = new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).addTo(m);
    this.fly({ center: [lon, lat], zoom }, "place");
    await new Promise<void>((res) => m.once("idle", () => res()));
    const f = m.queryRenderedFeatures(m.project([lon, lat]), { layers: [this.areaLayer()] })[0];
    return f ? String(f.id ?? f.properties.geo_id) : null;
  }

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
    const { P } = this.theme;
    const el = document.createElement("div");
    el.setAttribute("aria-hidden", "true");
    el.dataset.me = "";
    el.style.cssText = `width:14px;height:14px;border-radius:50%;background:${P.overlay};border:2px solid ${P.water};box-shadow:0 0 0 6px ${P.overlay}40;pointer-events:none`;
    this.me = new maplibregl.Marker({ element: el }).setLngLat(at).addTo(this.map);
  }

  fitBox(b: [number, number, number, number]) {
    const c = this.map.getContainer();
    const padding = Math.max(8, Math.min(48, Math.floor(Math.min(c.clientWidth, c.clientHeight) * 0.12)));
    const o = { padding, pitch: this.relief ? 42 : 0, bearing: this.relief ? -20 : 0, maxZoom: 14.5 };
    if (this.o.reducedMotion || this.keyboard || !this.booted) this.map.fitBounds(b, { ...o, duration: 0 });
    else this.map.fitBounds(b, { ...o, duration: MOTION_MS.place, easing: EASE_IN_OUT });
  }

  setActive(layer: string) {
    if (layer === this.active || !this.booted) {
      this.active = layer;
      return;
    }
    const over = layersOverAreas(this.map.getStyle().layers.map((l) => l.id));
    for (const l of AREA_LAYERS) this.map.removeLayer(l);
    this.active = layer;
    this.hovered = null;
    this.listHovered = null;
    this.addAreaLayers();
    for (const l of over) if (this.map.getLayer(l)) this.map.moveLayer(l, "hov");
    this.overlays.edgesOverHex();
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

  setStates(next: Map<string, AreaState>, blank = false) {
    if (!this.booted) {
      this.states = next;
      return;
    }
    const m = this.map;
    const source = this.active;
    const over = this.overlays.overAreas;
    for (const [id, st] of next) {
      const prev = this.states.get(id);
      if (prev && prev.k === st.k && prev.wm === st.wm && prev.tc === st.tc && prev.h === st.h && prev.f === st.f && prev.b === st.b) continue;
      m.setFeatureState({ source, sourceLayer: "geo", id }, {
        k: st.k, wm: !!st.wm, tc: !!st.tc, nd: st.k === -1, f: st.f ?? 0, b: st.b ?? -1,
        h: this.relief && !over ? (st.h ?? 0) + (id === this.selected ? 320 : 0) : 0,
      });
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
    else this.overlays.pickHex(-1);
    const hexOn = this.overlays.hex.on;
    if (m.getLayer("sel")) m.setPaintProperty("sel", "line-dasharray", hexOn ? [2, 1.5] : undefined);
    if (m.getLayer("selg")) m.setPaintProperty("selg", "line-width", hexOn ? 0 : 5);
  }

  private heightOf(id: string, sel: boolean) {
    return this.relief && !this.overlays.overAreas ? (this.states.get(id)?.h ?? 0) + (sel ? 320 : 0) : 0;
  }

  private applyReliefVisibility() {
    const flat = this.relief ? "none" : "visible";
    for (const l of ["p-wm", "p-tc", "p-nd", "edges", "hov", "hl", "selg", "sel"])
      if (this.map.getLayer(l)) this.map.setLayoutProperty(l, "visibility", flat);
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
      this.map.setPaintProperty("hx", "fill-extrusion-height", this.overlays.hexHeight());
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

  fly(o: { center: [number, number]; zoom: number }, kind: "place" | "city") {
    const pitch = this.relief ? 42 : 0;
    const bearing = this.relief ? -20 : 0;
    if (this.o.reducedMotion || this.keyboard || !this.booted) return this.map.jumpTo({ ...o, pitch, bearing });
    this.map.flyTo({ ...o, pitch, bearing, duration: MOTION_MS[kind], easing: EASE_IN_OUT, curve: 1.2, essential: true });
  }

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

  destroy() {
    removeEventListener("keydown", this.onKey, true);
    removeEventListener("pointerdown", this.onPointer, true);
    this.map.remove();
  }
}
