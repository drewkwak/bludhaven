// The Skyline (ADR 0027): beside the guide, the city tilts back and shows one measure by ZIP
// code, drawn the way it reads best (skylineData LENSES): 311, noise and heat complaints rise as
// columns of light; crime, shootings and rats are dots; rent is a flat
// surface of tiles. A compact switch picks the measure. The map picture is the same one the
// first view already draws (neutral), so the only extra cost is one small cube. The columns rise
// once, busiest first; with reduced motion they are simply there. The busiest ZIPs are listed,
// and each one asks its question. The city can be turned and tilted (drag), zoomed (wheel or
// pinch-free +/- keys) and reset (double-click); a column names its ZIP on hover and asks on click.
import * as stylex from "@stylexjs/stylex";
import { useGlide, useSlide } from "@bludhaven/ui";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { MOTION_MS } from "@bludhaven/ui/tokens/motion.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { mark311 } from "../../lib/pill311";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Boot } from "../../lib/boot";
import { useAsync, type Places } from "../../lib/data";
import { intlLocale } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";
import { sideways } from "../../lib/swipe";
import { RUN_EVENT } from "../brief/Brief";
import { offsetOf } from "../poster/geometry";
import { BlockMarks, usePlaced } from "./BlockMarks";
import { BlockRead } from "./BlockRead";
import { KINDS, MEASURES, loadBlocks, placeOf, type Block, type Measure } from "./blocks";
import { LENSES, isBlockForm, loadSkyline, perDot, type Column, type Lens, type SkylineData } from "./skylineData";
import { SHORES, fitCity, type Point } from "./fitCity";
import { planeAt } from "./tiltHit";

/** The tallest column, in CSS pixels before the tilt. */
const TALL = 300;
/** The tallest tower on a short stage, where the readout sits close above the city. */
const TALL_COMPACT = 170;
const ROWS = 6;
/** The city-wide card shows on a stage at least this wide and tall; on a smaller one the figure is a line under the switcher. */
export const CARD_MIN_W = 940;
export const CARD_MIN_H = 860;
/** Below this height the readout keeps to its headline and its choices, so the city has the room. */
const FULL_READ_H = 860;
/** The biggest and smallest the whole city is drawn to fit the stage. */
const ZOOM = { most: 1.1, least: 0.36 };
/** The city moves left by this share of the stage while the card is open, so the card sits over the ocean. */
const CARD_SHIFT = 0.04;
/** And a little smaller, so the Rockaways clear the card on a 1440 × 900 screen. */
const CARD_ZOOM = 0.93;
const CARD_KEY = "skyline.card";
/** Complaint city: the busiest cells rise as towers; the rest lie flat on the canvas. */
const TOWERS = 360;
/** How many of the tallest towers the city's fit makes room for: the rest are far lower. */
const FIT_TOWERS = 40;
/** Plane pixels from the pointer to a cell that still counts as under it. */
const REACH = 7;
const pct = (a: number, b: number) => Math.round((b / a - 1) * 100);
const signed = (n: number) => (n > 0 ? `+${n}%` : `${n}%`);
const fmt = (n: number) => n.toLocaleString(intlLocale());
/** A noun opening a sentence: "Shootings in 177 ZIP codes." */
// Figures already read, by lens and by block form and measure, for the life of the page.
const SKY = new Map<string, SkylineData>();
const BLOCKS = new Map<string, Awaited<ReturnType<typeof loadBlocks>>>();
type BootLike = { root: Parameters<typeof loadSkyline>[0]; datasets: Parameters<typeof loadSkyline>[1] };
const skyRead = (boot: BootLike, places: Parameters<typeof loadSkyline>[2], lens: Lens) =>
  SKY.has(lens.id) ? Promise.resolve(SKY.get(lens.id)) : loadSkyline(boot.root, boot.datasets, places, lens).then((d) => {
    if (d) SKY.set(lens.id, d);
    return d;
  });
const blockRead = (boot: BootLike, form: Parameters<typeof loadBlocks>[2], measure: Measure) => {
  const k = `${form}:${measure.cat}`;
  return BLOCKS.has(k) ? Promise.resolve(BLOCKS.get(k)) : loadBlocks(boot.root, boot.datasets, form, measure).then((b) => {
    if (b) BLOCKS.set(k, b);
    return b;
  });
};
const cap = (s: string) => `${s[0]?.toUpperCase() ?? ""}${s.slice(1)}`;
// The census tops rent out at $3,501 ("$3,500 or more").
/**
 * One citywide rent: the census median for all renter households, the figure Explore and the city
 * summary quote, not the middle ZIP code's median (three "typical rents" on three screens; Dec 7).
 */
function cityRentOf(boot: Pick<Boot, "datasets">): { v: number; year: number } | null {
  const h = boot.datasets.rent?.headline as { latest?: number; city?: { years: number[]; "real-all"?: number[] } } | undefined;
  if (h?.city == null || h.latest == null) return null;
  const v = h.city["real-all"]?.[h.city.years.indexOf(h.latest)];
  return v != null && v > 0 ? { v, year: h.latest } : null;
}
const money = (n: number) => (n >= 3501 ? "$3,500+" : `$${fmt(Math.round(n))}`);
const valueOf = (d: SkylineData, n: number) => (d.lens.money ? money(n) : fmt(n));
/** A neighborhood's first name of the ones the city joins with hyphens, so the list reads whole: "Financial District". */
const shortName = (n: string) => n.split(/-(?=[A-Z])/)[0]!.replace(/\s*\(.*\)$/, "");

