// /privacy: what the site keeps about visits and questions (ADR 0017), in plain words. Static.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { ContactLink, useContact } from "../features/shell/Contact";
import { ThemeSwitch } from "../features/shell/ThemeSwitch";
import { Logo } from "../features/brand/Logo";
import { createFileRoute } from "@tanstack/react-router";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { seoHead, siteOf } from "../features/seo/head";
import { localHref } from "../lib/i18n";
import { m } from "../paraglide/messages.js";

export const Route = createFileRoute("/privacy")({
  head: ({ matches }) => seoHead(siteOf(matches), {
    title: m.app_privacy(),
    description: m.app_privacy_desc(),
    path: "/privacy",
  }),
  component: Privacy,
});

// A function, so the page reads in its own language on every request.
const ITEMS = (): [string, string, string?][] => [
  [m.app_privacy_questions(), m.app_privacy_questions_p()],
  [m.app_privacy_counts(), m.app_privacy_counts_p()],
  [m.app_privacy_cookies(), m.app_privacy_cookies_p()],
  [m.app_privacy_months(), m.app_privacy_months_p()],
  [m.app_privacy_email(), m.app_privacy_email_p(), "email"],
  [m.app_privacy_paid(), m.app_privacy_paid_p(), "ads"],
  [m.app_privacy_no_one(), m.app_privacy_no_one_p()],
];

function Privacy() {
  const contact = useContact();
  return (
    <div data-scroll="page" {...stylex.props(s.page, part.docPage)}>
      <header {...stylex.props(s.top, part.docTop)}>
        <a href={localHref("/")} {...stylex.props(s.brand)}><Logo /></a>
        <span {...stylex.props(s.crumb)}>{m.app_privacy()}</span>
        <ThemeSwitch corner />
      </header>
      <main {...stylex.props(part.doc, s.main)}>
        <h1 {...stylex.props(s.h1)}>{m.app_privacy_h1()}</h1>
        <p {...stylex.props(s.lede)}>{m.app_privacy_lede()}</p>
        {ITEMS().map(([h, p, id]) => (
          <section key={h} id={id} {...stylex.props(s.item)}>
            <h2 {...stylex.props(s.h2)}>{h}</h2>
            <p {...stylex.props(s.p)}>{p}</p>
          </section>
        ))}
        {contact ? (
          <section id="contact" {...stylex.props(s.item)}>
            <h2 {...stylex.props(s.h2)}>{m.app_privacy_contact()}</h2>
            <p {...stylex.props(s.p)}>
              {m.app_privacy_contact_p()} <ContactLink {...stylex.props(s.link)} />
            </p>
          </section>
        ) : null}
      </main>
    </div>
  );
}

const s = stylex.create({
  page: { backgroundColor: color.panel },
  top: { height: layout.cmd, display: "flex", alignItems: "center", gap: "24px", paddingInline: "16px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, position: "sticky", top: 0, backgroundColor: color.panel },
  brand: { display: "flex", alignItems: "center", gap: "10px", fontWeight: t.w600, fontSize: t.md, color: color.fg, textDecoration: "none" },
  crumb: { color: color.fg3, fontSize: t.sm },
  main: { maxWidth: "680px", marginInline: "auto", paddingInline: "20px", paddingBlock: "32px 64px" },
  h1: { fontSize: t.xl, fontWeight: t.w600, letterSpacing: t.trackTitle, marginBlock: "0 6px" },
  lede: { color: color.fg2, fontSize: t.lg, lineHeight: t.lhLede, marginBlock: "0 20px" },
  item: { paddingBlock: "16px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  h2: { fontSize: t.lg, fontWeight: t.w500, marginBlock: "0 6px", color: color.fg },
  p: { margin: 0, color: color.fg2, lineHeight: t.lhLede },
  link: { color: color.fg, overflowWrap: "anywhere" },
});
