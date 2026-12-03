// The donate page (ADR 0030), one screen on a computer: the Statue of Liberty in light over Lower
// Manhattan (LibertyStage, its own chunk) with three short reasons under it, and beside it the title,
// the gift and four live facts. POST /api/v1/donate answers with a Stripe Checkout link, so the card
// is typed on Stripe's page, never this one. With only a payment link configured there are no
// amounts, just one button to that link. The words live in messages/*.json under donate_*.
import * as stylex from "@stylexjs/stylex";
import { lazy, Suspense, useEffect, useState, type FormEvent } from "react";
import { BRAND_NAME } from "@bludhaven/ui/brand";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { getLocale, intlLocale, localHref } from "../../lib/i18n";
import { loadPool, type PoolStatus } from "../../lib/pool";
import { m } from "../../paraglide/messages.js";
import type { Money } from "./config";
import type { DonateFacts } from "./facts";
import { DEFAULT_PRESET, PRESETS, centsOf, usdLabel, type Every } from "./gift";

const brand = { brand: BRAND_NAME };
/** The hologram and its geometry load on their own chunk, after the page. */
const LibertyStage = lazy(() => import("./LibertyStage"));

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
  return (
    <div {...stylex.props(s.page)}>
      <div {...stylex.props(s.hero)}>
        <figure {...stylex.props(s.stage)}>
          <div {...stylex.props(s.canvasBox)}>
            <Suspense fallback={null}>
              <LibertyStage label={m.donate_stage_label()} />
            </Suspense>
          </div>
          <figcaption {...stylex.props(s.caption)}>
            {m.donate_scan_credit()}{" "}
            <a
              href="https://sketchfab.com/3d-models/statue-of-liberty-bronze-model-5b9aa58d51624f01b9009b52379bf18a" // secrets-allow
              {...stylex.props(s.credit)}
            >
              Statue Of Liberty Bronze Model
            </a>
            , jerryfisher,{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/" rel="license" {...stylex.props(s.credit)}>
              CC BY 4.0
            </a>
          </figcaption>
        </figure>
        <div {...stylex.props(s.left)}>
          <header {...stylex.props(s.head)}>
            <h1 {...stylex.props(s.h1)}>{m.donate_h1(brand)}</h1>
            <p {...stylex.props(s.lede)}>{m.donate_lede(brand)}</p>
          </header>
          <dl {...stylex.props(s.stats)}>
            <Stat k={m.donate_stat_datasets()} v={facts.datasets ? num(facts.datasets) : "—"} />
            <Stat k={m.donate_stat_fresh()} v={facts.latest ? ago(facts.latest, now) : "—"} />
            <Stat k={m.donate_stat_pool()} v={pool ? num(pool.pool) : "—"} />
            <Stat k={m.donate_stat_price()} v={m.donate_stat_free()} />
          </dl>
        </div>
        <section aria-label={m.donate_form()} {...stylex.props(s.console)}>
          {thanks ? <Thanks every={thanks} /> : null}
          <Gift money={money} />
        </section>
      </div>
      <section {...stylex.props(s.about)}>
        {ABOUT().map(([h, p]) => (
          <section key={h} {...stylex.props(s.item)}>
            <h2 {...stylex.props(s.h2)}>{h}</h2>
            <p {...stylex.props(s.p)}>{p}</p>
          </section>
        ))}
      </section>
    </div>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div {...stylex.props(s.stat)}>
      <dt {...stylex.props(s.label)}>{k}</dt>
      <dd {...stylex.props(s.statV)}>{v}</dd>
    </div>
  );
}

function Thanks({ every }: { every: Every }) {
  return (
    <div role="status" {...stylex.props(s.thanks)}>
      <p {...stylex.props(s.thanksH)}>{m.donate_thanks_h()}</p>
      <p {...stylex.props(s.small)}>{every === "month" ? m.donate_thanks_month() : m.donate_thanks_once()}</p>
    </div>
  );
}

function Gift({ money }: { money: Money }) {
  // Only Checkout carries an amount through to Stripe. With only a payment link, Stripe's page
  // asks for the amount, so this page shows no amounts at all: one button to that page.
  if (money.donate !== "checkout") return <LinkOnly money={money} />;
  return <Amounts />;
}

