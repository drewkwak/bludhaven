// "Suggest": opens the suggestion form (routes/suggest) about the page it was pressed on. It sits
// at the end of every page's top bar, beside the theme switch; a phone shows its icon only.
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { useRouterState } from "@tanstack/react-router";
import { part } from "@bludhaven/ui";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { localHref } from "../../lib/i18n";
import { deLocalizeHref } from "../../paraglide/runtime.js";
import { m } from "../../paraglide/messages.js";

export function SuggestLink({ sx }: { sx?: StyleXStyles }) {
  const page = useRouterState({ select: (x) => deLocalizeHref(x.location.pathname) });
  if (page === "/suggest") return null;
  return (
    <a
      href={localHref(`/suggest?page=${encodeURIComponent(page)}`)}
      aria-label={m.suggest_menu()}
      {...stylex.props(part.btn, part.quiet, s.link, sx)}
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" {...stylex.props(s.icon)}>
        <path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2Z" />
      </svg>
      <span {...stylex.props(s.word)}>{m.suggest_title()}</span>
    </a>
  );
}

const s = stylex.create({
  link: {
    flexShrink: 0,
    gap: "6px",
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    // A conditional value replaces the whole property, so `default: null` here would drop the
    // shared button's padding (parts.ts btn) and the hover fill would end at the label's edge.
    paddingInline: { default: "14px", [media.phone]: "8px" },
  },
  icon: {
    width: "16px",
    height: "16px",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinejoin: "round",
  },
  word: { display: { default: null, [media.phone]: "none" } },
});
