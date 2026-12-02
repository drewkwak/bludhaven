// A rank over several measures (ADR 0015): "safest neighborhoods for families". Each measure is a
// rate per 1,000 residents from its own cube and the ACS set; places are ordered by the mean of their
// percentiles, and every measure stays beside the order on its own rail against every place, so a
// place that is quiet on crime but dangerous on its streets shows both. Clicking a row maps it.
// Measures from the area set (park land) and the schools set ride beside the order, not in it: what
// a family weighs next to safety ("safest neighborhoods for families").
import { useAnswerMap, useRowHover } from "../../lib/answerPaint";
import * as stylex from "@stylexjs/stylex";
import type { LayerId, MeasureRef } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { eventFrame } from "../../lib/eventFrame";
import { multiRank } from "../../lib/multiRank";
import { railScale } from "../../lib/rail";
import { loadAcs, ratesPer } from "../../lib/rates";
import type { AreaSet } from "../../lib/area";
import { pubJson } from "../../lib/pub";
import { schoolsByNta, type SchoolsSet } from "../../lib/schools";
import type { Nav } from "../shell/Workspace";
import { Answer, num, Rail, s } from "./Answer";
import { WorthKnowing } from "./WorthKnowing";
import { lowerName } from "../../lib/lowerName";

const LABEL: Record<string, string> = {
  "nypd.felony": "Felonies", nypd: "Crime complaints", shootings: "Shootings", collisions: "Crashes",
  "collisions.pedestrians_injured": "Peds hurt", "collisions.killed": "Traffic deaths", "311x.noise": "Noise complaints",
};
const keyOf = (m: MeasureRef) => (m.cat ? `${m.dataset}.${m.cat}` : m.dataset);
/** Sets shown beside the order, not ranked: park land's share, and how the neighborhood's schools do. */
const BESIDE = new Set(["area", "schools"]);
// A name on its own line wraps rather than cutting off: neighborhood names run long
// ("Breezy Point-Belle Harbor-Rockaway Park-Broad Channel").
const m2 = stylex.create({ span: { gridColumn: "1 / -1" }, wrap: { whiteSpace: "normal", overflowWrap: "anywhere" } });
const SHOWN = 12;
const WORD = { nta: "neighborhoods", tract: "tracts", zip: "ZIP codes" } as const;
const ONE = { nta: "neighborhood", tract: "tract", zip: "ZIP code" } as const;
const list = (xs: string[]) => (xs.length < 3 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

/** NTA ids start with the borough's letters; tract ids with its county code. */
const NTA_OF: Record<string, string> = { "36005": "BX", "36047": "BK", "36061": "MN", "36081": "QN", "36085": "SI" };
const inBorough = (level: "nta" | "tract" | "zip", fips: string | undefined) => (id: string) =>
  !fips || (level === "nta" ? id.startsWith(NTA_OF[fips] ?? "--") : level === "tract" ? id.startsWith(fips) : true);

export function MultiRank({ measures, dir, level, within, boot, places, nav, ask: run }: { measures: MeasureRef[]; dir: "low" | "high"; level: "nta" | "tract" | "zip"; within?: string; boot: Boot; places: Places | undefined; nav: Nav; ask: (q: string) => void }) {
  const here = inBorough(level, within);
  const boroName = within ? places?.borough[within]?.[0] : undefined;
  const d = useAsync(async () => {
    const acs = await loadAcs(boot);
    if (!acs) return null;
    const series = await Promise.all(measures.filter((m) => !BESIDE.has(m.dataset)).map(async (m) => {
      const man = await loadManifest(boot.root, boot.datasets, m.dataset);
      const ef = man ? await eventFrame(man, 9999, m.cat, undefined, level) : undefined;
      if (!ef || ef.level !== level) return null;
      const rows = ef.frame.ids.flatMap((id, i) => { const v = ef.frame.areas[i]!.value; return v == null || !here(id) ? [] : [{ id, v }]; });
      return { key: keyOf(m), label: LABEL[keyOf(m)] ?? ef.catLabel ?? ef.unit, period: ef.period, rows: ratesPer(acs, level, "residents", rows) };
    }));
    const ok = series.filter((x): x is NonNullable<typeof x> => !!x);
    const rows = multiRank(ok, dir);
    const kept = new Set(rows.map((r) => r.id));
    // Beside the order, at neighborhoods only: park land's share and the schools' standing.
    const want = new Set(measures.filter((m) => BESIDE.has(m.dataset)).map((m) => m.dataset));
    const [area, schools] = level !== "nta" ? [null, null] : await Promise.all([
      want.has("area") ? loadManifest(boot.root, boot.datasets, "area").then((am) => (am?.files?.area ? pubJson<AreaSet>(am.files.area) : null)).catch(() => null) : null,
      want.has("schools") ? loadManifest(boot.root, boot.datasets, "schools").then((sm) => { const f = sm?.files && Object.values(sm.files)[0]; return f ? pubJson<SchoolsSet>(f) : null; }).catch(() => null) : null,
    ]);
    const park = area?.areas.nta;
    const bySchool = schools?.nta ? schoolsByNta(schools) : undefined;
    return { series: ok, rows, scales: ok.map((x) => railScale(x.rows.filter((r) => kept.has(r.id)).map((r) => r.v))), park, bySchool };
  }, [measures.map(keyOf).join(","), dir, level, within]).data;
  // The map: each place's combined percentile, lighter where it ranks worse on the measures together.
  const hover = useRowHover();
  useAnswerMap(d?.rows.length ? {
    kind: "areas", level, values: Object.fromEntries(d.rows.map((r) => [r.id, r.score])),
    title: `Combined rank: ${list(d.series.map((x) => lowerName(x.label)))}`,
    unit: `average percentile per resident, 0 is the lowest ${ONE[level]}, 100 the highest`, high: "less safe", low: "safer",
  } : null, [d, level]);
  const besides = d ? [d.park ? "Park" : null, d.bySchool ? "Schools" : null].filter((x): x is string => !!x) : [];
  const name = (id: string) => (level === "nta" ? places?.nta[id]?.[0] : level === "zip" ? `ZIP ${id}` : places?.tract[id]?.[0].replace("Census tract", "Tract")) ?? id;
  const go = (id: string) => d?.series[0] && nav({ layers: [d.series[0].key.split(".")[0] as LayerId, "boro"], sel: [`${level}:${id}`], level, rank: undefined, steps: [], cat: d.series[0].key.split(".")[1], query: undefined }, { push: true });
  const safe = dir === "low" ? "safest" : "least safe";
  const ask = (q: string) => () => run(q);
  const top = d?.rows[0];
  // The name takes its own line, so the columns never squeeze it: with three measures beside it, a
  // narrow panel cut each name to one letter (QA-357). Walk ranks lay out the same way.
  const cols = !d ? undefined : `20px repeat(${d.series.length}, minmax(0,1fr)) repeat(${besides.length}, 48px)`;
  const words = d?.series.map((x) => lowerName(x.label)) ?? [];
  const headline = top && d ? (
    <>{name(top.id)} is the {safe} {ONE[level]}{boroName ? ` in ${boroName}` : ""} per resident on {list(words)} together{top.pcts.every((p) => (dir === "low" ? p <= 10 : p >= 90)) ? `, in the ${dir === "low" ? "lowest" : "highest"} tenth on every one.` : "."}</>
  ) : undefined;
  return (
    <Answer
      label="Ranked on several measures"
      kick={`Rank · ${measures.filter((m) => !BESIDE.has(m.dataset)).length} measures · per 1,000 residents${d?.series[0] ? ` · ${d.series[0].period}` : ""}`}
      headline={headline ?? `${dir === "low" ? "Safest" : "Least safe"} ${WORD[level]}${boroName ? ` in ${boroName}` : ""}, per resident`}
      lede={d === undefined ? `Reading ${measures.length} datasets and the census…`
        : !d || !d.rows.length ? (d === null ? "Population data not published yet; can't rank per resident." : "No place has every measure.")
        : `Average percentile on ${words.length} measures, ${d.rows.length} ${WORD[level]}. Notch: median.`}
      note={d?.rows.length ? `Per resident; visitor-heavy places like Midtown read high. Under 500 residents: excluded.${besides.length ? ` ${besides.join(" and ")} ${besides.length > 1 ? "are" : "is"} beside the order, not in it.${d.park ? " Park: share of land." : ""}${d.bySchool ? " Schools: K-8 at or above similar schools on ELA and math (DOE)." : ""}` : ""}` : undefined}
      next={top ? [
        { label: `Map ${name(top.id)}`, go: () => go(top.id) },
        { label: dir === "low" ? "Least safe instead" : "Safest instead", go: ask(`${dir === "low" ? "least safe" : "safest"} ${WORD[level]}`) },
        { label: level === "zip" ? "By neighborhood" : "By ZIP code", go: ask(`${safe} ${level === "zip" ? "neighborhoods" : "ZIP codes"}`) },
      ] : undefined}
    >
      {d?.rows.length ? (
        <>
          <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: cols }}>
            <span />
            {d.series.map((x) => <span key={x.key} {...stylex.props(s.hcol)}>{x.label}</span>)}
            {besides.map((b) => <span key={b} {...stylex.props(s.hcol)}>{b}</span>)}
          </div>
          <ol {...stylex.props(s.rows)}>
            {d.rows.slice(0, SHOWN).map((r, i) => (
              <li key={r.id}>
                <button type="button" onClick={() => go(r.id)} {...hover(r.id)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: cols }}>
                  <span {...stylex.props(s.who, m2.span)}>
                    <span {...stylex.props(s.name, m2.wrap, i === 0 && s.strong)}>{`${i + 1}. `}{name(r.id)}</span>
                    <span {...stylex.props(s.sub)}>{ord(r.score)} percentile on average</span>
                  </span>
                  <span />
                  {r.vals.map((v, k) => (
                    <span key={k} {...stylex.props(s.cell)}>
                      <span {...stylex.props(s.val)}>{num(v)}</span>
                      <Rail scale={d.scales[k]!} value={v} strong={i === 0} title={`${d.series[k]!.label}: ${num(v)} per 1,000, higher than ${r.pcts[k]}% of ${WORD[level]}`} />
                    </span>
                  ))}
                  {d.park ? <span {...stylex.props(s.val)} title="Share of the neighborhood's land that is park">{d.park[r.id] ? `${Math.round(d.park[r.id]![2] * 100)}%` : "–"}</span> : null}
                  {d.bySchool ? <span {...stylex.props(s.val)} title="Public K-8 schools in the neighborhood at or above schools serving similar students, on ELA and math">{d.bySchool.get(r.id) ? `${d.bySchool.get(r.id)!.above} of ${d.bySchool.get(r.id)!.schools}` : "–"}</span> : null}
                </button>
              </li>
            ))}
          </ol>
          {top ? <WorthKnowing level={level} id={top.id} name={name(top.id)} boot={boot} nav={nav} skip={new Set(measures.map(keyOf))} lead={`${name(top.id)} ranks first on what you asked. Also true of it:`} /> : null}
        </>
      ) : null}
    </Answer>
  );
}
