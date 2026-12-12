// The donate page (ADR 0030): Statue of Liberty hologram (LibertyStage, lazy chunk), three reasons,
// title, gift form and three live facts. Card details stay on Stripe Checkout.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { lazy, Suspense, useEffect, useState, type FormEvent } from "react";
import { BRAND_NAME } from "@bludhaven/ui/brand";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { intlLocale, localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { Logo } from "../brand/Logo";
import type { Money } from "./config";
import type { DonateFacts } from "./facts";
import { DEFAULT_PRESET, PRESETS, centsOf, startCheckout, usdLabel, type Every } from "./gift";

const brand = { brand: BRAND_NAME };
const LibertyStage = lazy(() => import("./LibertyStage"));
const ABOUT = (): [string, string][] => [
  [m.donate_what_h(brand), m.donate_what_p()],
  [m.donate_cost_h(), m.donate_cost_p()],
  [m.donate_why_h(), m.donate_why_p()],
];
const num = (n: number) => n.toLocaleString(intlLocale());

function ago(iso: string, now: number): string {
  const s = (Date.parse(iso) - now) / 1000;
  const f = new Intl.RelativeTimeFormat(intlLocale(), { numeric: "auto" });
  if (Math.abs(s) < 3600) return f.format(Math.round(s / 60), "minute");
  if (Math.abs(s) < 86400) return f.format(Math.round(s / 3600), "hour");
  return f.format(Math.round(s / 86400), "day");
}

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(id); }, []);
  return now;
}

