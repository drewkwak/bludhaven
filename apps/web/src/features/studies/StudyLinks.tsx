// "A study about this place": on place and building pages, and in the map's panel, a link to each
// listed study about the neighborhood or ZIP code, with its one line.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { studiesFor, studyHref } from "./cards";
import { localHref } from "../../lib/i18n";
import { cardLine, cardTitle } from "./cardWords";
import { m } from "../../paraglide/messages.js";

export function StudyLinks({ nta, zip, inset = true }: { nta?: string | null; zip?: string | null; inset?: boolean }) {
  const cards = studiesFor({ nta, zip });
  if (!cards.length) return null;
  return (
    <section aria-label={m.side_study_links_aria()} {...stylex.props(s.box, inset && s.inset)}>
      <p {...stylex.props(s.h)}>{m.side_study_links_head()}</p>
      <ul {...stylex.props(s.list)}>
        {cards.map((c) => (
          <li key={c.slug}>
            <a href={localHref(studyHref(c.slug))} {...stylex.props(s.item)}>
              <span {...stylex.props(s.title)}>{cardTitle(c)}</span>
              <span {...stylex.props(s.line)}>{cardLine(c)}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

const s = stylex.create({
  box: {
    paddingTop: "12px",
    paddingBottom: "14px",
    borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule,
    display: "grid",
    rowGap: "6px",
  },
  inset: { paddingInline: "24px" },
  h: { margin: 0, fontSize: t.sm, color: color.fg, fontWeight: t.w500 },
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
  item: {
    display: "grid",
    rowGap: "2px",
    paddingBlock: "8px",
    minHeight: layout.hit,
    textDecoration: "none",
    color: color.fg,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  title: {
    fontSize: t.md,
    lineHeight: t.lh,
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
  },
  line: { fontSize: t.sm, color: color.fg2, lineHeight: t.lh, textWrap: "pretty" },
});
