// W3.B: the stage. The map loads after first paint, once the main thread is quiet (no input for
// 500 ms), into a box already sized for it, so nothing shifts. Instruments sit in a strip docked
// under the map; nothing sits on the map except the hover readout.
import * as stylex from "@stylexjs/stylex";
import { forwardRef, lazy, Suspense, useEffect, useImperativeHandle, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import palettes from "@bludhaven/ui/palettes.json";
import { count, moeUsd, pct, span, usd, type ViewSearch } from "@bludhaven/schema";
import type { AreaState } from "@bludhaven/map";
import type { Boot } from "../../lib/boot";
import { headlineCube, loadCube, loadIds, loadLabels, loadManifest, loadPlaces } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { prettyAddress, prettyOwner } from "../dossier/format";
import type { NetworkFile } from "@bludhaven/schema/owners";
import { LAYER_INFO } from "@bludhaven/catalog";
import { heightOf, type Frame, type Resolved } from "../../lib/view";
import type { Focus } from "../../lib/stats";
import type { Places } from "../../lib/data";
import type { SetFile } from "../../lib/sets";
import type { EventFrame } from "../../lib/eventFrame";
import { title as titleCase } from "../place/SetDossier";
import type { Nav } from "../shell/Workspace";

// The table (and its virtualizer) is a separate chunk: most visits never open it. Pointing at the
// Table button starts the download, so the switch is instant.
const loadTable = () => import("../table/Table");
const Table = lazy(() => loadTable().then((m) => ({ default: m.Table })));

export interface StageApi {
  fly: (center: [number, number], zoom: number, kind: "place" | "city") => void;
  fitBox: (b: [number, number, number, number]) => void;
  /** Fly to an address and return the area under it. */
  areaAt: (lon: number, lat: number) => Promise<string | null>;
}

type MapInst = InstanceType<Awaited<ReturnType<typeof import("@bludhaven/map").loadRentMap>>>;

const LANDING = { center: [-73.94, 40.7] as [number, number], zoom: 10.2 };
const BORO_NTA: Record<string, string> = { "36061": "MN", "36005": "BX", "36047": "BK", "36081": "QN", "36085": "SI" };
const TILE_KEY: Record<string, string> = { tract: "tract-2020", nta: "nta-2020", zip: "zip-2020" };

function whenQuiet(cb: () => void) {
  let t: ReturnType<typeof setTimeout>;
  const arm = () => {
    clearTimeout(t);
    t = setTimeout(done, 300);
  };
  const evs = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
  const done = () => {
    evs.forEach((e) => removeEventListener(e, arm, true));
    const ric = (globalThis as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
    if (ric) ric(cb, { timeout: 600 });
    else cb();
  };
  evs.forEach((e) => addEventListener(e, arm, { capture: true, passive: true }));
  arm();
  return () => {
    clearTimeout(t);
    evs.forEach((e) => removeEventListener(e, arm, true));
  };
}

export const Stage = forwardRef<StageApi, {
  boot: Boot; r: Resolved; fr: Frame | undefined; search: ViewSearch; selected: string | null;
  onSelect: (id: string | null, add?: boolean) => void; nav: Nav;
  focus?: Focus; inside?: Set<string>; highlight: Set<string> | null; listHover: string | null;
  places?: Places; onListHover: (id: string | null) => void; setFile?: SetFile; caption?: string; eventFrame?: EventFrame;
  /** Right-click on an area, in page coordinates: the Around menu. */
  onAround?: (a: { id: string; x: number; y: number }) => void;
}>(function Stage({ boot, r, fr, search, selected, onSelect, nav, focus, inside, highlight, listHover, places, onListHover, setFile, caption, eventFrame, onAround }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapInst | null>(null);
  const [ready, setReady] = useState(false);
  const [hover, setHover] = useState<{ id: string; name: string; x: number; y: number } | null>(null);
  const [inst, setInst] = useState({ zoom: LANDING.zoom, lat: LANDING.center[1], lon: LANDING.center[0], bearing: 0, pitch: 0, cursor: undefined as [number, number] | undefined });
  const geo = boot.datasets.geo!;
  const frRef = useRef(fr);
  frRef.current = fr;
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  const aroundRef = useRef(onAround);
  aroundRef.current = onAround;
  const navRef = useRef(nav);
  navRef.current = nav;
  const focusRef = useRef(focus);
  focusRef.current = focus;

  useImperativeHandle(ref, () => ({
    fly: (center, zoom, kind) => mapRef.current?.fly({ center, zoom: matchMedia("(max-width: 899.98px)").matches ? zoom - 0.8 : zoom }, kind),
    fitBox: (b) => (mapRef.current ? mapRef.current.fitBox(b) : (pendingBox.current = b)),
    areaAt: async (lon, lat) => (mapRef.current ? mapRef.current.areaAt(lon, lat) : null),
  }), []);
  const pendingBox = useRef<[number, number, number, number] | null>(null);

  // Create the map on idle after first paint.
  useEffect(() => {
    let dead = false;
    const stop = whenQuiet(async () => {
      const [RentMap, labels] = await Promise.all([import("@bludhaven/map").then((m) => m.loadRentMap()), loadLabels(geo)]);
      if (dead || !box.current) return;
      const origin = location.origin;
      const tl = (k: string) => {
        const x = geo.tiles![k]!;
        return { url: `${origin}/pub/${x.url}`, minzoom: x.minzoom, maxzoom: x.maxzoom };
      };
      const phone = matchMedia("(max-width: 899.98px)").matches;
      const z = search.z;
      const m = new RentMap({
        container: box.current,
        borough: tl("borough"),
        ...(geo.tiles!.basemap ? { basemap: tl("basemap") } : {}),
        layers: Object.fromEntries(Object.values(TILE_KEY).map((k) => [k, tl(k)])),
        active: TILE_KEY[r.info.level] ?? "tract-2020",
        labels,
        camera: z ? { center: [z.lon, z.lat], zoom: z.zoom, pitch: search.pitch ?? 0, bearing: search.bearing ?? 0 }
          : { center: LANDING.center, zoom: phone ? 9.35 : LANDING.zoom },
        reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
        onHover: setHover,
        onSelect: (id, add) => selectRef.current(id, add),
        onContext: (id, x, y) => {
          const b = box.current?.getBoundingClientRect();
          if (b) aroundRef.current?.({ id, x: b.left + x, y: b.top + y });
        },
        onMove: (mm) => setInst((s) => ({ ...s, ...mm })),
        onMoveEnd: (mm) => navRef.current({ z: { zoom: mm.zoom, lat: mm.lat, lon: mm.lon }, ...(mm.bearing ? { bearing: mm.bearing } : {}), ...(mm.pitch ? { pitch: mm.pitch } : {}) }),
      });
      mapRef.current = m;
      if (import.meta.env.DEV) (window as unknown as { __map: unknown }).__map = m;
      m.map.on("error", (e) => console.error("map", e.error?.message ?? e));
      await m.whenReady();
      if (dead) return;
      setReady(true);
      if (pendingBox.current) m.fitBox(pendingBox.current);
      else if (!z && focusRef.current?.bbox) m.fitBox(focusRef.current.bbox);
    });
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName ?? "").toLowerCase();
      if (tag === "input" || tag === "textarea") return;
      if (e.key === "[" || e.key === "]") mapRef.current?.rotateBy(e.key === "]" ? 15 : -15);
    };
    addEventListener("keydown", onKey);
    return () => {
      dead = true;
      stop();
      removeEventListener("keydown", onKey);
      mapRef.current?.destroy();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push the frame into feature-state. Instant: year scrubbing and play never animate.
  // When the question is about a dataset and not rent, that dataset colors the map instead.
  const F = eventFrame?.frame ?? fr;
  const dim = !eventFrame && search.layers.some((l) => l !== "rent" && l !== "boro");
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready) return;
    m.setActive(TILE_KEY[eventFrame?.level ?? r.info.level] ?? "tract-2020");
    m.setRamp(eventFrame ? (eventFrame.change ? palettes.dark.change : palettes.dark.count) : r.lens === "change" ? palettes.dark.change : palettes.dark.amount, dim);
    if (!F) return;
    const next = new Map<string, AreaState>();
    F.ids.forEach((id, i) => {
      const a = F.areas[i]!;
      const wm = (eventFrame ? !!eventFrame.change : r.lens === "change") && a.change != null && !a.clear;
      next.set(id, { k: a.k, wm, tc: a.top, h: eventFrame ? Math.min(420, Math.sqrt(a.value ?? 0) * 12) : heightOf(r.lens, a) });
    });
    m.setStates(next);
  }, [F, ready, r.lens, r.info.level, dim, eventFrame?.level, !!eventFrame?.change]);

  // An owner network (ADR 0013): its lots as rings sized by homes, framed. It takes the overlay's place.
  const [net, setNet] = useState<{ id: string; name: string; office: boolean; n: number } | null>(null);
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready) return;
    if (!search.net || !boot.root.datasets.owners) return setNet(null);
    let live = true;
    void (async () => {
      const ds = await loadManifest(boot.root, boot.datasets, "owners");
      const f = ds?.files?.networks ? await pubJson<NetworkFile>(`${ds.files.networks}${search.net}.json`).catch(() => null) : null;
      if (!live || !f) return;
      const pts = f.at.filter((p) => p[0] !== 0).map(([x, y, u]) => [x, y, Math.max(1, u)] as [number, number, number]);
      if (!pts.length) return;
      m.setOverlay(pts);
      m.rescaleOverlay(Math.max(...pts.map((p) => p[2])));
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      m.fitBox([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
      setNet({ id: f.id, name: f.name, office: !!f.office, n: f.n });
    })();
    return () => {
      live = false;
    };
  }, [search.net, ready]);

  // Overlay: one event dataset as rings at area centers, for the shown calendar year.
  const ovLayer = search.layers.find((l) => LAYER_INFO[l]?.overlay && boot.root.datasets[LAYER_INFO[l]!.dataset!]);
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready || search.net) return;
    if (!ovLayer || eventFrame) return m.setOverlay(null);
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
          : entry.level === "nta" ? (places.nta[id] ? ([places.nta[id]![2], places.nta[id]![3]] as [number, number]) : undefined)
          : places.tract[id] ? ([places.tract[id]![3], places.tract[id]![4]] as [number, number]) : undefined;
        if (c && vals[i] !== 65535) pts.push([c[0], c[1], vals[i]! * (entry.scale ?? 1)]);
      });
      m.setOverlay(pts);
      m.rescaleOverlay(Math.max(...pts.map((p) => p[2])));
    })();
    return () => {
      live = false;
    };
  }, [ovLayer, r.year, ready, !!eventFrame, search.net]);

  // Focus: dim everything outside the place and outline it.
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready || !fr) return;
    if (!inside) return m.setFocus(null, null);
    const lvl = r.info.level;
    // A joined view's lit set is already in the drawn level's ids (tracts, NTAs or ZIP codes).
    if (search.steps.some((st) => st.kind === "where"))
      return m.setFocus(inside, focus ? { source: focus.kind === "nta" ? "nta-2020" : "borough", ids: focus.kind === "nta" ? focus.ids : [focus.boroughId] } : null);
    if (!focus) return m.setFocus(lvl === "tract" ? inside : null, null);
    const ins = lvl === "tract" ? inside : lvl === "nta" ? new Set(focus.kind === "nta" ? focus.ids : fr.ids.filter((id) => BORO_NTA[focus.boroughId] === id.slice(0, 2))) : null;
    m.setFocus(ins, { source: focus.kind === "nta" ? "nta-2020" : "borough", ids: focus.kind === "nta" ? focus.ids : [focus.boroughId] });
  }, [focus?.id, inside, ready, fr, r.info.level, search.steps.length]);

  // A named set on the map (NYCHA developments): ice fill and outline, above the data.
  const setLayer = search.steps.some((st) => st.kind === "set" && st.set === "nycha") ? boot.datasets.nycha?.tiles?.nycha : undefined;
  // Only a set with nothing measured yet is drawn neutral; a join step still colors its primary.
  // An owner network on the map is the question, so the rent colors step back too.
  const neutral = (search.steps.some((st) => st.kind === "set") && !search.steps.some((st) => st.kind === "measure")) || !!search.net;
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

  const netCaption = net && search.net === net.id
    ? `Rings: the ${net.n.toLocaleString("en-US")} lots of the owner network ${net.office ? `at ${prettyAddress(net.name)}` : `around ${prettyOwner(net.name)}`}, sized by homes.`
    : undefined;
  const cap = netCaption ?? caption;
  return (
    <main {...stylex.props(s.stage)}>
      {cap ? (
        <p {...stylex.props(s.caption)} aria-live="polite" title={cap}>
          {cap}
          {netCaption ? <> <a href={`/o/${net!.id}`} {...stylex.props(s.capA)}>Every lot</a> · <button type="button" onClick={() => nav({ net: undefined }, { push: true })} {...stylex.props(s.capB)}>Clear</button></> : null}
        </p>
      ) : null}
      <div ref={box} {...stylex.props(s.map, cap ? s.mapUnderCaption : null)} role="application"
        aria-label="Map of New York City. The dossier and the table give the same values." />
      {!ready && search.view !== "table" ? <div {...stylex.props(s.drawing)} aria-hidden="true">Drawing map…</div> : null}
      {search.view === "table" && fr ? (
        <Suspense fallback={null}>
          <Table r={r} fr={fr} places={places} inside={inside} selected={selected} onSelect={(id) => onSelect(id)} onHover={onListHover} />
        </Suspense>
      ) : null}
      {hover && hover.id.startsWith("nycha:") ? (
        <div {...stylex.props(s.tip)} style={{ left: hover.x, top: hover.y }} role="presentation">
          <div {...stylex.props(s.tipA)}>{titleCase(hover.name)}</div>
          <div {...stylex.props(s.tipB)}>
            NYCHA development
            {(() => {
              const it = setFile?.items[hover.id.slice(6)];
              return it ? <>{it[2] != null ? ` · ${it[2].toLocaleString("en-US")} apartments` : ""}{it[4] != null ? ` · NYCHA rent ${usd(it[4])}` : ""}</> : null;
            })()}
          </div>
        </div>
      ) : hover && ha ? (
        <div {...stylex.props(s.tip)} style={{ left: hover.x, top: hover.y }} role="presentation">
          <div {...stylex.props(s.tipA)}>{hover.name}</div>
          <div {...stylex.props(s.tipB)}>
            {eventFrame ? (
              <>{ha.value == null ? "No data" : `${count(ha.value)} ${LAYER_INFO[eventFrame.dataset]?.name.toLowerCase() ?? ""}`}, {eventFrame.period}</>
            ) : r.lens === "amount" ? (
              ha.value == null ? "No estimate" : <>{usd(ha.value, ha.moe)}{ha.top ? "+" : ""} a month{ha.moe != null ? `, ${moeUsd(ha.moe, ha.value)}` : ""}, {per(r.year)}</>
            ) : ha.change == null ? (
              ha.top ? "Top-coded, so change can't be measured" : "No estimate for both years"
            ) : (
              <>{pct(ha.change)} since {per(r.from)}, after inflation{ha.clear ? "" : ", within margin of error"}</>
            )}
          </div>
        </div>
      ) : null}
      <div {...stylex.props(s.strip)}>
        <div {...stylex.props(s.mode)} role="group" aria-label="View as">
          {(["map", "table"] as const).map((v) => (
            <button key={v} type="button" title={v === "map" ? "Show the map" : "Show every area as a sortable table"} aria-pressed={search.view === v || (v === "map" && search.view === "chart")}
              onPointerEnter={v === "table" ? () => void loadTable() : undefined} onFocus={v === "table" ? () => void loadTable() : undefined}
              onClick={() => nav({ view: v }, { push: true })} {...stylex.props(s.modeBtn, (search.view === v) && s.modeOn)}>
              {v === "map" ? "Map" : "Table"}
            </button>
          ))}
        </div>
        <div {...stylex.props(s.scale)}>
          <div {...stylex.props(s.bar)} style={{ width: Math.round(sc / mpp) }} />
          {sc >= 1000 ? `${sc / 1000} km` : `${sc} m`}
        </div>
        <div {...stylex.props(s.ro)}>
          {inst.cursor ? "Cursor" : "Center"} {lat.toFixed(4)}° N, {Math.abs(lon).toFixed(4)}° W
        </div>
        <span {...stylex.props(s.sp)} />
        {geo.tiles?.basemap ? <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" {...stylex.props(s.attr)}>© OpenStreetMap</a> : null}
        <div {...stylex.props(s.compass)}>
          <span {...stylex.props(s.brg)}>N {bearing}° · tilt {Math.round(inst.pitch)}°</span>
          <button type="button" aria-label="Compass. Click to face north. Shortcuts: [ and ] rotate." title="Click to face north · [ and ] rotate · right-drag to tilt" {...stylex.props(s.cmp)}
            onClick={() => mapRef.current?.north()}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style={{ transform: `rotate(${-bearing}deg)` }}>
              <circle cx="8" cy="8" r="7.5" fill="none" stroke={palettes.dark.noDataHatch} />
              <path d="M8 2 10 8H6z" fill={palettes.dark.hover} />
              <path d="M8 14 6 8h4z" fill={palettes.dark.noDataHatch} />
            </svg>
          </button>
        </div>
        <div {...stylex.props(s.mode)} role="group" aria-label="View">
          {[false, true].map((rel) => (
            <button key={String(rel)} type="button" aria-pressed={search.relief === rel} title={rel ? "3D: each tract rises by its value" : "Flat map"} onClick={() => nav({ relief: rel }, { push: true })}
              {...stylex.props(s.modeBtn, search.relief === rel && s.modeOn)}>
              {rel ? "3D" : "Flat"}
            </button>
          ))}
        </div>
      </div>
    </main>
  );
});

