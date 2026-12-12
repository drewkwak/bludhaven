// Shared frame and typography for document/reference pages (/benefits, /catalog, /donate,
// /privacy, /restaurant-grades, /suggest) plus the deployment contact link.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Logo } from "../brand/Logo";
import { siteOf } from "../seo/head";
import { ThemeSwitch } from "./ThemeSwitch";
import { localHref } from "../../lib/i18n";

/** The deployment's contact address, or undefined where none is configured. */
export const useContact = (): string | undefined => useRouterState({ select: (x) => siteOf(x.matches)?.contact });

/** The address as a mailto link (added after hydration to avoid HTML scraper/edge rewriting). */
export function ContactLink(props: Omit<ComponentProps<"a">, "href" | "children">) {
  const to = useContact();
  const [live, setLive] = useState(false);
  useEffect(() => setLive(true), []);
  if (!to) return null;
  const at = to.indexOf("@");
  return (
    <a {...props} {...(live ? { href: `mailto:${to}` } : {})}>
      {to.slice(0, at)}
      {"@"}
      {to.slice(at + 1)}
    </a>
  );
}

export function DocFrame({
  crumb,
  width = "narrow",
  bg = "panel",
  fill = false,
  children,
}: {
  crumb: string;
  width?: "narrow" | "medium" | "wide" | "full";
  bg?: "panel" | "void";
  fill?: boolean;
  children: ReactNode;
}) {
  return (
    <div {...stylex.props(fill ? doc.fillPage : doc.page, bg === "void" && doc.voidBg, part.docPage)}>
      <header {...stylex.props(doc.top, !fill && doc.sticky, part.docTop)}>
        <a href={localHref("/")} {...stylex.props(doc.brand)}>
          <Logo />
        </a>
        <span {...stylex.props(doc.crumb)}>{crumb}</span>
        <ThemeSwitch corner />
      </header>
      <main
        {...stylex.props(
          fill ? doc.fillMain : width === "full" ? undefined : [part.doc, doc.main, width === "medium" && doc.wMed, width === "wide" && doc.wWide],
        )}
      >
        {children}
      </main>
    </div>
  );
}

export function DocTitle({ title, lede, tight }: { title: string; lede: string; tight?: boolean }) {
  return (
    <>
      <h1 {...stylex.props(doc.h1)}>{title}</h1>
      <p {...stylex.props(doc.lede, tight && doc.ledeTight)}>{lede}</p>
    </>
  );
}

export function DocSection({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} {...stylex.props(doc.item)}>
      <h2 {...stylex.props(doc.h2)}>{title}</h2>
      {children}
    </section>
  );
}

export function DocSources({
  id = "sources",
  title,
  links,
  note,
}: {
  id?: string;
  title: string;
  links: { href: string; label: string }[];
  note?: string;
}) {
  return (
    <DocSection id={id} title={title}>
      <ul {...stylex.props(doc.links)}>
        {links.map((x) => (
          <li key={x.href}>
            <a href={localHref(x.href)} target="_blank" rel="noreferrer" {...stylex.props(doc.a)}>
              {x.label}
            </a>
          </li>
        ))}
      </ul>
      {note ? <p {...stylex.props(doc.p, doc.after, doc.small)}>{note}</p> : null}
    </DocSection>
  );
}

export const doc = stylex.create({
  page: { height: "100%", overflow: "auto", backgroundColor: color.panel },
  fillPage: { height: "100dvh", display: "flex", flexDirection: "column", overflow: "hidden", backgroundColor: color.void },
  voidBg: { backgroundColor: color.void },
  top: {
    height: layout.cmd,
    flex: "none",
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    paddingInline: space.s4,
    borderBottomWidth: layout.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    backgroundColor: color.panel,
  },
  sticky: { position: "sticky", top: 0, zIndex: 1 },
  brand: { display: "flex", alignItems: "center", height: "30px", color: color.fg, textDecoration: "none" },
  crumb: { color: color.fg3, fontSize: t.sm },
  main: { maxWidth: "680px", marginInline: "auto", paddingInline: space.s5, paddingBlock: `${space.s8} 64px` },
  wMed: { maxWidth: "760px" },
  wWide: { maxWidth: "1040px" },
  fillMain: { flex: 1, minHeight: 0 },
  h1: { fontSize: t.xl, fontWeight: t.w600, letterSpacing: t.trackTitle, marginBlock: `0 ${space.s1}`, color: color.fg },
  lede: { color: color.fg2, fontSize: t.lg, lineHeight: t.lhLede, marginBlock: `0 ${space.s5}` },
  ledeTight: { marginBlock: `0 ${space.s2}` },
  item: {
    paddingBlock: space.s4,
    borderBottomWidth: layout.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    scrollMarginTop: "72px",
  },
  h2: { fontSize: t.lg, fontWeight: t.w500, marginBlock: `0 ${space.s2}`, color: color.fg },
  p: { margin: 0, color: color.fg2, lineHeight: t.lhLede },
  after: { marginTop: space.s2 },
  small: { fontSize: t.sm, color: color.fg3 },
  ul: { margin: 0, paddingInlineStart: space.s5, color: color.fg2, lineHeight: t.lhLede, display: "grid", gap: space.s1 },
  links: { margin: 0, padding: 0, listStyle: "none", display: "grid", gap: space.s1 },
  a: {
    color: color.fg2,
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    ":hover": { color: color.fg },
  },
  link: { color: color.fg, overflowWrap: "anywhere" },
});
