// The latest visits on the visitors page: when each started, where it came from, on what, and its
// pages in order. A visit is a random id kept in one browser tab (analytics/track.ts): no address,
// no person, nothing that links it to another visit. Pages are kinds (a building page), never which,
// except stories and businesses, which are named and linked.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { localHref } from "../../lib/i18n";
import { LANG_NAMES, TZ, type Recent } from "./report";

const FIRST = 12;
const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

/** How long a visit lasted, by its first and last event; under a minute says nothing. */
function lasted(v: Recent): string {
  const min = Math.round((v.last - v.at) / 60_000);
  if (min < 1) return "";
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

function Path({ pages }: { pages: Recent["pages"] }) {
  if (!pages.length) return <span {...stylex.props(s.none)}>No page view yet</span>;
  return (
    <ol {...stylex.props(s.path)}>
      {pages.map((p, i) => (
        <li key={i} {...stylex.props(s.step)}>
          {p.href ? (
            <a href={localHref(p.href)} target="_blank" rel="noopener" {...stylex.props(s.link)}>
              {p.label}
            </a>
          ) : (
            p.label
          )}
          {p.n > 1 && <span {...stylex.props(s.times)}> ×{p.n}</span>}
          {/* The arrow ends its step's line, so a wrapped path never starts with one. */}
          {i < pages.length - 1 && (
            <span aria-hidden {...stylex.props(s.sep)}>
              {" "}
              ›
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

function Visit({ v }: { v: Recent }) {
  const long = lasted(v);
  return (
    <li {...stylex.props(s.visit)}>
      <div {...stylex.props(s.when)}>
        <span {...stylex.props(s.time)}>{clock(v.at)}</span>
        {long && <span {...stylex.props(s.meta)}>{long}</span>}
      </div>
      <div {...stylex.props(s.who)}>
        <span {...stylex.props(s.source)}>{v.source ?? "Already on the site"}</span>
        <span {...stylex.props(s.meta)}>{v.device === "phone" ? "Phone" : "Desktop"}</span>
        {/* English is most visits, so only another language (or a switch) gets a line. */}
        {v.langs.some((l) => l !== "en") && (
          <span {...stylex.props(s.meta)}>{v.langs.map((l) => LANG_NAMES[l] ?? l).join(" › ")}</span>
        )}
      </div>
      <Path pages={v.pages} />
    </li>
  );
}

export function RecentVisits({ recent }: { recent: Recent[] | undefined }) {
  const [all, setAll] = useState(false);
  const shown = all ? recent : recent?.slice(0, FIRST);
  return (
    <section {...stylex.props(part.card, s.card)}>
      <div {...stylex.props(s.head)}>
        <h2 {...stylex.props(s.h2)}>Recent visits</h2>
        <span {...stylex.props(s.unit)}>Last 24 hours</span>
      </div>
      {shown && shown.length > 0 && (
        <ul {...stylex.props(s.list)}>
          {shown.map((v) => (
            <Visit key={v.id} v={v} />
          ))}
        </ul>
      )}
      {recent?.length === 0 && <p {...stylex.props(s.none)}>No visits yet</p>}
      {!recent && <div aria-hidden {...stylex.props(s.skel)} />}
      {recent && recent.length > FIRST && (
        <button type="button" onClick={() => setAll(!all)} {...stylex.props(part.btn, part.quiet, s.more)}>
          {all ? "Show fewer" : `Show all ${recent.length}`}
        </button>
      )}
    </section>
  );
}

const s = stylex.create({
  card: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    padding: { default: space.s4, [media.phone]: space.s3 },
  },
  head: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.s2 },
  h2: { margin: 0, fontSize: t.md, fontWeight: t.w600, color: color.fg },
  unit: { fontSize: t.sm, color: color.fg3 },
  list: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "grid",
    gap: { default: space.s1, [media.phone]: space.s3 },
  },
  visit: {
    display: "grid",
    gridTemplateColumns: { default: "72px 148px 1fr", [media.phone]: "auto 1fr" },
    columnGap: space.s3,
    rowGap: space.s1,
    alignItems: "baseline",
    paddingBlock: space.s1,
  },
  when: {
    display: "flex",
    flexDirection: { default: "column", [media.phone]: "row" },
    gap: { default: 0, [media.phone]: space.s2 },
    alignItems: "baseline",
  },
  who: {
    display: "flex",
    flexDirection: { default: "column", [media.phone]: "row" },
    gap: { default: 0, [media.phone]: space.s2 },
    alignItems: "baseline",
    minWidth: 0,
  },
  time: { fontSize: t.md, color: color.fg, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  source: { fontSize: t.md, fontWeight: t.w500, color: color.fg, overflowWrap: "anywhere" },
  meta: { fontSize: t.sm, color: color.fg3, whiteSpace: "nowrap" },
  path: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexWrap: "wrap",
    columnGap: space.s1,
    rowGap: space.s0,
    fontSize: t.md,
    lineHeight: t.lh,
    color: color.fg2,
    gridColumn: { default: "auto", [media.phone]: "1 / -1" },
  },
  step: { minWidth: 0 },
  sep: { color: color.fg3 },
  link: {
    color: color.fg,
    textDecorationLine: "underline",
    textDecorationColor: { default: color.rule2, [media.hover]: { default: color.rule2, ":hover": color.fg } },
    textUnderlineOffset: "3px",
  },
  times: { color: color.fg3, fontVariantNumeric: "tabular-nums" },
  none: { margin: 0, fontSize: t.sm, color: color.fg3 },
  skel: { height: "160px", borderRadius: "8px", backgroundColor: color.raise, opacity: 0.6 },
  more: { alignSelf: "flex-start", marginInlineStart: "-14px" },
});