function LinkOnly({ money }: { money: Money }) {
  const off = !money.chipIn;
  return (
    <div {...stylex.props(s.form)}>
      {off ? (
        <span aria-disabled="true" {...stylex.props(s.go, s.goOff)}>{m.donate_link_word()}</span>
      ) : (
        <a href={localHref(money.chipIn!)} {...stylex.props(s.go)}>
          {m.donate_link_word()}
          <span aria-hidden="true">&nbsp;→</span>
        </a>
      )}
      {off ? <p {...stylex.props(s.small)}>{m.donate_off()}</p> : null}
      <p {...stylex.props(s.small)}>{m.donate_fine(brand)}</p>
    </div>
  );
}

function Amounts() {
  const [every, setEvery] = useState<Every>("once");
  const [usd, setUsd] = useState<number>(DEFAULT_PRESET);
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<"idle" | "going" | "failed">("idle");
  const typedCents = typed.trim() ? centsOf(typed) : undefined;
  const bad = typed.trim() !== "" && typedCents === undefined;
  const cents = typed.trim() ? typedCents : usd * 100;
  const monthly = every === "month";
  const label = cents === undefined ? "—" : usdLabel(cents);

  function pick(d: number) {
    setUsd(d);
    setTyped("");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (cents === undefined || state === "going") return;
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
      <div {...stylex.props(s.formTop)}>
        <p {...stylex.props(s.label)}>{m.donate_form()}</p>
        <div role="group" aria-label={m.donate_every()} {...stylex.props(s.seg)}>
            {(["once", "month"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={every === v} onClick={() => setEvery(v)} {...stylex.props(s.segBtn, every === v && s.segOn)}>
                {v === "once" ? m.donate_once() : m.donate_month()}
              </button>
            ))}
        </div>
      </div>

      <output aria-live="polite" {...stylex.props(s.readout)}>
        <span {...stylex.props(s.big)}>{label}</span>
        {monthly && cents !== undefined ? <span {...stylex.props(s.per)}>{m.donate_per_month()}</span> : null}
        {monthly && cents !== undefined ? <span {...stylex.props(s.year)}>{m.donate_year({ usd: usdLabel(cents * 12) })}</span> : null}
      </output>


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

      <button type="submit" disabled={cents === undefined || state === "going"} {...stylex.props(s.go)}>
        {state === "going"
          ? m.donate_going()
          : cents === undefined
            ? m.donate_title()
            : monthly
              ? m.donate_go_month({ usd: label })
              : m.donate_go({ usd: label })}
        {state === "going" ? null : <span aria-hidden="true">&nbsp;→</span>}
      </button>
      {state === "failed" ? <p role="alert" {...stylex.props(s.small, s.warn)}>{m.donate_failed()}</p> : null}
      <p {...stylex.props(s.small)}>{m.donate_fine(brand)}</p>
      {monthly ? <p {...stylex.props(s.small)}>{m.donate_cancel()}</p> : null}
    </form>
  );
}

const focus = { outline: { default: "none", ":focus-visible": `${shape.focus} solid ${color.ice}` }, outlineOffset: shape.focusOffset } as const;
const bare = { borderWidth: 0, backgroundColor: "transparent", fontFamily: t.family, cursor: "pointer", ...focus } as const;
const hair = { borderWidth: shape.border, borderStyle: "solid", borderColor: color.rule2 } as const;
const label = { margin: 0, fontSize: t.xs, fontWeight: t.w500, letterSpacing: "0.08em", textTransform: "uppercase", color: color.fg3 } as const;
const grow = { transitionProperty: "flex-grow, width", transitionDuration: motion.sheet, transitionTimingFunction: motion.easeOut } as const;

