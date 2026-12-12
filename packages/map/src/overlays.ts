// Declarative GeoJSON overlay lifecycles, theme bundle, area-layer ordering, and ordered hit-testing.
import type * as maplibregl from "maplibre-gl";
import type { Map as MLMap } from "maplibre-gl";
import { PALETTES, solid, type Palette, type Scheme } from "@bludhaven/ui/tokens/ink";
import { curbs } from "@bludhaven/ui/tokens/curb";
import { helps } from "@bludhaven/ui/tokens/help";
import { hexRamp } from "./fade";

export type GeoJSONData = Parameters<maplibregl.GeoJSONSource["setData"]>[0];
export const isGeoJSON = (x: object): x is Exclude<GeoJSONData, string> => "type" in x;

const EMPTY_FC: GeoJSONData = { type: "FeatureCollection", features: [] };

/** A touch screen (a phone or tablet): stations are drawn larger and reached from farther. */
export const COARSE = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/** The colored geography's own layers, bottom to top; setActive swaps them together. */
export const AREA_LAYERS = ["tf", "tx", "p-wm", "p-tc", "p-nd", "edges", "hov", "hl", "selg", "sel"];

/** The other layers placed among the areas (under the hover line), in drawing order. */
export function layersOverAreas(order: string[]): string[] {
  const from = order.indexOf("tf");
  const to = order.indexOf("hov");
  if (from < 0 || to < 0) return [];
  return order.slice(from + 1, to).filter((l) => !AREA_LAYERS.includes(l));
}

export interface MapTheme {
  readonly scheme: Scheme;
  readonly light: boolean;
  readonly P: Palette;
  readonly curb: (typeof curbs)["dark"];
  readonly help: (typeof helps)["dark"];
  readonly one: (c: string) => string;
}

export function mapTheme(scheme: Scheme = "dark"): MapTheme {
  return {
    scheme,
    light: scheme === "light",
    P: PALETTES[scheme],
    curb: curbs[scheme],
    help: helps[scheme],
    one: (c: string) => solid(c, scheme),
  };
}

/** The basemap's place names: stations from z14, parks, schools and the like from z15.5. With the
 * Subway layer on, its own one-per-complex station names replace the basemap's. */
