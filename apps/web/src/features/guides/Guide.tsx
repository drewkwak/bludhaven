// Shared guide page pieces (/rent-stabilized, /building-violations, /priority-streets), built on DocPage.
import { useState, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { doc, DocFrame, DocSection, DocSources, DocTitle } from "../shell/DocPage";
import { handoffHref } from "../../lib/handoff";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import type { GuideRow } from "./rows";

export const GuideFrame = ({ crumb, children }: { crumb: string; children: ReactNode }) => (
  <DocFrame crumb={crumb} width="medium">{children}</DocFrame>
);
export const GuideTitle = DocTitle;
export const GuideSection = DocSection;

export function AddressLookup({ note }: { note: string }) {
  const [q, setQ] = useState("");
  return (
    <DocSection id="check" title={m.guide_lookup_h()}>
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
        <button type="submit" {...stylex.props(s.go)}>{m.guide_lookup_go()}</button>
      </form>
      <p {...stylex.props(doc.p, doc.after, doc.small)}>{note}</p>
    </DocSection>
  );
}

export const P = ({ children, small }: { children: ReactNode; small?: boolean }) => (
  <p {...stylex.props(doc.p, doc.after, small && doc.small)}>{children}</p>
);
export const List = ({ items }: { items: ReactNode[] }) => (
  <ul {...stylex.props(doc.ul, doc.after)}>{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
);
export const Ext = ({ to, children }: { to: string; children: ReactNode }) => (
  <a href={localHref(to)} target="_blank" rel="noreferrer" {...stylex.props(doc.a)}>{children}</a>
);
export const Go = ({ to, children }: { to: string; children: ReactNode }) => (
  <a href={localHref(to)} {...stylex.props(doc.a)}>{children}</a>
);

export function BuildingList({ rows, hash, right }: { rows: GuideRow[]; hash: string; right: (r: GuideRow) => string }) {
  return (
    <ol {...stylex.props(s.rows)}>
      {rows.map((r, i) => (
        <li key={r.bbl} {...stylex.props(s.row)}>
          <span {...stylex.props(s.rank)}>{i + 1}</span>
          <a href={localHref(`/b/${r.bbl}${hash}`)} {...stylex.props(doc.a, s.addr)}>
            {r.address}
            {r.borough ? <span {...stylex.props(s.boro)}>{r.borough}</span> : null}
          </a>
          <span {...stylex.props(s.num)}>{right(r)}</span>
        </li>
      ))}
    </ol>
  );
}

export const Sources = ({ links, note }: { links: { href: string; label: string }[]; note: string }) => (
  <DocSources title={m.guide_h_sources()} links={links} note={note} />
);

const s = stylex.create({
  form: { display: "flex", gap: space.s2 },
  input: {
    flex: 1, minWidth: 0, height: layout.cmd, paddingInline: space.s4, fontSize: t.md,
    color: color.fg, backgroundColor: color.raise, borderWidth: shape.border, borderStyle: "solid",
    borderColor: color.rule2, borderRadius: shape.round,
  },
  go: {
    height: layout.cmd, paddingInline: space.s5, fontSize: t.md, fontWeight: t.w500,
    color: color.panel, backgroundColor: color.fg, borderWidth: 0, borderRadius: shape.round, cursor: "pointer",
  },
  rows: { margin: 0, marginTop: space.s3, padding: 0, listStyle: "none" },
  row: {
    display: "grid", gridTemplateColumns: "2ch minmax(0,1fr) auto", gap: space.s3, alignItems: "baseline",
    paddingBlock: space.s2, borderTopWidth: layout.hairline, borderTopStyle: "solid", borderTopColor: color.rule,
  },
  rank: { color: color.fg3, fontSize: t.sm, fontVariantNumeric: "tabular-nums" },
  addr: { color: color.fg },
  boro: { color: color.fg3, fontSize: t.sm, marginInlineStart: space.s2 },
  num: { textAlign: "right", color: color.fg2, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
});