/** A small, fixed scatter for a ZIP's dots: the same every render, denser where there are more. */
function scatter(zip: string, n: number): [number, number][] {
  let h = 2166136261;
  for (const ch of zip) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
  const r = 4 + 3 * Math.sqrt(n);
  return Array.from({ length: n }, () => {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r;
    return [Math.cos(a) * d, Math.sin(a) * d];
  });
}

export function Skyline({
  boot,
  places,
  center,
  zoom,
  children,
}: {
  boot: Boot;
  places: Places | undefined;
  center: readonly [number, number];
  zoom: number;
  children: ReactNode;
}) {
  const lenses = LENSES.filter((l) => boot.root.datasets[l.dataset]);
  const lensGlide = useGlide("div", true);
  const lensSlide = useSlide();
  const [lensId, setLens] = useState(lenses[0]?.id ?? "311");
  const lens: Lens = lenses.find((l) => l.id === lensId) ?? LENSES[0]!;
  const block = isBlockForm(lens.form) ? lens.form : null;
  const [measure, setMeasure] = useState<Measure>(MEASURES[0]!);
  const [kindOn, setKindOn] = useState<number | null>(null);
  // Each tab's figures are kept once read, and a tab starts reading when the pointer or focus reaches
  // it, so a click swaps the card in one frame instead of showing the old tab and then the new one.
  const warm = (l: Lens) => {
    if (isBlockForm(l.form)) void blockRead(boot, l.form, MEASURES[0]!);
    else if (places) void skyRead(boot, places, l);
  };
  const loaded = useAsync(places && !block ? () => skyRead(boot, places, lens) : null, [!!places, lens.id]).data;
  const data = (!block && SKY.get(lens.id)) || loaded;
  const loadedB = useAsync(block ? () => blockRead(boot, block, measure) : null, [block, measure.cat]).data;
  const blocks = (block && BLOCKS.get(`${block}:${measure.cat}`)) || loadedB;
  const shown = blocks && blocks.form === block ? blocks : undefined;
  // A tab read for the first time keeps the card at its last height until its figures arrive, rather
  // than collapsing to the tab strip and growing back.
  const pending = block ? !shown : !data || data.lens.id !== lens.id;
  const readBox = useRef<HTMLDivElement>(null);
  const heldH = useRef(0);
  useLayoutEffect(() => {
    if (!pending && readBox.current) heldH.current = readBox.current.offsetHeight;
  });
  const placed = usePlaced(shown, center, zoom);
  const [hotBlock, setHotBlock] = useState<{ i: number; x: number; y: number; flip: boolean } | null>(null);
  const hotB: Block | undefined = hotBlock ? shown?.blocks[hotBlock.i] : undefined;
  const hotPlace = useMemo(() => (hotB && places ? placeOf(places, hotB.lon, hotB.lat) : undefined), [hotB, places]);
  // The cells under the pointer, found on a coarse grid so a move doesn't scan ten thousand.
  const grid = useMemo(() => {
    const g = new Map<string, number[]>();
    placed.forEach((p, i) => {
      const k = `${Math.floor(p.x / REACH)},${Math.floor(p.y / REACH)}`;
      const l = g.get(k);
      if (l) l.push(i);
      else g.set(k, [i]);
    });
    return g;
  }, [placed]);
  const plane = useRef<HTMLDivElement>(null);
  const floor = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const entered = useRef(false);
  const max = data?.columns[0]?.count ?? 1;
  const min = data?.columns[data.columns.length - 1]?.count ?? 0;
  const per = data?.lens.form === "dots" ? perDot(data.total) : 1;
  const view = useRef({ ...HOME });
  // A narrow stage gets a smaller city, so the whole city fits beside the guide.
  // There the readout covers the top of the stage, so the city also sits lower.
  // On a big stage the city-wide figure and the busiest ZIP codes sit in a card over the ocean, bottom
  // right, with the city moved left to make room; it can be hidden, and stays hidden on this browser.
  const [roomy, setRoomy] = useState(false);
  const [compact, setCompact] = useState(false);
  const tall = compact ? TALL_COMPACT : TALL;
  const [shut, setShut] = useState(() => {
    try {
      return typeof localStorage !== "undefined" && localStorage.getItem(CARD_KEY) === "shut";
    } catch {
      return false;
    }
  });
  // The block views carry their own readout at the top, so the city keeps the whole stage.
  const card = roomy && !shut && !block;
  const shutCard = (v: boolean) => {
    setShut(v);
    try {
      if (v) localStorage.setItem(CARD_KEY, "shut");
      else localStorage.removeItem(CARD_KEY);
    } catch {
      // Private windows may refuse storage; the choice then lasts this visit.
    }
  };
  useEffect(() => {
    const el = scene.current;
    if (!el) return;
    const fit = () => {
      setRoomy(el.clientWidth >= CARD_MIN_W && el.clientHeight >= CARD_MIN_H);
      setCompact(el.clientHeight < FULL_READ_H);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const shore = useMemo(() => SHORES.map(([lon, lat]) => offsetOf(lon, lat, center, zoom)), [center, zoom]);
  // The tops of the tallest towers have to stay clear too, or they rise behind the readout.
  const reach = useMemo((): readonly Point[] => {
    if (shown?.form !== "city") return shore;
    const most = shown.blocks[0]?.n ?? 1;
    const tops = placed.slice(0, FIT_TOWERS).map((at, i): Point => [at.x, at.y, ((shown.blocks[i]?.n ?? 0) / most) * tall]);
    return [...shore, ...tops];
  }, [shore, shown, placed, tall]);
  const home = useCallback((): View => {
    const el = scene.current;
    const w = el?.clientWidth ?? 960, h = el?.clientHeight ?? 800;
    if (el) {
      // The whole city, clear of what is laid over the stage right now: the readout, the key, the card.
      const at = el.getBoundingClientRect();
      const covers = [...el.querySelectorAll("[data-ui]")].map((x) => {
        const r = x.getBoundingClientRect();
        return { left: r.left - at.left, top: r.top - at.top, right: r.right - at.left, bottom: r.bottom - at.top };
      });
      const got = fitCity({ w, h, d: PERSPECTIVE, ox: 0.5, oy: 0.55, tilt: HOME.tilt, spin: HOME.spin }, reach, covers, ZOOM);
      if (got) return { ...HOME, ...got };
    }
    const zoom = HOME.zoom * clamp(w / 960, 0.5, 1) * (card ? CARD_ZOOM : 1);
    return { ...HOME, zoom, dy: w < 760 ? Math.round(h * 0.12) : 0, dx: card ? -Math.round(w * CARD_SHIFT) : 0 };
  }, [card, reach]);
  const [topOpen, setTopOpen] = useState(false);
  const [hot, setHot] = useState<{ zip: string; x: number; y: number; flip: boolean } | null>(null);
  const paintMarks = useRef<(() => void) | null>(null);
  const stage = useMemo(() => ({ plane, d: PERSPECTIVE, ox: 0.5, oy: 0.55 }), []);
  // The browser keeps drawing a tilted layer at the scale it first drew it, so after a zoom the land
  // would stay soft. Once the view settles, the ground is drawn again at its new scale.
  const settle = useRef(0);
  const draw = useCallback(() => {
    for (const el of [plane.current, floor.current]) if (el) el.style.transform = tiltOf(view.current);
    paintMarks.current?.();
    clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      // A paint change on the picture (an opacity it can't show) makes the browser draw it again.
      const el = ground.current?.firstElementChild as HTMLElement | null | undefined;
      if (el) el.style.opacity = el.style.opacity === "0.999" ? "0.998" : "0.999";
    }, MOTION_MS.fade * 4);
  }, []);
  useEffect(() => () => clearTimeout(settle.current), []);

  // The stage, the readout or the key changed size: the city is fitted again, unless the reader has
  // turned or zoomed it. An opened list covers the city on purpose, so it doesn't push it away.
  const moved = useRef(false);
  const refit = useRef(() => {});
  refit.current = () => {
    if (moved.current || topOpen) return;
    view.current = home();
    draw();
  };
  const read = !!data || !!shown;
  useLayoutEffect(() => {
    const el = scene.current;
    if (!el) return;
    const ro = new ResizeObserver(() => refit.current());
    ro.observe(el);
    for (const x of el.querySelectorAll("[data-ui]")) ro.observe(x);
    return () => ro.disconnect();
  }, [read, card]);

  // Drag turns (sideways) and tilts (up and down); the wheel zooms; a double-click goes back.
  useEffect(() => {
    const el = scene.current;
    if (!el) return;
    if (!moved.current) view.current = home();
    draw();
    let from: { x: number; y: number; v: View; id: number } | null = null;
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("[data-ui]")) return;
      from = { x: e.clientX, y: e.clientY, v: { ...view.current }, id: e.pointerId };
    };
    const move = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id) return;
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      if (Math.abs(dx) + Math.abs(dy) > 3 && !el.hasPointerCapture(e.pointerId)) {
        el.setPointerCapture(e.pointerId);
        el.dataset.drag = "";
        moved.current = true;
      }
      view.current = { ...from.v, spin: from.v.spin + dx * 0.3, tilt: clamp(from.v.tilt - dy * 0.25, 0, 72) };
      draw();
    };
    const up = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id) return;
      from = null;
      // The click that ends a drag asks nothing.
      if (el.hasPointerCapture(e.pointerId)) setTimeout(() => delete el.dataset.drag, 0);
    };
    const wheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest("[data-ui]")) return;
      // A sideways two-finger swipe is the browser's Back: leave it alone.
      if (sideways(e)) return;
      e.preventDefault();
      moved.current = true;
      view.current = { ...view.current, zoom: clamp(view.current.zoom * Math.exp(-e.deltaY * 0.0015), ZOOM.least, 2.4) };
      draw();
    };
    const reset = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest("[data-ui]")) return;
      moved.current = false;
      view.current = home();
      draw();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("dblclick", reset);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("dblclick", reset);
    };
  }, [draw, home]);

  // The first time, the city tilts back; each measure then comes in: columns rise, busiest first,
  // and flat marks grow in from their centers.
  useEffect(() => {
    const el = plane.current;
    if (!el || !data || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const first = !entered.current;
    entered.current = true;
    if (first)
      for (const p of [el, floor.current])
        p?.animate([{ transform: tiltOf({ ...view.current, tilt: 0, spin: 0 }) }, { transform: tiltOf(view.current) }], {
          duration: MOTION_MS.city,
          easing: "cubic-bezier(0.23, 1, 0.32, 1)",
          fill: "backwards",
        });
    const start = first ? MOTION_MS.city * 0.6 : 0;
    const marks = el.querySelectorAll<HTMLElement>("[data-beam], [data-mark]");
    marks.forEach((b, i) =>
      b.animate(
        b.dataset.beam !== undefined
          ? [{ transform: "rotateX(-90deg) scaleY(0)" }, { transform: "rotateX(-90deg) scaleY(1)" }]
          : [{ scale: 0, opacity: 0 }, { scale: 1 }],
        {
          duration: MOTION_MS.rise,
          delay: start + (i / marks.length) * MOTION_MS.rise,
          easing: "cubic-bezier(0.23, 1, 0.32, 1)",
          fill: "backwards",
        },
      ),
    );
  }, [data, shown]);

  // On a block view the pointer finds its cell through the tilt (tiltHit), since one canvas
  // holds them all.
  const findBlock = (e: React.PointerEvent) => {
    const el = scene.current;
    if (!el || !shown || el.dataset.drag !== undefined) return;
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const at = planeAt({ transform: tiltOf(view.current), w: r.width, h: r.height, d: PERSPECTIVE, ox: 0.5, oy: 0.55 }, x, y);
    let best = -1, bd = REACH * REACH;
    if (at) {
      const gx = Math.floor(at[0] / REACH), gy = Math.floor(at[1] / REACH);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (const k of grid.get(`${gx + i},${gy + j}`) ?? []) {
            const p = placed[k]!, d = (p.x - at[0]) ** 2 + (p.y - at[1]) ** 2;
            if (d < bd && (kindOn === null || shown.blocks[k]!.kind === kindOn)) {
              bd = d;
              best = k;
            }
          }
    }
    setHotBlock(best < 0 ? null : { i: best, x, y, flip: x > r.width / 2 });
  };
  const askBlock = () => {
    if (!hotB || !hotPlace?.zip || scene.current?.dataset.drag !== undefined) return;
    const noun = shown?.form === "changed" ? shown.measure?.noun ?? "311 requests" : "311 requests";
    dispatchEvent(new CustomEvent(RUN_EVENT, { detail: `${noun} in ${hotPlace.zip}` }));
  };

  const ask = (zip: string) => {
    if (scene.current?.dataset.drag !== undefined) return;
    dispatchEvent(new CustomEvent(RUN_EVENT, { detail: lens.ask(zip) }));
  };
  const point = (zip: string) => (e: React.PointerEvent) => {
    const r = scene.current?.getBoundingClientRect();
    // Past the middle the card opens to the left of the pointer, so it never runs off the edge.
    if (r && scene.current?.dataset.drag === undefined)
      setHot({ zip, x: e.clientX - r.left, y: e.clientY - r.top, flip: e.clientX - r.left > r.width / 2 });
  };
  const hit = (zip: string) => ({
    onPointerEnter: point(zip),
    onPointerMove: point(zip),
    onPointerLeave: () => setHot(null),
    onClick: () => ask(zip),
  });
  const hotCol = hot ? data?.columns.find((c) => c.zip === hot.zip) : undefined;
  const rank = hotCol && data ? data.columns.indexOf(hotCol) + 1 : 0;
  const when = !data ? "" : data.period ? msg.side_city_when_census({ period: data.period }) : data.through ? msg.side_city_when_through({ through: data.through, year: data.year }) : String(data.year);
  const median = data?.columns[Math.floor(data.columns.length / 2)]?.count ?? 0;
  const cityRent = cityRentOf(boot);
  const zipN = data?.columns.length ?? 0;
  const rentV = money(cityRent?.v ?? median);
  const rentRead = cityRent ? msg.side_city_read_rent_city({ year: String(cityRent.year) }) : msg.side_city_read_rent({ n: zipN });
  const rentCardHead = cityRent ? msg.side_city_card_rent_city() : msg.side_city_card_rent();
  const rentCardLine = cityRent ? msg.side_city_card_rent_line_city({ year: String(cityRent.year) }) : msg.side_city_card_rent_line({ n: zipN });

  const mark = (c: Column) => {
    const m = hot ? (hot.zip === c.zip ? s.hot : s.dim) : null;
    const form = data!.lens.form;
    if (form === "dots") {
      const n = Math.round(c.count / per);
      return (
        <>
          <span data-mark="" {...stylex.props(s.dots)}>
            {scatter(c.zip, n).map(([x, y], i) => (
              <i key={i} {...stylex.props(s.dot, data!.lens.id === "rats" ? s.dotRat : data!.lens.id === "crime" ? s.dotCrime : s.dotShot, m)} style={{ left: `${x}px`, top: `${y}px` }} />
            ))}
          </span>
          {n > 0 ? <i {...stylex.props(s.hit)} {...hit(c.zip)} /> : null}
        </>
      );
    }
    const k = max > min ? (c.count - min) / (max - min) : 1;
    return <i data-mark="" {...stylex.props(s.tile, m)} style={{ opacity: 0.12 + 0.88 * k }} {...hit(c.zip)} />;
  };

  const keyWords = shown
    ? shown.form === "changed"
      ? msg.side_city_key_changed({ from: shown.from ?? "", year: shown.year })
      : shown.form === "signature"
        ? msg.side_city_key_signature({ year: shown.year })
        : msg.side_city_key_city({ towers: fmt(TOWERS), n: fmt(shown.blocks[0]?.n ?? 0) })
    : !data
    ? ""
    : data.lens.form === "dots"
          ? per === 1
            ? msg.side_city_key_each({ n: fmt(data.total), noun: data.lens.noun })
            : msg.side_city_key_every({ per: fmt(per), noun: data.lens.noun })
          : msg.side_city_key_rent({ min: money(min), max: money(max) });

  return (
    <div
      ref={scene}
      {...stylex.props(s.scene)}
      onPointerMove={shown ? findBlock : undefined}
      onPointerLeave={() => setHotBlock(null)}
      onClick={shown ? askBlock : undefined}
    >
      {/* The ground and the marks are two planes turned the same way: the ground's filter would
          flatten a shared 3D plane and lay the columns down. */}
      <div ref={floor} {...stylex.props(s.plane, s.floor)}>
        <div ref={ground} {...stylex.props(s.ground)}>{children}</div>
      </div>
      {shown ? (
        <BlockMarks
          blocks={shown}
          placed={placed}
          kindOn={kindOn}
          hot={hotBlock?.i ?? null}
          skip={shown.form === "city" ? TOWERS : 0}
          stage={stage}
          paintRef={paintMarks}
          enter
        />
      ) : null}
      <div ref={plane} {...stylex.props(s.plane)} aria-hidden="true">
        {shown?.form === "city"
          ? shown.blocks.slice(0, TOWERS).map((b, i) => {
              const k = b.n / (shown.blocks[0]?.n || 1);
              const m = hotBlock && hotBlock.i < TOWERS ? (hotBlock.i === i ? s.hot : s.dim) : null;
              return (
                <span key={i} {...stylex.props(s.col)} style={{ left: `calc(50% + ${placed[i]!.x}px)`, top: `calc(50% + ${placed[i]!.y}px)` }}>
                  <i {...stylex.props(s.foot, s.footSmall, m)} style={{ opacity: 0.25 + 0.5 * k }} />
                  {/* Opacity or a filter on the beam itself would flatten its 3D, so only the line dims. */}
                  <i data-beam="" {...stylex.props(s.beam)} style={{ height: `${Math.max(3, Math.round(k * tall))}px` }}>
                    <i {...stylex.props(s.line, m)} style={{ opacity: 0.35 + 0.65 * k }} />
                  </i>
                </span>
              );
            })
          : null}
        {data?.columns.map((c) => {
          const [dx, dy] = offsetOf(c.lon, c.lat, center, zoom);
          return (
            <span key={c.zip} {...stylex.props(s.col)} style={{ left: `calc(50% + ${dx}px)`, top: `calc(50% + ${dy}px)` }}>
              {mark(c)}
            </span>
          );
        })}
      </div>

      <i aria-hidden="true" {...stylex.props(s.br, s.tl)} />
      <i aria-hidden="true" {...stylex.props(s.br, s.tr)} />
      <i aria-hidden="true" {...stylex.props(s.br, s.bl)} />
      <i aria-hidden="true" {...stylex.props(s.br, s.brr)} />

      {hotBlock && hotB && shown ? (
        <p role="status" {...stylex.props(s.tip, hotBlock.flip && s.tipFlip)} style={{ left: `${hotBlock.x}px`, top: `${hotBlock.y}px` }}>
          <b {...stylex.props(s.tipH)}>
            {hotPlace?.near}
            {hotPlace?.zip ? ` · ${hotPlace.zip}` : ""}
          </b>
          <span {...stylex.props(s.tipV)}>
            {shown.form === "changed"
              ? msg.side_city_tip_changed({ was: fmt(hotB.was ?? 0), from: shown.from ?? "", n: fmt(hotB.n), year: shown.year })
              : shown.form === "signature"
                ? msg.side_city_tip_kind({ kind: KINDS[hotB.kind ?? 0]!.label, top: fmt(hotB.top ?? 0), n: fmt(hotB.n) })
                : msg.side_city_tip_requests({ n: hotB.n, year: shown.year })}
          </span>
          <span {...stylex.props(s.tipS)}>
            {shown.form === "changed" && hotB.was ? `${signed(pct(hotB.was, hotB.n))} · ` : ""}
            {shown.form === "city" ? `${msg.side_city_tip_busiest({ rank: hotBlock.i + 1, n: fmt(shown.blocks.length) })} · ` : ""}
            {msg.side_city_tip_ask()}
          </span>
        </p>
      ) : null}

      {hot && hotCol && data ? (
        <p role="status" {...stylex.props(s.tip, hot.flip && s.tipFlip)} style={{ left: `${hot.x}px`, top: `${hot.y}px` }}>
          <b {...stylex.props(s.tipH)}>
            {hotCol.zip} · {hotCol.near}
          </b>
          <span {...stylex.props(s.tipV)}>
            {data.lens.money
              ? msg.side_city_tip_rent({ money: money(hotCol.count) })
              : mark311(msg.side_city_tip_count({ n: fmt(hotCol.count), noun: data.lens.noun }))}
          </span>
          <span {...stylex.props(s.tipS)}>
            {data.lens.money
              ? hotCol?.capped
                ? msg.side_city_tip_capped()
                : rank === 1
                  ? msg.side_city_tip_highest_zip()
                  : msg.side_city_tip_highest({ rank, n: data.columns.length })
              : rank === 1
                ? msg.side_city_tip_most_zip()
                : msg.side_city_tip_most({ rank, n: data.columns.length })}{" "}
            · {msg.side_city_tip_ask()}
          </span>
        </p>
      ) : null}

      <div data-ui="" {...stylex.props(s.top)}>
        {lenses.length > 1 ? (
          <div role="radiogroup" aria-label={msg.side_city_lenses()} {...lensGlide.on} ref={(el) => { lensGlide.on.ref(el); lensSlide.ref(el); }} {...stylex.props(s.lenses, lensGlide.box)}>
            {lensGlide.layer}
            {lensSlide.mark}
            {lenses.map((l) => (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={l.id === lens.id}
                onClick={() => {
                  setHot(null);
                  setHotBlock(null);
                  setKindOn(null);
                  setTopOpen(false);
                  setLens(l.id);
                }}
                data-glide=""
                onPointerEnter={() => warm(l)}
                onFocus={() => warm(l)}
                {...stylex.props(s.lens, l.id === lens.id && s.lensOn)}
              >
                {l.label}
              </button>
            ))}
          </div>
        ) : null}
        <div ref={readBox} {...stylex.props(s.readBox)} style={pending && heldH.current ? { minHeight: `${heldH.current}px` } : undefined}>
        {shown ? <BlockRead blocks={shown} compact={compact} kindOn={kindOn} setKindOn={setKindOn} setMeasure={setMeasure} topOpen={topOpen} setTopOpen={setTopOpen} places={places} /> : null}
        {data && !block ? (
          <p {...stylex.props(s.cap)}>
            {data.lens.money
              ? msg.side_city_cap_rent({ when })
              : mark311(msg.side_city_cap({ noun: data.lens.noun, when }))}
          </p>
        ) : null}
        {/* The city's figure sits under the switcher as one line, and the top ZIP codes open under it on
            a click: a card in the corner covered the Bronx's columns at laptop widths. */}
        {data && !block && !card ? (
          <section aria-label={data.lens.money ? msg.side_city_rent_by_zip() : msg.side_city_by_zip({ noun: data.lens.noun })} {...stylex.props(s.read)}>
            <p {...stylex.props(s.readLine)}>
              <span {...stylex.props(s.readV)}>{data.lens.money ? rentV : fmt(data.total)}</span>{" "}
              {data.lens.money
                ? rentRead
                : msg.side_city_read_total({ n: data.columns.length })}
            </p>
            {/* No top list for rent: the census tops out at $3,500, so the highest ZIPs all read the
                same and their order is unknown. The tiles and the city's figure still say it. */}
            {data.lens.money ? null : (
              <button
                type="button"
                aria-expanded={roomy ? false : topOpen}
                onClick={() => (roomy ? shutCard(false) : setTopOpen((o) => !o))}
                {...stylex.props(s.more)}
              >
                {msg.side_city_most_zips()} <span aria-hidden="true">{topOpen ? "▴" : "▾"}</span>
              </button>
            )}
            {topOpen && !roomy && !data.lens.money ? (
              <ol {...stylex.props(s.list)}>
                {data.columns.slice(0, ROWS).map((c) => (
                  <li key={c.zip}>
                    <button
                      type="button"
                      onClick={() => ask(c.zip)}
                      onPointerEnter={() => setHot(null)}
                      onFocus={() => setHot(null)}
                      {...stylex.props(s.row)}
                      title={data.lens.ask(c.zip)}
                    >
                      <span {...stylex.props(s.zip)}>{c.zip}</span>
                      <span {...stylex.props(s.near)}>{shortName(c.near)}</span>
                      <span {...stylex.props(s.bar)}>
                        <i {...stylex.props(s.fill)} style={{ width: `${(c.count / max) * 100}%` }} />
                      </span>
                      <span {...stylex.props(s.n)}>{valueOf(data, c.count)}</span>
                    </button>
                  </li>
                ))}
              </ol>
            ) : null}
          </section>
        ) : null}
        </div>
      </div>

      {data && !block && card ? (
        <section data-ui="" aria-label={data.lens.money ? msg.side_city_rent_by_zip() : msg.side_city_by_zip({ noun: data.lens.noun })} {...stylex.props(s.card)}>
          <div {...stylex.props(s.cardHead)}>
            <h2 {...stylex.props(s.cardK)}>{data.lens.money ? rentCardHead : msg.side_city_card_total()}</h2>
            <button type="button" onClick={() => shutCard(true)} aria-label={msg.side_city_hide_panel()} {...stylex.props(s.more)}>
              {msg.side_hide()}
            </button>
          </div>
          <p {...stylex.props(s.cardV)}>{data.lens.money ? rentV : fmt(data.total)}</p>
          <p {...stylex.props(s.readLine)}>
            {data.lens.money
              ? rentCardLine
              : mark311(msg.side_city_card_total_line({ noun: cap(data.lens.noun), n: data.columns.length }))}
          </p>
          {data.lens.money ? null : (
          <ol {...stylex.props(s.cardList)}>
            {data.columns.slice(0, ROWS).map((c) => (
              <li key={c.zip}>
                <button
                  type="button"
                  onClick={() => ask(c.zip)}
                  onPointerEnter={() => setHot(null)}
                  onFocus={() => setHot(null)}
                  {...stylex.props(s.row)}
                  title={data.lens.ask(c.zip)}
                >
                  <span {...stylex.props(s.zip)}>{c.zip}</span>
                  <span {...stylex.props(s.near)}>{shortName(c.near)}</span>
                  <span {...stylex.props(s.bar)}>
                    <i {...stylex.props(s.fill)} style={{ width: `${(c.count / max) * 100}%` }} />
                  </span>
                  <span {...stylex.props(s.n)}>{valueOf(data, c.count)}</span>
                </button>
              </li>
            ))}
          </ol>
          )}
        </section>
      ) : null}

      {data || shown ? (
        <>
          <div data-ui="" {...stylex.props(s.key)}>
            <span {...stylex.props(s.keyRow)}>
              {shown?.form === "city" ? (
                <>
                  <i {...stylex.props(s.keyTall)} />
                  <i {...stylex.props(s.keyMid)} />
                  <i {...stylex.props(s.keyLow)} />
                </>
              ) : null}
              <span>{mark311(keyWords)}</span>
            </span>
            {compact ? null : <span {...stylex.props(s.hint)}>{msg.side_city_hint()}</span>}
          </div>
        </>
      ) : null}
    </div>
  );
}

