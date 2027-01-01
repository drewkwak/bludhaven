// The parts the guide pages share (/rent-stabilized, /building-violations): the page frame, an
// address box that hands the address to the search (which opens that building's page), a list of
// buildings that each open their own page, and the sources. Laid out like /restaurant-grades.
import { useState, type ReactNode } from "react";
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Logo } from "../brand/Logo";
import { ThemeSwitch } from "../shell/ThemeSwitch";
import { handoffHref } from "../../lib/handoff";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import type { GuideRow } from "./rows";

export function GuideFrame({ crumb, children }: { crumb: string; children: ReactNode }) {
  return (
    <div data-scroll="page" {...stylex.props(s.page, part.docPage)}>
      <header {...stylex.props(s.top, part.docTop)}>
        <a href={localHref("/")} {...stylex.props(s.brand)}>
          <Logo />
        </a>
        <span {...stylex.props(s.crumb)}>{crumb}</span>
        <ThemeSwitch corner />
      </header>
      <main {...stylex.props(part.doc, s.main)}>{children}</main>
    </div>
  );
}

export function GuideTitle({ title, lede }: { title: string; lede: string }) {
  return (
    <>
      <h1 {...stylex.props(s.h1)}>{title}</h1>
      <p {...stylex.props(s.lede)}>{lede}</p>
    </>
  );
}

/** An address box: the search resolves the address and opens the building's page. */
export function AddressLookup({ note }: { note: string }) {
  const [q, setQ] = useState("");
  return (
    <section id="check" {...stylex.props(s.item)}>
      <h2 {...stylex.props(s.h2)}>{m.guide_lookup_h()}</h2>
      <form
        role="search"
        {...stylex.props(s.form)}
        onSubmit={(e) => {
          e.preventDefault();
          const text = q.trim();
          if (text) location.assign(localHref(handoffHref(text)));
        }}
      >
        <input
          type="search"
          name="q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={m.guide_lookup_ph()}
          aria-label={m.guide_lookup_ph()}
          autoComplete="street-address"
          enterKeyHint="search"
          {...stylex.props(s.input)}
        />
        <button type="submit" {...stylex.props(s.go)}>
          {m.guide_lookup_go()}
        </button>
      </form>
      <p {...stylex.props(s.p, s.after, s.small)}>{note}</p>
    </section>
  );
}

export function GuideSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} {...stylex.props(s.item)}>
      <h2 {...stylex.props(s.h2)}>{title}</h2>
      {children}
    </section>
  );
}

export const P = ({ children, small }: { children: ReactNode; small?: boolean }) => (
  <p {...stylex.props(s.p, s.after, small && s.small)}>{children}</p>
);

export const List = ({ items }: { items: ReactNode[] }) => (
  <ul {...stylex.props(s.ul)}>
    {items.map((x, i) => (
      <li key={i}>{x}</li>
    ))}
  </ul>
);

export const Ext = ({ to, children }: { to: string; children: ReactNode }) => (
  <a href={localHref(to)} target="_blank" rel="noreferrer" {...stylex.props(s.a)}>
    {children}
  </a>
);

/** A link to another of Pier's pages, in the same tab. */
export const Go = ({ to, children }: { to: string; children: ReactNode }) => (
  <a href={localHref(to)} {...stylex.props(s.a)}>
    {children}
  </a>
);

/** Buildings, each opening its own page at the section the list is about. */
export function BuildingList({
  rows,
  hash,
  right,
}: {
  rows: GuideRow[];
  hash: string;
  right: (r: GuideRow) => string;
}) {
  return (
    <ol {...stylex.props(s.rows)}>
      {rows.map((r, i) => (
        <li key={r.bbl} {...stylex.props(s.row)}>
          <span {...stylex.props(s.rank)}>{i + 1}</span>
          <a href={localHref(`/b/${r.bbl}${hash}`)} {...stylex.props(s.a, s.addr)}>
            {r.address}
            {r.borough ? <span {...stylex.props(s.boro)}>{r.borough}</span> : null}
          </a>
          <span {...stylex.props(s.num)}>{right(r)}</span>
        </li>
      ))}
    </ol>
  );
}

