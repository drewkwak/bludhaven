// The front of the home page: the newest story as the lead (its headline at display size, what it
// found, and the way in), then the next few as one-line rows with their pictures. Story pages are
// served by the Worker outside the router, so every link loads its page (data-reload).
import * as stylex from "@stylexjs/stylex";
import { useId } from "react";
import { part, useGlide } from "@bludhaven/ui";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { m } from "../../paraglide/messages.js";
import { getLocale, intlLocale, localHref } from "../../lib/i18n";
import { cardDay, shownStories } from "../stories/list";
import { storyIn } from "../stories/translations";

/** How many stories follow the lead; /stories has the rest. */
const MORE = 5;

export function Lead() {
  const id = useId();
  const l = getLocale();
  const [lead, ...rest] = shownStories()
    .slice(0, MORE + 1)
    .map((st) => storyIn(st, l));
  if (!lead) return null;
  const where = (st: typeof lead) => `${st.place ?? m.stories_citywide()} · ${cardDay(st, intlLocale())}`;
  return (
    <>
      <article aria-labelledby={`${id}-lead`} {...stylex.props(s.lead)}>
        <a href={localHref(lead.path)} data-reload="" tabIndex={-1} aria-hidden="true" {...stylex.props(s.coverLink)}>
          <img
            src={lead.cover}
            alt=""
            width={640}
            height={360}
            fetchPriority="high"
            decoding="async"
            {...stylex.props(s.cover)}
          />
        </a>
        <p {...stylex.props(s.kicker)}>
          {m.side_guide_latest()} · {where(lead)}
          {lead.markEnglish ? ` · ${m.stories_card_english()}` : null}
        </p>
        <h2 id={`${id}-lead`} lang={lead.translated ? undefined : "en"} {...stylex.props(s.headline)}>
          <a href={localHref(lead.path)} data-reload="" {...stylex.props(s.headLink)}>
            {lead.title}
          </a>
        </h2>
        <p lang={lead.translated ? undefined : "en"} {...stylex.props(s.dek)}>
          {lead.dek}
        </p>
        <a href={localHref(lead.path)} data-reload="" {...stylex.props(part.btn, part.raised, s.read)}>
          {m.side_guide_read()}
          <span aria-hidden="true">&nbsp;›</span>
        </a>
      </article>
      {rest.length ? <More stories={rest} where={where} /> : null}
    </>
  );
}

type Card = ReturnType<typeof storyIn>;

/** The stories after the lead, as rows with their pictures, and the way to the rest. */
function More({ stories, where }: { stories: Card[]; where: (st: Card) => string }) {
  const id = useId();
  const glide = useGlide("li");
  return (
    <section aria-labelledby={`${id}-more`} {...stylex.props(s.more)}>
      <div {...stylex.props(s.moreHead)}>
        <h2 id={`${id}-more`} {...stylex.props(s.moreTitle)}>
          {m.side_guide_more()}
        </h2>
        <a href={localHref("/stories")} {...stylex.props(s.all)}>
          {m.side_guide_stories_all()}
          <span aria-hidden="true">&nbsp;›</span>
        </a>
      </div>
      <ul {...glide.on} {...stylex.props(s.list, glide.box)}>
        {glide.layer}
        {stories.map((st) => (
          <li key={st.path} data-glide="" {...stylex.props(s.item)}>
            <a href={localHref(st.path)} data-reload="" {...stylex.props(s.row)}>
              <img
                src={st.cover}
                alt=""
                width={640}
                height={360}
                loading="lazy"
                decoding="async"
                {...stylex.props(s.pic)}
              />
              <span {...stylex.props(s.rowText)}>
                <span lang={st.translated ? undefined : "en"} {...stylex.props(s.rowTitle)}>
                  {st.title}
                </span>
                <span {...stylex.props(s.meta)}>
                  {where(st)}
                  {st.markEnglish ? ` · ${m.stories_card_english()}` : null}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

const s = stylex.create({
  // On a phone the lead comes before the Benefits row, so the first screen has a picture on it.
  lead: { display: "grid", gap: space.s3, justifyItems: "start", order: { default: 0, [media.phone]: -1 } },
  coverLink: { display: "block", width: "100%", marginBottom: space.s1 },
  // The story's own picture, as wide as the column; never wider than its 640 px source.
  cover: {
    display: "block",
    width: "100%",
    maxWidth: "40rem",
    height: "auto",
    // Shorter on a laptop so the headline stays on the first screen.
    aspectRatio: { default: "2 / 1", [media.phone]: "16 / 9" },
    objectFit: "cover",
    borderRadius: shape.radius,
    backgroundColor: color.well,
  },
  kicker: { margin: 0, fontSize: t.sm, color: color.fg3 },
  // The one big type on the page: the newest story's headline.
  headline: {
    margin: 0,
    fontSize: { default: t.display, [media.phone]: t.xl },
    lineHeight: t.lhTight,
    fontWeight: t.w600,
    letterSpacing: t.trackTitle,
    color: color.fg,
    textWrap: "balance",
  },
  headLink: {
    color: "inherit",
    textDecoration: "none",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    textDecorationThickness: layout.hairline,
    textUnderlineOffset: "0.12em",
    textDecorationLine: { default: "none", [media.hover]: { default: "none", ":hover": "underline" } },
  },
  dek: {
    margin: 0,
    fontSize: { default: t.lg, [media.phone]: t.md },
    lineHeight: t.lh,
    color: color.fg2,
    textWrap: "pretty",
    maxWidth: "36rem",
  },
  read: { marginTop: space.s1 },
  more: { display: "grid", gap: space.s2, minWidth: 0 },
  moreHead: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.s3,
    paddingBottom: space.s2,
    borderBottomWidth: layout.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
  },
  moreTitle: { margin: 0, fontSize: t.md, fontWeight: t.w600, color: color.fg },
  all: {
    fontSize: t.sm,
    fontWeight: t.w500,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    textDecoration: "none",
    whiteSpace: "nowrap",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  // The rows' own padding holds the sliding highlight, so the list reaches 8 px past the text.
  list: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "grid",
    gap: "2px",
    marginInline: "-8px",
    position: "relative",
  },
  item: { minWidth: 0, borderRadius: shape.radiusMd, position: "relative" },
  row: {
    display: "grid",
    gridTemplateColumns: "72px minmax(0, 1fr)",
    alignItems: "start",
    columnGap: space.s3,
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
    borderRadius: shape.radiusSm,
    backgroundColor: color.well,
  },
  rowText: { display: "grid", gap: "2px", minWidth: 0 },
  // Three lines at most, so one long headline never pushes the rest out of view.
  rowTitle: {
    fontSize: t.md,
    fontWeight: t.w500,
    color: color.fg,
    lineHeight: t.lhTight,
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 3,
    overflow: "hidden",
    textWrap: "pretty",
  },
  meta: { fontSize: t.sm, color: color.fg3 },
});
