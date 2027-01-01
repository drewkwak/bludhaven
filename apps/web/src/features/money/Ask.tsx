// Donation asks where people actually are (ADR 0030; the top bar's pill is DonateLink.tsx): a
// "Keep Pier free" card in building and business reports, and a one-time card on a visitor's third
// lookup of a day (nudge.ts). Nothing shows until donations are set up. With Stripe Checkout the
// amounts go straight to Stripe's page; with only a payment link, Donate opens the donate page.
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { useCallback, useEffect, useState } from "react";
import { part } from "@bludhaven/ui";
import { BRAND_NAME } from "@bludhaven/ui/brand";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { startCheckout, useBackFromStripe } from "./checkout";
import { DONATE_CARD_COOKIE, DONATE_PATH } from "./config";
import { usdLabel } from "./gift";
import { NUDGE_KEY, readNudge, visit } from "./nudge";
import { useMoney } from "./useMoney";

const brand = { brand: BRAND_NAME };
/** The amounts the asks offer, in dollars; the donate page has the rest and a typed amount. */
const ASK_USD = [5, 10, 25] as const;
const ASK_DEFAULT = 10;
/** How long a closed card stays away, in seconds (3 days, like the one-time card). */
const CARD_QUIET_S = 3 * 24 * 60 * 60;
let closedThisVisit = false;

/** The card inside a building or business report. */
export function DonateCard({ sx }: { sx?: StyleXStyles }) {
  const { donate: how, cardOff } = useMoney();
  // The server reads the cookie for the first page; later pages in the same visit, which reuse that
  // first read, learn it from here.
  const [off, setOff] = useState(() => cardOff === true || closedThisVisit);
  if (!how || off) return null;
  const close = () => {
    document.cookie = `${DONATE_CARD_COOKIE}=off; path=/; max-age=${CARD_QUIET_S}; samesite=lax`;
    closedThisVisit = true;
    setOff(true);
  };
  return (
    <section aria-label={m.money_ask_title(brand)} {...stylex.props(s.card, sx)} data-donate-ask="card">
      <button type="button" aria-label={m.money_ask_close()} title={m.money_ask_close()} onClick={close} {...stylex.props(part.btn, part.quiet, s.x)}>
        <svg aria-hidden="true" viewBox="0 0 16 16" {...stylex.props(s.xIcon)}>
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
      <h2 {...stylex.props(s.h)}>
        {m.money_ask_title(brand)}
      </h2>
      <p {...stylex.props(s.p)}>{m.money_ask_line()}</p>
      <Give checkout={how === "checkout"} />
    </section>
  );
}

/** Amount chips, "Other" (the donate page) and Donate. Without Checkout, only Donate. */
function Give({ checkout }: { checkout: boolean }) {
  const [usd, setUsd] = useState<number>(ASK_DEFAULT);
  const [state, setState] = useState<"idle" | "going">("idle");
  useBackFromStripe(useCallback(() => setState("idle"), []));
  if (!checkout)
    return (
      <a href={localHref(DONATE_PATH)} {...stylex.props(part.btn, part.solid, s.go)}>
        {m.money_donate()}
      </a>
    );
  const label = m.money_ask_go({ usd: usdLabel(usd * 100) });
  async function go() {
    if (state === "going") return;
    setState("going");
    // If Stripe can't be reached, the donate page explains and offers the same gift.
    if (!(await startCheckout(usd * 100, "once"))) location.assign(localHref(DONATE_PATH));
  }
  return (
    <div {...stylex.props(s.give)}>
      <div role="group" aria-label={m.money_ask_amount()} {...stylex.props(s.amts)}>
        {ASK_USD.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={usd === d}
            onClick={() => setUsd(d)}
            {...stylex.props(part.btn, part.chip, s.amt, usd === d && s.amtOn)}
          >
            ${d}
          </button>
        ))}
        <a href={localHref(DONATE_PATH)} {...stylex.props(part.btn, part.chip, s.amt)}>
          {m.donate_other()}
        </a>
      </div>
      <button
        type="button"
        disabled={state === "going"}
        onClick={() => void go()}
        {...stylex.props(part.btn, part.solid, s.go)}
      >
        {state === "going" ? m.donate_going() : label}
      </button>
    </div>
  );
}

