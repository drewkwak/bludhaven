// /restaurant-grades: how NYC grades restaurants, in plain words. The score bands, when a letter is
// given (and why it can differ from the latest score), DOHMH's three kinds of violation, what to look
// for on a restaurant page, and the most cited violation codes with how many restaurants get each.
// Every restaurant page links here, each violation code to its row. Static; the shares come from
// lib/foodRules, computed from DOHMH's open data.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { ThemeSwitch } from "../features/shell/ThemeSwitch";
import { createFileRoute } from "@tanstack/react-router";
import { count } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Logo } from "../features/brand/Logo";
import { ScoreScale } from "../features/business/ScoreScale";
import { datasetUrl, BUSINESS_SETS } from "../features/business/records";
import { NY_DATE } from "../features/dossier/format";
import { seoHead, siteOf } from "../features/seo/head";
import {
  FIRST_INSPECTIONS,
  MIN_POINTS,
  PLAIN,
  SHARE,
  SHARE_AS_OF,
  SHARE_RESTAURANTS,
  criticalOf,
  plainOf,
  tierOf,
  uncommonSerious,
  type Tier,
} from "../lib/foodRules";
import { getLocale, intlLocale, localHref } from "../lib/i18n";
import { m } from "../paraglide/messages.js";

export const Route = createFileRoute("/restaurant-grades")({
  head: ({ matches }) =>
    seoHead(siteOf(matches), { title: m.grades_title(), description: m.grades_desc(), path: "/restaurant-grades" }),
  component: Grades,
});

const DOHMH = "https://www.nyc.gov/assets/doh/downloads/pdf/rii";
const SOURCES = () => [
  { href: `${DOHMH}/how-we-score-grade.pdf`, label: m.grades_src_score() },
  { href: `${DOHMH}/guide-condition-levels.pdf`, label: m.grades_src_guide() },
  {
    href: "https://a816-health.nyc.gov/ABCEatsRestaurants/App/partials/controllers/faq.html",
    label: m.grades_src_faq(),
  },
  { href: datasetUrl(BUSINESS_SETS.inspections), label: m.grades_src_data() },
];

const TIER: Record<Tier, () => string> = {
  hazard: m.biz_tier_hazard,
  critical: m.biz_tier_critical,
  general: m.biz_tier_general,
  unscored: m.biz_tier_unscored,
};

