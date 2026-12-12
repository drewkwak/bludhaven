// /stories: every published story, newest first, server-rendered on DocFrame.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { DocFrame } from "../shell/DocPage";
import { getLocale, intlLocale, localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { cardDay, shownStories, type StoryCard } from "./list";

export function StoriesPage({ stories = shownStories() }: { stories?: StoryCard[] }) {
  return (
    <DocFrame crumb={m.app_seo_stories()} width="full">
      <div {...stylex.props(part.doc, s.wide)}>
        <div {...stylex.props(s.head)}>
          <p {...stylex.props(s.label)}>{m.app_seo_stories()}</p>
          <h1 {...stylex.props(s.claim)}>{m.stories_claim()}</h1>
          {getLocale() !== "en" ? <p {...stylex.props(s.note)}>{m.stories_in_english()}</p> : null}
        </div>
        {stories.length ? (
          <ol {...stylex.props(s.grid)}>
            {stories.map((st) => (
              <li key={st.path} {...stylex.props(s.cell)}>
                <a href={localHref(st.path)} data-reload="" {...stylex.props(s.card)}>
                  <img src={st.card} alt="" width={1200} height={630} decoding="async" {...stylex.props(s.pic)} />
                  <span {...stylex.props(s.label)}>{st.place ?? m.stories_citywide()} · {cardDay(st, intlLocale())}</span>
                  <span lang="en" {...stylex.props(s.title)}>{st.title}</span>
                  <span lang="en" {...stylex.props(s.dek)}>{st.dek}</span>
                </a>
                {st.credit ? <a href={localHref(st.credit.href)} rel="noopener" {...stylex.props(s.credit)}>{st.credit.text}</a> : null}
              </li>
            ))}
          </ol>
        ) : (
          <p {...stylex.props(s.note)}>{m.stories_none()}</p>
        )}
      </div>
    </DocFrame>
  );
}

const s = stylex.create({
  wide: { maxWidth: "1120px", marginInline: "auto", paddingInline: { default: space.s8, [media.phone]: space.s4 }, paddingBlock: { default: "40px 48px", [media.phone]: "32px 48px" }, display: "flex", flexDirection: "column", gap: { default: space.s8, [media.phone]: space.s6 } },
  head: { display: "flex", flexDirection: "column", gap: space.s2 },
  label: { margin: 0, fontSize: t.xs, fontWeight: t.w500, color: color.fg3, "::first-letter": { textTransform: "uppercase" } },
  claim: { margin: 0, fontSize: { default: "1.75rem", [media.phone]: "1.375rem" }, lineHeight: 1.25, fontWeight: t.w500, letterSpacing: "-0.02em", textWrap: "balance", color: color.fg },
  note: { margin: 0, color: color.fg2, fontSize: t.sm },
  grid: { listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", [media.phone]: "minmax(0, 1fr)" }, gap: { default: space.s8, [media.phone]: "28px" } },
  cell: { display: "flex", flexDirection: "column", gap: "6px" },
  card: { display: "flex", flexDirection: "column", gap: space.s2, color: "inherit", textDecoration: "none", borderRadius: shape.radiusMd, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "4px" },
  pic: { display: "block", width: "100%", height: "auto", aspectRatio: "1200 / 630", objectFit: "cover", borderRadius: shape.radiusMd, backgroundColor: color.well, marginBottom: space.s1 },
  title: { fontSize: { default: "1.375rem", [media.phone]: "1.25rem" }, lineHeight: 1.25, fontWeight: t.w500, letterSpacing: "-0.01em", color: { default: color.fg, ":hover": color.fg2 }, textWrap: "balance" },
  dek: { fontSize: t.md, lineHeight: t.lhLede, color: color.fg2, textWrap: "pretty" },
  credit: { alignSelf: "flex-start", fontSize: t.xs, color: { default: color.fg3, ":hover": color.fg2 }, textDecoration: "none" },
});
