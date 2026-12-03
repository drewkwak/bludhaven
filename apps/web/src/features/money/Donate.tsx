// The donate page (ADR 0030): what the site is and why a donation matters on the left, the gift on
// the right (above the reasons on a phone). The visitor picks one time or monthly and an amount;
// POST /api/v1/donate answers with a Stripe Checkout link and the browser goes there, so the card is
// typed on Stripe's page, never this one. With only a payment link configured, the button opens it.
// The words live in messages/*.json under donate_*.
import * as stylex from "@stylexjs/stylex";
import { useState, type FormEvent } from "react";
import { BRAND_NAME } from "@bludhaven/ui/brand";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { getLocale, localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { DEFAULT_PRESET, PRESETS, centsOf, usdLabel, type Every } from "./gift";
import type { Money } from "./config";

const brand = { brand: BRAND_NAME };

/** The reasons, in order. Each is a heading and a paragraph from the messages. */
const ABOUT = (): [string, string][] => [
  [m.donate_what_h(brand), m.donate_what_p()],
  [m.donate_cost_h(), m.donate_cost_p()],
  [m.donate_why_h(), m.donate_why_p()],
];

export function Donate({ money, thanks }: { money: Money; thanks?: Every }) {
  return (
    <div {...stylex.props(s.grid)}>
      <header {...stylex.props(s.head)}>
        <h1 {...stylex.props(s.h1)}>{m.donate_h1(brand)}</h1>
        <p {...stylex.props(s.lede)}>{m.donate_lede(brand)}</p>
      </header>
      <section {...stylex.props(s.about)}>
        {ABOUT().map(([h, p]) => (
          <section key={h} {...stylex.props(s.item)}>
            <h2 {...stylex.props(s.h2)}>{h}</h2>
            <p {...stylex.props(s.p)}>{p}</p>
          </section>
        ))}
      </section>
      <aside aria-label={m.donate_form()} {...stylex.props(s.side)}>
        {thanks ? <Thanks every={thanks} /> : null}
        {money.donate === "checkout" ? (
          <Gift />
        ) : money.donate === "link" && money.chipIn ? (
          <LinkOnly to={money.chipIn} />
        ) : null}
      </aside>
    </div>
  );
}

function Thanks({ every }: { every: Every }) {
  return (
    <div role="status" {...stylex.props(s.panel, s.thanks)}>
      <p {...stylex.props(s.thanksH)}>{m.donate_thanks_h()}</p>
      <p {...stylex.props(s.small)}>{every === "month" ? m.donate_thanks_month() : m.donate_thanks_once()}</p>
    </div>
  );
}

function LinkOnly({ to }: { to: string }) {
  return (
    <div {...stylex.props(s.panel)}>
      <p {...stylex.props(s.label)}>{m.donate_form()}</p>
      <a href={localHref(to)} {...stylex.props(s.go)}>
        {m.donate_link_go()} <span aria-hidden="true">&nbsp;→</span>
      </a>
      <p {...stylex.props(s.small)}>{m.donate_link_note()}</p>
      <p {...stylex.props(s.small)}>{m.donate_fine(brand)}</p>
    </div>
  );
}

function Gift() {
  const [every, setEvery] = useState<Every>("once");
  const [pick, setPick] = useState<number | "other">(DEFAULT_PRESET);
  const [other, setOther] = useState("");
  const [state, setState] = useState<"idle" | "going" | "failed">("idle");
  const cents = pick === "other" ? centsOf(other) : pick * 100;
  const bad = pick === "other" && other.trim() !== "" && cents === undefined;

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

  const usd = cents === undefined ? "" : usdLabel(cents);
  return (
    <form onSubmit={submit} {...stylex.props(s.panel)}>
      <p {...stylex.props(s.label)}>{m.donate_form()}</p>
      <fieldset {...stylex.props(s.set)}>
        <legend {...stylex.props(s.srOnly)}>{m.donate_every()}</legend>
        <div {...stylex.props(s.seg)}>
          {(["once", "month"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={every === v}
              onClick={() => setEvery(v)}
              {...stylex.props(s.segBtn, every === v && s.on)}
            >
              {v === "once" ? m.donate_once() : m.donate_month()}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset {...stylex.props(s.set)}>
        <legend {...stylex.props(s.srOnly)}>{m.donate_amount()}</legend>
        <div {...stylex.props(s.amounts)}>
          {PRESETS.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={pick === d}
              onClick={() => setPick(d)}
              {...stylex.props(s.amt, pick === d && s.on)}
            >
              ${d}
            </button>
          ))}
          {pick === "other" ? (
            <label {...stylex.props(s.amt, s.on, s.otherBox)}>
              <span aria-hidden="true">$</span>
              <input
                autoFocus
                inputMode="decimal"
                autoComplete="off"
                aria-label={m.donate_other_label()}
                aria-invalid={bad || undefined}
                value={other}
                onChange={(e) => setOther(e.target.value)}
                {...stylex.props(s.otherIn)}
              />
            </label>
          ) : (
            <button type="button" aria-pressed={false} onClick={() => setPick("other")} {...stylex.props(s.amt)}>
              {m.donate_other()}
            </button>
          )}
        </div>
      </fieldset>
      {bad ? (
        <p role="alert" {...stylex.props(s.small, s.warn)}>
          {m.donate_bad_amount()}
        </p>
      ) : null}
      <button type="submit" disabled={cents === undefined || state === "going"} {...stylex.props(s.go)}>
        {state === "going"
          ? m.donate_going()
          : cents === undefined
            ? m.donate_title()
            : every === "month"
              ? m.donate_go_month({ usd })
              : m.donate_go({ usd })}
        {state === "going" ? null : <span aria-hidden="true">&nbsp;→</span>}
      </button>
      {state === "failed" ? (
        <p role="alert" {...stylex.props(s.small, s.warn)}>
          {m.donate_failed()}
        </p>
      ) : null}
      <p {...stylex.props(s.small)}>{m.donate_fine(brand)}</p>
      {every === "month" ? <p {...stylex.props(s.small)}>{m.donate_cancel()}</p> : null}
      <p {...stylex.props(s.small)}>{m.donate_ask_note()}</p>
    </form>
  );
}

const focus = {
  outline: { default: "none", ":focus-visible": `${shape.focus} solid ${color.ice}` },
  outlineOffset: shape.focusOffset,
} as const;
const bare = {
  borderWidth: 0,
  backgroundColor: "transparent",
  fontFamily: t.family,
  cursor: "pointer",
  ...focus,
} as const;
const SIDE = "340px";

const s = stylex.create({
  grid: {
    maxWidth: "1040px",
    marginInline: "auto",
    paddingInline: space.s5,
    paddingBlock: { default: `${space.s8} ${space.s8}`, [media.phone]: `${space.s5} ${space.s8}` },
    display: "grid",
    columnGap: space.s8,
    rowGap: { default: 0, [media.phone]: space.s5 },
    gridTemplateColumns: { default: `minmax(0, 1fr) ${SIDE}`, [media.phone]: "minmax(0, 1fr)" },
    gridTemplateRows: { default: "auto 1fr", [media.phone]: "auto" },
    // A phone reads the pitch, then gives, then the reasons; a desktop keeps the gift beside them.
    gridTemplateAreas: { default: '"head side" "about side"', [media.phone]: '"head" "side" "about"' },
    alignItems: "start",
  },
  head: { gridArea: "head", minWidth: 0, maxWidth: "620px" },
  about: { gridArea: "about", minWidth: 0, maxWidth: "620px" },
  side: {
    position: { default: "sticky", [media.phone]: "static" },
    top: space.s5,
    display: "flex",
    flexDirection: "column",
    gap: space.s3,
    gridArea: "side",
  },
  h1: {
    fontSize: t.xl,
    fontWeight: t.w600,
    letterSpacing: t.trackTitle,
    marginBlock: `0 ${space.s2}`,
    color: color.fg,
  },
  lede: {
    color: color.fg2,
    fontSize: t.lg,
    lineHeight: t.lhLede,
    marginBlock: { default: `0 ${space.s5}`, [media.phone]: 0 },
  },
  item: {
    paddingBlock: space.s4,
    borderTopWidth: layout.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.rule,
  },
  h2: {
    fontSize: t.xs,
    fontWeight: t.w500,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: color.fg3,
    marginBlock: `0 ${space.s2}`,
  },
  p: { margin: 0, color: color.fg2, fontSize: t.md, lineHeight: t.lhLede },
  panel: {
    display: "flex",
    flexDirection: "column",
    gap: space.s3,
    padding: space.s4,
    borderWidth: shape.border,
    borderStyle: "solid",
    borderColor: color.rule2,
    borderRadius: shape.radius,
    backgroundColor: color.panel,
  },
  thanks: { gap: space.s1 },
  thanksH: { margin: 0, fontSize: t.lg, fontWeight: t.w600, color: color.fg },
  label: {
    margin: 0,
    fontSize: t.xs,
    fontWeight: t.w500,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: color.fg3,
  },
  set: { borderWidth: 0, margin: 0, padding: 0, minWidth: 0 },
  srOnly: {
    position: "absolute",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
  },
  seg: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    borderWidth: shape.border,
    borderStyle: "solid",
    borderColor: color.rule2,
    borderRadius: shape.radius,
    overflow: "hidden",
  },
  segBtn: { ...bare, minHeight: layout.touch, fontSize: t.md, color: color.fg2 },
  amounts: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: space.s2 },
  amt: {
    ...bare,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    minHeight: layout.touch,
    fontSize: t.md,
    fontVariantNumeric: "tabular-nums",
    color: color.fg2,
    borderWidth: shape.border,
    borderStyle: "solid",
    borderColor: { default: color.rule2, ":hover": color.fg3 },
    borderRadius: shape.radius,
  },
  on: { backgroundColor: color.raise, color: color.fg, borderColor: color.fg2 },
  otherBox: { gap: space.s1, paddingInline: space.s2, cursor: "text" },
  otherIn: {
    width: "100%",
    minWidth: 0,
    borderWidth: 0,
    padding: 0,
    backgroundColor: "transparent",
    color: color.fg,
    fontFamily: t.family,
    fontSize: t.touchInput,
    fontVariantNumeric: "tabular-nums",
    outline: "none",
  },
  go: {
    ...bare,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    minHeight: "44px",
    paddingInline: space.s4,
    backgroundColor: color.fg,
    color: color.panel,
    fontSize: t.md,
    fontWeight: t.w600,
    textDecoration: "none",
    borderRadius: shape.radius,
    opacity: { default: 1, ":disabled": 0.35 },
    cursor: { default: "pointer", ":disabled": "default" },
  },
  small: { margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  warn: { color: color.worse },
});