function Grades() {
  const es = getLocale() === "es";
  const pct = (n: number) => new Intl.NumberFormat(intlLocale(), { style: "percent" }).format(n);
  const rows = Object.keys(PLAIN).sort((a, b) => (SHARE[b] ?? 0) - (SHARE[a] ?? 0) || a.localeCompare(b));
  const kinds: [Tier, string, string][] = [
    ["hazard", m.grades_k_pts({ n: String(MIN_POINTS.hazard) }), m.grades_k_hazard()],
    ["critical", m.grades_k_pts({ n: String(MIN_POINTS.critical) }), m.grades_k_critical()],
    ["general", m.grades_k_pts({ n: String(MIN_POINTS.general) }), m.grades_k_general()],
    ["unscored", m.grades_k_none(), m.grades_k_unscored()],
  ];
  return (
    <div {...stylex.props(s.page, part.docPage)}>
      <header {...stylex.props(s.top, part.docTop)}>
        <a href={localHref("/")} {...stylex.props(s.brand)}>
          <Logo />
        </a>
        <span {...stylex.props(s.crumb)}>{m.grades_crumb()}</span>
        <ThemeSwitch corner />
      </header>
      <main {...stylex.props(part.doc, s.main)}>
        <h1 {...stylex.props(s.h1)}>{m.grades_title()}</h1>
        <p {...stylex.props(s.lede)}>{m.grades_lede()}</p>

        <section id="score" {...stylex.props(s.item)}>
          <h2 {...stylex.props(s.h2)}>{m.grades_h_score()}</h2>
          <ScoreScale />
          <p {...stylex.props(s.p, s.after)}>
            {m.grades_score_p({
              a: pct(FIRST_INSPECTIONS.a),
              b: pct(FIRST_INSPECTIONS.b),
              c: pct(FIRST_INSPECTIONS.c),
            })}
          </p>
        </section>

        <section id="when" {...stylex.props(s.item)}>
          <h2 {...stylex.props(s.h2)}>{m.grades_h_when()}</h2>
          <p {...stylex.props(s.p)}>{m.grades_when_1()}</p>
          <p {...stylex.props(s.p, s.after)}>{m.grades_when_2()}</p>
          <p {...stylex.props(s.p, s.after)}>{m.grades_when_3()}</p>
        </section>

        <section id="kinds" {...stylex.props(s.item)}>
          <h2 {...stylex.props(s.h2)}>{m.grades_h_kinds()}</h2>
          <dl {...stylex.props(s.kinds)}>
            {kinds.map(([k, pts, what]) => (
              <div key={k} {...stylex.props(s.kind)}>
                <dt {...stylex.props(s.kindName, (k === "hazard" || k === "critical") && s.bad)}>
                  {TIER[k]()}
                  <span {...stylex.props(s.pts)}>{pts}</span>
                </dt>
                <dd {...stylex.props(s.kindWhat)}>{what}</dd>
              </div>
            ))}
          </dl>
          <p {...stylex.props(s.p, s.after, s.small)}>{m.grades_kinds_note()}</p>
        </section>

        <section id="look" {...stylex.props(s.item)}>
          <h2 {...stylex.props(s.h2)}>{m.grades_h_look()}</h2>
          <ul {...stylex.props(s.ul)}>
            <li>{m.grades_look_pests()}</li>
            <li>{m.grades_look_closed()}</li>
            <li>{m.grades_look_uncommon({ rats: pct(SHARE["04K"]! / 100) })}</li>
            <li>{m.grades_look_repeat()}</li>
            <li>{m.grades_look_latest()}</li>
            <li>{m.grades_look_common({ f: pct(SHARE["10F"]! / 100), a: pct(SHARE["08A"]! / 100) })}</li>
          </ul>
        </section>

        <section id="why-02b" {...stylex.props(s.item)}>
          <h2 {...stylex.props(s.h2)}>{m.grades_h_02b()}</h2>
          <p {...stylex.props(s.p)}>{m.grades_02b_p({ pct: pct(SHARE["02B"]! / 100) })}</p>
        </section>

        <section id="codes" {...stylex.props(s.item)}>
          <h2 {...stylex.props(s.h2)}>{m.grades_h_common()}</h2>
          <p {...stylex.props(s.p, s.small)}>
            {m.grades_common_cap({ n: count(SHARE_RESTAURANTS), date: NY_DATE(`${SHARE_AS_OF}T12:00:00Z`) })}
          </p>
          <div {...stylex.props(s.tableWrap)}>
            <table {...stylex.props(s.table)}>
              <thead>
                <tr>
                  <th scope="col" {...stylex.props(s.th)}>
                    {m.grades_h_code()}
                  </th>
                  <th scope="col" {...stylex.props(s.th)}>
                    {m.grades_h_meaning()}
                  </th>
                  <th scope="col" {...stylex.props(s.th, s.hideNarrow)}>
                    {m.grades_h_kind()}
                  </th>
                  <th scope="col" {...stylex.props(s.th, s.num)}>
                    {m.grades_h_share()}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const tier = tierOf(c, criticalOf(c));
                  const serious = tier === "hazard" || tier === "critical";
                  return (
                    <tr key={c} id={c} {...stylex.props(s.tr)}>
                      <td {...stylex.props(s.td, s.code, serious && s.bad)}>{c}</td>
                      <td {...stylex.props(s.td, s.meaning)}>
                        {plainOf(c, es)}
                        <span {...stylex.props(s.kindInline)}>{TIER[tier]()}</span>
                      </td>
                      <td {...stylex.props(s.td, s.hideNarrow, serious && s.bad)}>{TIER[tier]()}</td>
                      <td {...stylex.props(s.td, s.num, uncommonSerious(c, tier) && s.bad)}>
                        {SHARE[c] ? pct(SHARE[c] / 100) : "<1%"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section id="sources" {...stylex.props(s.item)}>
          <h2 {...stylex.props(s.h2)}>{m.grades_h_sources()}</h2>
          <ul {...stylex.props(s.links)}>
            {SOURCES().map((x) => (
              <li key={x.href}>
                <a href={localHref(x.href)} target="_blank" rel="noreferrer" {...stylex.props(s.a)}>
                  {x.label}
                </a>
              </li>
            ))}
          </ul>
          <p {...stylex.props(s.p, s.after, s.small)}>{m.grades_note()}</p>
        </section>
      </main>
    </div>
  );
}

const underline = {
  textDecoration: "underline",
  textDecorationColor: color.rule2,
  textUnderlineOffset: "3px",
} as const;

const s = stylex.create({
  page: { height: "100%", overflow: "auto", backgroundColor: color.panel },
  top: {
    height: layout.cmd,
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    paddingInline: space.s4,
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    position: "sticky",
    top: 0,
    zIndex: 1,
    backgroundColor: color.panel,
  },
  brand: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    fontWeight: t.w600,
    fontSize: t.md,
    color: color.fg,
    textDecoration: "none",
  },
  crumb: { color: color.fg3, fontSize: t.sm },
  main: { maxWidth: "760px", marginInline: "auto", paddingInline: space.s5, paddingBlock: `${space.s8} 64px` },
  h1: {
    fontSize: t.xl,
    fontWeight: t.w600,
    letterSpacing: t.trackTitle,
    marginBlock: `0 ${space.s1}`,
    color: color.fg,
  },
  lede: { color: color.fg2, fontSize: t.lg, lineHeight: t.lhLede, marginBlock: `0 ${space.s5}` },
  item: {
    paddingBlock: space.s4,
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    scrollMarginTop: "72px",
  },
  h2: { fontSize: t.lg, fontWeight: t.w500, marginBlock: `0 ${space.s2}`, color: color.fg },
  p: { margin: 0, color: color.fg2, lineHeight: t.lhLede },
  after: { marginTop: space.s2 },
  small: { fontSize: t.sm, color: color.fg3 },
  bad: { color: color.danger },
  kinds: { margin: 0, display: "grid", gap: space.s3 },
  kind: {
    display: "grid",
    gridTemplateColumns: { default: "220px minmax(0,1fr)", [media.phone]: "minmax(0,1fr)" },
    gap: { default: space.s4, [media.phone]: space.s1 },
  },
  kindName: { fontWeight: t.w500, color: color.fg, display: "flex", gap: space.s2, alignItems: "baseline" },
  pts: { fontWeight: t.w400, fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  kindWhat: { margin: 0, color: color.fg2, lineHeight: t.lh },
  ul: {
    margin: 0,
    paddingInlineStart: space.s5,
    color: color.fg2,
    lineHeight: t.lhLede,
    display: "grid",
    gap: space.s1,
  },
  tableWrap: { marginTop: space.s3 },
  table: { width: "100%", borderCollapse: "collapse", fontSize: t.md },
  th: {
    textAlign: "left",
    fontWeight: t.w400,
    fontSize: t.sm,
    color: color.fg3,
    paddingBlock: space.s1,
    paddingInlineEnd: space.s3,
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
  },
  tr: { scrollMarginTop: "72px", backgroundColor: { default: null, ":target": color.raise } },
  td: {
    paddingBlock: space.s2,
    paddingInlineEnd: space.s3,
    color: color.fg2,
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: color.rule,
    verticalAlign: "top",
  },
  code: { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", color: color.fg },
  meaning: { color: color.fg, lineHeight: t.lh },
  kindInline: { display: { default: "none", [media.phone]: "block" }, fontSize: t.sm, color: color.fg3 },
  hideNarrow: { display: { default: "table-cell", [media.phone]: "none" }, whiteSpace: "nowrap" },
  num: { textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  links: { margin: 0, padding: 0, listStyle: "none", display: "grid", gap: space.s1 },
  a: { color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, ...underline },
});
