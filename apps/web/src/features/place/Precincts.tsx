// "Which precincts have the most complaints?": NYPD precincts ranked per 1,000 residents for the
// latest full year, with the count beside, from the precincts set (counts by the precinct NYPD
// records) and the ACS set (residents summed from the tracts in each precinct).
import * as stylex from "@stylexjs/stylex";
import { acsValue, count } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import { loadAcs } from "../../lib/rates";
import { useAnswerMap } from "../../lib/answerPaint";
import { BUSY_RATIO } from "../../lib/per";
import { latestYear, precinctName, rankPrecincts, setApartBusy, tractValues, type PrecinctSet } from "../../lib/precincts";
import { Answer, num, Rail, s } from "./Answer";

const WHAT: Record<string, [title: string, unit: string]> = {
  complaints: ["Crime complaints", "complaints"], "complaints.F": ["Felony complaints", "felonies"],
  arrests: ["Arrests", "arrests"], shootings: ["Shootings", "shootings"],
};
const SHOWN = 15;
const COLS = "20px minmax(0,1fr) 112px";

export function PrecinctRank({ measure, cat, q, boot, ask }: { measure: string; cat?: string; q?: string; boot: Boot; ask?: (q: string) => void }) {
  const dir = /\b(fewest|least|lowest|safest)\b/i.test(q ?? "") ? "low" : "high";
  const d = useAsync(async () => {
    const [m, acs] = await Promise.all([loadManifest(boot.root, boot.datasets, "precincts"), loadAcs(boot)]);
    if (!m?.files?.set || !acs) return null;
    const set = await pubJson<PrecinctSet>(m.files.set);
    const year = latestYear(set, measure);
    if (year == null) return null;
    const all = rankPrecincts(set, (g) => acsValue(acs, acs.tract[g], "population").e, measure, year, cat);
    // Where jobs outnumber residents, a rate per resident counts the workers: named apart, not ranked.
    const { kept: rows, busy } = setApartBusy(all, set, (g) => acs.jobs?.tract?.[g], BUSY_RATIO);
    return { year, rows: dir === "low" ? rows.slice().reverse() : rows, busy, tracts: tractValues(set, rows), scale: railScale(rows.map((r) => r.per1000)) };
  }, [measure, cat, dir]).data;
  const [title, unit] = WHAT[cat ? `${measure}.${cat}` : measure] ?? [measure, "records"];
  // The map: each tract in its precinct's rate, so the list's order is what the map shows.
  useAnswerMap(d?.rows.length ? {
    kind: "areas", level: "tract", values: d.tracts, over: true,
    title: `${title} per 1,000 residents, by precinct`, unit: `${d.year}, each tract shows its precinct's rate`, high: "more per resident", low: "fewer",
  } : null, [d, title]);
  const top = d?.rows[0];
  const other = (k: string) => (k === "complaints.F" ? "felonies" : k);
  return (
    <Answer
      label="Precincts ranked"
      kick={`Rank · NYPD precincts · per 1,000 residents${d ? ` · ${d.year}` : ""}`}
      headline={top ? <>{precinctName(top.id)} has the {dir === "low" ? "fewest" : "most"} {unit} per resident: {num(top.per1000)} per 1,000 in {d!.year}.</> : `${title} per 1,000 residents`}
      lede={d === undefined ? "Reading the precincts and the census…" : d === null ? "The precincts set or residents per place (ACS) aren't published yet."
        : `All ${d.rows.length} residential precincts, ${dir === "low" ? "lowest" : "highest"} rate first, counted by the precinct NYPD records, with residents summed from the census tracts inside each. Each rail is every precinct: the notch is the median.`}
      note={d ? `${d.busy.length ? `Set apart: ${d.busy.map((b) => `${precinctName(b.id)} (about ${Math.round(b.jobs)} jobs for every resident, ${num(b.per1000)} per 1,000)`).join("; ")}. There a rate per resident counts the workers and visitors, not the risk to people who live there, so ${d.busy.length > 1 ? "they are" : "it is"} left out of the order and the map. ` : "Precincts with many workers, shoppers or visitors and few residents read high per resident. "}Complaints are reports to the police, not convictions. Central Park and other precincts with under 5,000 residents are left out.` : undefined}
      next={d && ask ? [
        { label: dir === "low" ? "Most instead" : "Fewest instead", go: () => ask(`${dir === "low" ? "which precincts have the most" : "which precincts have the fewest"} ${other(cat ? `${measure}.${cat}` : measure)}`) },
        ...(measure !== "shootings" ? [{ label: "Shootings by precinct", go: () => ask("which precincts have the most shootings") }] : []),
        ...(measure !== "arrests" ? [{ label: "Arrests by precinct", go: () => ask("which precincts have the most arrests") }] : []),
      ] : undefined}
    >
      {d?.rows.length ? (
        <ol {...stylex.props(s.rows)}>
          {d.rows.slice(0, SHOWN).map((r, i) => (
            <li key={r.id} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
              <span {...stylex.props(s.n)}>{i + 1}</span>
              <span {...stylex.props(s.who)}>
                <span {...stylex.props(s.name, i === 0 && s.strong)}>{precinctName(r.id)}</span>
                <span {...stylex.props(s.sub)}>{count(r.n)} {unit} · {count(r.residents)} residents</span>
              </span>
              <span {...stylex.props(s.cell)}>
                <span {...stylex.props(s.val, i === 0 && s.strong)}>{num(r.per1000)}</span>
                <Rail scale={d.scale} value={r.per1000} strong={i === 0} title={`${num(r.per1000)} ${unit} per 1,000 residents`} />
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </Answer>
  );
}
