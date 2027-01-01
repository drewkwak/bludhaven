// /stories: every story, newest first, each a picture, where and when, the headline and one line on
// what it covers. Server-rendered, no map. The stories are hand-built pages the Worker serves outside
// the router, so their links load the page (data-reload).
import * as stylex from "@stylexjs/stylex";
import { part } from "@bludhaven/ui";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { ThemeSwitch } from "../shell/ThemeSwitch";
import { Logo } from "../brand/Logo";
import { getLocale, intlLocale, localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { cardDay, shownStories, type StoryCard } from "./list";
import { LetterSignup } from "../letter/Signup";
import { useMoney } from "../money/useMoney";
import { storyIn } from "./translations";

export function StoriesPage({ stories = shownStories() }: { stories?: StoryCard[] }) {
  // Where this deployment sends email, the weekly letter's signup shows under the heading.
  const mail = !!useMoney().mail;
  const l = getLocale();
  const cards = stories.map((st) => storyIn(st, l));
  return (
    <div data-scroll="page" {...stylex.props(part.docPage)}>
      <header {...stylex.props(s.top, part.docTop)}>
        <a href={localHref("/")} {...stylex.props(s.brand)}>
          <Logo />
        </a>
        <span {...stylex.props(s.crumb)}>{m.app_seo_stories()}</span>
        <ThemeSwitch corner />
      </header>
      <main {...stylex.props(part.doc, s.wide)}>
        <div {...stylex.props(s.head)}>
          <p {...stylex.props(s.label)}>{m.app_seo_stories()}</p>
          <h1 {...stylex.props(s.claim)}>{m.stories_claim()}</h1>
          {cards.every((c) => !c.translated && !c.markEnglish) && l !== "en" ? <p {...stylex.props(s.note)}>{m.stories_in_english()}</p> : null}
          {mail ? <LetterSignup /> : null}
        </div>
        {stories.length ? (
          <ol {...stylex.props(s.grid)}>
            {cards.map((st) => (
              <li key={st.path} {...stylex.props(s.cell)}>
                <a href={localHref(st.path)} data-reload="" {...stylex.props(s.card)}>
                  {/* The plain cover photo: the share card has the headline printed on it, which then read twice. */}
                  <img src={st.cover} alt="" width={640} height={360} decoding="async" {...stylex.props(s.pic)} />
                  <span {...stylex.props(s.label)}>
                    {st.place ?? m.stories_citywide()} · {cardDay(st, intlLocale())}
                    {st.markEnglish ? ` · ${m.stories_card_english()}` : null}
                  </span>
                  <span lang={st.translated ? undefined : "en"} {...stylex.props(s.title)}>
                    {st.title}
                  </span>
                  <span lang={st.translated ? undefined : "en"} {...stylex.props(s.dek)}>
                    {st.dek}
                  </span>
                </a>
                {st.credit ? (
                  <a href={localHref(st.credit.href)} rel="noopener" {...stylex.props(s.credit)}>
                    {st.credit.text}
                  </a>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p {...stylex.props(s.note)}>{m.stories_none()}</p>
        )}
      </main>
    </div>
  );
}

const s = stylex.create({
  top: { height: layout.cmd, display: "flex", alignItems: "center", gap: "24px", paddingInline: "16px" },
  brand: { display: "flex", alignItems: "center", color: color.fg, textDecoration: "none" },
  crumb: { color: color.fg3, fontSize: t.sm },
  wide: {
    maxWidth: "1120px",
    marginInline: "auto",
    paddingInline: { default: "32px", [media.phone]: "16px" },
    paddingBlock: { default: "40px 48px", [media.phone]: "32px 48px" },
    display: "flex",
    flexDirection: "column",
    gap: { default: "32px", [media.phone]: "24px" },
  },
  head: { display: "flex", flexDirection: "column", gap: "8px" },
  label: {
    margin: 0,
    fontSize: t.xs,
    fontWeight: t.w500,
    color: color.fg3,
    "::first-letter": { textTransform: "uppercase" },
  },
  claim: {
    margin: 0,
    fontSize: { default: "1.75rem", [media.phone]: "1.375rem" },
    lineHeight: 1.25,
    fontWeight: t.w500,
    letterSpacing: "-0.02em",
    textWrap: "balance",
    color: color.fg,
  },
  note: { margin: 0, color: color.fg2, fontSize: t.sm },
  grid: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "grid",
    gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", [media.phone]: "minmax(0, 1fr)" },
    gap: { default: "32px", [media.phone]: "28px" },
  },
  cell: { display: "flex", flexDirection: "column", gap: "6px" },
  card: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    color: "inherit",
    textDecoration: "none",
    borderRadius: shape.radiusMd,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    outlineOffset: "4px",
  },
  pic: {
    display: "block",
    width: "100%",
    height: "auto",
    aspectRatio: "16 / 9",
    objectFit: "cover",
    borderRadius: shape.radiusMd,
    backgroundColor: color.well,
    marginBottom: "4px",
  },
  title: {
    fontSize: { default: "1.375rem", [media.phone]: "1.25rem" },
    lineHeight: 1.25,
    fontWeight: t.w500,
    letterSpacing: "-0.01em",
    color: { default: color.fg, [media.hover]: { default: color.fg, ":hover": color.fg2 } },
    textWrap: "balance",
  },
  dek: { fontSize: t.md, lineHeight: t.lhLede, color: color.fg2, textWrap: "pretty" },
  credit: {
    alignSelf: "flex-start",
    fontSize: t.xs,
    color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg2 } },
    textDecoration: "none",
  },
});
