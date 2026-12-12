// The start screen's right-hand pane on a laptop: the stories come first, the map one switch away.
// The newest story leads (its picture, headline and dek), the next three sit under it. The map stays
// mounted under the pane, so "Map" shows it at once; the choice is kept on this device. A phone has
// no map on the start screen and lists the stories in the guide instead (Shelf.tsx).
import * as stylex from "@stylexjs/stylex";
import { useEffect, useId, useState } from "react";
import { GlideGroup, part } from "@bludhaven/ui";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { m } from "../../paraglide/messages.js";
import { intlLocale, localHref } from "../../lib/i18n";
import { cardDay, shownStories, type StoryCard } from "./list";

const KEY = "pier_home_view";
type View = "stories" | "map";

/** Stories under the lead one. */
const UNDER = 3;

function readView(): View {
  try {
    return localStorage.getItem(KEY) === "map" ? "map" : "stories";
  } catch {
    return "stories";
  }
}

export function StoryFront() {
  const id = useId();
  // The server draws the stories; a device that chose the map gets it once the page's code runs.
  const [view, setView] = useState<View>("stories");
  useEffect(() => setView(readView()), []);
  const pick = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(KEY, v);
    } catch {
      /* storage off: the choice lasts for this visit */
    }
  };
  const [lead, ...rest] = shownStories();
  if (!lead) return null;
  const meta = (st: StoryCard) => `${st.place ?? m.stories_citywide()} · ${cardDay(st, intlLocale())}`;
  return (
    // A named region, so the switch sits inside a landmark when the map shows.
    <section aria-label={m.stories_view_label()} {...stylex.props(s.cell)}>
      {view === "stories" ? (
        <section aria-labelledby={`${id}-h`} {...stylex.props(s.pane)}>
          <h2 id={`${id}-h`} {...stylex.props(s.h)}>
            {m.side_guide_stories()}
          </h2>
          <a href={localHref(lead.path)} data-reload="" {...stylex.props(s.lead)}>
            <img
              src={lead.cover}
              alt={lead.coverAlt}
              width={640}
              height={360}
              loading="lazy"
              decoding="async"
              {...stylex.props(s.pic, s.leadPic)}
            />
            <span {...stylex.props(s.leadText)}>
              <span {...stylex.props(s.meta)}>{meta(lead)}</span>
              <span lang="en" {...stylex.props(s.leadTitle)}>
                {lead.title}
              </span>
              <span lang="en" {...stylex.props(s.dek)}>
                {lead.dek}
              </span>
              <span {...stylex.props(s.go)}>
                {m.stories_read()}
                <span aria-hidden="true">&nbsp;›</span>
              </span>
            </span>
          </a>
          {rest.length ? (
            <ul {...stylex.props(s.grid)}>
              {rest.slice(0, UNDER).map((st) => (
                <li key={st.path} {...stylex.props(s.item)}>
                  <a href={localHref(st.path)} data-reload="" {...stylex.props(s.card)}>
                    <img
                      src={st.cover}
                      alt={st.coverAlt}
                      width={640}
                      height={360}
                      loading="lazy"
                      decoding="async"
                      {...stylex.props(s.pic, s.cardPic)}
                    />
                    <span lang="en" {...stylex.props(s.title)}>
                      {st.title}
                    </span>
                    <span {...stylex.props(s.meta)}>{meta(st)}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
          <a href={localHref("/stories")} {...stylex.props(s.go, s.all)}>
            {m.side_guide_stories_all()}
            <span aria-hidden="true">&nbsp;›</span>
          </a>
        </section>
      ) : null}
      <ViewSwitch view={view} pick={pick} />
    </section>
  );
}

/** Stories or the map: one switch over the pane, kept on this device. */
function ViewSwitch({ view, pick }: { view: View; pick: (v: View) => void }) {
  return (
    <GlideGroup
      pill
      slide
      role="group"
      aria-label={m.stories_view_label()}
      sx={[part.track, s.switch, view === "map" && s.switchOnMap]}
    >
      <button
        type="button"
        aria-pressed={view === "stories"}
        onClick={() => pick("stories")}
        {...stylex.props(part.tab, view === "stories" && s.on)}
      >
        {m.app_ex_page_stories()}
      </button>
      <button
        type="button"
        aria-pressed={view === "map"}
        onClick={() => pick("map")}
        {...stylex.props(part.tab, view === "map" && s.on)}
      >
        {m.stories_view_map()}
      </button>
    </GlideGroup>
  );
}

const s = stylex.create({
  // Shares the map's grid cell and sits over it; only the pane and the switch take the pointer.
  cell: {
    gridArea: "stage",
    position: "relative",
    zIndex: 5,
    minWidth: 0,
    minHeight: 0,
    pointerEvents: "none",
    display: { default: "block", [media.phone]: "none" },
  },
  pane: {
    position: "absolute",
    inset: 0,
    pointerEvents: "auto",
    overflowY: "auto",
    overscrollBehavior: "contain",
    display: "grid",
    alignContent: "start",
    gap: space.s5,
    paddingBlock: space.s5,
    paddingInline: space.s6,
    backgroundColor: color.panel,
    borderRadius: shape.radiusLg,
    boxShadow: depth.pane,
  },
  // Its line leaves room at the right for the switch.
  h: {
    margin: 0,
    minHeight: "36px",
    display: "flex",
    alignItems: "center",
    fontSize: t.lg,
    fontWeight: t.w600,
    color: color.fg,
  },
  lead: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1.25fr) minmax(0, 1fr)",
    alignItems: "center",
    gap: space.s6,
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
    objectFit: "cover",
    backgroundColor: color.well,
    transitionProperty: "opacity",
    transitionDuration: motion.press,
  },
  leadPic: { aspectRatio: "16 / 10", borderRadius: shape.radiusMd },
  cardPic: { aspectRatio: "16 / 9", borderRadius: shape.radius },
  leadText: { display: "grid", gap: space.s2, minWidth: 0 },
  leadTitle: {
    fontSize: t.xl,
    fontWeight: t.w600,
    lineHeight: t.lhTight,
    letterSpacing: t.trackTitle,
    color: color.fg,
    textWrap: "balance",
  },
  dek: { fontSize: t.lg, lineHeight: t.lh, color: color.fg2, textWrap: "pretty" },
  go: { fontSize: t.md, fontWeight: t.w600, color: color.fg, textDecoration: "none" },
  all: { justifySelf: "start", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  grid: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(13rem, 1fr))",
    gap: space.s5,
  },
  item: { minWidth: 0 },
  card: {
    display: "grid",
    alignContent: "start",
    gap: space.s2,
    color: "inherit",
    textDecoration: "none",
    borderRadius: shape.radius,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    outlineOffset: "4px",
  },
  title: { fontSize: t.lg, fontWeight: t.w500, lineHeight: t.lhTight, color: color.fg, textWrap: "pretty" },
  meta: { fontSize: t.sm, color: color.fg3 },
  switch: {
    position: "absolute",
    top: space.s4,
    right: space.s4,
    pointerEvents: "auto",
  },
  // Over the map it floats on frosted glass, like the map's other controls.
  switchOnMap: {
    backgroundColor: color.glass,
    backdropFilter: depth.blur,
    WebkitBackdropFilter: depth.blur,
    boxShadow: depth.float,
  },
  on: { color: color.fg },
});
