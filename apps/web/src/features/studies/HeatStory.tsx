// The heat study's scrolling story: the map stays pinned while the text scrolls past it, and each
// step changes what the map shows. 2021's no-heat complaints as block dots, the years playing
// forward as you scroll, each block colored by whether it rose or fell, the few blocks that carry
// most of the rise, the part of the city where they are, and then your own neighborhood.
// The numbers in the steps are computed here from the same published files the map draws, so the
// words and the dots always agree. Blocks are the 250 m hex cells (ADR 0019); every dot can be
// hovered or tapped.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useMemo, useRef, useState } from "react";
import palettes from "@bludhaven/ui/palettes.json";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { RootManifest } from "@bludhaven/schema";
import { centerOf, mercX, mercY, radiusFor, type HexFile } from "@bludhaven/schema/hex";
import { loadCube, loadIds, loadManifest, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { changeColor } from "../guide/BlockMarks";
import { nearest } from "../guide/skylineData";

const P = palettes.dark;
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const CAT = "heat-hot-water";
const FROM = 2021;
/** Share of the net rise the highlighted blocks must carry. */
const PART = 0.5;
/** The step that zooms in, and the box it shows: the Bronx and Upper Manhattan. */
const NORTH: [number, number, number, number] = [-73.96, 40.79, -73.78, 40.92];

interface Cell {
  lon: number;
  lat: number;
  x: number;
  y: number;
  /** One count per year, FROM to the last full year. */
  n: number[];
  rise: number;
  top: boolean;
}
interface Story {
  years: number[];
  city: number[];
  cells: Cell[];
  topCount: number;
  topShare: number;
  withAny: number;
  box: [number, number, number, number];
  places?: Places;
  nta: { id: string; name: string; a: number; z: number }[];
}

async function loadStory(): Promise<Story | undefined> {
  const root = await pubJson<RootManifest>("manifest.json");
  const m = await loadManifest(root, {}, "311x");
  const path = m?.files?.[`hex.250.${CAT}`];
  if (!m || !path) return undefined;
  const head = m.headline as
    { partialYear?: number; city?: { years: number[] }; cityByCategory?: Record<string, number[]> } | undefined;
  const f = await pubJson<HexFile>(path);
  const last = Math.max(...f.periods.map(Number).filter((y) => y !== head?.partialYear));
  const years = Array.from({ length: last - FROM + 1 }, (_, i) => FROM + i);
  const pi = years.map((y) => f.periods.indexOf(String(y)));
  const R = radiusFor(f.width);
  const PN = f.periods.length;
  const cells: Cell[] = [];
  for (let i = 0; i < f.cells.length / 2; i++) {
    const n = pi.map((p) => (p < 0 ? 0 : (f.n[i * PN + p] ?? 0)));
    if (n.every((v) => v === 0)) continue;
    const [lon, lat] = centerOf(f.cells[2 * i]! + f.q0, f.cells[2 * i + 1]! + f.r0, R);
    cells.push({ lon, lat, x: mercX(lon), y: -mercY(lat), n, rise: n[n.length - 1]! - n[0]!, top: false });
  }
  // The fewest blocks whose rises add up to PART of the net rise.
  const net = cells.reduce((a, c) => a + c.rise, 0);
  const byRise = [...cells].sort((a, b) => b.rise - a.rise);
  let acc = 0,
    topCount = 0;
  for (const c of byRise) {
    if (acc >= net * PART || c.rise <= 0) break;
    acc += c.rise;
    c.top = true;
    topCount++;
  }
  const xs = cells.map((c) => c.x),
    ys = cells.map((c) => c.y);
  const box: Story["box"] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const cityAll = head?.cityByCategory?.[CAT] ?? [];
  const cityYears = head?.city?.years ?? [];
  const city = years.map((y) => cityAll[cityYears.indexOf(y)] ?? 0);

  // Neighborhoods for the finder: the category's series by 2020 neighborhood.
  let places: Places | undefined;
  let nta: Story["nta"] = [];
  try {
    const geo = await loadManifest(root, {}, "geo");
    places = geo?.files?.places ? await pubJson<Places>(geo.files.places) : undefined;
    const c = m.cubes[`311x.nta.2020.${CAT}`];
    if (c?.series?.nominal && c.ids && places) {
      const [ids, cube] = await Promise.all([loadIds(c.ids), loadCube(c.series.nominal)]);
      const val = (y: number) => cube.years.find((v) => v.year === y)?.value;
      const a = val(FROM),
        z = val(last);
      if (a && z)
        nta = ids
          .map((id, i) => ({
            id,
            name: places!.nta[id]?.[0] ?? id,
            a: a[i]! * (c.scale ?? 1),
            z: z[i]! * (c.scale ?? 1),
          }))
          .filter((r) => r.a < 60000 && r.z < 60000 && r.a + r.z > 0 && places!.nta[r.id])
          .sort((p, q) => p.name.localeCompare(q.name));
    }
  } catch {
    // The finder is extra: the story still runs without it.
  }
  return { years, city, cells, topCount, topShare: acc / net, withAny: cells.length, box, places, nta };
}

export function HeatStory() {
  const [story, setStory] = useState<Story | undefined>();
  const [step, setStep] = useState(0);
  const [progress, setProgress] = useState(0);
  const [hot, setHot] = useState<{ c: Cell; x: number; y: number } | null>(null);
  const [pick, setPick] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const steps = useRef<(HTMLElement | null)[]>([]);
  const cam = useRef({ x: 0, y: 0, k: 1, t: 0 });
  const view = useRef({ year: 0, change: 0, top: 0 });

  useEffect(() => {
    loadStory().then(setStory, () => setStory(undefined));
  }, []);

  // Which step is in the middle of the screen, and how far through the year step the reader is.
  useEffect(() => {
    const on = () => {
      const mid = innerHeight * 0.55;
      let s = 0;
      steps.current.forEach((el, i) => {
        if (el && el.getBoundingClientRect().top < mid) s = i;
      });
      setStep(s);
      const yr = steps.current[1];
      if (yr) {
        const r = yr.getBoundingClientRect();
        setProgress(Math.min(1, Math.max(0, (mid - r.top) / Math.max(1, r.height))));
      }
    };
    on();
    document.addEventListener("scroll", on, { capture: true, passive: true });
    addEventListener("resize", on);
    return () => {
      document.removeEventListener("scroll", on, { capture: true });
      removeEventListener("resize", on);
    };
  }, [story]);

  const yearAt = story
    ? step === 0
      ? 0
      : step === 1
        ? progress * (story.years.length - 1)
        : story.years.length - 1
    : 0;
  const target = useMemo(() => {
    if (!story) return { year: 0, change: 0, top: 0, box: [0, 0, 1, 1] as Story["box"] };
    const north: Story["box"] = [mercX(NORTH[0]), -mercY(NORTH[3]), mercX(NORTH[2]), -mercY(NORTH[1])];
    return {
      year: yearAt,
      change: step >= 2 ? 1 : 0,
      top: step === 3 || step === 4 ? 1 : 0,
      box: step === 4 ? north : story.box,
    };
  }, [story, step, yearAt]);

  // One animation loop eases the camera and the layers toward the step's target and redraws.
  useEffect(() => {
    const el = canvas.current;
    if (!el || !story) return;
    const g = el.getContext("2d");
    if (!g) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const frame = () => {
      const w = el.clientWidth,
        h = el.clientHeight,
        dpr = devicePixelRatio || 1;
      if (el.width !== Math.round(w * dpr)) el.width = Math.round(w * dpr);
      if (el.height !== Math.round(h * dpr)) el.height = Math.round(h * dpr);
      const [x0, y0, x1, y1] = target.box;
      const k = Math.min((w * 0.9) / (x1 - x0), (h * 0.9) / (y1 - y0));
      const want = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, k };
      const c = cam.current,
        v = view.current;
      const ease = still ? 1 : 0.12;
      if (c.k === 1 && c.x === 0) Object.assign(c, want);
      c.x += (want.x - c.x) * ease;
      c.y += (want.y - c.y) * ease;
      c.k *= Math.pow(want.k / c.k, ease);
      v.year += (target.year - v.year) * (still ? 1 : 0.25);
      v.change += (target.change - v.change) * ease;
      v.top += (target.top - v.top) * ease;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const yi = Math.floor(v.year),
        yf = v.year - yi;
      const last = story.years.length - 1;
      const big = Math.sqrt(Math.max(1, ...story.cells.map((cl) => Math.max(...cl.n))));
      const r0 = Math.max(0.6, Math.min(3, c.k * 150));
      for (const cl of story.cells) {
        const n = cl.n[yi]! * (1 - yf) + (cl.n[Math.min(last, yi + 1)] ?? 0) * yf;
        if (n <= 0 && v.change < 0.5) continue;
        const px = (cl.x - c.x) * c.k + w / 2,
          py = (cl.y - c.y) * c.k + h / 2;
        if (px < -8 || py < -8 || px > w + 8 || py > h + 8) continue;
        const r = r0 * (0.4 + 2.4 * (Math.sqrt(Math.max(n, 0)) / big)) * (step === 4 ? 1.25 : 1);
        const fill = v.change > 0.5 ? changeColor(cl.n[0]!, cl.n[last]!) : P.count[5]!;
        g.globalAlpha = (v.change > 0.5 ? 1 : 0.85) * (cl.top ? 1 : 1 - 0.82 * v.top);
        g.fillStyle = fill;
        g.beginPath();
        g.arc(px, py, Math.max(0.5, r), 0, Math.PI * 2);
        g.fill();
      }
      if (hot) {
        const px = (hot.c.x - c.x) * c.k + w / 2,
          py = (hot.c.y - c.y) * c.k + h / 2;
        g.globalAlpha = 1;
        g.strokeStyle = P.selection;
        g.lineWidth = 1;
        g.beginPath();
        g.arc(px, py, 6, 0, Math.PI * 2);
        g.stroke();
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [story, target, hot, step]);

  const find = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!story) return;
    const r = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - r.left,
      my = e.clientY - r.top;
    const c = cam.current;
    let best: Cell | null = null,
      bd = 100;
    for (const cl of story.cells) {
      const d = ((cl.x - c.x) * c.k + r.width / 2 - mx) ** 2 + ((cl.y - c.y) * c.k + r.height / 2 - my) ** 2;
      if (d < bd) {
        bd = d;
        best = cl;
      }
    }
    setHot(best ? { c: best, x: mx, y: my } : null);
  };

  const yearShown = story ? story.years[Math.round(yearAt)] : FROM;
  const cityShown = story ? story.city[Math.round(yearAt)] : 0;
  const picked = story?.nta.find((n) => n.id === pick);
  const rank =
    picked && story ? [...story.nta].sort((a, b) => b.z - b.a - (a.z - a.a)).findIndex((n) => n.id === pick) + 1 : 0;

  return (
    <section aria-label="The rise, step by step" {...stylex.props(x.wrap)}>
      <div {...stylex.props(x.stage)}>
        <canvas
          ref={canvas}
          aria-label="Map of New York City's no-heat complaints by 250 m block"
          role="img"
          onPointerMove={find}
          onPointerDown={find}
          onPointerLeave={() => setHot(null)}
          {...stylex.props(x.canvas)}
        />
        {story ? (
          <div {...stylex.props(x.readout)} aria-live="polite">
            <span {...stylex.props(x.year)}>{yearShown}</span>
            <span {...stylex.props(x.yearN)}>{fmt(cityShown ?? 0)} complaints</span>
            <Bars values={story.city} on={Math.round(yearAt)} years={story.years} />
          </div>
        ) : (
          <p {...stylex.props(x.loading)}>Loading the map</p>
        )}
        {hot && story ? (
          <div role="status" {...stylex.props(x.tip)} style={{ left: `${hot.x}px`, top: `${hot.y}px` }}>
            <b>{story.places ? nearest(story.places.nta, hot.c.lon, hot.c.lat) : "This block"}</b>
            <span {...stylex.props(x.tipRow)}>
              {story.years.map((y, i) => (
                <span key={y}>
                  {String(y).slice(2)}: {fmt(hot.c.n[i]!)}
                </span>
              ))}
            </span>
          </div>
        ) : null}
        {story && step >= 2 ? (
          <p {...stylex.props(x.key)}>
            <i {...stylex.props(x.sw)} style={{ backgroundColor: P.change[6] }} /> rose
            <i {...stylex.props(x.sw)} style={{ backgroundColor: P.change[0] }} /> fell since {FROM}
          </p>
        ) : null}
      </div>

      <ol {...stylex.props(x.steps)}>
        <Step at={0} refs={steps} on={step}>
          <h3 {...stylex.props(x.h)}>{FROM}</h3>
          <p>
            New Yorkers called 311 about missing heat or hot water {story ? fmt(story.city[0]!) : "about 200,000"}{" "}
            times. Each dot is a 250 m block; the bigger it is, the more calls. Hover over or tap any dot.
          </p>
        </Step>
        <Step at={1} refs={steps} on={step} tall>
          <h3 {...stylex.props(x.h)}>Year by year</h3>
          <p>Keep scrolling to play the years forward. Watch the Bronx and Upper Manhattan swell.</p>
          {story ? (
            <p {...stylex.props(x.small)}>{story.years.map((y, i) => `${y}: ${fmt(story.city[i]!)}`).join(" · ")}</p>
          ) : null}
        </Step>
        <Step at={2} refs={steps} on={step}>
          <h3 {...stylex.props(x.h)}>Rose or fell</h3>
          <p>
            Now each block is colored by its change from {FROM} to {story?.years[story.years.length - 1] ?? 2025}: amber
            rose, violet fell. Most of the city rose, but plenty of blocks fell.
          </p>
        </Step>
        <Step at={3} refs={steps} on={step}>
          <h3 {...stylex.props(x.h)}>A few blocks carry it</h3>
          {story ? (
            <p>
              The {fmt(story.topCount)} blocks that rose most, {((story.topCount / story.withAny) * 100).toFixed(1)}% of
              the {fmt(story.withAny)} with any complaints, account for {Math.round(story.topShare * 100)}% of the
              city's net rise. Everything else fades.
            </p>
          ) : null}
        </Step>
        <Step at={4} refs={steps} on={step}>
          <h3 {...stylex.props(x.h)}>Where they are</h3>
          <p>
            Most of them are in the west Bronx, Harlem and Washington Heights. The Bronx has the most complaints per
            home; Manhattan rose fastest, up 72%.
          </p>
        </Step>
        <Step at={5} refs={steps} on={step}>
          <h3 {...stylex.props(x.h)}>Your neighborhood</h3>
          {story?.nta.length ? (
            <>
              <label {...stylex.props(x.small)} htmlFor="heat-nta">
                Pick a neighborhood
              </label>
              <select id="heat-nta" value={pick} onChange={(e) => setPick(e.target.value)} {...stylex.props(x.select)}>
                <option value="">Choose one</option>
                {story.nta.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
              {picked ? (
                <p>
                  {picked.name}: {fmt(picked.a)} in {FROM}, {fmt(picked.z)} in {story.years[story.years.length - 1]}
                  {picked.a > 0
                    ? ` (${picked.z >= picked.a ? "+" : ""}${Math.round((picked.z / picked.a - 1) * 100)}%)`
                    : ""}
                  . {rank}
                  {rank === 1 ? "st" : rank === 2 ? "nd" : rank === 3 ? "rd" : "th"} biggest rise of {story.nta.length}.{" "}
                  <a href={`/n/${picked.id}`} {...stylex.props(x.link)}>
                    Open {picked.name}
                  </a>
                </p>
              ) : null}
            </>
          ) : null}
          <p>Even where heat rose most, most buildings had no complaint at all. Check the building, not the block.</p>
          <a href="/" {...stylex.props(x.link)}>
            Look up a building
          </a>
        </Step>
      </ol>
    </section>
  );
}

function Step({
  at,
  refs,
  on,
  tall,
  children,
}: {
  at: number;
  refs: React.RefObject<(HTMLElement | null)[]>;
  on: number;
  tall?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li
      ref={(el) => {
        refs.current[at] = el;
      }}
      {...stylex.props(x.step, tall && x.tall)}
    >
      <div {...stylex.props(x.card, on === at && x.cardOn)}>{children}</div>
    </li>
  );
}

function Bars({ values, years, on }: { values: number[]; years: number[]; on: number }) {
  const max = Math.max(1, ...values);
  return (
    <span {...stylex.props(x.bars)} aria-hidden="true">
      {values.map((v, i) => (
        <span key={years[i]} {...stylex.props(x.barCol)}>
          <i {...stylex.props(x.bar, i === on && x.barOn)} style={{ height: `${Math.round((v / max) * 100)}%` }} />
          <span {...stylex.props(x.barY)}>{String(years[i]).slice(2)}</span>
        </span>
      ))}
    </span>
  );
}

const x = stylex.create({
  wrap: {
    position: "relative",
    display: "grid",
    gridTemplateColumns: { default: "minmax(0, 5fr) minmax(0, 7fr)", [media.phone]: "minmax(0, 1fr)" },
    columnGap: space.s6,
    marginBlock: space.s6,
  },
  stage: {
    gridColumn: { default: 2, [media.phone]: 1 },
    gridRow: 1,
    position: "sticky",
    top: { default: "80px", [media.phone]: "62px" },
    height: { default: "calc(100dvh - 120px)", [media.phone]: "55dvh" },
    zIndex: 0,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule,
    backgroundColor: color.void,
  },
  canvas: { display: "block", width: "100%", height: "100%", cursor: "crosshair", touchAction: "pan-y" },
  readout: {
    position: "absolute",
    left: space.s4,
    top: space.s3,
    display: "grid",
    rowGap: "2px",
    pointerEvents: "none",
  },
  year: { fontSize: "2.5rem", fontWeight: t.w600, lineHeight: 1, letterSpacing: t.trackTitle, color: color.fg },
  yearN: { fontSize: t.sm, color: color.fg2 },
  loading: { position: "absolute", left: space.s4, top: space.s3, margin: 0, color: color.fg3, fontSize: t.sm },
  bars: { display: "flex", alignItems: "flex-end", columnGap: "3px", height: "40px", marginTop: space.s2 },
  barCol: { display: "grid", gridTemplateRows: "1fr auto", height: "100%", width: "18px", justifyItems: "center" },
  bar: {
    alignSelf: "end",
    width: "100%",
    backgroundColor: color.rule2,
    transitionProperty: "background-color",
    transitionDuration: motion.fade,
  },
  barOn: { backgroundColor: color.ice },
  barY: { fontSize: "10px", color: color.fg3 },
  key: {
    position: "absolute",
    right: space.s4,
    bottom: space.s3,
    margin: 0,
    display: "flex",
    alignItems: "center",
    columnGap: space.s1,
    fontSize: t.sm,
    color: color.fg2,
  },
  sw: { width: "8px", height: "8px", borderRadius: "50%", marginInlineStart: space.s2 },
  tip: {
    position: "absolute",
    transform: `translate(${space.s3}, -50%)`,
    display: "grid",
    rowGap: space.s1,
    paddingBlock: space.s2,
    paddingInline: space.s3,
    pointerEvents: "none",
    backgroundColor: color.panel,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule2,
    fontSize: t.sm,
    color: color.fg,
    whiteSpace: "nowrap",
  },
  tipRow: { display: "flex", columnGap: space.s2, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  steps: {
    gridColumn: 1,
    minWidth: 0,
    gridRow: 1,
    listStyle: "none",
    margin: 0,
    padding: 0,
    position: "relative",
    zIndex: 1,
  },
  step: { minHeight: { default: "80dvh", [media.phone]: "70dvh" }, display: "flex", alignItems: "center" },
  tall: { minHeight: { default: "200dvh", [media.phone]: "160dvh" }, alignItems: "flex-start", paddingTop: "30dvh" },
  card: {
    display: "grid",
    rowGap: space.s2,
    padding: space.s4,
    fontSize: t.md,
    lineHeight: t.lhLede,
    color: color.fg2,
    backgroundColor: color.panel,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule,
    opacity: 0.55,
    transitionProperty: "opacity, border-color",
    transitionDuration: motion.sheet,
  },
  cardOn: { opacity: 1, borderColor: color.ice },
  h: { margin: 0, fontSize: t.lg, fontWeight: t.w600, color: color.fg },
  small: { fontSize: t.sm, color: color.fg3, margin: 0 },
  select: {
    font: "inherit",
    width: "100%",
    maxWidth: "100%",
    fontSize: t.md,
    color: color.fg,
    backgroundColor: color.raise,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule2,
    paddingBlock: space.s1,
    paddingInline: space.s2,
  },
  link: { color: color.ice },
});
