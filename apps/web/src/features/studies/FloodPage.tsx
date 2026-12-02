// /s/{slug} for a flood story: the figure and the claim, then the simulator (a map of every building, a
// water-level slider with the storm marks on it, a rain switch, live counts and a card for the clicked
// building), the marks side by side, where the water comes from, what it means on your block, how sure,
// what it does not show, and how. Same frame and type as the other studies.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useMemo, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion, MOTION_MS } from "@bludhaven/ui/tokens/motion.stylex";
import { Share } from "../findings/Share";
import type { FloodStudy } from "./flood.server";
import {
  countAtLevel,
  countInRain,
  decode,
  firstReached,
  oddsToday,
  floorUnder,
  groundRange,
  marksFor,
  nearbyCso,
  RAIN,
  reached,
  type Counts,
  type Flood,
  type FloodPayload,
  type Mark,
} from "./floodSim";
import { s, Top } from "./ui";
import { localHref } from "../../lib/i18n";

const n0 = (v: number) => Math.round(v).toLocaleString("en-US");
const ft = (v: number) => `${v.toFixed(1)} ft`;
/** Canvas pixels per grid cell, before the device pixel ratio. */
const S = 4;
/** The slider's top, feet above sea level. */
const TOP_FT = 20;

type Mode = "surge" | "rain";

/** The simulation ships as a static file next to the app, fetched once the page is up. */
function useFlood(src: string) {
  const [f, setF] = useState<Flood | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(src)
      .then((r) => (r.ok ? (r.json() as Promise<FloodPayload>) : Promise.reject(new Error(String(r.status)))))
      .then((p) => live && setF(decode(p)))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [src]);
  return { f, failed };
}

export function FloodPage({ st }: { st: FloodStudy }) {
  const { f, failed } = useFlood(st.src);
  const MK = useMemo(() => marksFor(st.bfe), [st.bfe]);
  return (
    <div {...stylex.props(s.page)}>
      <Top crumb="Flood simulation" />
      <main {...stylex.props(s.wide)}>
        {st.approved ? null : (
          <p role="note" {...stylex.props(s.draft)}>
            Draft for review. Not listed or indexed until it is approved.
          </p>
        )}
        <section {...stylex.props(s.hero)}>
          <div {...stylex.props(s.heroL)}>
            <p {...stylex.props(s.label)}>{st.kicker}</p>
            <p {...stylex.props(s.display)}>{st.figure}</p>
            <p {...stylex.props(s.small2)}>{st.figureNote}</p>
          </div>
          <div {...stylex.props(s.heroR)}>
            <h1 {...stylex.props(s.claim)}>{st.title}</h1>
            <p {...stylex.props(s.lede)}>{st.lede}</p>
          </div>
        </section>
        {f ? (
          <Simulator st={st} f={f} MK={MK} />
        ) : (
          <p role="status" {...stylex.props(s.body, x.loading)}>
            {failed ? "The map did not load. Reload the page to try again." : "Loading the map of every building…"}
          </p>
        )}
        <Story st={st} f={f} MK={MK} />
      </main>
    </div>
  );
}

function Simulator({ st, f, MK }: { st: FloodStudy; f: Flood; MK: Mark[] }) {
  const [mode, setMode] = useState<Mode>("surge");
  const [h, setH] = useState(MK[1]!.h);
  const [rk, setRk] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const [sandy, setSandy] = useState(false);
  const c = mode === "surge" ? countAtLevel(f, h) : countInRain(f, rk);
  const total = useMemo(() => f.lots.reduce((a, l) => a + l.units, 0), [f]);
  const range = useMemo(() => groundRange(f), [f]);
  return (
    <>
      <section aria-label="Flood simulator" {...stylex.props(x.sim)}>
        <div {...stylex.props(x.mapCol)}>
          <FloodMap st={st} f={f} mode={mode} h={h} rk={rk} sandy={sandy} pick={pick} onPick={setPick} counts={c} />
        </div>
        <div {...stylex.props(x.panel)}>
          <div role="tablist" aria-label="Kind of flood" {...stylex.props(x.tabs)}>
            {(["surge", "rain"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                {...stylex.props(x.tab, mode === m && x.tabOn)}
              >
                {m === "surge" ? "Storm tide" : "Rain"}
              </button>
            ))}
          </div>
          {mode === "surge" ? (
            <Surge h={h} setH={setH} MK={MK} lo={range[0]} hi={range[1]} />
          ) : (
            <Rain rk={rk} setRk={setRk} />
          )}
          <Readout c={c} total={total} mode={mode} />
          <label {...stylex.props(x.check)}>
            <input type="checkbox" checked={sandy} onChange={(e) => setSandy(e.target.checked)} />
            Show where Sandy flooded in 2012
          </label>
          <LotCard f={f} MK={MK} i={pick} mode={mode} h={h} rk={rk} onClose={() => setPick(null)} />
        </div>
      </section>
    </>
  );
}

