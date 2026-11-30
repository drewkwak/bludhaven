// "People here": who lives in a tract, neighborhood or ZIP code, by Hispanic or Latino origin and
// race (ACS B03002, 5-year estimates), each group's share beside the city's. Hispanic is of any race;
// the race groups are people who are not Hispanic, so the rows sum to everyone. The smaller groups
// (American Indian, Pacific Islander, some other race, two or more) are one row: in a tract their
// estimates are mostly margin.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Boot } from "../../lib/boot";
import { useAsync } from "../../lib/data";
import { sharesOf } from "../../lib/people";
import { loadAcs } from "../../lib/rates";

const pc = (x: number) => (x < 1 && x > 0 ? "<1%" : `${Math.round(x)}%`);

export function People({ boot, level, id }: { boot: Boot; level: "tract" | "nta" | "zip"; id: string }) {
  const acs = useAsync(
    () => (boot.root.datasets.acs ? loadAcs(boot) : Promise.resolve(null)),
    [boot.root.datasets.acs?.manifest],
  ).data;
  // A neighborhood of several NTAs ("Astoria", "Bed-Stuy") adds up its parts' counts.
  const rows = acs ? id.split("+").map((x) => acs[level][x]) : [];
  const row = rows.length > 1 && rows.every(Boolean)
    ? rows[0]!.map((_, i) => (rows.some((r) => r![i] == null) ? null : rows.reduce((a, r) => a + r![i]!, 0)))
    : rows[0];
  const got = acs ? sharesOf(acs, row) : undefined;
  if (!acs || !got) return null;
  const small = got.total < 1500;
  return (
    <section {...stylex.props(s.blk)} aria-label="People here">
      <h3 {...stylex.props(s.h3)}>
        <span>People here</span>
        <span>
          {count(got.total)} residents · ACS {acs.vintage}
        </span>
      </h3>
      <table {...stylex.props(s.table)}>
        <thead>
          <tr>
            <th {...stylex.props(s.th)} scope="col">
              <span {...stylex.props(s.hide)}>Group</span>
            </th>
            <th {...stylex.props(s.th, s.num)} scope="col">
              Here
            </th>
            <th {...stylex.props(s.th)} scope="col">
              <span {...stylex.props(s.hide)}>Share</span>
            </th>
            <th {...stylex.props(s.th, s.num)} scope="col">
              City
            </th>
          </tr>
        </thead>
        <tbody>
          {got.rows.map((r) => (
            <tr key={r.label}>
              <td {...stylex.props(s.td, s.k)}>{r.label}</td>
              <td {...stylex.props(s.td, s.num, s.v)}>{pc(r.pct)}</td>
              <td {...stylex.props(s.td, s.barCell)} aria-hidden="true">
                <span {...stylex.props(s.track)}>
                  <i {...stylex.props(s.bar)} style={{ inlineSize: `${Math.min(100, r.pct)}%` }} />
                  {r.city != null ? (
                    <i {...stylex.props(s.tick)} style={{ insetInlineStart: `${Math.min(100, r.city)}%` }} />
                  ) : null}
                </span>
              </td>
              <td {...stylex.props(s.td, s.num, s.cityV)}>{r.city != null ? pc(r.city) : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p {...stylex.props(s.note)}>
        Hispanic or Latino is of any race; the other groups are people who are not Hispanic. The tick on each bar is the
        city's share.
        {small ? " Few people live here, so these shares carry wide margins." : ""}
      </p>
    </section>
  );
}

const s = stylex.create({
  blk: {
    paddingTop: space.s3,
    paddingInline: space.s5,
    paddingBottom: space.s3,
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule,
  },
  h3: {
    marginTop: 0,
    marginBottom: space.s1,
    fontSize: t.sm,
    fontWeight: t.w400,
    color: color.fg3,
    display: "flex",
    justifyContent: "space-between",
    columnGap: space.s2,
  },
  table: { width: "100%", borderCollapse: "collapse", fontSize: t.md, color: color.fg2 },
  th: {
    paddingBlock: space.s1,
    paddingInline: 0,
    fontSize: t.sm,
    fontWeight: t.w400,
    color: color.fg3,
    textAlign: "left",
  },
  hide: {
    position: "absolute",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
  },
  td: { paddingBlock: space.s1, paddingInline: 0, verticalAlign: "middle" },
  k: { color: color.fg2 },
  num: { textAlign: "right", fontVariantNumeric: "tabular-nums", paddingInlineStart: space.s2 },
  v: { color: color.fg, width: "3rem" },
  cityV: { color: color.fg3, width: "3rem" },
  barCell: { width: "34%", paddingInlineStart: space.s3 },
  track: { position: "relative", display: "block", height: "6px", backgroundColor: color.rule },
  bar: { position: "absolute", insetBlock: 0, insetInlineStart: 0, backgroundColor: color.ice },
  tick: {
    position: "absolute",
    top: "-3px",
    bottom: "-3px",
    width: "1px",
    marginInlineStart: "-0.5px",
    backgroundColor: color.fg,
  },
  note: { marginTop: space.s2, marginBottom: 0, fontSize: t.sm, color: color.fg3 },
});