export function Sources({ links, note }: { links: { href: string; label: string }[]; note: string }) {
  return (
    <GuideSection id="sources" title={m.guide_h_sources()}>
      <ul {...stylex.props(s.links)}>
        {links.map((x) => (
          <li key={x.href}>
            <Ext to={x.href}>{x.label}</Ext>
          </li>
        ))}
      </ul>
      <P small>{note}</P>
    </GuideSection>
  );
}

const underline = {
  textDecoration: "underline",
  textDecorationColor: color.rule2,
  textUnderlineOffset: "3px",
} as const;

const s = stylex.create({
  page: { backgroundColor: color.panel },
  top: {
    height: layout.cmd,
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    paddingInline: space.s4,
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    position: "sticky",
    top: 0,
    zIndex: 1,
    backgroundColor: color.panel,
  },
  brand: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    fontWeight: t.w600,
    fontSize: t.md,
    color: color.fg,
    textDecoration: "none",
  },
  crumb: { color: color.fg3, fontSize: t.sm },
  main: { maxWidth: "760px", marginInline: "auto", paddingInline: space.s5, paddingBlock: `${space.s8} 64px` },
  h1: {
    fontSize: t.xl,
    fontWeight: t.w600,
    letterSpacing: t.trackTitle,
    marginBlock: `0 ${space.s1}`,
    color: color.fg,
  },
  lede: { color: color.fg2, fontSize: t.lg, lineHeight: t.lhLede, marginBlock: `0 ${space.s5}` },
  item: {
    paddingBlock: space.s4,
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    scrollMarginTop: "72px",
  },
  h2: { fontSize: t.lg, fontWeight: t.w500, marginBlock: `0 ${space.s2}`, color: color.fg },
  p: { margin: 0, color: color.fg2, lineHeight: t.lhLede },
  after: { marginTop: space.s2 },
  small: { fontSize: t.sm, color: color.fg3 },
  form: { display: "flex", gap: space.s2 },
  input: {
    flex: 1,
    minWidth: 0,
    height: layout.cmd,
    paddingInline: space.s4,
    // 16 px on a phone: anything smaller and iPhone zooms the page in when the box is tapped.
    fontSize: { default: t.md, [media.phone]: t.touchInput },
    color: color.fg,
    backgroundColor: color.raise,
    borderWidth: shape.border,
    borderStyle: "solid",
    borderColor: color.rule2,
    borderRadius: shape.round,
  },
  go: {
    height: layout.cmd,
    paddingInline: space.s5,
    fontSize: t.md,
    fontWeight: t.w500,
    color: color.panel,
    backgroundColor: color.fg,
    borderWidth: 0,
    borderRadius: shape.round,
    cursor: "pointer",
  },
  ul: {
    margin: 0,
    marginTop: space.s2,
    paddingInlineStart: space.s5,
    color: color.fg2,
    lineHeight: t.lhLede,
    display: "grid",
    gap: space.s1,
  },
  rows: { margin: 0, marginTop: space.s3, padding: 0, listStyle: "none" },
  row: {
    display: "grid",
    gridTemplateColumns: "2ch minmax(0,1fr) auto",
    gap: space.s3,
    alignItems: "baseline",
    paddingBlock: space.s2,
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: color.rule,
  },
  rank: { color: color.fg3, fontSize: t.sm, fontVariantNumeric: "tabular-nums" },
  addr: { color: color.fg },
  boro: { color: color.fg3, fontSize: t.sm, marginInlineStart: space.s2 },
  num: { textAlign: "right", color: color.fg2, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  links: { margin: 0, padding: 0, listStyle: "none", display: "grid", gap: space.s1 },
  a: { color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, ...underline },
});