function Story({ st, f, MK }: { st: FloodStudy; f: Flood | null; MK: Mark[] }) {
  const marks = useMemo(() => (f ? MK.map((m) => ({ ...m, c: countAtLevel(f, m.h) })) : []), [f, MK]);
  const rains = useMemo(() => (f ? RAIN.map((r, k) => ({ ...r, c: countInRain(f, k) })) : []), [f]);
  const cso = useMemo(() => (f ? nearbyCso(f) : 0), [f]);
  return (
    <>
      <section {...stylex.props(s.split)}>
        <div {...stylex.props(s.side)}>
          <h2 {...stylex.props(s.label)}>{st.likely.title}</h2>
        </div>
        <div {...stylex.props(s.main8, s.stack)}>
          {st.likely.body.map((b) => (
            <p key={b} {...stylex.props(s.body)}>
              {b}
            </p>
          ))}
        </div>
      </section>

      {f ? (
        <section {...stylex.props(s.split)}>
          <div {...stylex.props(s.side)}>
            <h2 {...stylex.props(s.label)}>Storm by storm</h2>
            <p {...stylex.props(s.body)}>
              The marks on the slider, and the city&rsquo;s rain maps, side by side. First floors count only buildings
              the city surveyed.
            </p>
          </div>
          <div {...stylex.props(s.main8)}>
            <div role="table" aria-label="What each storm reaches" {...stylex.props(x.table)}>
              <div role="row" {...stylex.props(x.tr, x.th)}>
                <span role="columnheader">Storm</span>
                <span role="columnheader" {...stylex.props(s.num)}>
                  Buildings
                </span>
                <span role="columnheader" {...stylex.props(s.num)}>
                  Homes
                </span>
                <span role="columnheader" {...stylex.props(s.num, x.hide)}>
                  Over a below-ground space
                </span>
                <span role="columnheader" {...stylex.props(s.num, x.hide)}>
                  First floor under
                </span>
              </div>
              {marks.map((m) => (
                <Row key={m.key} name={m.long} sub={`${ft(m.h)} above sea level`} c={m.c} />
              ))}
              {rains.map((r) => (
                <Row
                  key={r.key}
                  name={`Rain: ${r.label}`}
                  sub="City stormwater map; deep water counted as first floor"
                  c={r.c}
                />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <section {...stylex.props(s.split)}>
        <div {...stylex.props(s.side)}>
          <h2 {...stylex.props(s.label)}>{st.sewer.title}</h2>
        </div>
        <div {...stylex.props(s.main8, s.stack)}>
          <p {...stylex.props(s.body)}>{st.sewer.body}</p>
          {f ? (
            <p {...stylex.props(s.small3)}>
              {cso} combined sewer overflow pipes open onto {st.place}&rsquo;s shore, shown as squares on the map.{" "}
              {f.sites.length} state cleanup sites lie inside the neighborhood; {countAtLevel(f, MK[1]!.h).sites} of
              them are under a 100-year storm tide today and {countAtLevel(f, MK[2]!.h).sites} by the 2050s.
            </p>
          ) : null}
        </div>
      </section>

      <section {...stylex.props(s.split)}>
        <div {...stylex.props(s.side)}>
          <h2 {...stylex.props(s.label)}>{st.blocks.title}</h2>
          <p {...stylex.props(s.body)}>{st.blocks.body}</p>
        </div>
        <ol {...stylex.props(s.main8, s.list)}>
          {st.blocks.rows.map((b) => (
            <li key={b.where} {...stylex.props(x.block)}>
              <h3 {...stylex.props(s.big)}>{b.where}</h3>
              <p {...stylex.props(s.body)}>{b.means}</p>
              <p {...stylex.props(s.small2)}>
                <span {...stylex.props(s.strong)}>What to do. </span>
                {b.todo}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section {...stylex.props(s.cols)}>
        <div {...stylex.props(s.col)}>
          <h2 {...stylex.props(s.label)}>How sure</h2>
          <p {...stylex.props(s.body)}>{st.sure}</p>
        </div>
        <div {...stylex.props(s.col)}>
          <h2 {...stylex.props(s.label)}>What this does not show</h2>
          <p {...stylex.props(s.body)}>{st.notShown}</p>
        </div>
        <div {...stylex.props(s.col)}>
          <h2 {...stylex.props(s.label)}>Share</h2>
          <Share title={st.title} text={st.lede} />
        </div>
      </section>

      <section {...stylex.props(s.split)}>
        <div {...stylex.props(s.side)}>
          <h2 {...stylex.props(s.label)}>Method</h2>
        </div>
        <div {...stylex.props(s.main8, s.stack)}>
          {st.method.map((m) => (
            <p key={m} {...stylex.props(s.body)}>
              {m}
            </p>
          ))}
          <p {...stylex.props(s.small3)}>
            Sources, all public: {st.datasets.map((d) => `${d.name} (${d.id})`).join(", ")}; FEMA&rsquo;s National Flood
            Hazard Layer; NOAA tide datums for the Battery; the New York City Panel on Climate Change. Built {st.date}.
          </p>
        </div>
      </section>
    </>
  );
}

function Row({ name, sub, c }: { name: string; sub: string; c: Counts }) {
  return (
    <div role="row" {...stylex.props(x.tr)}>
      <span role="cell" {...stylex.props(x.name)}>
        {name}
        <span {...stylex.props(x.sub)}>{sub}</span>
      </span>
      <span role="cell" {...stylex.props(s.num)}>
        {n0(c.buildings)}
      </span>
      <span role="cell" {...stylex.props(s.num, s.strong)}>
        {n0(c.homes)}
      </span>
      <span role="cell" {...stylex.props(s.num, x.hide)}>
        {n0(c.belowGround)}
      </span>
      <span role="cell" {...stylex.props(s.num, x.hide)}>
        {n0(c.floorHomes)}
      </span>
    </div>
  );
}

function Surge({ h, setH, MK, lo, hi }: { h: number; setH: (v: number) => void; MK: Mark[]; lo: number; hi: number }) {
  const [playing, setPlaying] = useState(false);
  const on = MK.find((m) => Math.abs(h - m.h) < 0.05);
  useEffect(() => {
    if (!playing) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const end = MK[MK.length - 1]!.h;
    if (reduce) {
      setH(end);
      setPlaying(false);
      return;
    }
    // About a second per mark: slow enough to watch the blocks go under.
    const dur = MOTION_MS.play * 8;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / dur);
      setH(Math.round(p * end * 10) / 10);
      if (p < 1) raf = requestAnimationFrame(step);
      else setPlaying(false);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, setH, MK]);
  return (
    <div {...stylex.props(x.ctl)}>
      <div {...stylex.props(x.levelRow)}>
        <label htmlFor="flood-level" {...stylex.props(s.label)}>
          Water level
        </label>
        <output htmlFor="flood-level" {...stylex.props(x.level)}>
          {ft(h)}
        </output>
      </div>
      <input
        id="flood-level"
        type="range"
        min={0}
        max={TOP_FT}
        step={0.1}
        value={h}
        aria-valuetext={`${ft(h)} above sea level`}
        onChange={(e) => setH(Number(e.target.value))}
        {...stylex.props(x.range)}
      />
      <div {...stylex.props(x.ticks)} aria-hidden="true">
        {MK.map((m) => (
          <i key={m.key} style={{ left: `${(m.h / TOP_FT) * 100}%` }} {...stylex.props(x.tickMark)} />
        ))}
      </div>
      <div {...stylex.props(x.marks)}>
        {MK.map((m) => (
          <button
            key={m.key}
            onClick={() => setH(m.h)}
            aria-pressed={Math.abs(h - m.h) < 0.05}
            {...stylex.props(x.mark, Math.abs(h - m.h) < 0.05 && x.markOn)}
          >
            <span>{m.label}</span>
            <span {...stylex.props(x.markFt)}>{ft(m.h)}</span>
          </button>
        ))}
        <button onClick={() => setPlaying((p) => !p)} {...stylex.props(x.mark, x.play)}>
          {playing ? "Stop" : "Play the rise"}
        </button>
      </div>
      <p {...stylex.props(s.small3)}>
        {on?.long ??
          `Feet above sea level (NAVD88). Most ground here stands ${Math.round(lo)} to ${Math.round(hi)} feet up.`}
      </p>
      {on ? (
        <p {...stylex.props(x.odds)}>
          <span {...stylex.props(s.strong)}>How likely. </span>
          {on.odds}
        </p>
      ) : null}
    </div>
  );
}

function Rain({ rk, setRk }: { rk: number; setRk: (k: number) => void }) {
  return (
    <div {...stylex.props(x.ctl)}>
      <p {...stylex.props(s.label)}>Rain in an hour</p>
      <div {...stylex.props(x.marks)}>
        {RAIN.map((r, k) => (
          <button
            key={r.key}
            onClick={() => setRk(k)}
            aria-pressed={rk === k}
            {...stylex.props(x.mark, rk === k && x.markOn)}
          >
            <span>{r.short}</span>
            <span {...stylex.props(x.markFt)}>{r.label}</span>
          </button>
        ))}
      </div>
      <p {...stylex.props(s.small3)}>
        From the city&rsquo;s stormwater flood maps. Ida dropped 3.15 inches in an hour in Central Park in 2021, between
        the second and third of these.
      </p>
    </div>
  );
}

function Readout({ c, total, mode }: { c: Counts; total: number; mode: Mode }) {
  const rows: [string, string][] = [
    ["Buildings reached", n0(c.buildings)],
    ["Homes over a below-ground space", n0(c.belowGround)],
    [
      mode === "surge" ? "Homes with water over the first floor" : "Homes on streets with water over a foot",
      n0(c.floorHomes),
    ],
    ["Hazardous-materials (E) lots in the water", n0(c.hazmat)],
    ["State cleanup sites in the water", n0(c.sites)],
    ["Subway entrances in the water", n0(c.entrances)],
  ];
  return (
    <div aria-live="polite" {...stylex.props(x.readout)}>
      <p {...stylex.props(x.big)}>
        {n0(c.homes)}
        <span {...stylex.props(x.of)}> of {n0(total)} homes</span>
      </p>
      <p {...stylex.props(s.small3)}>in buildings the water reaches</p>
      <dl {...stylex.props(x.dl)}>
        {rows.map(([k, v]) => (
          <div key={k} {...stylex.props(x.dlRow)}>
            <dt {...stylex.props(x.dt)}>{k}</dt>
            <dd {...stylex.props(x.dd)}>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function LotCard({
  f,
  MK,
  i,
  mode,
  h,
  rk,
  onClose,
}: {
  f: Flood;
  i: number | null;
  mode: Mode;
  h: number;
  rk: number;
  onClose: () => void;
  MK: Mark[];
}) {
  if (i == null)
    return <p {...stylex.props(s.small3, x.hint)}>Click any building on the map to see when the water reaches it.</p>;
  const l = f.lots[i]!;
  const block = Number(l.bbl.slice(1, 6)),
    lot = Number(l.bbl.slice(6));
  const now =
    mode === "surge"
      ? floorUnder(l, h)
        ? "Water over the first floor"
        : reached(l, h)
          ? `Water at the building${l.sub ? ", into its below-ground space" : ""}`
          : `Dry, ${ft(l.door - h)} to spare`
      : [
          "Dry in this rain",
          "4 inches to a foot of water outside",
          "More than a foot of water outside",
          "High-tide flooding",
        ][l.rain[rk]!]!;
  return (
    <div {...stylex.props(x.card)}>
      <div {...stylex.props(x.cardHead)}>
        <p {...stylex.props(s.big)}>
          Block {block}, lot {lot}
        </p>
        <button onClick={onClose} aria-label="Close" {...stylex.props(x.close)}>
          ×
        </button>
      </div>
      <p {...stylex.props(x.now)}>{now}</p>
      <dl {...stylex.props(x.dl)}>
        <div {...stylex.props(x.dlRow)}>
          <dt {...stylex.props(x.dt)}>Water reaches it at</dt>
          <dd {...stylex.props(x.dd)}>{ft(l.door)}</dd>
        </div>
        <div {...stylex.props(x.dlRow)}>
          <dt {...stylex.props(x.dt)}>First floor under at</dt>
          <dd {...stylex.props(x.dd)}>{l.floor == null ? "not surveyed" : ft(l.floor)}</dd>
        </div>
        <div {...stylex.props(x.dlRow)}>
          <dt {...stylex.props(x.dt)}>Below-ground space</dt>
          <dd {...stylex.props(x.dd)}>
            {l.sub === 2
              ? "Yes, with a stair or ramp down"
              : l.sub === 1
                ? "Yes"
                : l.est
                  ? "Not surveyed"
                  : "None seen"}
          </dd>
        </div>
        <div {...stylex.props(x.dlRow)}>
          <dt {...stylex.props(x.dt)}>Homes</dt>
          <dd {...stylex.props(x.dd)}>{n0(l.units)}</dd>
        </div>
        <div {...stylex.props(x.dlRow)}>
          <dt {...stylex.props(x.dt)}>Odds today</dt>
          <dd {...stylex.props(x.dd)}>{oddsToday(l, MK)}</dd>
        </div>
        <div {...stylex.props(x.dlRow)}>
          <dt {...stylex.props(x.dt)}>FEMA</dt>
          <dd {...stylex.props(x.dd)}>{["Outside the flood zones", "500-year zone", "100-year zone"][l.fema]}</dd>
        </div>
      </dl>
      <p {...stylex.props(s.small3)}>
        First reached by: {firstReached(l, MK)}.{l.est ? " Ground height estimated from its neighbors." : ""}
      </p>
      <a href={localHref(`/b/${l.bbl}`)} {...stylex.props(x.link)}>
        Open the building
      </a>
    </div>
  );
}

// ── the map ────────────────────────────────────────────────────────────────────────────────────────

interface Ink {
  water: string;
  land: string;
  here: string;
  coast: string;
  flood: string;
  dry: string;
  door: string;
  floor: string;
  fg: string;
  pick: string;
}

function FloodMap({
  st,
  f,
  mode,
  h,
  rk,
  sandy,
  pick,
  onPick,
  counts,
}: {
  st: FloodStudy;
  f: Flood;
  mode: Mode;
  h: number;
  rk: number;
  sandy: boolean;
  pick: number | null;
  onPick: (i: number | null) => void;
  counts: Counts;
}) {
  const cv = useRef<HTMLCanvasElement>(null);
  const legend = useRef<HTMLDivElement>(null);
  const [ink, setInk] = useState<Ink | null>(null);
  const { nx, ny, cell } = f.grid;
  const W = nx * S,
    H = ny * S;
  const px = (xm: number) => (xm / cell) * S;
  const py = (ym: number) => H - (ym / cell) * S;

  // Colors come from the legend swatches, which are styled with the color tokens.
  useEffect(() => {
    const el = legend.current;
    if (!el) return;
    const get = (k: string) => getComputedStyle(el.querySelector(`[data-ink="${k}"]`)!).backgroundColor;
    setInk({
      water: get("water"),
      land: get("land"),
      here: get("here"),
      coast: get("coast"),
      flood: get("flood"),
      dry: get("dry"),
      door: get("door"),
      floor: get("floor"),
      fg: get("fg"),
      pick: get("pick"),
    });
  }, []);

  useEffect(() => {
    const c = cv.current;
    if (!c || !ink) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = W * dpr;
    c.height = H * dpr;
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = ink.water;
    g.fillRect(0, 0, W, H);
    const { kind, at, fill, ground, rain } = f.grid;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const q = j * nx + i;
        const k = kind[q]!;
        if (k === 0) continue;
        g.fillStyle = k === 1 ? ink.land : ink.here;
        const X = i * S,
          Y = H - (j + 1) * S;
        g.fillRect(X, Y, S, S);
        if (k !== 2) continue;
        const a = at[q]!;
        let alpha = 0;
        if (mode === "surge") {
          if (fill[a]! <= h) {
            const d = h - ground[a]!;
            alpha = d > 6 ? 0.8 : d > 3 ? 0.62 : d > 1 ? 0.46 : 0.3;
          }
        } else {
          const r = rain[rk]![a]!;
          alpha = r === 0 ? 0 : r === 1 ? 0.34 : 0.68;
        }
        if (alpha) {
          g.globalAlpha = alpha;
          g.fillStyle = ink.flood;
          g.fillRect(X, Y, S, S);
          g.globalAlpha = 1;
        }
      }
    }
    // The neighborhood's edge.
    g.strokeStyle = ink.coast;
    g.lineWidth = 1;
    for (const ring of f.outline) {
      g.beginPath();
      ring.forEach(([xm, ym], n) => (n ? g.lineTo(px(xm!), py(ym!)) : g.moveTo(px(xm!), py(ym!))));
      g.closePath();
      g.stroke();
    }
    if (sandy) {
      g.setLineDash([3, 3]);
      g.strokeStyle = ink.flood;
      g.lineWidth = 1.5;
      for (const ring of f.sandy) {
        g.beginPath();
        ring.forEach(([xm, ym], n) => (n ? g.lineTo(px(xm!), py(ym!)) : g.moveTo(px(xm!), py(ym!))));
        g.closePath();
        g.stroke();
      }
      g.setLineDash([]);
    }
    // Buildings, sized by homes.
    f.lots.forEach((l, n) => {
      const size = l.units >= 100 ? 7 : l.units >= 20 ? 5.5 : l.units >= 4 ? 4 : l.units >= 1 ? 3 : 2;
      let fillC = ink.dry,
        alpha = 0.55;
      if (mode === "surge") {
        if (floorUnder(l, h)) [fillC, alpha] = [ink.floor, 1];
        else if (reached(l, h)) [fillC, alpha] = [ink.door, 1];
      } else {
        const r = l.rain[rk]!;
        if (r >= 2) [fillC, alpha] = [ink.floor, 1];
        else if (r === 1) [fillC, alpha] = [ink.door, 1];
      }
      g.globalAlpha = alpha;
      g.fillStyle = fillC;
      g.fillRect(px(l.x) - size / 2, py(l.y) - size / 2, size, size);
      if (n === pick) {
        g.globalAlpha = 1;
        g.strokeStyle = ink.pick;
        g.lineWidth = 2;
        g.strokeRect(px(l.x) - size / 2 - 3, py(l.y) - size / 2 - 3, size + 6, size + 6);
      }
    });
    g.globalAlpha = 1;
    // Sewer overflow pipes: hollow squares on the shore.
    g.strokeStyle = ink.fg;
    g.lineWidth = 1.2;
    for (const o of f.outfalls) if (o.kind === "CSO") g.strokeRect(px(o.x) - 3.5, py(o.y) - 3.5, 7, 7);
    // Cleanup sites: triangles, filled when the water is on them.
    for (const sI of f.sites) {
      const wet = mode === "surge" ? sI.level <= h : false;
      g.beginPath();
      g.moveTo(px(sI.x), py(sI.y) - 4.5);
      g.lineTo(px(sI.x) + 4, py(sI.y) + 3);
      g.lineTo(px(sI.x) - 4, py(sI.y) + 3);
      g.closePath();
      g.strokeStyle = wet ? ink.floor : ink.fg;
      g.stroke();
    }
    // Subway entrances: rings.
    for (const e of f.entrances) {
      const wet = mode === "surge" ? e.level <= h : e.rain[rk]! > 0;
      g.beginPath();
      g.arc(px(e.x), py(e.y), 3.5, 0, Math.PI * 2);
      g.strokeStyle = wet ? ink.floor : ink.fg;
      g.stroke();
    }
  }, [f, ink, mode, h, rk, sandy, pick, W, H, nx, ny]);

  // Pick the building nearest the pointer, within a few pixels.
  const hit = (ev: React.MouseEvent<HTMLCanvasElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const mx = ((ev.clientX - r.left) / r.width) * W,
      my = ((ev.clientY - r.top) / r.height) * H;
    let best = -1,
      bd = 10 * 10;
    f.lots.forEach((l, n) => {
      const d = (px(l.x) - mx) ** 2 + (py(l.y) - my) ** 2;
      if (d < bd) {
        bd = d;
        best = n;
      }
    });
    return best;
  };
  const label =
    mode === "surge"
      ? `Map of ${st.place} with the water at ${ft(h)}: it reaches ${n0(counts.buildings)} buildings with ${n0(counts.homes)} homes.`
      : `Map of ${st.place} in the rain scenario ${RAIN[rk]!.label}: water stands by ${n0(counts.buildings)} buildings with ${n0(counts.homes)} homes.`;
  return (
    <figure {...stylex.props(s.fig)}>
      <div {...stylex.props(x.frame)}>
        <canvas
          ref={cv}
          role="img"
          aria-label={label}
          onClick={(e) => {
            const i = hit(e);
            onPick(i >= 0 ? i : null);
          }}
          onMouseMove={(e) => {
            e.currentTarget.style.cursor = hit(e) >= 0 ? "pointer" : "";
          }}
          {...stylex.props(x.canvas)}
        />
        {st.labels.map((lb) => (
          <span
            key={lb.text}
            aria-hidden="true"
            style={{ left: `${(px(lb.x) / W) * 100}%`, top: `${(py(lb.y) / H) * 100}%` }}
            {...stylex.props(x.mapLabel, lb.water && x.waterLabel)}
          >
            {lb.text}
          </span>
        ))}
      </div>
      <div ref={legend} {...stylex.props(x.legend)}>
        <span {...stylex.props(x.key)}>
          <i data-ink="dry" {...stylex.props(x.sw, x.swDry)} />
          Dry
        </span>
        <span {...stylex.props(x.key)}>
          <i data-ink="door" {...stylex.props(x.sw, x.swDoor)} />
          {mode === "surge" ? "Water at the building" : "4 in to 1 ft outside"}
        </span>
        <span {...stylex.props(x.key)}>
          <i data-ink="floor" {...stylex.props(x.sw, x.swFloor)} />
          {mode === "surge" ? "Over the first floor" : "Over a foot outside"}
        </span>
        <span {...stylex.props(x.key)}>
          <i data-ink="flood" {...stylex.props(x.sw, x.swFlood)} />
          Floodwater
        </span>
        {sandy ? (
          <span {...stylex.props(x.key)}>
            <i aria-hidden="true" {...stylex.props(x.swSandy)} />
            Where Sandy's water reached, 2012
          </span>
        ) : null}
        <span {...stylex.props(x.key)}>
          <i aria-hidden="true" {...stylex.props(x.glyph)}>
            □
          </i>
          Sewer overflow pipe
        </span>
        <span {...stylex.props(x.key)}>
          <i aria-hidden="true" {...stylex.props(x.glyph)}>
            △
          </i>
          State cleanup site
        </span>
        <span {...stylex.props(x.key)}>
          <i aria-hidden="true" {...stylex.props(x.glyph)}>
            ○
          </i>
          Subway entrance
        </span>
        <i data-ink="water" {...stylex.props(x.hidden, x.inkWater)} />
        <i data-ink="land" {...stylex.props(x.hidden, x.inkLand)} />
        <i data-ink="here" {...stylex.props(x.hidden, x.inkHere)} />
        <i data-ink="coast" {...stylex.props(x.hidden, x.inkCoast)} />
        <i data-ink="fg" {...stylex.props(x.hidden, x.inkFg)} />
        <i data-ink="pick" {...stylex.props(x.hidden, x.inkPick)} />
      </div>
      <figcaption {...stylex.props(s.cap)}>
        Each square is a building, sized by its homes. Water enters from {st.waters} and rises over the ground the city
        measured; the map has no sea walls, so read high levels as an upper bound.
      </figcaption>
    </figure>
  );
}

const x = stylex.create({
  sim: {
    display: "grid",
    gridTemplateColumns: { default: "minmax(0,1fr) 340px", [media.phone]: "1fr" },
    gap: "24px",
    alignItems: "start",
    borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule,
    paddingTop: "32px",
  },
  mapCol: { minWidth: 0 },
  frame: { position: "relative", borderWidth: "1px", borderStyle: "solid", borderColor: color.rule, backgroundColor: color.void, lineHeight: 0 },
  canvas: { display: "block", width: "100%", height: "auto", touchAction: "manipulation" },
  mapLabel: {
    position: "absolute",
    transform: "translate(-50%, -50%)",
    fontSize: t.xs,
    lineHeight: 1,
    color: color.fg2,
    letterSpacing: "0.04em",
    whiteSpace: "nowrap",
    pointerEvents: "none",
    textShadow: `0 0 3px ${color.void}, 0 0 3px ${color.void}`,
  },
  waterLabel: { color: color.fg3, fontStyle: "italic" },
  legend: { display: "flex", flexWrap: "wrap", gap: "8px 16px", fontSize: t.sm, color: color.fg2 },
  key: { display: "inline-flex", alignItems: "center", gap: "6px" },
  sw: { display: "inline-block", width: "10px", height: "10px", flexShrink: 0 },
  swDry: { backgroundColor: color.fg3, opacity: 0.55 },
  swDoor: { backgroundColor: color.typical },
  swFloor: { backgroundColor: color.worse },
  swFlood: { backgroundColor: color.ice, opacity: 0.6 },
  swSandy: { display: "inline-block", width: "14px", height: 0, borderTopWidth: "2px", borderTopStyle: "dashed", borderTopColor: color.ice, flexShrink: 0 },
  odds: { margin: 0, fontSize: t.sm, color: color.fg2, borderLeftWidth: "2px", borderLeftStyle: "solid", borderLeftColor: color.ice, paddingLeft: "10px" },
  glyph: { fontStyle: "normal", color: color.fg2, fontSize: t.sm, lineHeight: 1 },
  hidden: { display: "none" },
  inkWater: { backgroundColor: color.void },
  inkLand: { backgroundColor: color.panel },
  inkHere: { backgroundColor: color.raise },
  inkCoast: { backgroundColor: color.rule2 },
  inkFg: { backgroundColor: color.fg2 },
  inkPick: { backgroundColor: color.fg },
  panel: {
    display: "flex",
    flexDirection: "column",
    gap: "20px",
    position: { default: "sticky", [media.phone]: "static" },
    top: "80px",
  },
  tabs: { display: "grid", gridTemplateColumns: "1fr 1fr", borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2 },
  tab: {
    minHeight: "40px",
    border: "none",
    backgroundColor: { default: "transparent", ":hover": color.raise },
    color: color.fg2,
    fontSize: t.md,
    fontWeight: t.w500,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  tabOn: { backgroundColor: { default: color.fg, ":hover": color.fg }, color: color.void },
  ctl: { display: "flex", flexDirection: "column", gap: "10px" },
  levelRow: { display: "flex", justifyContent: "space-between", alignItems: "baseline" },
  level: { fontSize: t.xl, fontWeight: t.w500, color: color.fg },
  range: { width: "100%", accentColor: color.ice, margin: 0 },
  ticks: { position: "relative", height: "6px", marginTop: "-6px", marginInline: "8px" },
  tickMark: { position: "absolute", top: 0, width: "1px", height: "6px", backgroundColor: color.fg3 },
  marks: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" },
  mark: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: "2px",
    minHeight: "44px",
    paddingInline: "10px",
    paddingBlock: "6px",
    borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2,
    backgroundColor: { default: "transparent", ":hover": color.raise },
    color: color.fg,
    fontSize: t.sm,
    textAlign: "left",
    cursor: "pointer",
    transitionProperty: "transform",
    transitionDuration: motion.press,
    transform: { default: null, ":active": `scale(${motion.pressScale})` },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  markOn: { borderColor: color.ice, backgroundColor: color.raise },
  markFt: { color: color.fg3, fontSize: t.xs },
  play: { justifyContent: "center", gridColumn: "1 / -1", alignItems: "center", fontWeight: t.w500 },
  readout: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule,
    paddingTop: "16px",
  },
  big: { margin: 0, fontSize: "2.5rem", lineHeight: 1, fontWeight: 300, letterSpacing: "-0.03em", color: color.fg },
  of: { fontSize: t.md, color: color.fg3, letterSpacing: 0, fontWeight: t.w400 },
  dl: { margin: 0, marginTop: "8px", display: "flex", flexDirection: "column" },
  dlRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: "12px",
    minHeight: "28px",
    alignItems: "center",
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule,
    fontSize: t.sm,
  },
  dt: { color: color.fg2 },
  dd: { marginInlineStart: 0, color: color.fg, fontWeight: t.w500, textAlign: "right" },
  check: { display: "flex", gap: "8px", alignItems: "center", fontSize: t.sm, color: color.fg2, cursor: "pointer" },
  loading: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    minHeight: { default: "560px", [media.phone]: "360px" },
    borderWidth: "1px", borderStyle: "solid", borderColor: color.rule,
    color: color.fg3,
  },
  hint: { borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, paddingTop: "16px" },
  card: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2,
    padding: "14px",
    backgroundColor: color.panel,
  },
  cardHead: { display: "flex", justifyContent: "space-between", alignItems: "center" },
  close: {
    border: "none",
    backgroundColor: "transparent",
    color: color.fg3,
    fontSize: t.lg,
    cursor: "pointer",
    minWidth: "32px",
    minHeight: "32px",
  },
  now: { margin: 0, color: color.fg, fontSize: t.md },
  link: { color: color.ice, fontSize: t.sm },
  table: { display: "flex", flexDirection: "column" },
  tr: {
    display: "grid",
    gridTemplateColumns: { default: "minmax(0,1fr) 84px 84px 120px 110px", [media.phone]: "minmax(0,1fr) 72px 72px" },
    gap: "12px",
    alignItems: "center",
    minHeight: "48px",
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule,
    fontSize: t.sm,
  },
  th: { color: color.fg3, fontSize: t.xs, minHeight: "32px" },
  name: { display: "flex", flexDirection: "column", gap: "2px", paddingBlock: "6px" },
  sub: { color: color.fg3, fontSize: t.xs },
  hide: { display: { default: "block", [media.phone]: "none" } },
  block: {
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    paddingBlock: "20px",
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule,
  },
});
