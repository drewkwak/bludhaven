// Internet and energy on a building page (#utilities): who offers home internet on the block and how
// fast, as providers report it to the FCC, and the building's energy grade from its report to the
// city. Plain words, honest about what each source can and can't say. See utilityWords.ts.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { asOfWords, byProvider, shareWords, speed, type EnergyView, type InternetView } from "./utilityWords";
import { localHref } from "../../lib/i18n";

const FCC_MAP = "https://broadbandmap.fcc.gov/home";
const LL84 = "https://data.cityofnewyork.us/d/5zyy-y8am";

export function Utilities({
  internet,
  energy,
  nycha,
  homes,
}: {
  internet: InternetView | null;
  energy: EnergyView | null;
  nycha: boolean;
  /** Does anyone live here? Internet is left out for a lot with no homes. */
  homes: boolean;
}) {
  if (!homes && !energy) return null;
  const when = asOfWords(internet?.as_of ?? null);
  return (
    <section id="utilities" aria-labelledby="utilities-h" {...stylex.props(s.box)}>
      <h2 id="utilities-h" {...stylex.props(s.kick)}>
        Internet and energy
      </h2>

      {homes ? (
        <>
          <h3 {...stylex.props(s.h3)}>{internet?.near ? "Home internet nearby" : "Home internet on this block"}</h3>
          {internet && internet.rows.length ? (
            <>
              <p {...stylex.props(s.lead)}>
                {internet.fiber === "most"
                  ? `Fiber is reported across most of ${internet.near ? "the nearby blocks" : "this block"}.`
                  : internet.fiber === "some"
                    ? "Fiber on part of the block. Ask if it reaches this building."
                    : "No fiber reported here."}
              </p>
              <ul {...stylex.props(s.list)}>
                {byProvider(internet.rows).map((p) => (
                  <li key={p.brand} {...stylex.props(s.item)}>
                    <span {...stylex.props(s.name)}>{p.brand}</span>
                    {p.techs.map((r) => (
                      <span key={r.tech} {...stylex.props(s.d)}>
                        {r.tech} {speed(r.down)} / {speed(r.up)}, {shareWords(r.pct)}
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
              {internet.fewer ? (
                <p {...stylex.props(s.cap)}>
                  {count(internet.fewer)} more {internet.fewer === 1 ? "provider reports" : "providers report"} service
                  on a small part of the block.
                </p>
              ) : null}
              <p {...stylex.props(s.cap)}>
                As providers report it to the FCC{when ? `, ${when}` : ""}. Advertised top speeds, by block. Check your address on the{" "}
                <a href={localHref(FCC_MAP)} target="_blank" rel="noreferrer" {...stylex.props(s.a)}>
                  FCC's map
                </a>{" "}
                or with the provider before you sign.
              </p>
            </>
          ) : (
            <p {...stylex.props(s.p)}>
              No FCC data for this block. Check the address on the{" "}
              <a href={localHref(FCC_MAP)} target="_blank" rel="noreferrer" {...stylex.props(s.a)}>
                FCC's map
              </a>
              .
            </p>
          )}
          {nycha ? (
            <p {...stylex.props(s.p)}>
              NYCHA: Big Apple Connect gives residents free internet and basic cable. Ask management.
            </p>
          ) : null}
        </>
      ) : null}

      <h3 {...stylex.props(s.h3)}>Energy grade</h3>
      {energy ? (
        <>
          <p {...stylex.props(s.lead)}>
            Grade {energy.grade}: {energy.line}.
          </p>
          <p {...stylex.props(s.p)}>
            From the building's {energy.year ? `${energy.year} ` : ""}energy report to the city (ENERGY STAR score{" "}
            {energy.score} of 100){energy.shared ? `, filed for ${energy.shared} tax lots together` : ""}.
            {homes ? " Whole building, not one apartment." : null}
            {homes && (energy.grade === "C" || energy.grade === "D")
              ? " A low grade can mean drafty windows or an old boiler: it matters most if you pay for heat."
              : null}
          </p>
        </>
      ) : (
        <p {...stylex.props(s.p)}>
          No grade: only buildings over 25,000 sq ft report.
        </p>
      )}
      <p {...stylex.props(s.cap)}>
        Source:{" "}
        <a href={localHref(LL84)} target="_blank" rel="noreferrer" {...stylex.props(s.a)}>
          NYC energy and water benchmarking (Local Law 84)
        </a>
        . Whole-building data, not your bill.
      </p>
    </section>
  );
}

const s = stylex.create({
  box: {
    marginBlock: space.s4,
    marginInline: space.s5,
    paddingBlock: space.s3,
    borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule,
  },
  kick: {
    margin: 0,
    fontSize: t.sm,
    fontWeight: t.w500,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: color.fg3,
  },
  h3: { marginTop: space.s3, marginBottom: 0, fontSize: t.md, fontWeight: t.w600, color: color.fg },
  lead: {
    marginTop: space.s1,
    marginBottom: space.s1,
    fontSize: t.md,
    lineHeight: t.lh,
    color: color.fg,
    textWrap: "pretty",
  },
  p: { marginTop: space.s1, marginBottom: 0, fontSize: t.sm, lineHeight: t.lh, color: color.fg2, textWrap: "pretty" },
  list: { listStyle: "none", margin: 0, padding: 0 },
  item: {
    display: "flex",
    flexDirection: "column",
    paddingBlock: space.s1,
    borderBottomWidth: { default: "1px", ":last-child": 0 }, borderBottomStyle: "solid", borderBottomColor: color.rule,
    minWidth: 0,
  },
  name: { fontSize: t.sm, fontWeight: t.w600, color: color.fg, overflowWrap: "anywhere" },
  d: { fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  a: { color: color.fg, textDecoration: "underline", textDecorationColor: color.rule2, ":hover": { color: color.ice } },
  cap: { marginTop: space.s2, marginBottom: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
