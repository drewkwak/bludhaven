// /benefits: the benefits checkup (features/benefits). Unlisted and noindex while it is reviewed;
// answers stay in the page and are never sent, stored or put in the URL.
import * as stylex from "@stylexjs/stylex";
import { createFileRoute } from "@tanstack/react-router";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Logo } from "../features/brand/Logo";
import { Checkup } from "../features/benefits/Checkup";
import { seoHead, siteOf } from "../features/seo/head";
import { localHref } from "../lib/i18n";
import { m } from "../paraglide/messages.js";

export const Route = createFileRoute("/benefits")({
  head: ({ matches }) =>
    seoHead(siteOf(matches), {
      title: m.benefits_title(),
      description: m.benefits_desc(),
      path: "/benefits",
      noindex: true,
    }),
  component: Benefits,
});

function Benefits() {
  return (
    <div {...stylex.props(s.page)}>
      <header {...stylex.props(s.top)}>
        <a href={localHref("/")} {...stylex.props(s.brand)}>
          <Logo />
        </a>
        <span {...stylex.props(s.crumb)}>{m.benefits_title()}</span>
      </header>
      <main {...stylex.props(s.main)}>
        <Checkup />
      </main>
    </div>
  );
}

const s = stylex.create({
  page: { height: "100%", overflow: "auto", backgroundColor: color.void },
  top: {
    height: layout.cmd,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    paddingInline: space.s4,
    borderBottomWidth: layout.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    position: "sticky",
    top: 0,
    backgroundColor: color.void,
    zIndex: 1,
  },
  brand: { display: "flex", alignItems: "center", height: "16px", color: color.fg, textDecoration: "none" },
  crumb: { color: color.fg3, fontSize: t.sm },
  main: { maxWidth: "560px", marginInline: "auto", paddingInline: space.s4, paddingBlock: `${space.s5} ${space.s8}` },
});
