// The home report (direction A, Nov 30): what someone typing their own address sees first. A few
// ranked, plain headlines about this home (headlines.ts), each with its tag, one sentence and a link to
// the records behind it, then the basics people check next (subway, school, landlord) in a quiet row.
import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import type { Headline, Tone } from "./headlines";
import type { Better, BetterVs } from "./betterNearby";
import type { Life } from "./life";
import { RouteBullets } from "../subway/RouteBullet";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { monthShort } from "./format";
import { monthIndex } from "@bludhaven/schema/building";

/** A headline's tag (its topic, kept in English for grouping) as the page says it. */
const TAG_WORD: Record<string, () => string> = {
  rent: m.bld_hl_tag_rent,
  landlord: m.bld_hl_tag_landlord,
  "vacate orders": m.bld_hl_tag_vacate,
  "right now": m.bld_hl_tag_now,
  "worst buildings": m.bld_hl_tag_worst,
  facade: m.bld_hl_tag_facade,
  water: m.bld_hl_tag_water,
  "winter heat": m.bld_hl_tag_heat,
  "leaks and mold": m.bld_hl_tag_leaks,
  "new owner": m.bld_hl_tag_new_owner,
  "sidewalk shed": m.bld_hl_tag_shed,
  history: m.bld_hl_tag_history,
  "this lot": m.bld_hl_tag_lot,
  "public housing": m.bld_hl_tag_public,
  ownership: m.bld_hl_tag_ownership,
  "old records": m.bld_hl_tag_old,
  evictions: m.bld_hl_tag_evict,
  pests: m.bld_hl_tag_pests,
  "next door": m.bld_hl_tag_next,
  flood: m.bld_hl_tag_flood,
  school: m.bld_hl_tag_school,
  record: m.bld_hl_tag_record,
  owner: m.bld_hl_tag_owner,
  sun: m.bld_hl_tag_sun,
  trains: m.bld_hl_tag_trains,
  subway: m.bld_hl_tag_subway,
  commute: m.bld_hl_tag_commute,
  "late nights": m.bld_hl_tag_late,
};
const tagWord = (tag: string) => TAG_WORD[tag]?.() ?? tag;

/** Walking minutes at 80 m a minute, straight-line distance stretched by a quarter for streets. */
export const walkMin = (m: number) => Math.max(1, Math.round((m * 1.25) / 80));

export interface Basics {
  /** `panel`: the page has the Subway panel to jump to. */
  station?: {
    name: string;
    routes: string;
    m: number;
    panel?: boolean;
    trip?: boolean;
  } | null;
  school?: { name: string; above: boolean | null } | null;
  landlord?: { name: string; href: string; sub: string } | null;
  /** Direct sun on the shortest day, worked out in the browser: always shown, so sunlight is found without hunting. */
  sun?: {
    top: number;
    ground: number;
    floors: number;
    buildings?: number;
  } | null;
  /** The best internet on the block and the energy grade (utilityWords.ts), each linking to the page's #utilities. */
  internet?: { v: string; sub: string } | null;
  energy?: { v: string; sub: string } | null;
}

/** Headlines before the phone's stage slot. */
const CUT = 2;

const half = (h: number) => {
  const r = Math.round(h * 2) / 2;
  return r % 1 ? `${Math.floor(r) || ""}½` : String(r);
};