export function poiFilter(stations: boolean): maplibregl.FilterSpecification {
  const places: maplibregl.ExpressionSpecification = [
    "all",
    [">=", ["zoom"], 15.5],
    ["in", ["get", "kind"], ["literal", ["park", "school", "library", "hospital", "university", "college", "attraction", "museum"]]],
  ];
  return ["all", ["has", "name"], stations ? ["any", ["==", ["get", "kind"], "station"], places] : places];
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

/** Several measures on one map (stacked searches). */
export interface StackLayer {
  source: string;
  fill?: { colors: Record<string, string> };
  dots?: { color: string; points: [lon: number, lat: number, rate: number, id: string][] };
  outline?: { color: string; ids: string[] };
}

export interface OverlayCallbacks {
  onCamera?: (c: { i: number; x: number; y: number; streets?: string[] } | null) => void;
  onCurb?: (c: { i: number; x: number; y: number } | null) => void;
  onPriority?: (p: { name: string; from?: string; to?: string; sure?: boolean; x: number; y: number } | null) => void;
  onRestroom?: (c: { i: number; x: number; y: number } | null) => void;
  onPin?: (c: { i: number; x: number; y: number } | null) => void;
  onMark?: (i: number | null) => void;
  onMarkHover?: (i: number | null) => void;
  onStation?: (c: { i: number; x: number; y: number } | null) => void;
}

interface GeoSourceSpec {
  id: string;
  options?: Omit<maplibregl.GeoJSONSourceSpecification, "type" | "data">;
}

/** Reusable lifecycle for a GeoJSON source+layer overlay: lazy mount, setData update, visibility toggle. */
export class GeoLayerGroup {
  on = false;
  private mounted = false;

  constructor(
    private map: MLMap,
    private sources: readonly GeoSourceSpec[],
    private layers: readonly string[],
    private mount: (m: MLMap) => void,
  ) {}

  sync(data: Record<string, GeoJSONData> | null, after?: (m: MLMap) => void) {
    this.on = !!data;
    if (data) {
      if (!this.mounted) {
        for (const s of this.sources) {
          this.map.addSource(s.id, { type: "geojson", ...s.options, data: data[s.id] ?? EMPTY_FC });
        }
        this.mount(this.map);
        this.mounted = true;
      } else {
        for (const s of this.sources) {
          if (s.id in data) {
            void (this.map.getSource(s.id) as maplibregl.GeoJSONSource | undefined)?.setData(data[s.id]!);
          }
        }
      }
      after?.(this.map);
    }
    for (const id of this.layers) {
      if (this.map.getLayer(id)) this.map.setLayoutProperty(id, "visibility", data ? "visible" : "none");
    }
  }
}

type PointHitLayer = "marks" | "rr" | "pins" | "sub-st" | "camp";

/** Owns all data overlays and hit-testing over the base RentMap. */
export class MapOverlays {
  readonly curbs: GeoLayerGroup;
  readonly priority: GeoLayerGroup;
  readonly pins: GeoLayerGroup;
  readonly marks: GeoLayerGroup;
  readonly restrooms: GeoLayerGroup;
  readonly subway: GeoLayerGroup;
  readonly cameras: GeoLayerGroup;
  readonly hex: GeoLayerGroup;
  readonly dots: GeoLayerGroup;
  readonly ringOverlay: GeoLayerGroup;

  camOnly = false;
  pinsOnly = false;
  stackOn = false;
  hexTop = 1;
  markOver: number | null = null;
  private markLit: number | null = null;

  private readonly pointHit: Record<PointHitLayer, { group: GeoLayerGroup; touchR: number }>;

  constructor(
    private map: MLMap,
    private theme: MapTheme,
    private isRelief: () => boolean,
  ) {
    const { P, curb: CURB, help: HELP } = theme;
    const beforeHov = (m: MLMap) => (m.getLayer("hov") ? "hov" : undefined);

    this.curbs = new GeoLayerGroup(map, [{ id: "curb" }], ["curb-case", "curb-l", "curb-p"], (m) => {
      const lines: maplibregl.FilterSpecification = ["==", ["geometry-type"], "LineString"];
      const dots: maplibregl.FilterSpecification = ["==", ["geometry-type"], "Point"];
      const offset: maplibregl.DataDrivenPropertyValueSpecification<number> = [
        "interpolate", ["linear"], ["zoom"], 15, ["*", 3, ["get", "o"]], 17, ["*", 8, ["get", "o"]], 19, ["*", 20, ["get", "o"]],
      ];
      const color: maplibregl.ExpressionSpecification = ["match", ["get", "t"], 0, CURB.tone[0]!, 1, CURB.tone[1]!, CURB.tone[2]!];
      m.addLayer({ id: "curb-case", type: "line", source: "curb", filter: lines, layout: { "line-cap": "round" },
        paint: { "line-color": CURB.casing, "line-offset": offset, "line-width": 5 } });
      m.addLayer({ id: "curb-l", type: "line", source: "curb", filter: lines, layout: { "line-cap": "round" },
        paint: { "line-color": color, "line-offset": offset, "line-width": ["interpolate", ["linear"], ["zoom"], 15, 3, 17, 6, 19, 11] } });
      m.addLayer({ id: "curb-p", type: "circle", source: "curb", filter: dots,
        paint: { "circle-color": color, "circle-radius": ["interpolate", ["linear"], ["zoom"], 15, 3, 17, 5, 19, 7],
          "circle-stroke-color": CURB.casing, "circle-stroke-width": 2 } });
    });

    this.priority = new GeoLayerGroup(map, [{ id: "prio" }], ["prio-case", "prio-l", "prio-p", "prio-hi", "prio-hi-p"], (m) => {
      const red = CURB.tone[0] ?? CURB.casing;
      const sure: maplibregl.ExpressionSpecification = ["==", ["get", "k"], 1];
      const lines: maplibregl.FilterSpecification = ["!=", ["geometry-type"], "Point"];
      const dots: maplibregl.FilterSpecification = ["==", ["geometry-type"], "Point"];
      const none: maplibregl.FilterSpecification = ["==", ["get", "b"], ""];
      m.addLayer({ id: "prio-case", type: "line", source: "prio", filter: lines, layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": CURB.casing, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 3, 14, 7, 17, 12] } });
      m.addLayer({ id: "prio-l", type: "line", source: "prio", filter: lines, layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": red, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.5, 14, 4, 17, 8] } });
      m.addLayer({ id: "prio-p", type: "circle", source: "prio", filter: dots,
        paint: { "circle-color": ["case", sure, red, CURB.casing],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3, 14, 6, 17, 9],
          "circle-stroke-color": ["case", sure, CURB.casing, red], "circle-stroke-width": 2 } });
      m.addLayer({ id: "prio-hi", type: "line", source: "prio", filter: none, layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": CURB.picked, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 4, 14, 8, 17, 14] } });
      m.addLayer({ id: "prio-hi-p", type: "circle", source: "prio", filter: none,
        paint: { "circle-color": red, "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 6, 14, 10, 17, 14],
          "circle-stroke-color": CURB.picked, "circle-stroke-width": 3 } });
    });

    this.pins = new GeoLayerGroup(map, [{ id: "pins" }], ["pins"], (m) => {
      m.addLayer({ id: "pins", type: "circle", source: "pins",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 2.5, 12, 4.5, 16, 7],
          "circle-color": ["case", ["==", ["get", "on"], 1], P.overlay, P.mapDot],
          "circle-stroke-color": P.labelHalo,
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 9, 0.5, 13, 1],
          "circle-opacity": ["case", ["==", ["get", "on"], 1], 1, 0.55],
        } }, m.getLayer("camw") ? "camw" : undefined);
    });

    this.marks = new GeoLayerGroup(map, [{ id: "marks" }], ["marks", "marks-n"], (m) => {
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
    });

    this.restrooms = new GeoLayerGroup(map, [{ id: "rr" }], ["rr"], (m) => {
      const small: maplibregl.ExpressionSpecification = ["==", ["get", "s"], 1];
      const width: maplibregl.ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 10, ["case", small, 0, 1], 14, ["case", small, 0, 1.5]];
      m.addLayer({ id: "rr", type: "circle", source: "rr", layout: { "circle-sort-key": ["case", small, 0, 1] },
        paint: { "circle-radius": 4, "circle-color": HELP.kind[0]!, "circle-stroke-color": HELP.casing, "circle-stroke-width": width,
          "circle-opacity": ["case", small, 0.6, 1] } });
    });

    this.subway = new GeoLayerGroup(
      map,
      [{ id: "sub-l" }, { id: "sub-s" }, { id: "sub-f" }],
      ["sub-casing", "sub-l", "sub-walk", "sub-st", "sub-home", "sub-here", "sub-names"],
      (m) => {
        const before = ["pins", "camw"].find((l) => m.getLayer(l));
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
          paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 6, 14, 11, 16, 15], "circle-opacity": 0,
            "circle-stroke-color": P.overlay, "circle-stroke-width": 2.5 } }, before);
        m.addLayer({ id: "sub-names", type: "symbol", source: "sub-s", minzoom: 13.5,
          layout: {
            "text-field": ["get", "name"], "text-font": ["Hanken"],
            "text-size": ["interpolate", ["linear"], ["zoom"], 13.5, 10.5, 16, 12.5],
            "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": 0.9,
            "text-justify": "auto", "text-max-width": 9, "text-padding": 6,
          },
          paint: { "text-color": P.labelSolid, "text-opacity": 0.95, "text-halo-color": P.labelHalo, "text-halo-width": 1.6 } }, before);
        if (m.getLayer("poi-names")) m.moveLayer("poi-names", before);
      },
    );

    this.cameras = new GeoLayerGroup(map, [{ id: "camw" }, { id: "camp" }], ["camw", "camp"], (m) => {
      m.addLayer({ id: "camw", type: "fill", source: "camw", minzoom: 12.5,
        paint: { "fill-color": P.mapDot, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 12.5, 0, 14, 0.32] } });
      m.addLayer({ id: "camp", type: "circle", source: "camp",
        paint: {
          "circle-color": P.mapDot,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 2.5, 12, 4.5, 16, 7],
          "circle-stroke-color": P.labelHalo, "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 9, 0.5, 13, 1],
        } });
    });

    this.hex = new GeoLayerGroup(map, [{ id: "hex", options: { tolerance: 0, generateId: true } }], ["hx", "hx-sel", "hx-hov"], (m) => {
      const before = beforeHov(m);
      m.addLayer({ id: "hx", type: "fill-extrusion", source: "hex",
        paint: {
          "fill-extrusion-color": hexRamp(P)[0]!,
          "fill-extrusion-height": this.hexHeight(),
          "fill-extrusion-opacity": 0.97,
          "fill-extrusion-vertical-gradient": true,
          "fill-extrusion-height-transition": { duration: 0, delay: 0 },
        } }, before);
      m.addLayer({ id: "hx-sel", type: "line", source: "hex", filter: ["==", ["id"], -1],
        paint: { "line-color": P.selection, "line-width": 3 } }, before);
      m.addLayer({ id: "hx-hov", type: "line", source: "hex", filter: ["==", ["id"], -1],
        paint: { "line-color": P.hover, "line-width": 2 } }, before);
    });

    this.dots = new GeoLayerGroup(map, [{ id: "dots" }], ["dt"], (m) => {
      const grow = ["min", ["sqrt", ["get", "v"]], 4];
      m.addLayer({ id: "dt", type: "circle", source: "dots",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, ["*", grow, 1.6], 12, ["*", grow, 3], 16, ["*", grow, 6]] as unknown as maplibregl.ExpressionSpecification,
          "circle-color": hexRamp(P).at(-1)!,
          "circle-opacity": 0.92,
          "circle-stroke-color": P.land,
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 10, 0.5, 14, 1.5] as maplibregl.ExpressionSpecification,
          "circle-radius-transition": { duration: 0 },
        } }, beforeHov(m));
    });

    this.ringOverlay = new GeoLayerGroup(map, [{ id: "ov" }], ["ov"], (m) => {
      m.addLayer({ id: "ov", type: "circle", source: "ov",
        paint: {
          "circle-radius": 4,
          "circle-color": P.overlay, "circle-opacity": P.overlayFillAlpha,
          "circle-stroke-color": P.overlay, "circle-stroke-width": 1,
          "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 9, 0.45, 12, 0.85],
          "circle-radius-transition": { duration: 0 },
        } });
    });

    this.pointHit = {
      marks: { group: this.marks, touchR: 22 },
      rr: { group: this.restrooms, touchR: 32 },
      pins: { group: this.pins, touchR: 22 },
      "sub-st": { group: this.subway, touchR: 32 },
      camp: { group: this.cameras, touchR: 22 },
    };
  }

  get overAreas() {
    return this.hex.on || this.dots.on;
  }

  get blocksAreaClick() {
    return this.camOnly || this.pinsOnly || this.curbs.on;
  }

  hexHeight(): maplibregl.ExpressionSpecification | number {
    return this.isRelief() ? ["*", ["min", ["/", ["get", "v"], this.hexTop], 1.1], 1500] : 0;
  }

  pickHex(id: number) {
    if (this.map.getLayer("hx-sel")) this.map.setFilter("hx-sel", ["==", ["id"], id]);
  }

  edgesOverHex() {
    const m = this.map;
    if (!m.getLayer("edges")) return;
    if (m.getLayer("hx")) m.moveLayer("edges", m.getLayer("hx-sel") ? "hx-sel" : "hov");
    const on = this.hex.on;
    m.setPaintProperty("edges", "line-color", on ? this.theme.P.boroughLine : this.theme.P.water);
    m.setPaintProperty("edges", "line-opacity", on ? 0.45 : 1);
    m.setPaintProperty("edges", "line-width", ["interpolate", ["linear"], ["zoom"], 10, on ? 0.4 : 0.2, 14, on ? 1.2 : 0.8]);
  }

  setCurbs(fc: object | null, picked: number | null = null) {
    const { curb: CURB } = this.theme;
    const isPicked: maplibregl.ExpressionSpecification = ["==", ["id"], picked ?? -1];
    const casing: maplibregl.ExpressionSpecification = ["case", isPicked, CURB.picked, CURB.casing];
    const caseW: maplibregl.DataDrivenPropertyValueSpecification<number> = [
      "interpolate", ["linear"], ["zoom"], 15, ["case", isPicked, 8, 5], 17, ["case", isPicked, 13, 9], 19, ["case", isPicked, 19, 15],
    ];
    const sort: maplibregl.DataDrivenPropertyValueSpecification<number> = ["case", isPicked, 1, 0];
    this.curbs.sync(fc ? { curb: fc as GeoJSONData } : null, (m) => {
      m.setPaintProperty("curb-case", "line-color", casing);
      m.setPaintProperty("curb-case", "line-width", caseW);
      m.setLayoutProperty("curb-case", "line-sort-key", sort);
      m.setLayoutProperty("curb-l", "line-sort-key", sort);
      m.setPaintProperty("curb-p", "circle-stroke-color", casing);
    });
  }

  setPriority(fc: object | null) {
    if (fc && !isGeoJSON(fc)) return;
    this.priority.sync(fc ? { prio: fc } : null);
  }

  lightPriority(board: string, name: string | null) {
    const m = this.map;
    if (!m.getLayer("prio-hi")) return;
    const inBoard: maplibregl.ExpressionSpecification = ["==", ["get", "b"], name === null ? "" : board];
    m.setFilter("prio-hi", ["all", ["!=", ["geometry-type"], "Point"], inBoard, ["==", ["get", "s"], name ?? ""]]);
    m.setFilter("prio-hi-p", ["all", ["==", ["geometry-type"], "Point"], inBoard, ["==", ["get", "n"], name ?? ""]]);
  }

  setPins(points: object | null, only = false) {
    this.pinsOnly = !!points && only;
    this.pins.sync(points ? { pins: points as GeoJSONData } : null);
  }

  setMarks(points: object | null) {
    this.markLit = null;
    this.marks.sync(points ? { marks: points as GeoJSONData } : null);
  }

  lightMark(i: number | null) {
    if (!this.map.getSource("marks")) return;
    if (this.markLit !== null) this.map.setFeatureState({ source: "marks", id: this.markLit }, { lit: false });
    if (i !== null) this.map.setFeatureState({ source: "marks", id: i }, { lit: true });
    this.markLit = i;
  }

  setRestrooms(fc: object | null, picked: number | null = null) {
    const { help: HELP } = this.theme;
    const kind = ["match", ["get", "k"], ...HELP.kind.slice(0, -1).flatMap((c, i) => [i, c]), HELP.kind[HELP.kind.length - 1]!] as unknown as maplibregl.ExpressionSpecification;
    const isPicked: maplibregl.ExpressionSpecification = ["==", ["id"], picked ?? -1];
    const shut: maplibregl.ExpressionSpecification = [">=", ["get", "t"], 2];
    const small: maplibregl.ExpressionSpecification = ["==", ["get", "s"], 1];
    const fill: maplibregl.ExpressionSpecification = ["case", isPicked, HELP.picked, shut, HELP.casing, kind];
    const stroke: maplibregl.ExpressionSpecification = ["case", isPicked, HELP.casing, shut, kind, HELP.casing];
    const radius: maplibregl.ExpressionSpecification = [
      "interpolate", ["linear"], ["zoom"],
      10, ["case", isPicked, 5, small, 0.8, 2.5], 13, ["case", isPicked, 7, small, 1.4, 4], 16, ["case", isPicked, 10, small, 3, 6.5],
    ];
    this.restrooms.sync(fc ? { rr: fc as GeoJSONData } : null, (m) => {
      m.setPaintProperty("rr", "circle-color", fill);
      m.setPaintProperty("rr", "circle-stroke-color", stroke);
      m.setPaintProperty("rr", "circle-radius", radius);
    });
  }

  setSubway(d: { lines: object; stations: object } | null) {
    this.subway.sync(d ? { "sub-l": d.lines as GeoJSONData, "sub-s": d.stations as GeoJSONData } : null);
    if (this.map.getLayer("poi-names")) this.map.setFilter("poi-names", poiFilter(!d));
  }

  setSubwayFocus(at: [number, number] | null, from: [number, number] | null = null) {
    const src = this.map.getSource("sub-f") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    const features: object[] = [];
    if (at) features.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: at } });
    if (at && from) {
      features.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [from, at] } });
      features.push({ type: "Feature", properties: { home: 1 }, geometry: { type: "Point", coordinates: from } });
    }
    void src.setData({ type: "FeatureCollection", features } as GeoJSONData);
  }

  setSubwayLine(group: string | null) {
    if (!this.map.getLayer("sub-l")) return;
    this.map.setPaintProperty("sub-l", "line-opacity", group ? ["case", ["==", ["get", "group"], group], 1, 0.15] : 1);
    const casing: maplibregl.ExpressionSpecification = ["case", ["==", ["get", "dk"], 1], 0.75, 1];
    this.map.setPaintProperty("sub-casing", "line-opacity", group ? ["case", ["==", ["get", "group"], group], casing, 0.15] : casing);
  }

  setCameras(c: CameraLayer | null, only = false) {
    this.camOnly = !!c && only;
    const color: unknown[] = ["match", ["get", "op"]];
    (c?.colors ?? []).forEach((x, i) => color.push(i, this.theme.one(x)));
    color.push(this.theme.P.mapDot);
    const colorExpr = color as maplibregl.ExpressionSpecification;
    this.cameras.sync(
      c ? { camw: c.wedges as GeoJSONData, camp: c.points as GeoJSONData } : null,
      (m) => {
        m.setPaintProperty("camw", "fill-color", colorExpr);
        m.setPaintProperty("camp", "circle-color", colorExpr);
      },
    );
  }

  setCameraFocus(makers: readonly number[]) {
    const m = this.map;
    if (!m.getLayer("camp")) return;
    const on = makers.length ? (["in", ["get", "mk"], ["literal", [...makers]]] as maplibregl.ExpressionSpecification) : true;
    const pick = (a: number, b: number) => (makers.length ? (["case", on, a, b] as maplibregl.ExpressionSpecification) : a);
    m.setPaintProperty("camp", "circle-opacity", pick(1, 0.22));
    m.setPaintProperty("camp", "circle-stroke-opacity", pick(1, 0.22));
    m.setPaintProperty(
      "camw",
      "fill-opacity",
      makers.length
        ? (["interpolate", ["linear"], ["zoom"], 12.5, 0, 14, ["case", on, 0.32, 0.06]] as maplibregl.ExpressionSpecification)
        : (["interpolate", ["linear"], ["zoom"], 12.5, 0, 14, 0.32] as maplibregl.ExpressionSpecification),
    );
  }

  setHex(h: HexLayer | null): boolean {
    const was = this.hex.on;
    if (h) {
      const vs = h.fc.features.map((f) => f.properties.v).sort((a, b) => a - b);
      this.hexTop = Math.max(1, vs[Math.floor(0.98 * (vs.length - 1))] ?? 1);
      const ramp = hexRamp(this.theme.P);
      const color = ["step", ["get", "v"], ramp[0], ...h.breaks.flatMap((b, i) => [b, ramp[Math.min(ramp.length - 1, i + 1)]])];
      this.hex.sync({ hex: h.fc }, (m) => {
        m.setPaintProperty("hx", "fill-extrusion-color", color as maplibregl.ExpressionSpecification);
        this.edgesOverHex();
        this.pickHex(-1);
      });
    } else {
      this.hex.sync(null);
      if (this.map.getLayer("hx")) this.edgesOverHex();
    }
    return was !== !!h;
  }

  setDots(d: DotsLayer | null): boolean {
    const was = this.dots.on;
    this.dots.sync(d ? { dots: d.fc } : null);
    return was !== !!d;
  }

  setOverlay(points: [number, number, number][] | null) {
    const features = (points ?? [])
      .filter((p) => p[2] > 0)
      .map(([x, y, v]) => ({ type: "Feature" as const, properties: { v }, geometry: { type: "Point" as const, coordinates: [x, y] } }));
    const data: GeoJSONData = { type: "FeatureCollection", features };
    const hadLayer = !!this.map.getLayer("ov");
    this.ringOverlay.sync(points ? { ov: data } : null, () => {
      if (!hadLayer) {
        const max = Math.max(1, ...features.map((f) => f.properties.v));
        this.rescaleOverlay(max);
      }
    });
  }

  rescaleOverlay(max: number) {
    if (!this.map.getLayer("ov")) return;
    const k = 11 / Math.sqrt(Math.max(1, max));
    this.map.setPaintProperty("ov", "circle-radius", [
      "interpolate", ["linear"], ["zoom"], 9, ["*", ["sqrt", ["get", "v"]], k * 0.55], 13, ["*", ["sqrt", ["get", "v"]], k * 2.4],
    ]);
  }

  setStack(st: StackLayer | null) {
    const m = this.map;
    const { P, one } = this.theme;
    for (const l of ["sk-fill", "sk-line-under", "sk-line", "sk-dot"]) if (m.getLayer(l)) m.removeLayer(l);
    if (m.getSource("sk-dots")) m.removeSource("sk-dots");
    this.stackOn = !!st;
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
      m.addSource("sk-dots", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: st.dots.points
            .filter((p) => p[2] > 0)
            .map(([x, y, v, id]) => ({ type: "Feature", properties: { v: v / max, id }, geometry: { type: "Point", coordinates: [x, y] } })),
        },
      });
      m.addLayer({ id: "sk-dot", type: "circle", source: "sk-dots",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, ["*", ["sqrt", ["get", "v"]], 4], 13, ["*", ["sqrt", ["get", "v"]], 7], 16, ["*", ["sqrt", ["get", "v"]], 14]] as unknown as maplibregl.ExpressionSpecification,
          "circle-color": one(st.dots.color), "circle-opacity": 0.95,
          "circle-stroke-color": P.water, "circle-stroke-width": 1.5,
        } });
    }
  }

  setSetLayer(t: { url: string; minzoom: number; maxzoom: number } | null) {
    const m = this.map;
    const { P } = this.theme;
    for (const l of ["set-fill", "set-line"]) if (m.getLayer(l)) m.removeLayer(l);
    if (m.getSource("set")) m.removeSource("set");
    if (!t) return;
    m.addSource("set", { type: "vector", tiles: [t.url], minzoom: t.minzoom, maxzoom: t.maxzoom });
    const before = m.getLayer("hov") ? "hov" : undefined;
    m.addLayer({ id: "set-fill", type: "fill", source: "set", "source-layer": "geo", paint: { "fill-color": P.overlay, "fill-opacity": 0.4 } }, before);
    m.addLayer({ id: "set-line", type: "line", source: "set", "source-layer": "geo",
      paint: { "line-color": P.overlay, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1, 15, 2], "line-opacity": 1 } }, before);
  }

  setFocusOutline(outline: { source: string; ids: string[] } | null) {
    const m = this.map;
    const { P } = this.theme;
    for (const l of ["fo-under", "fo"]) if (m.getLayer(l)) m.removeLayer(l);
    if (!outline) return;
    const filter = ["in", ["get", "geo_id"], ["literal", outline.ids]] as maplibregl.FilterSpecification;
    m.addLayer({ id: "fo-under", type: "line", source: outline.source, "source-layer": "geo", filter, paint: { "line-color": P.water, "line-width": 5, "line-opacity": 0.9 } });
    m.addLayer({ id: "fo", type: "line", source: outline.source, "source-layer": "geo", filter, paint: { "line-color": P.selection, "line-width": 2 } });
  }

  /** Nearest rendered point feature on an active point overlay, within cursor or touch radius. */
  pointAt(pt: maplibregl.Point, layer: PointHitLayer, touch = false) {
    const spec = this.pointHit[layer];
    if (!spec.group.on) return undefined;
    const r = touch ? spec.touchR : 14;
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

  /** Priority street or corner at a point (corner first). */
  priorityAt(pt: maplibregl.Point, touch = false): { name: string; from?: string; to?: string; sure?: boolean } | undefined {
    if (!this.priority.on) return undefined;
    const r = touch ? 14 : 5;
    const box: [maplibregl.PointLike, maplibregl.PointLike] = [[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]];
    const dot = this.map.queryRenderedFeatures(box, { layers: ["prio-p"] })[0];
    if (dot) return { name: String(dot.properties.n ?? ""), sure: dot.properties.k === 1 };
    const line = this.map.queryRenderedFeatures(box, { layers: ["prio-l"] })[0];
    if (!line) return undefined;
    return { name: String(line.properties.s ?? ""), from: String(line.properties.f ?? ""), to: String(line.properties.t ?? "") };
  }

  /** Curb nearest a point, compensating for the layer's lateral line-offset. */
  curbAt(pt: maplibregl.Point, touch = false): number | undefined {
    if (!this.curbs.on) return undefined;
    const r = touch ? 16 : 8;
    const hits = this.map.queryRenderedFeatures([[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]], { layers: ["curb-l", "curb-p"] });
    let best: number | undefined;
    let bestD = Infinity;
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

  /** Ordered hover check across interactive overlays; updates mark hover & priority callback. */
  handleHover(pt: maplibregl.Point, cb: OverlayCallbacks): boolean {
    const mark = this.pointAt(pt, "marks");
    const mi = mark ? Number(mark.id) : null;
    if (mi !== this.markOver) {
      this.markOver = mi;
      cb.onMarkHover?.(mi);
    }
    const prio = this.priorityAt(pt);
    cb.onPriority?.(prio ? { ...prio, x: pt.x, y: pt.y } : null);
    return !!(
      mark ??
      this.pointAt(pt, "camp") ??
      this.pointAt(pt, "pins") ??
      this.curbAt(pt) ??
      this.pointAt(pt, "sub-st") ??
      prio
    );
  }

  /** Ordered click hit-test table: returns true when an overlay consumed the click. */
  handleClick(pt: maplibregl.Point, touch: boolean, cb: OverlayCallbacks, streetsAt: (p: [number, number]) => string[]): boolean {
    // 1. Numbered record marks (sit above everything).
    const mark = this.pointAt(pt, "marks", touch);
    if (this.marks.on) cb.onMark?.(mark ? Number(mark.id) : null);
    if (mark) return true;
    // 2. Public restrooms / help points.
    const rr = this.pointAt(pt, "rr", touch);
    cb.onRestroom?.(rr ? { i: Number(rr.id), x: pt.x, y: pt.y } : null);
    if (rr) return true;
    // 3. Place pins, subway stations, priority streets, curbs, cameras (points before lines).
    const pin = this.pointAt(pt, "pins", touch);
    cb.onPin?.(pin ? { i: Number(pin.id), x: pt.x, y: pt.y } : null);
    const sta = pin ? undefined : this.pointAt(pt, "sub-st", touch);
    cb.onStation?.(sta ? { i: Number(sta.id), x: pt.x, y: pt.y } : null);
    const prio = pin || sta ? undefined : this.priorityAt(pt, touch);
    cb.onPriority?.(prio ? { ...prio, x: pt.x, y: pt.y } : null);
    if (prio) return true;
    const curbHit = pin || sta ? undefined : this.curbAt(pt, touch);
    cb.onCurb?.(curbHit !== undefined ? { i: curbHit, x: pt.x, y: pt.y } : null);
    if (sta || curbHit !== undefined) return true;
    const cam = pin ? undefined : this.pointAt(pt, "camp", touch);
    cb.onCamera?.(
      cam ? { i: Number(cam.id), x: pt.x, y: pt.y, streets: streetsAt((cam.geometry as { coordinates: [number, number] }).coordinates) } : null,
    );
    return !!(pin || cam || this.blocksAreaClick);
  }
}
