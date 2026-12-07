// /donate: what the site is, why donations matter, and the gift itself (features/money/Donate).
// Stripe's Checkout page takes the card; this page never sees it.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { ContactLink, useContact } from "../features/shell/Contact";
import { ThemeSwitch } from "../features/shell/ThemeSwitch";
import { createFileRoute } from "@tanstack/react-router";
import { BRAND_NAME } from "@bludhaven/ui/brand";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Logo } from "../features/brand/Logo";
import { Donate } from "../features/money/Donate";
import { getDonateFacts } from "../features/money/facts";
import { useMoney } from "../features/money/useMoney";
import { seoHead, siteOf } from "../features/seo/head";
import { localHref } from "../lib/i18n";
import { m } from "../paraglide/messages.js";

export const Route = createFileRoute("/donate")({
  // ?thanks=once|month: Stripe sends the visitor back here after paying.
  validateSearch: (raw: Record<string, unknown>): { thanks?: "once" | "month" } =>
    raw.thanks === "once" || raw.thanks === "month" ? { thanks: raw.thanks } : {},
  loader: () => getDonateFacts(),
  head: ({ matches }) =>
    seoHead(siteOf(matches), {
      title: m.donate_title(),
      description: m.donate_desc({ brand: BRAND_NAME }),
      path: "/donate",
    }),
  component: DonatePage,
});

function DonatePage() {
  const { thanks } = Route.useSearch();
  const money = useMoney();
  const facts = Route.useLoaderData();
  const contact = useContact();
  return (
    <div {...stylex.props(s.page, part.docPage)}>
      <header {...stylex.props(s.top, part.docTop)}>
        <a href={localHref("/")} {...stylex.props(s.brand)}>
          <Logo />
        </a>
        <span {...stylex.props(s.crumb)}>{m.donate_title()}</span>
        <ThemeSwitch corner />
      </header>
      <main>
        <Donate money={money} facts={facts} {...(thanks ? { thanks } : {})} />
        {contact ? (
          <p {...stylex.props(s.contact)}>
            {m.donate_contact()} <ContactLink {...stylex.props(s.link)} />
          </p>
        ) : null}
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
    gap: space.s6,
    paddingInline: space.s4,
    position: "sticky",
    top: 0,
    zIndex: 1,
    borderBottomWidth: layout.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    backgroundColor: color.panel,
  },
  brand: { display: "flex", alignItems: "center", height: "30px", color: color.fg, textDecoration: "none" },
  crumb: { color: color.fg3, fontSize: t.sm },
  contact: { margin: 0, paddingBlock: space.s6, paddingInline: space.s4, textAlign: "center", color: color.fg3, fontSize: t.sm },
  link: { color: color.fg2, overflowWrap: "anywhere" },
});
