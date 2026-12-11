// Donation asks where people actually are (ADR 0030): a Donate pill in the report pages' top bar, a
// "Keep Pier free" card in building and business reports, and a one-time card on a visitor's third
// lookup of a day (nudge.ts). Nothing shows until donations are set up. With Stripe Checkout the
// amounts go straight to Stripe's page; with only a payment link, Donate opens the donate page.
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { useEffect, useState } from "react";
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
import { startCheckout } from "./checkout";
import { DONATE_PATH, donateTitle } from "./config";
import { usdLabel } from "./gift";
import { NUDGE_KEY, readNudge, visit } from "./nudge";
import { useMoney } from "./useMoney";

const brand = { brand: BRAND_NAME };
/** The amounts the asks offer, in dollars; the donate page has the rest and a typed amount. */
const ASK_USD = [5, 10, 25] as const;
const ASK_DEFAULT = 10;

/** The top bar's Donate pill, with a status dot so it reads as an action, not a heading. */
export function DonateLink({ sx }: { sx?: StyleXStyles }) {
  if (!useMoney().donate) return null;
  return (
    <a href={localHref(DONATE_PATH)} title={donateTitle()} {...stylex.props(part.btn, part.raised, s.pill, sx)}>
      <i aria-hidden="true" {...stylex.props(s.dot)} />
      {m.money_donate()}
    </a>
  );
}

/** The card inside a building or business report. */
export function DonateCard({ sx }: { sx?: StyleXStyles }) {
  const how = useMoney().donate;
  if (!how) return null;
  return (
    <section aria-label={m.money_ask_title(brand)} {...stylex.props(s.card, sx)} data-donate-ask="card">
      <h2 {...stylex.props(s.h)}>
        <i aria-hidden="true" {...stylex.props(s.dot)} />
        {m.money_ask_title(brand)}
      </h2>
      <p {...stylex.props(s.p, s.indent)}>{m.money_ask_line()}</p>
      <div {...stylex.props(s.indent)}>
        <Give checkout={how === "checkout"} />
      </div>
    </section>
  );
}

/** Amount chips, "Other" (the donate page) and Donate. Without Checkout, only Donate. */
function Give({ checkout, amountInButton = false }: { checkout: boolean; amountInButton?: boolean }) {
  const [usd, setUsd] = useState<number>(ASK_DEFAULT);
  const [state, setState] = useState<"idle" | "going">("idle");
  if (!checkout)
    return (
      <div {...stylex.props(s.row)}>
        <a href={localHref(DONATE_PATH)} {...stylex.props(part.btn, part.solid, s.go)}>
          {m.money_donate()}
        </a>
      </div>
    );
  const label = amountInButton ? m.money_ask_go({ usd: usdLabel(usd * 100) }) : m.money_donate();
  async function go() {
    if (state === "going") return;
    setState("going");
    // If Stripe can't be reached, the donate page explains and offers the same gift.
    if (!(await startCheckout(usd * 100, "once"))) location.assign(localHref(DONATE_PATH));
  }
  return (
    <div {...stylex.props(s.row)}>
      <div role="group" aria-label={m.money_ask_amount()} {...stylex.props(s.amts)}>
        {ASK_USD.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={usd === d}
            onClick={() => setUsd(d)}
            {...stylex.props(part.btn, part.chip, usd === d && part.on)}
          >
            ${d}
          </button>
        ))}
        <a href={localHref(DONATE_PATH)} {...stylex.props(part.btn, part.chip)}>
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

/** The one-time card: shown on the third different report of a New York day, then 30 days away. */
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
      <p {...stylex.props(s.kicker)}>
        <i aria-hidden="true" {...stylex.props(s.dot)} />
        {m.money_ask_count({ n })}
      </p>
      <h2 {...stylex.props(s.nudgeH)}>{m.money_ask_nudge_h(brand)}</h2>
      <p {...stylex.props(s.p)}>{m.money_ask_nudge_p()}</p>
      <Give checkout={how === "checkout"} amountInButton />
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

const s = stylex.create({
  pill: { flexShrink: 0, gap: space.s2, paddingInline: space.s3 },
  dot: {
    display: "inline-block",
    flexShrink: 0,
    width: space.s2,
    height: space.s2,
    borderRadius: shape.round,
    cornerShape: "round",
    backgroundColor: color.better,
  },
  // Its own breathing room above, so it never sits flush against the squares or the stage.
  card: {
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
    margin: 0,
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    fontSize: t.md,
    fontWeight: t.w600,
    color: color.fg,
  },
  indent: { marginInlineStart: space.s4 },
  p: { marginTop: space.s1, marginBottom: space.s3, fontSize: t.sm, lineHeight: t.lh, color: color.fg3 },
  row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.s2 },
  amts: { display: "flex", flexWrap: "wrap", gap: space.s1 },
  go: { marginInlineStart: "auto" },
  nudge: {
    position: "fixed",
    zIndex: 40,
    insetInlineStart: { default: space.s6, [media.phone]: space.s2 },
    insetInlineEnd: { default: null, [media.phone]: space.s2 },
    bottom: { default: space.s6, [media.phone]: `calc(${space.s2} + env(safe-area-inset-bottom))` },
    width: { default: "22rem", [media.phone]: "auto" },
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
  later: { position: "absolute", top: space.s2, insetInlineEnd: space.s2 },
});
