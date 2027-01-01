// /accessibility: the standard the site aims for, how it is checked, known gaps and where to report a
// problem. Static, laid out like /privacy.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { ContactLink, useContact } from "../features/shell/Contact";
import { ThemeSwitch } from "../features/shell/ThemeSwitch";
import { Logo } from "../features/brand/Logo";
import { createFileRoute } from "@tanstack/react-router";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { seoHead, siteOf } from "../features/seo/head";
import { localHref } from "../lib/i18n";
import { m } from "../paraglide/messages.js";

export const Route = createFileRoute("/accessibility")({
  head: ({ matches }) =>
    seoHead(siteOf(matches), {
      title: m.a11y_title(),
      description: m.a11y_desc(),
      path: "/accessibility",
    }),
  component: Accessibility,
});

// A function, so the page reads in its own language on every request.
const ITEMS = (): [string, string][] => [
  [m.a11y_tested(), m.a11y_tested_p()],
  [m.a11y_keys(), m.a11y_keys_p()],
  [m.a11y_motion(), m.a11y_motion_p()],
  [m.a11y_gaps(), m.a11y_gaps_p()],
];

function Accessibility() {
  const contact = useContact();
  return (
    <div data-scroll="page" {...stylex.props(s.page, part.docPage)}>
      <header {...stylex.props(s.top, part.docTop)}>
        <a href={localHref("/")} {...stylex.props(s.brand)}>
          <Logo />
        </a>
        <span {...stylex.props(s.crumb)}>{m.a11y_title()}</span>
        <ThemeSwitch corner />
      </header>
      <main {...stylex.props(part.doc, s.main)}>
        <h1 {...stylex.props(s.h1)}>{m.a11y_h1()}</h1>
        <p {...stylex.props(s.lede)}>{m.a11y_lede()}</p>
        {ITEMS().map(([h, p]) => (
          <section key={h} {...stylex.props(s.item)}>
            <h2 {...stylex.props(s.h2)}>{h}</h2>
            <p {...stylex.props(s.p)}>{p}</p>
          </section>
        ))}
        {/* Always a way to reach us: the contact address where one is set, else the suggestion form. */}
        <section id="contact" {...stylex.props(s.item)}>
          <h2 {...stylex.props(s.h2)}>{m.a11y_contact()}</h2>
          <p {...stylex.props(s.p)}>
            {m.a11y_contact_p()}{" "}
            {contact ? (
              <ContactLink {...stylex.props(s.link)} />
            ) : (
              <a href={localHref("/suggest?page=%2Faccessibility")} {...stylex.props(s.link)}>
                {m.suggest_menu()}
              </a>
            )}
          </p>
        </section>
      </main>
    </div>
  );
}

const s = stylex.create({
  page: { backgroundColor: color.panel },
  top: {
    height: layout.cmd,
    display: "flex",
    alignItems: "center",
    // 24 px leaves "Accessibility" plus the switches 10 px too wide on a 320 px phone.
    gap: { default: "24px", [media.phone]: "12px" },
    paddingInline: "16px",
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    position: "sticky",
    top: 0,
    backgroundColor: color.panel,
  },
  brand: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    fontWeight: t.w600,
    fontSize: t.md,
    color: color.fg,
    textDecoration: "none",
  },
  crumb: { color: color.fg3, fontSize: t.sm },
  main: { maxWidth: "680px", marginInline: "auto", paddingInline: "20px", paddingBlock: "32px 64px" },
  h1: { fontSize: t.xl, fontWeight: t.w600, letterSpacing: t.trackTitle, marginBlock: "0 6px" },
  lede: { color: color.fg2, fontSize: t.lg, lineHeight: t.lhLede, marginBlock: "0 20px" },
  item: { paddingBlock: "16px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  h2: { fontSize: t.lg, fontWeight: t.w500, marginBlock: "0 6px", color: color.fg },
  p: { margin: 0, color: color.fg2, lineHeight: t.lhLede },
  link: { color: color.fg, overflowWrap: "anywhere" },
});
