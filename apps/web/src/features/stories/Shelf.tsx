// The newest stories on a phone's start screen, in the guide under the Benefits door: picture cards
// in two columns. A laptop shows them in the pane beside the guide instead (StoryFront.tsx). Story
// pages are served by the Worker outside the router, so a card loads its page (data-reload).
import * as stylex from "@stylexjs/stylex";
import { useId } from "react";
import { useGlide } from "@bludhaven/ui";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { m } from "../../paraglide/messages.js";
import { intlLocale, localHref } from "../../lib/i18n";
import { cardDay, HOME_STORIES, shownStories } from "./list";

export function StoryShelf() {
  const id = useId();
  const glide = useGlide("li");
  const stories = shownStories().slice(0, HOME_STORIES);
  if (!stories.length) return null;
  return (
    <section aria-labelledby={`${id}-h`} {...stylex.props(s.shelf)}>
      <div {...stylex.props(s.head)}>
        <h2 id={`${id}-h`} {...stylex.props(s.label)}>{m.side_guide_stories()}</h2>
        <a href={localHref("/stories")} {...stylex.props(s.all)}>
          {m.side_guide_stories_all()}
          <span aria-hidden="true">&nbsp;›</span>
        </a>
      </div>
      <ul {...glide.on} {...stylex.props(s.list, glide.box)}>
        {glide.layer}
        {stories.map((st) => (
          <li key={st.path} data-glide="" {...stylex.props(s.item)}>
            <a href={localHref(st.path)} data-reload="" {...stylex.props(s.card)}>
              <img src={st.cover} alt={st.coverAlt} width={640} height={360} loading="lazy" decoding="async" {...stylex.props(s.pic)} />
              <span {...stylex.props(s.text)}>
                <span lang="en" {...stylex.props(s.title)}>{st.title}</span>
                <span {...stylex.props(s.meta)}>{st.place ?? m.stories_citywide()} · {cardDay(st, intlLocale())}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

const s = stylex.create({
  shelf: { display: { default: "none", [media.phone]: "grid" }, gap: space.s2, minWidth: 0 },
  head: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.s3 },
  label: { margin: 0, fontSize: t.xs, fontWeight: t.w500, color: color.fg3 },
  all: {
    fontSize: t.xs,
    fontWeight: t.w500,
    color: color.fg2,
    textDecoration: "none",
    whiteSpace: "nowrap",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  // The cards' own padding holds the sliding highlight, so the list reaches 8 px past the text.
  list: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    gap: "2px",
    marginInline: "-8px",
    position: "relative",
  },
  item: { minWidth: 0, borderRadius: shape.radiusMd, position: "relative" },
  card: {
    display: "grid",
    alignContent: "start",
    gap: space.s1,
    padding: "8px",
    color: "inherit",
    textDecoration: "none",
    borderRadius: shape.radiusMd,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  pic: {
    display: "block",
    width: "100%",
    height: "auto",
    aspectRatio: "4 / 3",
    objectFit: "cover",
    borderRadius: shape.radius,
    backgroundColor: color.well,
    marginBottom: space.s1,
  },
  text: { display: "grid", gap: "2px", minWidth: 0 },
  title: { fontSize: t.md, fontWeight: t.w500, color: color.fg, lineHeight: t.lhTight, textWrap: "pretty" },
  meta: { fontSize: t.sm, color: color.fg3 },
});
