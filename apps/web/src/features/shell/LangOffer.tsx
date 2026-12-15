// The one-time offer to read Pier in the browser's language (lib/langOffer): one line in that
// language, a link to the same page in it, and a close button. It floats at the bottom of the side the
// panel is on, never over the search box, and never moves the page. Either answer is kept, and so is a
// language picked from the ⋯ menu, so it shows once.
import * as stylex from "@stylexjs/stylex";
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { part } from "@bludhaven/ui";
import { localPath } from "../../lib/i18n";
import { remember, type Offered } from "../../lib/langOffer";
import { deLocalizeHref } from "../../paraglide/runtime.js";
import { track } from "../analytics/track";

/** The offer's words, each in the language it offers, so a reader who can't read the page can read it. */
const OFFER_TEXT: Record<Offered, { ask: string; yes: string; no: string }> = {
  es: { ask: "¿Ver Pier en español?", yes: "Cambiar a español", no: "No, gracias" },
  "zh-hans": { ask: "用中文浏览 Pier？", yes: "切换到中文", no: "不用了" },
  "zh-hant": { ask: "用中文瀏覽 Pier？", yes: "切換到中文", no: "不用了" },
};

export default function LangOffer({ to }: { to: Offered }) {
  const [open, setOpen] = useState(true);
  const here = useRouterState({ select: (x) => x.location.href });
  // Counted so the visitors page can show how often the offer is taken (C12 "langoffer").
  useEffect(() => track("langoffer", `shown:${to}`), [to]);
  if (!open) return null;
  const say = OFFER_TEXT[to];
  return (
    <aside lang={to} aria-label={say.ask} data-lang-offer={to} {...stylex.props(s.card)}>
      <p {...stylex.props(s.ask)}>{say.ask}</p>
      <a
        href={localPath(deLocalizeHref(here), to)}
        hrefLang={to}
        rel="alternate"
        onClick={() => (remember(to), track("langoffer", `yes:${to}`))}
        {...stylex.props(part.btn, part.solid, s.yes)}
      >
        {say.yes}
      </a>
      <button
        type="button"
        aria-label={say.no}
        title={say.no}
        onClick={() => (remember("no"), track("langoffer", `no:${to}`), setOpen(false))}
        {...stylex.props(part.btn, part.quiet, s.x)}
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" {...stylex.props(s.xIcon)}>
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
    </aside>
  );
}

const rise = stylex.keyframes({
  from: { opacity: 0, transform: `translateY(${motion.nudge})` },
  to: { opacity: 1, transform: "translateY(0)" },
});

const s = stylex.create({
  // Bottom left on a desktop, where the panel is (the map stays clear); across the bottom on a phone.
  card: {
    position: "fixed",
    zIndex: 40,
    insetInlineStart: { default: space.s6, [media.phone]: space.s2 },
    insetInlineEnd: { default: null, [media.phone]: space.s2 },
    bottom: { default: space.s6, [media.phone]: `calc(${space.s2} + env(safe-area-inset-bottom))` },
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    margin: 0,
    paddingBlock: space.s2,
    paddingInlineStart: space.s4,
    paddingInlineEnd: space.s2,
    borderRadius: shape.radiusLg,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.glassRule,
    backgroundColor: color.panel,
    backdropFilter: depth.blur,
    WebkitBackdropFilter: depth.blur,
    boxShadow: depth.float,
    color: color.fg,
    animationName: rise,
    animationDuration: motion.sheet,
    animationTimingFunction: motion.easeOut,
  },
  ask: { margin: 0, flexGrow: 1, fontSize: t.sm, fontWeight: t.w600, whiteSpace: "nowrap" },
  yes: { flexShrink: 0, marginInlineStart: space.s2, textDecoration: "none", whiteSpace: "nowrap" },
  x: { flexShrink: 0, width: space.s8, minHeight: space.s8, paddingInline: 0, color: color.fg3 },
  xIcon: {
    width: space.s4,
    height: space.s4,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round",
  },
});