export function Donate({ money, facts, thanks }: { money: Money; facts: DonateFacts; thanks?: Every }) {
  const now = useNow();
  const [before, after] = m.donate_h1({ brand: "\u0000" }).split("\u0000");
  return (
    <div {...stylex.props(part.doc, s.page)}>
      <div {...stylex.props(s.hero)}>
        <figure {...stylex.props(s.stage)}>
          <div {...stylex.props(s.canvasBox)}>
            <Suspense fallback={null}><LibertyStage label={m.donate_stage_label()} /></Suspense>
          </div>
        </figure>
        <div {...stylex.props(s.left)}>
          <header {...stylex.props(s.head)}>
            <h1 {...stylex.props(s.h1)}>{before}<Logo style={s.h1Logo} />{after}</h1>
            <p {...stylex.props(s.lede)}>{m.donate_lede(brand)}</p>
          </header>
          <dl {...stylex.props(s.stats)}>
            {[
              [m.donate_stat_datasets(), facts.datasets ? num(facts.datasets) : "—"],
              [m.donate_stat_fresh(), facts.latest ? ago(facts.latest, now) : "—"],
              [m.donate_stat_price(), m.donate_stat_free()],
            ].map(([k, v]) => (
              <div key={k} {...stylex.props(s.stat)}><dt {...stylex.props(s.label)}>{k}</dt><dd {...stylex.props(s.statV)}>{v}</dd></div>
            ))}
          </dl>
        </div>
        <section aria-label={m.donate_form()} {...stylex.props(s.console)}>
          {thanks ? (
            <div role="status" {...stylex.props(s.thanks)}>
              <p {...stylex.props(s.thanksH)}>{m.donate_thanks_h()}</p>
              <p {...stylex.props(s.small)}>{thanks === "month" ? m.donate_thanks_month() : m.donate_thanks_once()}</p>
            </div>
          ) : null}
          {money.donate === "checkout" ? <Amounts /> : <LinkOnly money={money} />}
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

function LinkOnly({ money }: { money: Money }) {
  const off = !money.chipIn;
  return (
    <div {...stylex.props(s.form)}>
      {off ? <span aria-disabled="true" {...stylex.props(s.go, s.goOff)}>{m.donate_link_word()}</span>
        : <a href={localHref(money.chipIn!)} {...stylex.props(s.go)}>{m.donate_link_word()}<span aria-hidden="true">&nbsp;→</span></a>}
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

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (cents === undefined || state === "going") return;
    setState("going");
    if (!(await startCheckout(cents, every))) setState("failed");
  }

  return (
    <form onSubmit={(e) => void submit(e)} {...stylex.props(s.form)}>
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
          return <button key={d} type="button" aria-pressed={on} onClick={() => { setUsd(d); setTyped(""); }} {...stylex.props(s.amt, on && s.amtOn)}>${d}</button>;
        })}
        <label {...stylex.props(s.amt, s.custom, typed.trim() !== "" && s.amtOn)}>
          <span aria-hidden="true" {...stylex.props(s.customSign)}>$</span>
          <input inputMode="decimal" autoComplete="off" placeholder={m.donate_other()} aria-label={m.donate_other_label()}
            aria-invalid={bad || undefined} value={typed} onChange={(e) => setTyped(e.target.value)} {...stylex.props(s.customIn)} />
        </label>
      </div>
      {bad ? <p role="alert" {...stylex.props(s.small, s.warn)}>{m.donate_bad_amount()}</p> : null}
      <button type="submit" disabled={cents === undefined || state === "going"} {...stylex.props(s.go)}>
        {state === "going" ? m.donate_going() : cents === undefined ? m.donate_title() : monthly ? m.donate_go_month({ usd: label }) : m.donate_go({ usd: label })}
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
const hair = { borderRadius: shape.radius, borderWidth: shape.border, borderStyle: "solid", borderColor: color.rule2 } as const;
const label = { margin: 0, fontSize: t.xs, fontWeight: t.w500, color: color.fg3, "::first-letter": { textTransform: "uppercase" } } as const;

const s = stylex.create({
  page: { display: "flex", flexDirection: "column", height: { default: `calc(100dvh - ${layout.cmd} - ${shape.gutter})`, [media.phone]: "auto" }, marginInline: "auto", overflow: "hidden", minHeight: { default: "600px", [media.phone]: 0 } },
  hero: { position: "relative", flex: { default: 1, [media.phone]: "none" }, minHeight: 0, display: { default: "grid", [media.phone]: "flex" }, flexDirection: "column", gap: { default: space.s8, [media.phone]: space.s4 }, gridTemplateColumns: "minmax(250px, 410px) minmax(220px, 1fr) minmax(250px, 410px)", alignItems: { default: "center", [media.phone]: "stretch" }, paddingInline: { default: "clamp(24px, 4vw, 72px)", [media.phone]: space.s4 }, paddingBlock: { default: space.s6, [media.phone]: space.s4 }, backgroundImage: { default: `radial-gradient(ellipse 60% 70% at 50% 45%, ${color.raise}, ${color.panel})`, [media.phone]: "none" } },
  stage: { margin: 0, minWidth: 0, position: { default: "absolute", [media.phone]: "static" }, inset: 0, display: "flex", flexDirection: "column", gap: space.s2, order: { default: 0, [media.phone]: 3 } },
  canvasBox: { flex: { default: 1, [media.phone]: "none" }, minHeight: 0, height: { default: "auto", [media.phone]: "56vh" }, maskImage: { default: "linear-gradient(to right, transparent 4%, black 30%, black 70%, transparent 96%)", [media.phone]: "none" }, borderRadius: { default: 0, [media.phone]: shape.radius }, borderWidth: { default: 0, [media.phone]: shape.border }, borderStyle: "solid", borderColor: color.rule, overflow: "hidden", backgroundImage: { default: "none", [media.phone]: `radial-gradient(ellipse at 50% 45%, ${color.panel}, ${color.void} 70%)` } },
  left: { position: "relative", minWidth: 0, gridColumn: 1, display: { default: "flex", [media.phone]: "contents" }, flexDirection: "column", gap: space.s8 },
  head: { order: { default: 0, [media.phone]: 0 } },
  h1: { fontSize: { default: "clamp(2.25rem, 3.1vw, 3.25rem)", [media.phone]: "2.25rem" }, lineHeight: 1.05, fontWeight: t.w600, letterSpacing: "-0.035em", marginBlock: `0 ${space.s4}`, color: color.fg },
  h1Logo: { display: "inline-block", height: "1.05em", marginInline: "0.22em", verticalAlign: "-0.16em" },
  lede: { margin: 0, color: color.fg2, fontSize: t.lg, lineHeight: t.lhLede, maxWidth: "34ch" },
  stats: { margin: 0, display: "grid", gap: "6px", flex: "none", order: { default: 0, [media.phone]: 4 }, gridTemplateColumns: "repeat(3, minmax(0, 1fr))" },
  stat: { paddingBlock: space.s2, paddingInline: space.s3, minWidth: 0, backgroundColor: color.well, borderRadius: shape.radiusMd, boxShadow: depth.card },
  statV: { margin: 0, marginTop: space.s1, fontSize: t.lg, fontWeight: t.w600, color: color.fg, fontVariantNumeric: "tabular-nums" },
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
  amt: { ...bare, ...hair, display: "flex", alignItems: "center", justifyContent: "center", minHeight: layout.touch, borderRadius: shape.radius, fontSize: t.md, color: color.fg2, fontVariantNumeric: "tabular-nums", borderColor: { default: color.edge2, ":hover": color.fg3 } },
  amtOn: { backgroundColor: color.raise, color: color.fg, borderColor: color.fg },
  custom: { gap: space.s1, paddingInline: space.s2, cursor: "text" },
  customSign: { color: color.fg3 },
  customIn: { width: "100%", minWidth: 0, borderWidth: 0, padding: 0, backgroundColor: "transparent", color: color.fg, fontFamily: t.family, fontSize: t.touchInput, fontVariantNumeric: "tabular-nums", outline: "none", "::placeholder": { color: color.fg3 } },
  go: { ...bare, display: "flex", alignItems: "center", justifyContent: "center", minHeight: "52px", paddingInline: space.s4, backgroundColor: color.fg, color: color.panel, fontSize: t.lg, fontWeight: t.w600, textDecoration: "none", borderRadius: shape.radius, opacity: { default: 1, ":disabled": 0.35 }, cursor: { default: "pointer", ":disabled": "default" }, transform: { default: null, ":active": `scale(${motion.pressScale})` }, transitionProperty: "transform", transitionDuration: motion.press },
  goOff: { opacity: 0.35, cursor: "default" },
  thanks: { padding: space.s4, ...hair, borderRadius: shape.radius, backgroundColor: color.betterTint, display: "flex", flexDirection: "column", gap: space.s1 },
  thanksH: { margin: 0, fontSize: t.lg, fontWeight: t.w600, color: color.fg },
  about: { minWidth: 0, display: "grid", columnGap: space.s8, rowGap: space.s3, flex: "none", paddingInline: { default: "clamp(24px, 4vw, 72px)", [media.phone]: space.s4 }, paddingBlock: { default: `${space.s4} ${space.s6}`, [media.phone]: `0 ${space.s6}` }, gridTemplateColumns: { default: "repeat(3, minmax(0, 1fr))", [media.phone]: "minmax(0, 1fr)" } },
  item: { paddingTop: space.s3, borderTopWidth: layout.hairline, borderTopStyle: "solid", borderTopColor: color.rule },
  h2: { ...label, marginBlock: `0 ${space.s2}` },
  p: { margin: 0, color: color.fg2, fontSize: t.sm, lineHeight: t.lh },
  small: { margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  warn: { color: color.worse },
});
