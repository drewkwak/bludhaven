// The newest stories on the home page: the newest as the lead (a wide picture, its headline and
// dek), the next five as a "Latest" rail beside it, each with a small picture. On a phone the rail
// follows the lead. Story pages are served by the Worker outside the router, so every link loads
// its page (data-reload).
import * as stylex from "@stylexjs/stylex";
import { useId } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { m } from "../../paraglide/messages.js";
import { intlLocale, localHref } from "../../lib/i18n";
import { cardDay, shownStories, type StoryCard } from "./list";

/** Stories in the rail beside the lead; the rest are on /stories. */
const RAIL = 5;

/** "Dec 10 · MTA and NYPD records, 2021–2026": the day, then the records the story reads. */
const metaOf = (st: StoryCard) => [cardDay(st, intlLocale()), st.span ?? st.place ?? m.stories_citywide()].join(" · ");

export function FrontStories() {
  const id = useId();
  const [lead, ...rest] = shownStories();
  if (!lead) return null;
  const rail = rest.slice(0, RAIL);
  return (
    <section aria-labelledby={`${id}-h`} {...stylex.props(s.front)}>
      <h2 id={`${id}-h`} {...stylex.props(s.srOnly)}>
        {m.app_ex_page_stories()}
      </h2>
      <a href={localHref(lead.path)} data-reload="" {...stylex.props(s.lead)}>
        <img
          src={lead.hero ?? lead.cover}
          alt={lead.coverAlt}
          width={1600}
          height={700}
          decoding="async"
          fetchPriority="high"
          {...stylex.props(s.leadPic)}
        />
        <span {...stylex.props(s.meta, s.leadMeta)}>{metaOf(lead)}</span>
        <span lang="en" {...stylex.props(s.leadTitle)}>
          {lead.title}
        </span>
        <span lang="en" {...stylex.props(s.dek)}>
          {lead.dek}
        </span>
      </a>
      <div {...stylex.props(s.rail)}>
        {rail.length ? (
          <>
            <p {...stylex.props(s.label)}>{m.front_latest()}</p>
            <ul {...stylex.props(s.list)}>
              {rail.map((st) => (
                <li key={st.path} {...stylex.props(s.item)}>
                  <a href={localHref(st.path)} data-reload="" {...stylex.props(s.story)}>
                    <span {...stylex.props(s.storyText)}>
                      <span lang="en" {...stylex.props(s.storyTitle)}>
                        {st.title}
                      </span>
                      <span {...stylex.props(s.meta)}>{metaOf(st)}</span>
                    </span>
                    <img
                      src={st.cover}
                      alt={st.coverAlt}
                      width={640}
                      height={360}
                      loading="lazy"
                      decoding="async"
                      {...stylex.props(s.thumb)}
                    />
                  </a>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <a href={localHref("/stories")} {...stylex.props(s.all)}>
          {m.side_guide_stories_all()}
          <span aria-hidden="true">&nbsp;›</span>
        </a>
      </div>
    </section>
  );
}

/** The thumbnail beside a rail story: a touch target and a bit, square. */
const THUMB = `calc(${layout.touch} + ${space.s5})`;

/** A link's headline color: it eases to the second ink under a pointer. */
const HOVER = { default: color.fg, [media.hover]: { default: color.fg, ":hover": color.fg2 } } as const;

const s = stylex.create({
  front: {
    display: { default: "grid", [media.phone]: "flex" },
    flexDirection: "column",
    gridTemplateColumns: "repeat(12, minmax(0, 1fr))",
    columnGap: space.s8,
    paddingBottom: { default: space.s8, [media.phone]: space.s6 },
    borderBottomWidth: layout.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
  },
  srOnly: {
    position: "absolute",
    width: "1px",
    height: "1px",
    margin: "-1px",
    padding: 0,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
    borderWidth: 0,
  },
  lead: {
    gridColumn: { default: "1 / 9", [media.narrow]: "1 / 8" },
    display: "flex",
    flexDirection: "column",
    color: HOVER,
    textDecoration: "none",
    transitionProperty: "color",
    transitionDuration: motion.glide,
    transitionTimingFunction: motion.easeOut,
    borderRadius: shape.radius,
    outline: { default: null, ":focus-visible": `2px solid ${color.ice}` },
    outlineOffset: space.s1,
  },
  leadPic: {
    display: "block",
    width: "100%",
    height: "auto",
    aspectRatio: { default: "16 / 7", [media.phone]: "16 / 10" },
    objectFit: "cover",
    borderRadius: { default: shape.radiusMd, [media.phone]: shape.radius },
    backgroundColor: color.well,
  },
  leadMeta: { marginTop: space.s3 },
  leadTitle: {
    marginTop: space.s1,
    fontSize: t.xl,
    lineHeight: t.lhTight,
    fontWeight: t.w600,
    letterSpacing: t.trackTitle,
    color: "inherit",
    textWrap: "balance",
  },
  dek: { marginTop: space.s2, fontSize: t.lg, lineHeight: t.lh, color: color.fg2, textWrap: "pretty" },
  meta: { fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  rail: {
    gridColumn: { default: "9 / 13", [media.narrow]: "8 / 13" },
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
    marginTop: { default: 0, [media.phone]: space.s4 },
  },
  label: { margin: 0, paddingBottom: space.s1, fontSize: t.sm, fontWeight: t.w600, color: color.fg3 },
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
  item: {
    borderTopWidth: { default: layout.hairline, ":first-child": 0 },
    borderTopStyle: "solid",
    borderTopColor: color.rule,
  },
  story: {
    display: "grid",
    gridTemplateColumns: `minmax(0, 1fr) ${THUMB}`,
    gap: space.s4,
    paddingBlock: space.s3,
    color: HOVER,
    transitionProperty: "color",
    transitionDuration: motion.glide,
    transitionTimingFunction: motion.easeOut,
    textDecoration: "none",
    outline: { default: null, ":focus-visible": `2px solid ${color.ice}` },
  },
  storyText: { display: "grid", alignContent: "start", gap: space.s1, minWidth: 0 },
  storyTitle: {
    fontSize: { default: t.lg, [media.phone]: t.md },
    lineHeight: t.lhTight,
    fontWeight: t.w600,
    color: "inherit",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 4,
    overflow: "hidden",
    textWrap: "pretty",
  },
  thumb: {
    display: "block",
    width: THUMB,
    height: THUMB,
    objectFit: "cover",
    borderRadius: shape.radius,
    backgroundColor: color.well,
  },
  all: {
    display: "flex",
    alignItems: "center",
    paddingTop: space.s3,
    marginTop: "auto",
    borderTopWidth: layout.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.rule,
    fontWeight: t.w500,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    textDecoration: "none",
    outline: { default: null, ":focus-visible": `2px solid ${color.ice}` },
  },
});