interface View {
  tilt: number;
  spin: number;
  zoom: number;
  /** Down the screen, in CSS pixels, before the tilt. */
  dy: number;
  /** Across the screen, in CSS pixels, before the tilt: left to make room for the card. */
  dx: number;
}
/** The scene's perspective distance; tiltHit needs the same number to find a cell under the pointer. */
const PERSPECTIVE = 1400;
const HOME: View = { tilt: 56, spin: -24, zoom: 0.84, dy: 0, dx: 0 };
const tiltOf = (v: View) => `translate(${v.dx}px, ${v.dy}px) rotateX(${v.tilt}deg) rotateZ(${v.spin}deg) scale(${v.zoom})`;
const TILT = tiltOf(HOME);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

const s = stylex.create({
  scene: {
    position: "absolute",
    inset: 0,
    overflow: "hidden",
    perspective: `${PERSPECTIVE}px`,
    backgroundColor: color.void,
    zIndex: 1,
    cursor: { default: "grab", ":active": "grabbing" },
    touchAction: "none",
    userSelect: "none",
  },
  plane: { position: "absolute", inset: 0, pointerEvents: "none", transformStyle: "preserve-3d", transform: TILT, transformOrigin: "50% 55%" },
  // Twice the stage (SHARP in Stage's Poster), centered on it and scaled back down: the picture inside
  // is laid out twice as big, so the tilted, zoomed land keeps its edges.
  ground: {
    position: "absolute",
    left: "-50%",
    top: "-50%",
    width: "200%",
    height: "200%",
    transform: "scale(0.5)",
    // The neutral picture (drawn with clear water), recolored toward ice on the dark theme. On the
    // light one the picture's own pale land stays as it is (--bh-light, app.css).
    filter: "sepia(calc(1 - var(--bh-light))) hue-rotate(calc(165deg - 165deg * var(--bh-light))) saturate(calc(1.4 - 0.4 * var(--bh-light))) brightness(calc(0.85 + 0.15 * var(--bh-light)))",
  },
  floor: { transformStyle: "flat", pointerEvents: "none" },
  col: { position: "absolute", width: 0, height: 0, transformStyle: "preserve-3d" },
  // Lit: brighter on the dark theme, deeper on the light one.
  hot: { filter: "brightness(calc(1.8 - 1.2 * var(--bh-light)))" },
  // A small round target at each ZIP's center for the flat forms.
  hit: {
    position: "absolute",
    left: "-9px",
    top: "-9px",
    width: "18px",
    height: "18px",
    borderRadius: "50%", cornerShape: "round",
    cursor: "pointer",
    pointerEvents: "auto",
  },
  dots: { position: "absolute", left: 0, top: 0, pointerEvents: "none" },
  dot: { position: "absolute", width: "2px", height: "2px", marginLeft: "-1px", marginTop: "-1px", borderRadius: "50%", cornerShape: "round" },
  dotShot: { width: "4px", height: "4px", marginLeft: "-2px", marginTop: "-2px", backgroundColor: color.worse, boxShadow: `0 0 6px ${color.worse}` },
  dotCrime: { width: "3px", height: "3px", marginLeft: "-1.5px", marginTop: "-1.5px", backgroundColor: color.worse },
  dotRat: { width: "3px", height: "3px", marginLeft: "-1.5px", marginTop: "-1.5px", backgroundColor: color.typical },
  // Rent: a flat tile per ZIP, brighter where rent is higher.
  tile: {
    position: "absolute",
    left: "-9px",
    top: "-9px",
    width: "18px",
    height: "18px",
    backgroundColor: color.ice,
    outlineWidth: "1px",
    outlineStyle: "solid",
    outlineColor: color.void,
    cursor: "pointer",
    pointerEvents: "auto",
  },
  // Set back: toward the dark ground, or toward the pale one.
  dim: { filter: "brightness(calc(0.35 + 1.4 * var(--bh-light))) saturate(calc(1 - 0.6 * var(--bh-light)))" },
  footSmall: { left: "-1.5px", top: "-1.5px", width: "3px", height: "3px", boxShadow: "none" },
  foot: {
    position: "absolute",
    left: "-3px",
    top: "-3px",
    width: "6px",
    height: "6px",
    borderRadius: "50%", cornerShape: "round",
    backgroundColor: color.ice,
    boxShadow: `0 0 8px ${color.ice}`,
  },
  // The beam is a wide, clear target (hover and click) around a thin line of light.
  beam: {
    position: "absolute",
    left: "-6px",
    bottom: 0,
    width: "12px",
    transformOrigin: "bottom center",
    transform: "rotateX(-90deg)",
    cursor: "pointer",
    pointerEvents: "auto",
  },
  line: {
    position: "absolute",
    left: "5px",
    top: 0,
    bottom: 0,
    width: "2px",
    pointerEvents: "none",
    backgroundImage: `linear-gradient(to top, transparent, ${color.ice})`,
    boxShadow: `0 0 6px ${color.ice}`,
  },
  tip: {
    position: "absolute",
    zIndex: 3,
    margin: 0,
    transform: `translate(${space.s3}, -50%)`,
    display: "grid",
    rowGap: space.s1,
    paddingBlock: space.s2,
    paddingInline: space.s3,
    pointerEvents: "none",
    backgroundColor: color.panel,
    borderRadius: shape.radius, borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
    whiteSpace: "nowrap",
  },
  tipFlip: { transform: `translate(calc(-100% - ${space.s3}), -50%)` },
  tipH: { fontSize: t.sm, fontWeight: t.w600, color: color.fg },
  tipV: { fontSize: t.sm, color: color.fg, fontVariantNumeric: "tabular-nums" },
  tipS: { fontSize: t.sm, color: color.fg3 },
  key: {
    position: "absolute",
    left: `calc(${space.s5} + ${space.s6})`,
    bottom: `calc(${space.s5} + ${space.s2})`,
    zIndex: 2,
    display: "grid",
    rowGap: space.s1,
    fontSize: t.sm,
    color: color.fg2,
    maxWidth: `calc(100% - 2 * (${space.s5} + ${space.s6}))`,
    marginInlineStart: `calc(-1 * ${space.s3})`,
    padding: space.s3,
    backgroundColor: color.void,
    cursor: "default",
  },
  keyRow: { display: "flex", alignItems: "flex-end", columnGap: space.s1 },
  keyTall: { width: "2px", height: "18px", backgroundColor: color.ice, marginInlineEnd: "1px" },
  keyMid: { width: "2px", height: "11px", backgroundColor: color.ice, opacity: 0.7, marginInlineEnd: "1px" },
  keyLow: { width: "2px", height: "5px", backgroundColor: color.ice, opacity: 0.45, marginInlineEnd: space.s2 },
  hint: { color: color.fg3 },
  br: {
    display: "none",
    position: "absolute",
    width: "14px",
    height: "14px",
    borderColor: color.ice,
    borderStyle: "solid",
    borderWidth: 0,
    opacity: 0.55,
    zIndex: 2,
  },
  tl: { left: space.s5, top: space.s5, borderLeftWidth: "1px", borderTopWidth: "1px" },
  tr: { right: space.s5, top: space.s5, borderRightWidth: "1px", borderTopWidth: "1px" },
  bl: { left: space.s5, bottom: space.s5, borderLeftWidth: "1px", borderBottomWidth: "1px" },
  brr: { right: space.s5, bottom: space.s5, borderRightWidth: "1px", borderBottomWidth: "1px" },
  top: {
    position: "absolute",
    left: `calc(${space.s5} + ${space.s6})`,
    top: space.s5,
    zIndex: 2,
    display: "grid",
    rowGap: space.s2,
    // Up to the whole width between the corner marks, so the switcher's tabs stay on one row on a
    // laptop. A solid backing keeps the words readable when the city is zoomed in under them.
    width: "fit-content",
    maxWidth: `calc(100% - 2 * (${space.s5} + ${space.s6}))`,
    marginInlineStart: `calc(-1 * ${space.s3})`,
    padding: space.s3,
    // Frosted glass over the city: readable when it is zoomed in underneath, and the city still shows.
    backgroundColor: color.glass,
    backdropFilter: depth.blur,
    WebkitBackdropFilter: depth.blur,
    borderRadius: shape.radiusMd,
    boxShadow: depth.float,
    cursor: "default",
  },
  lenses: {
    display: "flex",
    flexWrap: "wrap",
    justifySelf: "start",
    columnGap: "2px",
    rowGap: "2px",
    padding: "4px",
    borderRadius: shape.radiusTrack, cornerShape: "round",
    backgroundColor: color.window,
    boxShadow: `inset 0 0 0 1px ${color.edge}`,
  },
  lens: {
    position: "relative",
    paddingBlock: "5px",
    // Tighter on a small laptop, so all seven stay on one row (at 1024 wide "Rent" wrapped alone).
    paddingInline: { default: "12px", [media.narrow]: space.s2 },
    font: "inherit",
    fontSize: t.sm,
    fontWeight: t.w500,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    backgroundColor: "transparent",
    borderRadius: shape.round, cornerShape: "round", borderWidth: 0,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  // The chosen lens's fill is the slide mark (useSlide), which travels between the lenses.
  lensOn: { color: color.fg },
  // On the same left edge as the tab strip and the figures under it, in sentence case.
  cap: {
    margin: 0,
    fontSize: t.sm,
    fontWeight: t.w500,
    color: color.fg2,
    "::first-letter": { textTransform: "uppercase" },
  },
  read: { display: "grid", justifyItems: "start", rowGap: space.s1 },
  readBox: { display: { default: "grid", ":empty": "none" }, rowGap: "inherit" },
  // Bottom right, inside the corner marks, where the ocean is: the columns rise up and to the left of it.
  card: {
    position: "absolute",
    right: `calc(${space.s5} + ${space.s6})`,
    bottom: `calc(${space.s5} + ${space.s6})`,
    width: "18.5rem",
    zIndex: 2,
    display: "grid",
    rowGap: space.s1,
    paddingBlock: space.s3,
    paddingInline: space.s4,
    backgroundColor: color.glass,
    backdropFilter: depth.blur,
    WebkitBackdropFilter: depth.blur,
    borderRadius: shape.radiusMd, borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.glassRule,
    boxShadow: depth.float,
    cursor: "default",
  },
  cardHead: { display: "flex", justifyContent: "space-between", alignItems: "baseline", columnGap: space.s3 },
  cardK: {
    margin: 0,
    fontSize: t.xs,
    fontWeight: t.w500,
    "::first-letter": { textTransform: "uppercase" },
    color: color.fg3,
  },
  cardV: { margin: 0, fontSize: t.xl, fontWeight: t.w500, color: color.fg, fontVariantNumeric: "tabular-nums" },
  cardList: {
    listStyle: "none",
    margin: 0,
    marginTop: space.s2,
    padding: 0,
    paddingTop: space.s2,
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: color.rule,
  },
  readLine: { margin: 0, fontSize: t.sm, color: color.fg3 },
  readV: { fontSize: t.md, fontWeight: t.w500, color: color.fg, fontVariantNumeric: "tabular-nums" },
  more: {
    padding: 0,
    font: "inherit",
    fontSize: t.sm,
    color: { default: color.ice, [media.hover]: { default: color.ice, ":hover": color.fg } },
    backgroundColor: "transparent",
    borderWidth: 0,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  // Open on request only, under the line, on the panel colour so the map behind doesn't show through.
  list: {
    listStyle: "none",
    margin: 0,
    padding: space.s2,
    width: "min(20rem, 100%)",
    backgroundColor: color.panel,
    borderRadius: shape.radius, borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
  },
  row: {
    display: "grid",
    gridTemplateColumns: "3rem minmax(0,1fr) 2.5rem 3.5rem",
    alignItems: "center",
    columnGap: space.s2,
    width: "100%",
    minHeight: "28px",
    padding: 0,
    font: "inherit",
    fontSize: t.sm,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    borderWidth: 0,
    cursor: "pointer",
    textAlign: "start",
    fontVariantNumeric: "tabular-nums",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  zip: { color: color.fg3 },
  near: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  bar: { position: "relative", height: "3px", backgroundColor: color.rule2 },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: color.ice },
  n: { textAlign: "end" },
});
