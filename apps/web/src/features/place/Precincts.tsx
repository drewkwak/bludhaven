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
import { m as msg } from "../../paraglide/messages.js";

/** The measures this rank knows by name; any other reads as its own key, counted as records. */
const KIND: Record<string, string> = { complaints: "complaints", "complaints.F": "felony", arrests: "arrests", shootings: "shootings" };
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
  const k = KIND[cat ? `${measure}.${cat}` : measure] ?? "other";
  const title = msg.pl2_prec_title({ k, measure }), unit = msg.pl2_prec_unit({ k });
  // The map: each tract in its precinct's rate, so the list's order is what the map shows.
  useAnswerMap(d?.rows.length ? {
    kind: "areas", level: "tract", values: d.tracts, over: true,
    title: msg.pl2_prec_map_title({ title }), unit: msg.pl2_prec_map_unit({ year: String(d.year) }), high: msg.pl2_prec_map_high(), low: msg.pl2_fewer(),
  } : null, [d, title]);
  const top = d?.rows[0];
  const other = (k: string) => (k === "complaints.F" ? "felonies" : k);
  return (
    <Answer
      label={msg.pl2_prec_label()}
      kick={d ? msg.pl2_prec_kick_year({ year: String(d.year) }) : msg.pl2_prec_kick()}
      headline={top ? msg.pl2_prec_headline({ precinct: precinctName(top.id), dir, unit, rate: num(top.per1000), year: String(d!.year) }) : msg.pl2_prec_fallback({ title })}
      lede={d === undefined ? msg.pl2_prec_reading() : d === null ? msg.pl2_prec_unpublished()
        : msg.pl2_prec_lede({ n: String(d.rows.length), dir })}
      note={d ? [
        ...(d.busy.length
          ? [msg.pl2_prec_busy({ list: d.busy.map((b) => msg.pl2_prec_busy_item({ precinct: precinctName(b.id), jobs: String(Math.round(b.jobs)), rate: num(b.per1000) })).join("; ") }), msg.pl2_prec_busy_why({ count: d.busy.length })]
          : [msg.pl2_prec_busy_none()]),
        msg.pl2_prec_note(),
      ].join(" ") : undefined}
      next={d && ask ? [
        { label: dir === "low" ? msg.pl2_prec_most() : msg.pl2_prec_fewest(), go: () => ask(`${dir === "low" ? "which precincts have the most" : "which precincts have the fewest"} ${other(cat ? `${measure}.${cat}` : measure)}`) },
        ...(measure !== "shootings" ? [{ label: msg.pl2_prec_shootings(), go: () => ask("which precincts have the most shootings") }] : []),
        ...(measure !== "arrests" ? [{ label: msg.pl2_prec_arrests(), go: () => ask("which precincts have the most arrests") }] : []),
      ] : undefined}
    >
      {d?.rows.length ? (
        <ol {...stylex.props(s.rows)}>
          {d.rows.slice(0, SHOWN).map((r, i) => (
            <li key={r.id} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
              <span {...stylex.props(s.n)}>{i + 1}</span>
              <span {...stylex.props(s.who)}>
                <span {...stylex.props(s.name, i === 0 && s.strong)}>{precinctName(r.id)}</span>
                <span {...stylex.props(s.sub)}>{msg.pl2_prec_row({ n: count(r.n), unit, residents: count(r.residents) })}</span>
              </span>
              <span {...stylex.props(s.cell)}>
                <span {...stylex.props(s.val, i === 0 && s.strong)}>{num(r.per1000)}</span>
                <Rail scale={d.scale} value={r.per1000} strong={i === 0} title={msg.pl2_prec_rail({ rate: num(r.per1000), unit })} />
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </Answer>
  );
}
