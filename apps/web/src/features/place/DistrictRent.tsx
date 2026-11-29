// Rent without the cap: the community district's median gross rent from ACS microdata, for renters
// who moved in within two years (the nearest public measure of a new lease) and for all renters,
// then by bedrooms, each against the city. It leads a tract's or neighborhood's rent because the
// published tract medians stop at "$3,500 or more".
import * as stylex from "@stylexjs/stylex";
import { useContext } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { usd } from "@bludhaven/schema";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { BootContext } from "../timeline/events";
import {
  districtRent,
  type PumsCell,
  type PumsMeasure,
  type PumsRentSet,
} from "./pumsRent";

const BEDS: [PumsMeasure, string][] = [
  ["br0", "Studio"],
  ["br1", "1 bedroom"],
  ["br2", "2 bedrooms"],
  ["br3", "3 or more"],
];

export function DistrictRent({
  level,
  id,
}: {
  level: "tract" | "nta";
  id: string;
}) {
  const boot = useContext(BootContext);
  const d = useAsync(
    boot && boot.root.datasets.pumsrent
      ? async () => {
          const m = await loadManifest(boot.root, boot.datasets, "pumsrent");
          if (!m?.files?.set) return null;
          return districtRent(
            await pubJson<PumsRentSet>(m.files.set),
            level,
            id,
          );
        }
      : null,
    [level, id],
  ).data;
  if (!d) return null;
  const lead = d.here.recent ?? d.here.all;
  if (!lead) return null;
  const leadKey: PumsMeasure = d.here.recent ? "recent" : "all";
  const cityLead = d.city[leadKey];
  const beds = BEDS.filter(([k]) => d.here[k] || d.city[k]);
  const max = Math.max(
    ...beds.flatMap(([k]) => [hi(d.here[k]), hi(d.city[k])]),
    1,
  );
  return (
    <div {...stylex.props(s.wrap)}>
      <h3 {...stylex.props(s.h3)}>
        <span {...stylex.props(s.title)}>Rent in its community district</span>
        <span>{d.year}</span>
      </h3>
      <p {...stylex.props(s.lede)}>
        {leadKey === "recent"
          ? "Renters who moved in within the last two years pay"
          : "Renters pay"}{" "}
        a median <b {...stylex.props(s.b)}>{usd(lead[0]!)}</b> a month
        {lead[1] != null ? ` (± ${usd(lead[1])})` : ""}
        {cityLead ? (
          <>
            , against <b {...stylex.props(s.b)}>{usd(cityLead[0]!)}</b> citywide
          </>
        ) : null}
        .
        {leadKey === "recent" && d.here.all ? (
          <>
            {" "}
            All renters here: {usd(d.here.all[0]!)}
            {d.here.all[1] != null ? ` (± ${usd(d.here.all[1])})` : ""}.
          </>
        ) : null}
      </p>
      {beds.length ? (
        <table {...stylex.props(s.table)}>
          <caption {...stylex.props(s.cap)}>By bedrooms, all renters</caption>
          <tbody>
            {beds.map(([k, label], n) => {
              const h = d.here[k],
                c = d.city[k];
              return (
                <tr key={k} {...stylex.props(n > 0 && s.ruled)}>
                  <td {...stylex.props(s.td)}>
                    {label}
                    <i aria-hidden="true" {...stylex.props(s.track)}>
                      {h ? (
                        <i
                          {...stylex.props(s.moe)}
                          style={{
                            left: `${(lo(h) / max) * 100}%`,
                            width: `${((hi(h) - lo(h)) / max) * 100}%`,
                          }}
                        />
                      ) : null}
                      {h ? (
                        <i
                          {...stylex.props(s.dot)}
                          style={{ left: `${(h[0]! / max) * 100}%` }}
                        />
                      ) : null}
                      {c ? (
                        <i
                          {...stylex.props(s.city)}
                          style={{ left: `${(c[0]! / max) * 100}%` }}
                        />
                      ) : null}
                    </i>
                  </td>
                  <td {...stylex.props(s.td, s.num, s.strong)}>
                    {h ? usd(h[0]!) : "too few"}
                  </td>
                  <td {...stylex.props(s.td, s.num)}>{c ? usd(c[0]!) : "–"}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td />
              <td {...stylex.props(s.th, s.num)}>Here</td>
              <td {...stylex.props(s.th, s.num)}>City</td>
            </tr>
          </tfoot>
        </table>
      ) : null}
      <p {...stylex.props(s.mth)}>
        Monthly gross rent (rent plus utilities) in {d.year} dollars, from the
        Census Bureau's ACS 1-year microdata, which keeps each household's own
        rent, so costly areas aren't cut off at a cap. The community district is
        the smallest area it covers. The dot is the median here, the band its
        90% margin, the tick the city's.
      </p>
    </div>
  );
}

const lo = (c: PumsCell | null) =>
  c?.[0] == null ? 0 : Math.max(0, c[0] - (c[1] ?? 0));
const hi = (c: PumsCell | null) => (c?.[0] == null ? 0 : c[0] + (c[1] ?? 0));

const s = stylex.create({
  wrap: {
    paddingTop: "14px",
    paddingInline: "20px",
    paddingBottom: "14px",
    borderBottom: `1px solid ${color.rule}`,
  },
  h3: {
    display: "flex",
    justifyContent: "space-between",
    marginTop: 0,
    marginBottom: "8px",
    fontSize: t.sm,
    fontWeight: t.w400,
    color: color.fg3,
  },
  title: { color: color.fg2 },
  lede: {
    marginTop: 0,
    marginBottom: "12px",
    fontSize: t.lg,
    lineHeight: t.lhLede,
    color: color.fg2,
  },
  b: {
    color: color.fg,
    fontWeight: t.w500,
    fontVariantNumeric: "tabular-nums",
  },
  table: { width: "100%", borderCollapse: "collapse", fontSize: t.md },
  cap: {
    captionSide: "top",
    textAlign: "left",
    fontSize: t.sm,
    color: color.fg3,
    paddingBottom: "4px",
  },
  th: { fontSize: t.sm, color: color.fg3, paddingTop: "4px" },
  td: { paddingBlock: "6px", color: color.fg2, verticalAlign: "top" },
  num: {
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    paddingLeft: "10px",
    whiteSpace: "nowrap",
  },
  strong: { color: color.fg },
  ruled: { borderTop: `1px solid ${color.rule}` },
  track: {
    position: "relative",
    display: "block",
    height: "8px",
    marginTop: "6px",
    backgroundColor: color.rule,
  },
  moe: {
    position: "absolute",
    top: "2px",
    bottom: "2px",
    backgroundColor: color.rule2,
  },
  dot: {
    position: "absolute",
    top: 0,
    width: "8px",
    height: "8px",
    marginLeft: "-4px",
    borderRadius: "999px",
    backgroundColor: color.fg,
  },
  city: {
    position: "absolute",
    top: "-3px",
    bottom: "-3px",
    width: "2px",
    marginLeft: "-1px",
    backgroundColor: color.fg2,
  },
  mth: {
    marginTop: "8px",
    marginBottom: 0,
    fontSize: t.sm,
    lineHeight: t.lh,
    color: color.fg3,
  },
});
