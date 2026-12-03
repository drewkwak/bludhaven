// The donate page (ADR 0030). A poster, not a form: a giant headline over the city drawn as dots,
// one per stretch of the city the site covers, which light up from the Battery outward as the amount
// grows (decoration: the light is the amount's size, not where the money goes). Under it, chunky
// amounts and one big button, a ticker of live facts about the site, and three numbered reasons.
// POST /api/v1/donate answers with a Stripe Checkout link, so the card is typed on Stripe's page,
// never this one. With only a payment link configured, the button opens that link for the same
// amount, one time. The words live in messages/*.json under donate_*.
import * as stylex from "@stylexjs/stylex";
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { BRAND_NAME } from "@bludhaven/ui/brand";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { MOTION_MS, motion } from "@bludhaven/ui/tokens/motion.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { getLocale, intlLocale, localHref } from "../../lib/i18n";
import { loadPool, type PoolStatus } from "../../lib/pool";
import { m } from "../../paraglide/messages.js";
import type { Money } from "./config";
import type { DonateFacts } from "./facts";
import { DEFAULT_PRESET, PRESETS, centsOf, litShare, usdLabel, type CityDots, type Every } from "./gift";

const brand = { brand: BRAND_NAME };
const REDUCED = "@media (prefers-reduced-motion: reduce)";

/** The reasons, in order. Each is a heading and a paragraph from the messages. */
const ABOUT = (): [string, string][] => [
  [m.donate_what_h(brand), m.donate_what_p()],
  [m.donate_cost_h(), m.donate_cost_p()],
  [m.donate_why_h(), m.donate_why_p()],
];

const num = (n: number) => n.toLocaleString(intlLocale());

/** "3 hours ago", "yesterday", in the page's language. */
function ago(iso: string, now: number): string {
  const s = (Date.parse(iso) - now) / 1000;
  const f = new Intl.RelativeTimeFormat(intlLocale(), { numeric: "auto" });
  if (Math.abs(s) < 3600) return f.format(Math.round(s / 60), "minute");
  if (Math.abs(s) < 86400) return f.format(Math.round(s / 3600), "hour");
  return f.format(Math.round(s / 86400), "day");
}

/** Now, ticking once a minute, so the "ago" times stay true while the page is open. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export function Donate({ money, facts, thanks }: { money: Money; facts: DonateFacts; thanks?: Every }) {
  const [pool, setPool] = useState<PoolStatus | undefined>();
  useEffect(() => {
    const c = new AbortController();
    void loadPool(c.signal).then((p) => p && setPool(p));
    return () => c.abort();
  }, []);
  const now = useNow();
  const [cents, setCents] = useState<number | undefined>(DEFAULT_PRESET * 100);

  const ticks = [
    facts.datasets ? m.donate_tick_datasets({ n: num(facts.datasets) }) : undefined,
    facts.latest ? m.donate_tick_fresh({ ago: ago(facts.latest, now) }) : undefined,
    pool ? m.donate_tick_pool({ n: num(pool.pool) }) : undefined,
    m.donate_tick_free(),
    m.donate_tick_account(),
    m.donate_tick_ads(),
    m.donate_tick_open(),
    ...facts.recent.map((r) => `${r.name} · ${ago(r.at, now)}`),
  ].filter((x): x is string => !!x);

  return (
    <div {...stylex.props(s.page)}>
      {thanks ? <Thanks every={thanks} /> : null}
      <section {...stylex.props(s.hero)}>
        <div {...stylex.props(s.heroText)}>
          <h1 {...stylex.props(s.h1)}>
            <Headline />
          </h1>
          <p {...stylex.props(s.lede)}>{m.donate_lede(brand)}</p>
        </div>
        {facts.dots ? <City dots={facts.dots} cents={cents} /> : null}
      </section>

      <section aria-label={m.donate_form()} {...stylex.props(s.band)}>
        <Gift money={money} onAmount={setCents} />
      </section>

      <Ticker items={ticks} />

      <section {...stylex.props(s.reasons)}>
        {ABOUT().map(([h, p], i) => (
          <section key={h} {...stylex.props(s.reason)}>
            <p aria-hidden="true" {...stylex.props(s.index)}>
              {String(i + 1).padStart(2, "0")}
            </p>
            <h2 {...stylex.props(s.h2)}>{h}</h2>
            <p {...stylex.props(s.p)}>{p}</p>
          </section>
        ))}
      </section>
    </div>
  );
}

/** The headline with the site's name drawn in outline, wherever the language puts it. */
function Headline() {
  const words = m.donate_h1(brand).split(BRAND_NAME);
  return (
    <>
      {words.map((w, i) => (
        <Fragment key={i}>
          {i ? <span {...stylex.props(s.outline)}>{BRAND_NAME}</span> : null}
          {w}
        </Fragment>
      ))}
    </>
  );
}