/** The one-time card: shown on the third different report of a New York day, then 3 days away. */
export function DonateNudge({ path }: { path: string }) {
  const how = useMoney().donate;
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!how) return;
    let store: Storage;
    try {
      store = localStorage;
    } catch {
      return;
    }
    const r = visit(readNudge(store.getItem(NUDGE_KEY)), path, Date.now());
    try {
      store.setItem(NUDGE_KEY, JSON.stringify(r.state));
    } catch {
      return;
    }
    setN(r.show ? r.n : 0);
  }, [how, path]);
  if (!how || !n) return null;
  return (
    <aside role="dialog" aria-label={m.money_ask_title(brand)} {...stylex.props(s.nudge)} data-donate-ask="nudge">
      <p {...stylex.props(s.kicker, s.tallOnly)}>
        {m.money_ask_kicker()}
      </p>
      <h2 {...stylex.props(s.nudgeH)}>{m.money_ask_nudge_h(brand)}</h2>
      <p {...stylex.props(s.p, s.tallOnly)}>{m.money_ask_nudge_p()}</p>
      <Give checkout={how === "checkout"} />
      <button type="button" onClick={() => setN(0)} {...stylex.props(part.btn, part.quiet, s.later)}>
        {m.money_ask_later()}
      </button>
    </aside>
  );
}

const rise = stylex.keyframes({
  from: { opacity: 0, transform: "translateY(8px)" },
  to: { opacity: 1, transform: "translateY(0)" },
});

/** A screen too short for the full one-time card: a phone held sideways. */
const SHORT = "@media (max-height: 500px)";

const s = stylex.create({
  tallOnly: { display: { default: null, [SHORT]: "none" } },
  // Its own breathing room above, so it never sits flush against the squares or the stage.
  card: {
    position: "relative",
    marginTop: space.s3,
    marginBottom: space.s2,
    marginInline: space.s4,
    padding: space.s4,
    borderRadius: shape.radiusMd,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge,
    boxShadow: depth.card,
    backgroundColor: color.well,
  },
  h: {
    paddingInlineEnd: space.s8,
    margin: 0,
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    fontSize: t.md,
    fontWeight: t.w600,
    color: color.fg,
  },
  p: { marginTop: space.s1, marginBottom: space.s3, fontSize: t.sm, lineHeight: t.lh, color: color.fg3, textWrap: "pretty" },
  // One left edge: the amounts fill the card's width in equal cells, and Donate (with the amount in
  // its words) spans the same width under them, so nothing floats alone on either side.
  give: { display: "grid", gap: space.s2 },
  amts: { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: space.s1 },
  amt: { minWidth: 0, paddingInline: space.s1 },
  // Chosen: the ink color's ring and full-strength text, so it reads at a glance in light and dark.
  amtOn: {
    backgroundColor: { default: color.select, ":hover": color.select },
    borderColor: color.fg2,
    color: { default: color.fg, ":hover": color.fg },
    fontWeight: t.w600,
  },
  go: { width: "100%" },
  nudge: {
    position: "fixed",
    zIndex: 40,
    insetInlineStart: { default: space.s6, [media.phone]: space.s2 },
    insetInlineEnd: { default: null, [media.phone]: space.s2, [SHORT]: null },
    bottom: { default: space.s6, [media.phone]: `calc(${space.s2} + env(safe-area-inset-bottom))` },
    // A phone on its side is about 390 px tall: the card keeps to one corner there, so the page stays readable.
    width: { default: "22rem", [media.phone]: "auto", [SHORT]: "22rem" },
    padding: space.s4,
    borderRadius: shape.radiusLg,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.glassRule,
    backgroundColor: color.instrument,
    backdropFilter: depth.blur,
    WebkitBackdropFilter: depth.blur,
    boxShadow: depth.float,
    color: color.fg,
    animationName: rise,
    animationDuration: motion.sheet,
    animationTimingFunction: motion.easeOut,
  },
  kicker: {
    margin: 0,
    marginBottom: space.s1,
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    fontSize: t.xs,
    color: color.fg3,
  },
  nudgeH: { margin: 0, fontSize: t.lg, fontWeight: t.w600, lineHeight: t.lhTight, color: color.fg },
  // Top right, inside the card's padding; the app's touch rule widens its hit area to 44 px.
  // 32 px to the eye; a finger gets a 44 px target around it.
  x: { position: "absolute", top: space.s2, insetInlineEnd: space.s2, width: space.s8, minHeight: space.s8, paddingInline: 0,
    "::after": { content: '""', position: "absolute", inset: { default: null, [media.noHover]: "-6px" } } },
  xIcon: { width: space.s4, height: space.s4, fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" },
  later: { position: "absolute", top: space.s2, insetInlineEnd: space.s2 },
});