const s = stylex.create({
  // One screen on a computer: the statue in the middle of the page, the ask on her left, the gift on
  // her right, the reasons along the bottom. On a phone: the ask, the gift, then her, then the rest.
  page: {
    display: "flex", flexDirection: "column",
    height: { default: `calc(100dvh - ${layout.cmd})`, [media.phone]: "auto" },
    minHeight: { default: "600px", [media.phone]: 0 },
  },
  hero: {
    position: "relative", flex: { default: 1, [media.phone]: "none" }, minHeight: 0,
    display: { default: "grid", [media.phone]: "flex" }, flexDirection: "column", gap: { default: space.s8, [media.phone]: space.s4 },
    gridTemplateColumns: "minmax(300px, 420px) minmax(0, 1fr) minmax(320px, 400px)",
    alignItems: { default: "center", [media.phone]: "stretch" },
    paddingInline: { default: "clamp(24px, 4vw, 72px)", [media.phone]: space.s4 },
    paddingBlock: { default: space.s6, [media.phone]: space.s4 },
    backgroundImage: { default: `radial-gradient(ellipse 60% 70% at 50% 45%, ${color.panel}, ${color.void})`, [media.phone]: "none" },
  },
  stage: {
    margin: 0, minWidth: 0,
    position: { default: "absolute", [media.phone]: "static" }, inset: 0,
    display: "flex", flexDirection: "column", gap: space.s2, order: { default: 0, [media.phone]: 3 },
  },
  canvasBox: {
    flex: { default: 1, [media.phone]: "none" }, minHeight: 0, height: { default: "auto", [media.phone]: "56vh" },
    // The scene fades out toward the sides, so the words beside her sit on clear ground.
    maskImage: { default: "linear-gradient(to right, transparent 4%, black 30%, black 70%, transparent 96%)", [media.phone]: "none" },
    borderRadius: { default: 0, [media.phone]: shape.radius },
    borderWidth: { default: 0, [media.phone]: shape.border }, borderStyle: "solid", borderColor: color.rule, overflow: "hidden",
    backgroundImage: { default: "none", [media.phone]: `radial-gradient(ellipse at 50% 45%, ${color.panel}, ${color.void} 70%)` },
  },
  caption: {
    fontSize: t.xs, color: color.fg3,
    position: { default: "absolute", [media.phone]: "static" }, insetInline: 0, bottom: space.s3, textAlign: { default: "center", [media.phone]: "start" },
  },
  credit: { color: "inherit", textDecorationColor: color.rule2, ...focus },
  left: {
    position: "relative", minWidth: 0, gridColumn: 1,
    display: { default: "flex", [media.phone]: "contents" }, flexDirection: "column", gap: space.s8,
  },
  head: { order: { default: 0, [media.phone]: 0 } },
  h1: {
    fontSize: { default: "clamp(2.5rem, 3.6vw, 3.75rem)", [media.phone]: "2.25rem" }, lineHeight: 1.02,
    fontWeight: t.w600, letterSpacing: "-0.035em", marginBlock: `0 ${space.s4}`, color: color.fg,
  },
  lede: { margin: 0, color: color.fg2, fontSize: t.lg, lineHeight: t.lhLede, maxWidth: "34ch" },

  // Cells on a 1px gap over the rule color: every inner line lands right whatever the column count.
  stats: {
    margin: 0, display: "grid", gap: layout.hairline, ...hair, borderRadius: shape.radius, overflow: "hidden", backgroundColor: color.rule,
    flex: "none", order: { default: 0, [media.phone]: 4 },
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
  },
  stat: { paddingBlock: space.s2, paddingInline: space.s3, minWidth: 0, backgroundColor: color.panel },
  statV: { margin: 0, marginTop: space.s1, fontSize: t.lg, fontWeight: t.w600, color: color.fg, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  label,

  console: { position: "relative", minWidth: 0, gridColumn: 3, display: "flex", flexDirection: "column", gap: space.s3, order: { default: 0, [media.phone]: 1 } },
  form: { display: "flex", flexDirection: "column", gap: space.s3, padding: space.s4, ...hair, borderRadius: shape.radius, backgroundColor: color.panel },
  formTop: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.s3, flexWrap: "wrap" },
  seg: { display: "inline-grid", gridTemplateColumns: "1fr 1fr", ...hair, borderRadius: shape.radius, overflow: "hidden" },
  segBtn: { ...bare, minHeight: layout.touch, paddingInline: space.s4, fontSize: t.sm, color: color.fg2, whiteSpace: "nowrap" },
  segOn: { backgroundColor: color.fg, color: color.panel, fontWeight: t.w600 },

  readout: { display: "flex", alignItems: "baseline", gap: space.s2, flexWrap: "wrap", minHeight: "48px" },
  big: { fontSize: "44px", lineHeight: 1, fontWeight: t.w600, letterSpacing: "-0.02em", color: color.fg, fontVariantNumeric: "tabular-nums" },
  per: { fontSize: t.lg, color: color.fg2 },
  year: { fontSize: t.sm, color: color.fg3, marginInlineStart: "auto", fontVariantNumeric: "tabular-nums" },


  amounts: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: space.s2 },
  amt: {
    ...bare, ...hair, display: "flex", alignItems: "center", justifyContent: "center", minHeight: layout.touch, borderRadius: shape.radius,
    fontSize: t.md, color: color.fg2, fontVariantNumeric: "tabular-nums",
    borderColor: { default: color.rule2, ":hover": color.fg3 },
  },
  amtOn: { backgroundColor: color.raise, color: color.fg, borderColor: color.fg },
  custom: { gap: space.s1, paddingInline: space.s2, cursor: "text" },
  customSign: { color: color.fg3 },
  customIn: {
    width: "100%", minWidth: 0, borderWidth: 0, padding: 0, backgroundColor: "transparent", color: color.fg,
    fontFamily: t.family, fontSize: t.touchInput, fontVariantNumeric: "tabular-nums", outline: "none",
    "::placeholder": { color: color.fg3 },
  },

  block: { display: "flex", flexDirection: "column", gap: space.s2, paddingTop: space.s4, borderTopWidth: layout.hairline, borderTopStyle: "solid", borderTopColor: color.rule },
  bar: { display: "flex", height: "14px", gap: "2px", borderRadius: shape.radius, overflow: "hidden" },
  seg_: { flexBasis: 0, minWidth: "2px", ...grow },
  cFee: { backgroundColor: color.rule2 },
  cSite: { backgroundColor: color.fg2 },
  cAsk: { backgroundColor: color.better },
  legend: { margin: 0, display: "flex", flexDirection: "column", gap: space.s1 },
  legendRow: { display: "flex", justifyContent: "space-between", gap: space.s3, fontSize: t.sm },
  legendK: { display: "flex", alignItems: "center", gap: space.s2, color: color.fg2 },
  legendV: { margin: 0, color: color.fg, fontVariantNumeric: "tabular-nums" },
  swatch: { width: "10px", height: "10px", borderRadius: "2px", flex: "none" },

  track: { display: "flex", height: "14px", borderRadius: shape.radius, overflow: "hidden", backgroundColor: color.raise },
  fillNow: { backgroundColor: color.betterTint, ...grow, borderInlineEndWidth: "2px", borderInlineEndStyle: "solid", borderInlineEndColor: color.panel },
  fillAdd: { backgroundColor: color.better, ...grow },
  poolLine: { margin: 0, display: "flex", justifyContent: "space-between", gap: space.s3, flexWrap: "wrap", fontSize: t.sm, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  poolAdd: { color: color.better, fontWeight: t.w600 },

  go: {
    ...bare, display: "flex", alignItems: "center", justifyContent: "center", minHeight: "52px", paddingInline: space.s4,
    backgroundColor: color.fg, color: color.panel, fontSize: t.lg, fontWeight: t.w600, textDecoration: "none", borderRadius: shape.radius,
    opacity: { default: 1, ":disabled": 0.35 }, cursor: { default: "pointer", ":disabled": "default" },
    transform: { default: null, ":active": `scale(${motion.pressScale})` }, transitionProperty: "transform", transitionDuration: motion.press,
  },
  goOff: { opacity: 0.35, cursor: "default" },

  thanks: { padding: space.s4, ...hair, borderRadius: shape.radius, backgroundColor: color.betterTint, display: "flex", flexDirection: "column", gap: space.s1 },
  thanksH: { margin: 0, fontSize: t.lg, fontWeight: t.w600, color: color.fg },

  about: {
    minWidth: 0, display: "grid", columnGap: space.s8, rowGap: space.s3, flex: "none",
    paddingInline: { default: "clamp(24px, 4vw, 72px)", [media.phone]: space.s4 },
    paddingBlock: { default: `${space.s4} ${space.s6}`, [media.phone]: `0 ${space.s6}` },
    gridTemplateColumns: { default: "repeat(3, minmax(0, 1fr))", [media.phone]: "minmax(0, 1fr)" },
  },
  item: { paddingTop: space.s3, borderTopWidth: layout.hairline, borderTopStyle: "solid", borderTopColor: color.rule },
  h2: { ...label, marginBlock: `0 ${space.s2}` },
  p: { margin: 0, color: color.fg2, fontSize: t.sm, lineHeight: t.lh },
  recent: { listStyle: "none", margin: 0, padding: 0, marginBottom: space.s2 },
  recentRow: { display: "flex", alignItems: "center", gap: space.s2, paddingBlock: space.s1, fontSize: t.sm, borderBottomWidth: layout.hairline, borderBottomStyle: "solid", borderBottomColor: color.rule },
  dot: { width: "6px", height: "6px", borderRadius: shape.round, backgroundColor: color.better, flex: "none" },
  recentName: { color: color.fg2, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  recentAt: { color: color.fg3, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },

  small: { margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  warn: { color: color.worse },
});

