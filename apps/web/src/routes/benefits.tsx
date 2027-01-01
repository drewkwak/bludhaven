// /benefits: the benefits checkup (features/benefits). Linked from the start page and search;
// answers stay in the page and are never sent, stored or put in the URL. The page fills the window
// and only its panes scroll.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { ThemeSwitch } from "../features/shell/ThemeSwitch";
import { createFileRoute } from "@tanstack/react-router";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Logo } from "../features/brand/Logo";
import { Checkup } from "../features/benefits/Checkup";
import { seoHead, siteOf } from "../features/seo/head";
import { getLocale, localHref } from "../lib/i18n";
import { m } from "../paraglide/messages.js";

export const Route = createFileRoute("/benefits")({
  head: ({ matches }) =>
    seoHead(siteOf(matches), {
      title: m.benefits_title(),
      description: m.benefits_desc(),
      path: "/benefits",
      // Its own card in each language, drawn by apps/og/scripts/benefits.ts.
      image: `/og/benefits${getLocale() === "en" ? "" : `-${getLocale()}`}.png`,
      imageAlt: m.benefits_og_title(),
    }),
  component: Benefits,
});

function Benefits() {
  return (
    <div {...stylex.props(s.page, part.docPage)}>
      <header {...stylex.props(s.top, part.docTop)}>
        <a href={localHref("/")} {...stylex.props(s.brand)}>
          <Logo />
        </a>
        <span {...stylex.props(s.crumb)}>{m.benefits_title()}</span>
        <ThemeSwitch corner />
      </header>
      <main {...stylex.props(s.main)}>
        <Checkup />
      </main>
    </div>
  );
}

const s = stylex.create({
  // An app-like page: the questions and results scroll inside their own panes.
  page: { height: "100%", display: "flex", flexDirection: "column", overflow: "auto", backgroundColor: color.void },
  top: {
    height: layout.cmd, flex: "none", display: "flex", alignItems: "center", gap: space.s6, paddingInline: space.s4,
    borderBottomWidth: layout.hairline, borderBottomStyle: "solid", borderBottomColor: color.rule, backgroundColor: color.panel,
  },
  brand: { display: "flex", alignItems: "center", height: "30px", color: color.fg, textDecoration: "none" },
  crumb: { color: color.fg3, fontSize: t.sm },
  main: { flex: 1, minHeight: 0 },
});
