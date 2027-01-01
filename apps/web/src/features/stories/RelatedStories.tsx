// A data page's related stories (related.ts): one or two quiet rows, a small picture and the
// headline, linked from the server-rendered page so readers and search engines both find them.
// A reader who has just come from one of them is shown the next fit in its place.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { m } from "../../paraglide/messages.js";
import { getLocale, intlLocale, localHref } from "../../lib/i18n";
import { cardDay, liveStories, type StoryCard } from "./list";
import { storyIn } from "./translations";
import { nyToday, relatedStories, wantOf, type Ask } from "./related";

/** True in the end-to-end build (vite.config.ts); undefined under bun test. */
declare const __E2E__: boolean | undefined;
const E2E = typeof __E2E__ !== "undefined" && __E2E__;
// The end-to-end build reads the calendar as of a fixed day, so no test moves as stories age.
const today = () => (E2E ? "2026-12-12" : nyToday());

/** How many stories a page shows. */
const SHOWN = 2;

/** The path of the page the reader came from on this site, if any. */
function cameFrom(): string | undefined {
  try {
    const r = new URL(document.referrer);
    return r.origin === location.origin ? r.pathname.replace(/\/$/, "") : undefined;
  } catch {
    return undefined;
  }
}

/** Stories opened from a related row in this tab, so Back to the page shows the next fit instead. */
const READ_KEY = "pier_read_stories";
function readHere(): string[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(READ_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function markRead(path: string) {
  try {
    sessionStorage.setItem(READ_KEY, JSON.stringify([...new Set([...readHere(), path])].slice(-20)));
  } catch {
    // Private modes can refuse storage; the list then only skips the page the reader came from.
  }
}

/**
 * `frame` puts the list in the page's own section (its Section or Panel, with the title as its
 * heading), so the stories read as one more part of the page; nothing is drawn when none fit.
 */
export function RelatedStories({
  ask,
  all,
  frame,
}: {
  ask: Ask;
  all?: StoryCard[];
  frame: (title: string, list: ReactNode) => ReactNode;
}) {
  const pool = relatedStories(wantOf(ask), all ?? liveStories(), today(), SHOWN + 1);
  // Read after hydration, so the server's list and the first client render agree.
  const [seen, setSeen] = useState<string[]>([]);
  useEffect(() => setSeen([...readHere(), cameFrom() ?? ""].filter(Boolean)), []);
  const l = getLocale();
  const shown = pool
    .filter((st) => !seen.some((p) => p.endsWith(st.path)))
    .slice(0, SHOWN)
    .map((st) => storyIn(st, l));
  if (!shown.length) return null;
  return frame(
    shown.length > 1 ? m.stories_related() : m.stories_related_one(),
    <ul {...stylex.props(s.list)}>
      {shown.map((st) => (
        <li key={st.path}>
          {/* Stories are Worker pages outside the router, so the link loads its page. */}
          <a href={localHref(st.path)} data-reload="" onClick={() => markRead(st.path)} {...stylex.props(s.row)}>
            <img
              src={st.cover}
              alt=""
              width={640}
              height={360}
              loading="lazy"
              decoding="async"
              {...stylex.props(s.pic)}
            />
            <span {...stylex.props(s.text)}>
              <span lang={st.translated ? undefined : "en"} {...stylex.props(s.title)}>
                {st.title}
              </span>
              <span {...stylex.props(s.meta)}>
                {st.place ?? m.stories_citywide()} · {cardDay(st, intlLocale())}
                {st.markEnglish ? ` · ${m.stories_card_english()}` : null}
              </span>
            </span>
          </a>
        </li>
      ))}
    </ul>,
  );
}

const s = stylex.create({
  list: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "grid",
    gap: space.s1,
    marginInline: "-8px",
  },
  row: {
    display: "grid",
    gridTemplateColumns: "88px minmax(0, 1fr)",
    alignItems: "start",
    columnGap: space.s3,
    padding: "8px",
    color: "inherit",
    textDecoration: "none",
    borderRadius: shape.radiusMd,
    backgroundColor: { default: null, [media.hover]: { default: null, ":hover": color.well } },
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
  text: { display: "grid", gap: space.s1, minWidth: 0 },
  // Three lines at most, so a long headline keeps the row about one picture tall.
  title: {
    fontSize: t.sm,
    fontWeight: t.w500,
    color: color.fg,
    lineHeight: t.lhTight,
    textWrap: "pretty",
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: 3,
    overflow: "hidden",
  },
  meta: { fontSize: t.xs, color: color.fg3 },
});
