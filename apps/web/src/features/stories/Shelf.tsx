// The newest stories on the start screen, as picture cards. On a laptop they sit in a pane of their
// own under the map ("stage"), so the map stays whole and the search column keeps its order; on a
// phone, where the start screen has no map, the same cards make two columns under the Benefits door
// ("guide"). Story pages are served by the Worker outside the router, so a card loads its page
// (data-reload).
import * as stylex from "@stylexjs/stylex";
import { useId } from "react";
import { useGlide } from "@bludhaven/ui";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { m } from "../../paraglide/messages.js";
import { intlLocale, localHref } from "../../lib/i18n";
import { cardDay, HOME_STORIES, shownStories } from "./list";

// The pane's width decides how many cards fit beside one another, so each card keeps a readable
// headline; the rest wait on /stories. The two ranges don't overlap, so neither depends on rule order.
const FITS_3 = "@container (min-width: 36rem) and (max-width: 52rem)";
const FITS_2 = "@container (max-width: 36rem)";

export function StoryShelf({ at }: { at: "stage" | "guide" }) {
  const id = useId();
  const glide = useGlide("li");
  const stories = shownStories().slice(0, HOME_STORIES);
  if (!stories.length) return null;
  const stage = at === "stage";
  return (
    <section aria-labelledby={`${id}-h`} {...stylex.props(stage ? s.pane : s.inGuide)}>
      <div {...stylex.props(s.head)}>
        <h2 id={`${id}-h`} {...stylex.props(s.label)}>
          {m.side_guide_stories()}
        </h2>
        <a href={localHref("/stories")} {...stylex.props(s.all)}>
          {m.side_guide_stories_all()}
          <span aria-hidden="true">&nbsp;›</span>
        </a>
      </div>
      <ul {...glide.on} {...stylex.props(s.list, stage ? s.listStage : s.listGuide, glide.box)}>
        {glide.layer}
        {stories.map((st, i) => (
          <li
            key={st.path}
            data-glide=""
            {...stylex.props(s.item, stage && i === 2 && s.third, stage && i >= 3 && s.fourth)}
          >
            <a href={localHref(st.path)} data-reload="" {...stylex.props(s.card)}>
              <img
                src={st.cover}
                alt=""
                width={640}
                height={360}
                loading="lazy"
                decoding="async"
                {...stylex.props(s.pic, !stage && s.picGuide)}
              />
              <span lang="en" {...stylex.props(s.title)}>
                {st.title}
              </span>
              <span {...stylex.props(s.meta)}>
                {st.place ?? m.stories_citywide()} · {cardDay(st, intlLocale())}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

const s = stylex.create({
  // A pane on the window like the map's, under it.
  pane: {
    gridArea: "shelf",
    display: { default: "grid", [media.phone]: "none" },
    gap: space.s3,
    minWidth: 0,
    containerType: "inline-size",
    backgroundColor: color.panel,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge,
    borderRadius: shape.radiusLg,
    boxShadow: depth.pane,
    paddingTop: space.s3,
    paddingBottom: space.s4,
    paddingInline: space.s4,
  },
  // In the guide's flow, on a phone only (a laptop has the pane under the map).
  inGuide: { display: { default: "none", [media.phone]: "grid" }, gap: space.s2, minWidth: 0 },
  head: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.s3 },
  label: {
    margin: 0,
    fontSize: t.xs,
    fontWeight: t.w500,
    color: color.fg3,
  },
  all: {
    fontSize: t.xs,
    fontWeight: t.w500,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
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
    gap: "2px",
    marginInline: "-8px",
    position: "relative",
  },
  listStage: {
    gridTemplateColumns: {
      default: "repeat(4, minmax(0, 1fr))",
      [FITS_3]: "repeat(3, minmax(0, 1fr))",
      [FITS_2]: "repeat(2, minmax(0, 1fr))",
    },
  },
  listGuide: { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" },
  item: { minWidth: 0, borderRadius: shape.radiusMd, position: "relative" },
  third: { display: { default: "block", [FITS_2]: "none" } },
  fourth: { display: { default: "block", [FITS_3]: "none", [FITS_2]: "none" } },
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
    aspectRatio: "16 / 9",
    objectFit: "cover",
    borderRadius: shape.radius,
    backgroundColor: color.well,
    marginBottom: space.s1,
  },
  // Two columns on a phone are narrow: a taller crop keeps the picture readable.
  picGuide: { aspectRatio: "4 / 3" },
  title: { fontSize: t.md, fontWeight: t.w500, color: color.fg, lineHeight: t.lhTight, textWrap: "pretty" },
  meta: { fontSize: t.sm, color: color.fg3 },
});