/** Grid spacing and dot size, in the drawing's own units. */
const CELL = 10;
const R = 3.1;
/** Dots at the edge of the light, drawn brighter. */
const EDGE = 40;

/** One dot as path commands: two arcs, so thousands of dots are three path elements. */
const dotPath = (c: number, r: number) => `M${c * CELL + CELL / 2 - R} ${r * CELL + CELL / 2}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0`;

function City({ dots, cents }: { dots: CityDots; cents: number | undefined }) {
  const cells = useMemo(() => dots.cells.split(" ").map((x) => x.split(".").map(Number) as [number, number, number]), [dots.cells]);
  const paths = useMemo(() => cells.map(([c, r]) => dotPath(c, r)), [cells]);
  const at = useMemo(() => new Map(cells.map(([c, r, n]) => [`${c}.${r}`, n])), [cells]);
  const target = Math.round(litShare(cents ?? 0) * cells.length);
  // The lit count runs toward the target, so the light spreads instead of jumping.
  const [lit, setLit] = useState(0);
  const litRef = useRef(0);
  useEffect(() => {
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = litRef.current;
    if (still || from === target) {
      litRef.current = target;
      setLit(target);
      return;
    }
    const t0 = performance.now();
    let id = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / MOTION_MS.rise);
      const e = 1 - Math.pow(1 - k, 3);
      litRef.current = Math.round(from + (target - from) * e);
      setLit(litRef.current);
      if (k < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [target]);

  const [hover, setHover] = useState<{ c: number; r: number; n: number } | undefined>();
  const svgRef = useRef<SVGSVGElement>(null);
  function move(e: PointerEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    const c0 = Math.floor(p.x / CELL), r0 = Math.floor(p.y / CELL);
    let best: { c: number; r: number; n: number } | undefined;
    let d = Infinity;
    for (let dc = -1; dc <= 1; dc++)
      for (let dr = -1; dr <= 1; dr++) {
        const c = c0 + dc, r = r0 + dr;
        const n = at.get(`${c}.${r}`);
        if (n === undefined) continue;
        const dd = Math.hypot(c * CELL + CELL / 2 - p.x, r * CELL + CELL / 2 - p.y);
        if (dd < d) [d, best] = [dd, { c, r, n }];
      }
    setHover(best);
  }

  const pct = Math.round((lit / Math.max(1, cells.length)) * 100);
  return (
    <figure {...stylex.props(s.city)}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${dots.w * CELL} ${dots.h * CELL}`}
        aria-hidden="true"
        onPointerMove={move}
        onPointerLeave={() => setHover(undefined)}
        {...stylex.props(s.svg)}
      >
        <path d={paths.slice(lit).join("")} {...stylex.props(s.off)} />
        <path d={paths.slice(0, Math.max(0, lit - EDGE)).join("")} {...stylex.props(s.on)} />
        <path d={paths.slice(Math.max(0, lit - EDGE), lit).join("")} {...stylex.props(s.edge)} />
        {hover ? <circle cx={hover.c * CELL + CELL / 2} cy={hover.r * CELL + CELL / 2} r={R * 2.4} {...stylex.props(s.ring)} /> : null}
      </svg>
      <figcaption {...stylex.props(s.caption)}>
        <span aria-hidden="true" {...stylex.props(s.where)}>
          {hover ? dots.ntas[hover.n] : `${pct}%`}
        </span>
        <span>{m.donate_map_note(brand)}</span>
      </figcaption>
    </figure>
  );
}

function Ticker({ items }: { items: string[] }) {
  const row = (hide: boolean) => (
    <ul aria-hidden={hide || undefined} {...stylex.props(s.tickRow)}>
      {items.map((x, i) => (
        <li key={i} {...stylex.props(s.tick)}>
          <span aria-hidden="true" {...stylex.props(s.tickDot)} />
          {x}
        </li>
      ))}
    </ul>
  );
  return (
    <div {...stylex.props(s.ticker)}>
      <div {...stylex.props(s.tickTrack)}>
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}

function Thanks({ every }: { every: Every }) {
  return (
    <div role="status" {...stylex.props(s.thanks)}>
      <p {...stylex.props(s.thanksH)}>{m.donate_thanks_h()}</p>
      <p {...stylex.props(s.thanksP)}>{every === "month" ? m.donate_thanks_month() : m.donate_thanks_once()}</p>
    </div>
  );
}

function Gift({ money, onAmount }: { money: Money; onAmount: (cents: number | undefined) => void }) {
  const checkout = money.donate === "checkout";
  // A fork or a copy with no payment set up shows the amounts with the button off.
  const off = !money.donate;
  const [every, setEvery] = useState<Every>("once");
  const [usd, setUsd] = useState<number>(DEFAULT_PRESET);
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<"idle" | "going" | "failed">("idle");
  const typedCents = typed.trim() ? centsOf(typed) : undefined;
  const bad = typed.trim() !== "" && typedCents === undefined;
  const cents = typed.trim() ? typedCents : usd * 100;
  const monthly = checkout && every === "month";
  const label = cents === undefined ? "—" : usdLabel(cents);
  useEffect(() => onAmount(cents), [cents, onAmount]);

  function pick(d: number) {
    setUsd(d);
    setTyped("");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (cents === undefined || state === "going") return;
    if (!checkout) {
      // Only a payment link: Stripe's page asks for the amount, so the note under the button says which.
      if (money.chipIn) location.assign(localHref(money.chipIn));
      return;
    }
    setState("going");
    try {
      const r = await fetch("/api/v1/donate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cents, every, lang: getLocale() }),
      });
      const x = (await r.json().catch(() => null)) as { url?: unknown } | null;
      if (r.ok && typeof x?.url === "string" && x.url.startsWith("https://checkout.stripe.com/")) {
        location.assign(localHref(x.url));
        return;
      }
    } catch {
      // Falls through to the failed note.
    }
    setState("failed");
  }

  return (
    <form onSubmit={submit} {...stylex.props(s.form)}>
      <div {...stylex.props(s.pickSide)}>
        {checkout ? (
          <div role="group" aria-label={m.donate_every()} {...stylex.props(s.seg)}>
            {(["once", "month"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={every === v} onClick={() => setEvery(v)} {...stylex.props(s.segBtn, every === v && s.segOn)}>
                {v === "once" ? m.donate_once() : m.donate_month()}
              </button>
            ))}
          </div>
        ) : null}
        <div {...stylex.props(s.amounts)}>
          {PRESETS.map((d) => {
            const on = !typed.trim() && usd === d;
            return (
              <button key={d} type="button" aria-pressed={on} onClick={() => pick(d)} {...stylex.props(s.amt, on && s.amtOn)}>
                ${d}
              </button>
            );
          })}
          <label {...stylex.props(s.amt, s.custom, typed.trim() !== "" && s.amtOn)}>
            <span aria-hidden="true" {...stylex.props(s.customSign)}>$</span>
            <input
              inputMode="decimal"
              autoComplete="off"
              placeholder={m.donate_other()}
              aria-label={m.donate_other_label()}
              aria-invalid={bad || undefined}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              {...stylex.props(s.customIn)}
            />
          </label>
        </div>
        {bad ? <p role="alert" {...stylex.props(s.small, s.warn)}>{m.donate_bad_amount()}</p> : null}
      </div>

      <div {...stylex.props(s.goSide)}>
        <button type="submit" disabled={off || cents === undefined || state === "going"} {...stylex.props(s.go)}>
          <span {...stylex.props(s.goAmt)}>
            {label}
            {monthly && cents !== undefined ? <span {...stylex.props(s.per)}>{m.donate_per_month()}</span> : null}
          </span>
          <span {...stylex.props(s.goWord)}>
            {state === "going" ? m.donate_going() : !checkout ? m.donate_link_word() : m.donate_title()}
            {state === "going" ? null : <span aria-hidden="true">&nbsp;→</span>}
          </span>
        </button>
        {state === "failed" ? <p role="alert" {...stylex.props(s.small, s.warn)}>{m.donate_failed()}</p> : null}
        {off ? <p {...stylex.props(s.small)}>{m.donate_off()}</p> : null}
        {!off && !checkout && cents !== undefined ? <p {...stylex.props(s.small)}>{m.donate_link_note({ usd: label })}</p> : null}
        <p {...stylex.props(s.small)}>{m.donate_fine(brand)}</p>
        {monthly ? <p {...stylex.props(s.small)}>{m.donate_cancel()}</p> : null}
      </div>
    </form>
  );
}

const focus = { outline: { default: "none", ":focus-visible": `${shape.focus} solid ${color.ice}` }, outlineOffset: shape.focusOffset } as const;
const bare = { borderWidth: 0, backgroundColor: "transparent", fontFamily: t.family, cursor: "pointer", ...focus } as const;
const hair = { borderWidth: shape.border, borderStyle: "solid", borderColor: color.rule2 } as const;
const label = { margin: 0, fontSize: t.xs, fontWeight: t.w500, letterSpacing: "0.12em", textTransform: "uppercase", color: color.fg3 } as const;
const gutter = { paddingInline: { default: space.s8, [media.phone]: space.s4 } } as const;
const rule = { borderTopWidth: layout.hairline, borderTopStyle: "solid", borderTopColor: color.rule } as const;

const crawl = stylex.keyframes({ from: { transform: "translateX(0)" }, to: { transform: "translateX(-50%)" } });
const glow = stylex.keyframes({ "0%, 100%": { opacity: 1 }, "50%": { opacity: 0.55 } });

const s = stylex.create({
  page: { backgroundColor: color.void, color: color.fg, overflowX: "clip" },

  hero: {
    ...gutter,
    display: "grid", alignItems: "center", columnGap: space.s8, rowGap: space.s5,
    gridTemplateColumns: { default: "minmax(0, 6fr) minmax(0, 5fr)", [media.phone]: "minmax(0, 1fr)" },
    paddingBlock: { default: space.s6, [media.phone]: space.s5 },
  },
  heroText: { minWidth: 0, display: "flex", flexDirection: "column", gap: space.s5 },
  h1: {
    margin: 0, fontSize: "clamp(3.25rem, 9.5vw, 9.5rem)", lineHeight: 0.86, fontWeight: t.w600,
    letterSpacing: "-0.055em", textTransform: "uppercase", color: color.fg, overflowWrap: "anywhere",
  },
  outline: { color: "transparent", WebkitTextStrokeWidth: "0.025em", WebkitTextStrokeColor: color.better },
  lede: { margin: 0, maxWidth: "34em", color: color.fg2, fontSize: t.lg, lineHeight: t.lhLede },

  city: { margin: 0, minWidth: 0, display: "flex", flexDirection: "column", gap: space.s2 },
  svg: { display: "block", width: "100%", height: "auto", maxHeight: { default: "56vh", [media.phone]: "44vh" }, touchAction: "manipulation" },
  off: { fill: color.rule2 },
  on: { fill: color.better },
  edge: { fill: color.fg, animationName: glow, animationDuration: motion.working, animationIterationCount: "infinite", animationTimingFunction: motion.easeInOut },
  ring: { fill: "none", stroke: color.ice, strokeWidth: 1.5 },
  caption: { display: "flex", alignItems: "baseline", gap: space.s3, flexWrap: "wrap", fontSize: t.sm, color: color.fg3, ...rule, paddingTop: space.s2 },
  where: { ...label, color: color.better, fontVariantNumeric: "tabular-nums", minWidth: "6em" },

  band: { ...gutter, ...rule, paddingBlock: { default: space.s6, [media.phone]: space.s5 }, backgroundColor: color.panel },
  form: {
    display: "grid", columnGap: space.s8, rowGap: space.s5, alignItems: "start",
    gridTemplateColumns: { default: "minmax(0, 6fr) minmax(0, 5fr)", [media.phone]: "minmax(0, 1fr)" },
  },
  pickSide: { minWidth: 0, display: "flex", flexDirection: "column", gap: space.s3 },
  seg: { display: "inline-grid", gridTemplateColumns: "1fr 1fr", justifySelf: "start", alignSelf: "start", ...hair, borderRadius: shape.radius, overflow: "hidden" },
  segBtn: { ...bare, minHeight: layout.touch, paddingInline: space.s5, fontSize: t.md, color: color.fg2, whiteSpace: "nowrap", textTransform: "uppercase", letterSpacing: "0.08em" },
  segOn: { backgroundColor: color.fg, color: color.void, fontWeight: t.w600 },

  amounts: { display: "grid", gridTemplateColumns: { default: "repeat(3, minmax(0, 1fr))", [media.phone]: "repeat(3, minmax(0, 1fr))" }, gap: space.s2 },
  amt: {
    ...bare, ...hair, display: "flex", alignItems: "center", justifyContent: "center", minHeight: { default: "72px", [media.phone]: "60px" }, borderRadius: shape.radius,
    fontSize: "clamp(1.375rem, 2.4vw, 2rem)", fontWeight: t.w600, letterSpacing: "-0.02em", color: color.fg2, fontVariantNumeric: "tabular-nums",
    borderColor: { default: color.rule2, ":hover": color.fg3 },
    transform: { default: null, ":active": `scale(${motion.pressScale})` }, transitionProperty: "transform", transitionDuration: motion.press,
  },
  amtOn: { backgroundColor: color.better, color: color.void, borderColor: color.better },
  custom: { gap: space.s1, paddingInline: space.s3, cursor: "text" },
  customSign: { opacity: 0.7 },
  customIn: {
    width: "100%", minWidth: 0, borderWidth: 0, padding: 0, backgroundColor: "transparent", color: "inherit",
    fontFamily: t.family, fontSize: "inherit", fontWeight: "inherit", letterSpacing: "inherit", fontVariantNumeric: "tabular-nums", outline: "none",
    "::placeholder": { color: color.fg3, fontWeight: t.w400 },
  },

  goSide: { minWidth: 0, display: "flex", flexDirection: "column", gap: space.s2 },
  go: {
    ...bare, display: "flex", flexDirection: "column", alignItems: "flex-start", justifyContent: "space-between", gap: space.s2,
    minHeight: { default: "152px", [media.phone]: "120px" }, padding: { default: space.s5, [media.phone]: space.s4 }, textAlign: "start",
    backgroundColor: { default: color.fg, ":hover": color.better }, color: color.void, borderRadius: shape.radius,
    opacity: { default: 1, ":disabled": 0.35 }, cursor: { default: "pointer", ":disabled": "default" },
    transform: { default: null, ":active": `scale(${motion.pressScale})` }, transitionProperty: "transform, background-color", transitionDuration: motion.press,
  },
  goAmt: { display: "flex", alignItems: "baseline", gap: space.s2, fontSize: "clamp(2.75rem, 5.5vw, 4.5rem)", lineHeight: 0.9, fontWeight: t.w600, letterSpacing: "-0.045em", fontVariantNumeric: "tabular-nums" },
  per: { fontSize: t.lg, letterSpacing: 0, fontWeight: t.w500 },
  goWord: { fontSize: t.lg, fontWeight: t.w600, textTransform: "uppercase", letterSpacing: "0.1em" },

  ticker: { overflow: "hidden", ...rule, borderBottomWidth: layout.hairline, borderBottomStyle: "solid", borderBottomColor: color.rule, backgroundColor: color.void },
  tickTrack: {
    display: "flex", width: "max-content",
    animationName: { default: crawl, [REDUCED]: "none" }, animationDuration: "60s", animationTimingFunction: "linear", animationIterationCount: "infinite",
    ":hover": { animationPlayState: "paused" },
  },
  tickRow: { display: "flex", listStyle: "none", margin: 0, padding: 0 },
  tick: { ...label, color: color.fg2, display: "flex", alignItems: "center", gap: space.s3, paddingBlock: space.s3, paddingInline: space.s4, whiteSpace: "nowrap" },
  tickDot: { width: "6px", height: "6px", borderRadius: shape.round, backgroundColor: color.better, flex: "none" },

  reasons: {
    ...gutter, paddingBlock: { default: space.s8, [media.phone]: space.s6 },
    display: "grid", gap: { default: space.s8, [media.phone]: space.s6 },
    gridTemplateColumns: { default: "repeat(3, minmax(0, 1fr))", [media.phone]: "minmax(0, 1fr)" },
  },
  reason: { minWidth: 0, display: "flex", flexDirection: "column", gap: space.s2 },
  index: {
    margin: 0, fontSize: "clamp(3rem, 6vw, 5rem)", lineHeight: 0.9, fontWeight: t.w600, letterSpacing: "-0.05em",
    color: "transparent", WebkitTextStrokeWidth: "1.5px", WebkitTextStrokeColor: color.fg3, fontVariantNumeric: "tabular-nums",
  },
  h2: { margin: 0, fontSize: t.xl, fontWeight: t.w600, letterSpacing: t.trackTitle, color: color.fg },
  p: { margin: 0, color: color.fg2, fontSize: t.md, lineHeight: t.lhLede },

  thanks: { ...gutter, paddingBlock: space.s4, backgroundColor: color.better, color: color.void, display: "flex", flexDirection: "column", gap: space.s1 },
  thanksH: { margin: 0, fontSize: t.xl, fontWeight: t.w600, letterSpacing: t.trackTitle, textTransform: "uppercase" },

  thanksP: { margin: 0, fontSize: t.md, lineHeight: t.lh },

  small: { margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  warn: { color: color.worse },
});