const s = stylex.create({
  // The stage clips everything the map draws, DOM labels included, so nothing ever sits on a panel.
  stage: { gridArea: "stage", position: "relative", minWidth: 0, minHeight: 0, backgroundColor: color.void, overflow: "hidden", contain: "paint", isolation: "isolate" },
  map: { overflow: "hidden", position: "absolute", top: 0, left: 0, right: 0, bottom: { default: layout.strip, [media.phone]: layout.stripTouch } },
  caption: {
    position: "absolute", top: 0, left: 0, right: 0, zIndex: 4, margin: 0, height: "30px", lineHeight: "30px",
    paddingInline: "14px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontSize: t.sm, color: color.fg2, backgroundColor: color.panel, borderBottom: `1px solid ${color.rule}`,
  },
  mapUnderCaption: { top: "30px" },
  capA: { color: color.fg, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
  capB: { backgroundColor: "transparent", borderWidth: 0, borderStyle: "none", padding: 0, color: color.fg, fontSize: "inherit", cursor: "pointer", textDecoration: "underline",
    textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
  drawing: {
    position: "absolute", left: "50%", top: "45%", transform: "translate(-50%,-50%)", fontSize: t.sm, color: color.fg3,
    pointerEvents: "none",
  },
  tip: {
    position: "absolute", zIndex: 5, pointerEvents: "none", transform: "translate(14px,14px)", backgroundColor: color.panel,
    border: `1px solid ${color.rule2}`, paddingBlock: "7px", paddingInline: "10px", minWidth: "190px", maxWidth: "320px",
  },
  tipA: { fontWeight: t.w500 },
  tipB: { fontSize: t.sm, color: color.fg2, marginTop: "2px", fontVariantNumeric: "tabular-nums" },
  strip: {
    position: "absolute", left: 0, right: 0, bottom: 0, height: { default: layout.strip, [media.phone]: layout.stripTouch },
    display: "flex", alignItems: "center", gap: { default: "20px", [media.narrow]: "12px", [media.phone]: "12px" }, paddingInline: { default: "14px", [media.phone]: "16px 4px" },
    borderTop: `1px solid ${color.rule}`, backgroundColor: color.panel, fontSize: t.sm, fontVariantNumeric: "tabular-nums",
    color: color.fg2, zIndex: 3, whiteSpace: "nowrap",
  },
  scale: { display: { default: "flex", [media.phone]: "none" }, alignItems: "center", gap: "8px" },
  bar: { height: "5px", border: `1px solid ${color.fg3}`, borderTopWidth: 0 },
  ro: { color: color.fg3, minWidth: "17ch", display: { default: "block", [media.narrow]: "none" } },
  brg: { display: { default: "inline", [media.narrow]: "none" } },
  sp: { flex: 1 },
  attr: { color: color.fg3, textDecoration: "none", ":hover": { color: color.fg2 } },
  compass: { display: { default: "flex", [media.phone]: "none" }, alignItems: "center", gap: "8px" },
  // Instruments read as controls: a 1 px frame, the chosen side filled, labels at body contrast.
  cmp: { border: `1px solid ${color.rule2}`, backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    padding: 0, width: layout.hit, height: layout.hit, display: "grid", placeItems: "center", color: color.fg,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  mode: { display: "flex", gap: 0, border: `1px solid ${color.rule2}` },
  modeBtn: {
    borderWidth: 0, backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    paddingInline: { default: "10px", [media.phone]: "12px" }, paddingBlock: 0, minHeight: { default: "22px", [media.phone]: layout.touch },
    fontSize: t.sm, color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    transitionProperty: "transform", transitionDuration: motion.press, transitionTimingFunction: motion.easeOut,
    transform: { default: null, ":active:not(:focus-visible)": "scale(0.97)" },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  modeOn: { color: { default: color.fg, [media.hover]: { default: color.fg, ":hover": color.fg } }, backgroundColor: { default: color.rule2, [media.hover]: { default: color.rule2, ":hover": color.rule2 } } },
});