export function HomeReport({
  items,
  basics,
  better,
  life,
  onSun,
  slot,
  sunLine,
}: {
  items: Headline[];
  basics: Basics;
  better?: { here: number; list: Better[]; vs?: BetterVs } | null;
  life?: Life | null;
  /** Opens the 3D view on the sun, for the basics row's winter sun. */
  onSun?: () => void;
  /** Shown after the first two headlines: the page's 3D stage on a phone, so it isn't three screens down. */
  slot?: ReactNode;
  /** Winter sun in one short line (days.ts winterSunLine), first on the report, with the way into the sun view. */
  sunLine?: string | null;
}) {
  const sun = basics.sun;
  const cells = [
    sun && !sunLine
      ? {
          k: "sun",
          v:
            sun.floors > 1
              ? `${half(sun.top)} h top floor · ${half(sun.ground)} h ground`
              : `${half(sun.top)} h`,
          sub:
            (sun.buildings ?? 1) > 1
              ? `direct sun in winter (Dec 21), sunniest of ${sun.buildings} buildings`
              : "direct sun in winter (Dec 21)",
          ...(onSun ? { on: onSun } : {}),
        }
      : null,
    basics.station
      ? {
          k: "subway",
          v: `${walkMin(basics.station.m)} min · ${basics.station.name}`,
          // The way to "how long to work from here" starts at the station a person would walk to.
          sub: basics.station.routes
            ? `nearest subway (${basics.station.routes})`
            : "nearest subway",
          ...(basics.station.panel ? { href: "#subway" } : {}),
          ...(basics.station.panel && basics.station.trip
            ? { go: { t: "how long to work? →", href: "#trip" } }
            : {}),
        }
      : null,
    basics.school
      ? {
          k: "school",
          v: basics.school.name,
          sub:
            basics.school.above == null
              ? "zoned elementary school"
              : `zoned school, ${basics.school.above ? "above" : "below"} similar schools`,
        }
      : null,
    basics.landlord
      ? {
          k: "landlord",
          v: basics.landlord.name,
          sub: basics.landlord.sub,
          href: basics.landlord.href,
        }
      : null,
    basics.internet
      ? { k: "internet", ...basics.internet, href: "#utilities" }
      : null,
    basics.energy
      ? { k: "energy", ...basics.energy, href: "#utilities" }
      : null,
  ].filter(
    (
      x,
    ): x is {
      k: string;
      v: string;
      sub: string;
      href?: string;
      go?: { t: string; href: string };
      on?: () => void;
    } => !!x,
  );
  const list = (part: Headline[], from: number) =>
    part.length ? (
      <ol start={from + 1} {...stylex.props(s.list)}>
        {part.map((h, k) => {
          const i = from + k;
          return (
            <li key={h.key} {...stylex.props(s.item)}>
              <span aria-hidden="true" {...stylex.props(s.n)}>
                {i + 1}
              </span>
              <div {...stylex.props(s.body)}>
                <span {...stylex.props(s.tag, TAG[h.tone])}>{tagWord(h.tag)}</span>
                {h.routes?.length ? (
                  <>
                    {" "}
                    <RouteBullets routes={h.routes} />
                  </>
                ) : null}
                <h3 {...stylex.props(s.title)}>{h.title}</h3>
                <p {...stylex.props(s.p)}>{h.body}</p>
                <a
                  href={localHref(h.href)}
                  {...(h.href.startsWith("http")
                    ? { target: "_blank", rel: "noreferrer" }
                    : {})}
                  {...stylex.props(s.go)}
                >
                  {h.go} →
                </a>
              </div>
            </li>
          );
        })}
      </ol>
    ) : null;
  const sunRow = sunLine ? (
    <SunRow line={sunLine} {...(onSun ? { onSun } : {})} />
  ) : null;
  if (!items.length && !cells.length && !sunRow)
    return slot ? <div {...stylex.props(s.slotAlone)}>{slot}</div> : null;
  return (
    <section aria-labelledby="home-report-h" {...stylex.props(s.wrap)}>
      {sunRow}
      {items.length ? (
        <>
          <div {...stylex.props(s.hd)}>
            <h2 id="home-report-h" {...stylex.props(s.h)}>
              {m.bld_hr_title()}
            </h2>
            <span {...stylex.props(s.aside)}>{m.bld_hr_aside()}</span>
          </div>
          {list(items.slice(0, CUT), 0)}
          {slot ? <div {...stylex.props(s.slot)}>{slot}</div> : null}
          {list(items.slice(CUT), CUT)}
        </>
      ) : (
        <h2 id="home-report-h" {...stylex.props(s.h)}>
          {m.bld_hr_basics()}
        </h2>
      )}
      {cells.length ? (
        <dl {...stylex.props(s.basics)} aria-label={m.bld_hr_basics()}>
          {cells.map((c) => (
            <div key={c.k} {...stylex.props(s.cell, c.on && s.cellOn)}>
              <dt {...stylex.props(s.cellSub)}>
                {c.sub}
                {c.go ? (
                  <>
                    {" · "}
                    <a href={localHref(c.go.href)} {...stylex.props(s.cellGo)}>
                      {c.go.t}
                    </a>
                  </>
                ) : null}
              </dt>
              <dd {...stylex.props(s.cellV)}>
                {c.on ? (
                  <button
                    type="button"
                    onClick={c.on}
                    {...stylex.props(s.cellBtn)}
                  >
                    {c.v}
                  </button>
                ) : c.href ? (
                  <a href={localHref(c.href)} {...stylex.props(s.cellA)}>
                    {c.v}
                  </a>
                ) : (
                  c.v
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {!items.length && slot ? (
        <div {...stylex.props(s.slot)}>{slot}</div>
      ) : null}
      {better?.list.length ? <BetterNearby better={better} /> : null}
      {life?.events.length ? <LifeOfBuilding life={life} /> : null}
    </section>
  );
}

/** Winter sun in one line, with the way into the sun view. */
export function SunRow({ line, onSun }: { line: string; onSun?: () => void }) {
  return (
    <p {...stylex.props(s.sun)}>
      <span aria-hidden="true" {...stylex.props(s.sunMark)}>
        ☀
      </span>
      <span>
        <b {...stylex.props(s.sunB)}>{m.bld_winter_sun()}</b> {keepParts(line)}{" "}
        {onSun ? (
          <button type="button" onClick={onSun} {...stylex.props(s.sunGo)}>
            {m.bld_sun_by_floor()} →
          </button>
        ) : null}
      </span>
    </p>
  );
}

/** Headlines as a plain list (one group's, on the page at a glance): tag, sentence, and the link to the records. */
export function HeadlineList({ items }: { items: Headline[] }) {
  if (!items.length) return null;
  return (
    <ul {...stylex.props(s.list, s.listPad)}>
      {items.map((h) => (
        <li key={h.key + h.title} {...stylex.props(s.item, s.itemFlat)}>
          <div {...stylex.props(s.body)}>
            <span {...stylex.props(s.tag, TAG[h.tone])}>{tagWord(h.tag)}</span>
            {h.routes?.length ? (
              <>
                {" "}
                <RouteBullets routes={h.routes} />
              </>
            ) : null}
            <h3 {...stylex.props(s.title)}>{h.title}</h3>
            <p {...stylex.props(s.p)}>{h.body}</p>
            <a
              href={localHref(h.href)}
              {...(h.href.startsWith("http")
                ? { target: "_blank", rel: "noreferrer" }
                : {})}
              {...stylex.props(s.go)}
            >
              {h.go} →
            </a>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Similar buildings nearby with a cleaner record. */
export function BetterNearby({
  better,
}: {
  better: { here: number; list: Better[]; vs?: BetterVs };
}) {
  return (
    <div {...stylex.props(s.better)}>
      <h3 {...stylex.props(s.h)}>{m.bld_better()}</h3>
      <p {...stylex.props(s.p)}>
        {better.vs
          ? `${(better.vs.kind === "hazards" ? m.bld_better_vs_hazards : m.bld_better_vs_rate)({ pct: better.vs.pct, peers: better.vs.peers })} `
          : ""}
        {m.bld_better_below({ here: better.here })}
      </p>
      <ul {...stylex.props(s.betterList)}>
        {better.list.map((b) => (
          <li key={b.bbl} {...stylex.props(s.betterRow)}>
            <a href={localHref(`/b/${b.bbl}#home-report`)} {...stylex.props(s.cellA)}>
              {b.address}
            </a>
            <span {...stylex.props(s.cellSub)}>
              {m.bld_better_row({ min: b.walkMin, per100: b.per100 })}
              {b.stabilized ? ` · ${m.bld_better_stab()}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Deeds and loans over the years. */
export function LifeOfBuilding({ life }: { life: Life }) {
  return (
    <div id="life" {...stylex.props(s.better)}>
      <h3 {...stylex.props(s.h)}>{m.bld_life()}</h3>
      <ol {...stylex.props(s.betterList)}>
        {life.events.map((e, i) => (
          <li key={i} {...stylex.props(s.lifeRow)}>
            <span
              {...stylex.props(s.cellSub, e.tone === "worse" && s.worseYear)}
            >
              {e.ahead
                ? m.bld_life_ahead({ year: e.y })
                : e.m
                  ? monthShort(monthIndex(e.y, e.m))
                  : e.y}
            </span>
            <span>{e.text}</span>
          </li>
        ))}
      </ol>
      <p {...stylex.props(s.p)}>
        {(life.through ? (life.loans ? m.bld_life_cap_through_loans : m.bld_life_cap_through) : life.loans ? m.bld_life_cap_loans : m.bld_life_cap)({
          through: life.through ? monthShort(monthIndex(Number(life.through.slice(0, 4)), Number(life.through.slice(5, 7)))) : "",
          loans: life.loans ?? 0,
        })}{" "}
        <a
          href="https://data.cityofnewyork.us/d/bnx9-e6tj"
          target="_blank"
          rel="noreferrer"
          {...stylex.props(s.go)}
        >
          {m.bld_life_see()}
        </a>
      </p>
    </div>
  );
}

/** Lines break only between the "·" parts, so "all day" never splits. */
const keepParts = (line: string) =>
  line
    .split(" · ")
    .map((p) => p.replace(/ /g, "\u00a0"))
    .join(" · ");


const s = stylex.create({
  wrap: {
    paddingTop: space.s3,
    paddingBottom: space.s2,
    paddingInline: space.s6,
  },
  slotAlone: { marginBlock: space.s3 },
  // The one line on winter sun: first on the report, in the sun's color, with a visible way into the sun view.
  sun: {
    display: "grid",
    gridTemplateColumns: `${space.s5} minmax(0,1fr)`,
    columnGap: space.s2,
    margin: 0,
    marginBottom: space.s3,
    paddingBlock: space.s2,
    // Only a rule below: the header's own rule sits just above, and a second one read as a doubled line.
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    fontSize: t.sm,
    lineHeight: t.lh,
    color: color.fg2,
  },
  sunMark: { color: color.sun },
  sunB: { color: color.fg, fontWeight: t.w600 },
  // The link is one line of small text; an invisible margin around it makes a finger-sized target on phones.
  sunGo: {
    position: "relative",
    "::after": {
      content: '""',
      position: "absolute",
      inset: `calc(-1 * ${space.s3}) calc(-1 * ${space.s2})`,
    },
    display: "block",
    padding: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    font: "inherit",
    color: color.sun,
    textAlign: "left",
    cursor: "pointer",
    textDecoration: { default: "none", ":hover": "underline" },
    outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` },
  },
  // Edge to edge, like the stage in the middle column.
  slot: { marginInline: `calc(-1 * ${space.s6})`, marginBlock: space.s3 },
  hd: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: space.s3,
  },
  h: {
    margin: 0,
    fontSize: t.xs,
    fontWeight: t.w500,
    "::first-letter": { textTransform: "uppercase" },
    color: color.fg3,
  },
  aside: { fontSize: t.xs, color: color.fg3 },
  list: { listStyle: "none", margin: 0, marginTop: space.s1, padding: 0 },
  // On its own in a group's tab: in line with the page's other sections.
  listPad: { paddingInline: space.s6, marginTop: 0 },
  itemFlat: { gridTemplateColumns: "minmax(0,1fr)" },
  item: {
    display: "grid",
    gridTemplateColumns: `${space.s5} minmax(0,1fr)`,
    columnGap: space.s2,
    paddingBlock: space.s3,
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: color.rule,
  },
  n: {
    fontSize: t.xs,
    color: color.fg3,
    fontVariantNumeric: "tabular-nums",
    paddingTop: space.s0,
  },
  body: { minWidth: 0 },
  // A small tinted capsule; its words are lower case in the messages, so the first letter is raised here.
  tag: {
    display: "inline-block",
    fontSize: t.xs,
    fontWeight: t.w600,
    paddingInline: space.s2,
    "::first-letter": { textTransform: "uppercase" },
    paddingBlock: "1px",
    borderRadius: shape.round, cornerShape: "round",
  },
  title: {
    margin: 0,
    marginTop: space.s1,
    fontSize: t.md,
    fontWeight: t.w600,
    lineHeight: t.lh,
    color: color.fg,
  },
  p: {
    margin: 0,
    marginTop: space.s0,
    fontSize: t.sm,
    lineHeight: t.lh,
    color: color.fg3,
  },
  go: {
    display: "inline-block",
    marginTop: space.s1,
    fontSize: t.sm,
    color: color.ice,
    textDecoration: { default: "none", ":hover": "underline" },
    // A thumb-sized hit area around one line of small text, without adding space between items.
    position: "relative",
    "::after": {
      content: '""',
      position: "absolute",
      insetInline: 0,
      insetBlock: `calc((100% - ${layout.touch}) / 2)`,
    },
  },
  basics: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(9rem, 1fr))",
    margin: 0,
    marginTop: space.s2,
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: color.rule,
  },
  cell: {
    display: "flex",
    flexDirection: "column-reverse",
    paddingBlock: space.s2,
    paddingInlineEnd: space.s3,
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    minWidth: 0,
  },
  cellV: {
    margin: 0,
    fontSize: t.sm,
    fontWeight: t.w600,
    color: color.fg,
    overflowWrap: "anywhere",
  },
  cellA: {
    color: color.fg,
    textDecoration: { default: "none", ":hover": "underline" },
  },
  cellBtn: {
    padding: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    font: "inherit",
    color: color.sun,
    textAlign: "left",
    cursor: "pointer",
    textDecoration: { default: "underline dotted", ":hover": "underline" },
    textUnderlineOffset: space.s0,
    outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` },
    // QA-179: the whole cell, label too, is the button's target.
    "::after": { content: '""', position: "absolute", inset: 0 },
  },
  cellOn: { position: "relative" },
  cellSub: { fontSize: t.xs, color: color.fg3, lineHeight: t.lh },
  cellGo: {
    color: color.fg2,
    textDecoration: "underline",
    textUnderlineOffset: space.s0,
  },
  better: { marginTop: space.s3 },
  betterList: {
    listStyle: "none",
    margin: 0,
    marginTop: space.s1,
    padding: 0,
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: color.rule,
  },
  lifeRow: {
    display: "grid",
    gridTemplateColumns: "4.5rem minmax(0,1fr)",
    columnGap: space.s2,
    paddingBlock: space.s1,
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    fontSize: t.sm,
    lineHeight: t.lh,
    color: color.fg2,
  },
  worseYear: { color: color.worse },
  betterRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: space.s2,
    flexWrap: "wrap",
    paddingBlock: space.s1,
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    fontSize: t.sm,
  },
});

const TAG: Record<Tone, ReturnType<typeof stylex.create>[string]> =
  stylex.create({
    worse: { color: color.worse, backgroundColor: color.worseTint },
    typical: { color: color.typical, backgroundColor: color.typicalTint },
    better: { color: color.better, backgroundColor: color.betterTint },
  });
