// "Look it up": what the search finds for a building, the restaurants around a place and a
// neighborhood, each shown with real figures from one example, so a first visit sees the kind of
// answer before typing anything. The figures are for closed periods (a whole year, one day's
// grades), read from the city's records, and do not change.
import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { intlLocale, localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

/** Stuyvesant Town (one tax lot), 2025: HPD no-heat complaints, HPD violations, executed evictions. */
const BUILDING = { heat: 184, violations: 68, evictions: 21 };
/** Restaurants within 400 m of 350 5th Ave by current grade, as of Dec 2, 2026. */
const GRADES = { a: 380, b: 40, c: 8 };
/** Astoria (its four neighborhood areas), 2025: NYPD crash reports. */
const STREETS = { crashes: 1283, injured: 718, killed: 6 };

export function LookUp({ onSearch }: { onSearch: () => void }) {
  const nf = new Intl.NumberFormat(intlLocale());
  const n = (v: number) => <b {...stylex.props(s.n)}>{nf.format(v)}</b>;
  const total = GRADES.a + GRADES.b + GRADES.c;
  const pct = (v: number) => `${((v / total) * 100).toFixed(1)}%`;
  return (
    <section aria-labelledby="look-h" {...stylex.props(s.sec)}>
      <h2 id="look-h" {...stylex.props(s.h)}>
        {m.front_look_h()}
      </h2>
      <div {...stylex.props(s.rows)}>
        <Row
          title={m.front_look_building()}
          go={m.front_look_building_go()}
          onClick={onSearch}
          preview={
            <>
              <span {...stylex.props(s.hint)}>{m.front_look_building_at()}</span>
              <span>
                {n(BUILDING.heat)} {m.front_look_heat()}
              </span>
              <span>
                {n(BUILDING.violations)} {m.front_look_violations()}
              </span>
              <span>
                {n(BUILDING.evictions)} {m.front_look_evictions()}
              </span>
            </>
          }
        />
        <Row
          title={m.front_look_food()}
          go={m.front_look_food_go()}
          to="/restaurant-grades"
          preview={
            <>
              <span {...stylex.props(s.hint)}>{m.front_look_food_at()}</span>
              <span aria-hidden="true" {...stylex.props(s.bar)}>
                <i {...stylex.props(s.seg, s.segA)} style={{ width: pct(GRADES.a) }} />
                <i {...stylex.props(s.seg, s.segB)} style={{ width: pct(GRADES.b) }} />
                <i {...stylex.props(s.seg, s.segC)} style={{ width: pct(GRADES.c) }} />
              </span>
              <span>{n(GRADES.a)} A</span>
              <span>{n(GRADES.b)} B</span>
              <span>{n(GRADES.c)} C</span>
            </>
          }
        />
        <Row
          title={m.front_look_place()}
          go={m.front_look_place_go()}
          to="/places"
          preview={
            <>
              <span {...stylex.props(s.hint)}>{m.front_look_place_at()}</span>
              <span>
                {n(STREETS.crashes)} {m.front_look_crashes()}
              </span>
              <span>
                {n(STREETS.injured)} {m.front_look_injured()}
              </span>
              <span>
                {n(STREETS.killed)} {m.front_look_killed()}
              </span>
            </>
          }
        />
      </div>
    </section>
  );
}

function Row({
  title,
  preview,
  go,
  to,
  onClick,
}: {
  title: string;
  preview: ReactNode;
  go: string;
  to?: string;
  onClick?: () => void;
}) {
  const inner = (
    <>
      <h3 {...stylex.props(s.title)}>{title}</h3>
      <span {...stylex.props(s.preview)}>{preview}</span>
      <span {...stylex.props(s.go)}>
        {go}
        <span aria-hidden="true">&nbsp;›</span>
      </span>
    </>
  );
  // A row that leads to the search box is a link to it, so it reads and behaves like the others.
  return to ? (
    <a href={localHref(to)} {...stylex.props(s.row)}>
      {inner}
    </a>
  ) : (
    <a
      href="#search"
      onClick={(e) => {
        e.preventDefault();
        onClick?.();
      }}
      {...stylex.props(s.row)}
    >
      {inner}
    </a>
  );
}

const s = stylex.create({
  sec: { display: "grid", gap: space.s4, paddingTop: space.s8 },
  h: {
    margin: 0,
    fontSize: t.xl,
    lineHeight: t.lhTight,
    fontWeight: t.w600,
    letterSpacing: t.trackTitle,
    color: color.fg,
  },
  rows: { borderTopWidth: layout.hairline, borderTopStyle: "solid", borderTopColor: color.rule },
  row: {
    display: { default: "grid", [media.phone]: "flex" },
    flexDirection: "column",
    alignItems: { default: "center", [media.phone]: "start" },
    gridTemplateColumns: "repeat(12, minmax(0, 1fr))",
    columnGap: space.s8,
    rowGap: space.s1,
    width: "100%",
    paddingBlock: space.s4,
    borderBottomWidth: layout.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    // The link's words ease to the accent under a pointer; the title and figures keep their inks.
    color: { default: color.fg, [media.hover]: { default: color.fg, ":hover": color.ice } },
    transitionProperty: "color",
    transitionDuration: motion.fade,
    textDecoration: "none",
    textAlign: "start",
    outline: { default: null, ":focus-visible": `2px solid ${color.ice}` },
  },
  title: { gridColumn: "1 / 3", margin: 0, color: color.fg, fontSize: t.lg, fontWeight: t.w600, lineHeight: t.lhTight },
  preview: {
    gridColumn: "3 / 11",
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: `${space.s1} ${space.s4}`,
    fontSize: t.md,
    color: color.fg2,
  },
  hint: { color: color.fg3 },
  n: { color: color.fg, fontWeight: t.w600, fontVariantNumeric: "tabular-nums" },
  go: {
    gridColumn: "11 / 13",
    justifySelf: "end",
    marginTop: { default: 0, [media.phone]: space.s1 },
    fontWeight: t.w500,
    whiteSpace: "nowrap",
  },
  // The grades as one bar: A, B and C in proportion.
  bar: {
    display: "inline-flex",
    width: "10rem",
    height: space.s2,
    gap: space.s0,
    overflow: "hidden",
    borderRadius: shape.round,
    cornerShape: "round",
  },
  seg: { display: "block", height: "100%" },
  segA: { backgroundColor: color.fg2 },
  segB: { backgroundColor: color.fg3 },
  segC: { backgroundColor: color.worse },
});
