// "People here": who lives in a tract, neighborhood or ZIP code, by Hispanic or Latino origin and
// race (ACS B03002, 5-year estimates), each group's share beside the city's. Hispanic is of any race;
// the race groups are people who are not Hispanic, so the rows sum to everyone. The smaller groups
// (American Indian, Pacific Islander, some other race, two or more) are one row: in a tract their
// estimates are mostly margin.
import * as stylex from "@stylexjs/stylex";
import { acsValue, count, usd, type AcsFieldName } from "@bludhaven/schema";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Boot } from "../../lib/boot";
import { useAsync } from "../../lib/data";
import { sharesOf } from "../../lib/people";
import { loadAcs } from "../../lib/rates";
import { m as msg } from "../../paraglide/messages.js";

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
  const facts = censusFacts(acs, row, id.split("+").map((x) => [x, acs[level][x]] as const), level);
  const small = got.total < 1500;
  return (
    <section {...stylex.props(s.blk)} aria-label={msg.pl2_pe_title()}>
      <h3 {...stylex.props(s.h3)}>
        <span>{msg.pl2_pe_title()}</span>
        <span>{acsVintage(acs.vintage)}</span>
      </h3>
      {facts.length ? (
        <dl {...stylex.props(s.facts)}>
          {facts.map((f) => (
            <div key={f.k} {...stylex.props(s.fact)}>
              <dt {...stylex.props(s.factK)}>{f.k}</dt>
              <dd {...stylex.props(s.factV)}>{f.v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <table {...stylex.props(s.table)}>
        <thead>
          <tr>
            <th {...stylex.props(s.th)} scope="col">
              <span {...stylex.props(s.hide)}>{msg.pl2_pe_group()}</span>
            </th>
            <th {...stylex.props(s.th, s.num)} scope="col">
              {msg.pl2_here()}
            </th>
            <th {...stylex.props(s.th)} scope="col">
              <span {...stylex.props(s.hide)}>{msg.pl2_pe_share()}</span>
            </th>
            <th {...stylex.props(s.th, s.num)} scope="col">
              {msg.pl2_pe_city()}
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
        {msg.pl2_pe_note()}
        {small ? ` ${msg.pl2_pe_small()}` : ""}
      </p>
    </section>
  );
}

type Row = (number | null)[] | undefined;

/**
 * The place's census counts beside its mix: residents, households, the share who rent, and median
 * household income. A median can't be added up, so a place of several parts gives each part's.
 */
function censusFacts(
  acs: NonNullable<Awaited<ReturnType<typeof loadAcs>>>,
  row: Row,
  parts: readonly (readonly [string, Row])[],
  level: "tract" | "nta" | "zip",
): { k: string; v: string }[] {
  const v = (r: Row, f: AcsFieldName) => acsValue(acs, r, f);
  const out: { k: string; v: string }[] = [];
  const pm = (m: number | null) => (m != null && m > 0 ? ` (±${count(m)})` : "");
  const pop = v(row, "population");
  if (pop.e != null) out.push({ k: msg.pl2_pe_residents(), v: `${count(pop.e)}${parts.length === 1 ? pm(pop.m) : ""}` });
  const hh = v(row, "households");
  if (hh.e != null) out.push({ k: msg.pl2_pe_households(), v: count(hh.e) });
  const occ = v(row, "occupied").e, rent = v(row, "renter_occupied").e;
  if (occ && rent != null) out.push({ k: msg.pl2_pe_renters(), v: msg.pl2_pe_renters_v({ pct: String(Math.round((rent / occ) * 100)) }) });
  const top = acs.income ? (acs.income.derived.includes(level as "nta") ? acs.income.derived_top : acs.income.topcoded_at) : Infinity;
  const inc = parts
    .map(([id, r]) => ({ id, ...v(r, "median_household_income") }))
    .filter((x): x is { id: string; e: number; m: number | null } => x.e != null);
  const money = (x: { e: number; m: number | null }) => `${usd(x.e, x.m)}${x.e >= top ? "+" : ""}${x.m ? ` (±${usd(x.m)})` : ""}`;
  if (inc.length === 1) out.push({ k: msg.pl2_pe_income(), v: money(inc[0]!) });
  else if (inc.length > 1) {
    const lo = inc.reduce((a, x) => (x.e < a.e ? x : a)), hi = inc.reduce((a, x) => (x.e > a.e ? x : a));
    out.push({ k: msg.pl2_pe_income(), v: msg.pl2_pe_income_range({ lo: usd(lo.e, lo.m), hi: `${usd(hi.e, hi.m)}${hi.e >= top ? "+" : ""}`, n: String(inc.length) }) });
  }
  return out;
}

/** "ACS 2024 5-year", in the page's language. */
const acsVintage = (v: string) => {
  const y = /^(\d{4}) 5-year$/.exec(v);
  return y ? msg.pl2_pe_acs_5yr({ year: y[1]! }) : `ACS ${v}`;
};

const s = stylex.create({
  facts: { margin: 0, marginBottom: space.s2, display: "grid", rowGap: space.s1 },
  fact: { display: "flex", justifyContent: "space-between", columnGap: space.s2, fontSize: t.md },
  factK: { color: color.fg3 },
  factV: { margin: 0, color: color.fg, fontVariantNumeric: "tabular-nums", textAlign: "right" },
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
