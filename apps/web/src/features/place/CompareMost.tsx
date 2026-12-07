// "Williamsburg vs Bushwick" (usefulness Q18, QA-103): two to four places side by side, on what a
// renter weighs first: median rent (ACS 5-year, today's dollars), then serious crime, shootings,
// housing-code violations and rats per 1,000 residents or homes (lib/placeFacts), each against the
// city. A place the city splits in parts ("Bushwick (West)", "(East)") is one column, its parts summed:
// every part of the name as typed (lib/parse compareWhole), even past the four the link carries.
// After those, the other datasets the profile index ranks where the places' percentiles differ most.
// A row maps that dataset with the places selected.
import { useMemo } from "react";
import * as stylex from "@stylexjs/stylex";
import { count, type MeasureRef } from "@bludhaven/schema";
import { indexEntry, LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { compareLead } from "../../lib/compareLead";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { differences } from "../../lib/differences";
import { ASKED_FACTS, factKey, ntaRates, ntaRents, RENTER_FACTS, type FactSpec } from "../../lib/placeFacts";
import { wholeOf } from "../../lib/parse";
import { groupPlaces, type PlaceGroup } from "../../lib/placeNames";
import { PLACE_TOPICS, readMeasure, type MeasureRead } from "../../lib/placeVerdict";
import type { AroundRow, RankCell, RankFile } from "../../lib/profile";
import { pubJson } from "../../lib/pub";
import { loadAcs } from "../../lib/rates";
import type { Nav } from "../shell/Workspace";
import { Answer, s } from "./Answer";
import { intlLocale } from "../../lib/i18n";
import { andList } from "../../lib/andList";
import { m as msg } from "../../paraglide/messages.js";
import { upperFirst } from "../../lib/titleCase";
import { usd } from "../../lib/num";

const rate = (v: number) =>
  v === 0 ? "0" : v < 1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString(intlLocale());
const st = stylex.create({
  v: { display: "grid", rowGap: "1px", textAlign: "end", minWidth: 0 },
  // The measure's name gets the row's full width; the places' values sit beneath it in equal columns.
  span: { gridColumn: "1 / -1" },
  // A sentence under a row wraps, so the panel never grows to fit it (QA-191).
  note: { whiteSpace: "normal", margin: 0, paddingBlockEnd: "7px", paddingInline: "2px" },
});
/** Where rats are inspected is the city's choice as much as the rats': a gap can be a program's. */
/**
 * The other gaps worth a row: what changes living there (evictions, bedbugs, noise, trees, trains,
 * child care), not paperwork a busy place piles up (energy filings, sales, permits, storefront
 * registrations), which reads as a difference but tells a person choosing a home nothing.
 */
const LIVING = new Set([
  "evictions", "hpdcomplaints", "litigations", "bedbugs", "noise311", "311x", "collisions", "dobviol",
  "trees", "childcare", "grades", "subway", "citibike", "affordable", "liquor",
]);
/** The datasets the renter rows already show, so the "also differs" list doesn't repeat them. */
const SHOWN = new Set(["rent", ...RENTER_FACTS.map((f) => f.dataset)]);
// The unit a rate is read per, in the page's language ("per home", "por vivienda").
const perOf = (key: string) => ([...RENTER_FACTS, ...ASKED_FACTS].find((f) => factKey(f) === key)?.per === "homes" ? msg.pl_cmpm_unit_home() : msg.pl_cmpm_unit_resident());
/**
 * The judgments a compare was asked about, from its measures in the order asked ("for rent and
 * safety"): their facts first, and the question each place's link asks. Rent among them keeps the
 * rent lead; alone it is the models' compare, not this view.
 */
function askedTopic(lead: readonly MeasureRef[]) {
  const topics = Object.values(PLACE_TOPICS)
    .filter((x) => x.key !== "rent")
    .map((t) => ({ t, at: lead.findIndex((l) => t.measures.some((m) => m.dataset === l.dataset && m.cat === l.cat)) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((x) => x.t);
  if (!topics.length) return askedFacts(lead);
  const facts: FactSpec[] = topics.flatMap((t) =>
    t.measures
      .filter((m) => lead.some((l) => l.dataset === m.dataset && l.cat === m.cat))
      .map((m) => RENTER_FACTS.find((f) => factKey(f) === factKey(m)) ?? { dataset: m.dataset, cat: m.cat, also: m.also, words: m.words, per: "residents" as const }),
  );
  const k = topics[0]!.key;
  const ask = k === "safety" ? (n: string) => `is ${n} safe` : k === "noise" ? (n: string) => `is ${n} noisy` : (n: string) => `rats in ${n}`;
  // The same question as a chip, in the page's language.
  const label = k === "safety" ? msg.pl_cmpm_is_safe : k === "noise" ? msg.pl_cmpm_is_noisy : msg.pl_cmpm_rats_in;
  return { key: topics.map((t) => t.key).join("+"), facts, ask, label, rent: lead.some((l) => l.dataset === "rent") };
}
/** Measures asked with no judgment of their own ("Bronx vs Brooklyn evictions"): led with as asked. */
function askedFacts(lead: readonly MeasureRef[]) {
  const facts = lead.flatMap((l) => [...ASKED_FACTS, ...RENTER_FACTS].filter((f) => f.dataset === l.dataset && (f.cat ?? "") === (l.cat ?? "")).slice(0, 1));
  if (!facts.length) return undefined;
  return { key: facts.map(factKey).join("+"), facts, ask: undefined, label: undefined, rent: false };
}
/** The places as named, each whole, when the question names them all; otherwise the ids' own grouping. */
function placeGroups(ids: readonly string[], name: (id: string) => string, q: string | undefined, places: Places | undefined): PlaceGroup[] {
  return (q && places ? wholeOf(q, places, ids) : undefined) ?? groupPlaces(ids, name);
}

export function CompareMost({
  ids,
  lead: asked = [],
  boot,
  places,
  nav,
  ask,
  q,
  sides,
}: {
  ids: string[];
  /** Named places each summed whole, such as boroughs as their neighborhoods. */
  sides?: PlaceGroup[];
  /** The question as typed, for the places it names each whole. */
  q?: string;
  /** The measures of a judgment asked of both places ("is A vs B safe"), shown first and led with. */
  lead?: readonly MeasureRef[];
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  ask?: (q: string) => void;
}) {
  const name = (id: string) => places?.nta[id]?.[0] ?? id;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the ids' text is their identity
  const groups = useMemo(() => sides ?? placeGroups(ids, name, q, places), [ids.join(), q, places, sides]);
  // Every NTA of every column, for the files read per neighborhood.
  const all = groups.flatMap((g) => g.ids);
  const topic = askedTopic(asked);
  const factList = topic ? [...topic.facts, ...RENTER_FACTS.filter((f) => !topic.facts.some((t) => factKey(t) === factKey(f)))] : RENTER_FACTS;
  const d = useAsync(async () => {
    const [acs, rents, around] = await Promise.all([
      loadAcs(boot),
      ntaRents(boot),
      loadManifest(boot.root, boot.datasets, "around"),
    ]);
    // The renter measures: each place's rate among every residential neighborhood.
    const facts = acs
      ? await Promise.all(
          factList.map(async (f) => {
            const r = await ntaRates(boot, acs, places, f).catch(() => null);
            if (!r) return null;
            return { f, period: r.period, reads: groups.map((g) => readMeasure(factKey(f), f.words, r.rows, g.ids)) };
          }),
        )
      : [];
    // Rent: the mean of a place's parts' medians.
    const rent = rents
      ? groups.map((g) => {
          const vs = g.ids.map((id) => rents.by.get(id)).filter((v): v is number => v != null);
          return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
        })
      : undefined;
    const capped = groups.map((g) => !!rents && g.ids.some((id) => rents.capped.has(id)));
    // Everything else the index ranks: a place's percentile is its parts' average, its count their sum.
    let diffs: ReturnType<typeof differences> = [];
    let counts: Record<string, number>[] = [];
    // Homes per place, and the datasets ranked per home in every part: those rows show a rate per
    // 1,000 homes, the figure their percentile ranks, rather than a count a bigger place wins.
    let homes: (number | null)[] = [];
    let perHome = new Set<string>();
    if (around?.profiles) {
      const [rows, ranks] = await Promise.all([
        Promise.all(
          all.map((id) => pubJson<AroundRow>(`${around.profiles}nta/${id}.json`).catch(() => ({}))),
        ),
        Promise.all(all.map((id) => pubJson<RankFile>(`${around.profiles}rank/nta/${id}.json`).catch(() => null))),
      ]);
      if (ranks.every((r) => r)) {
        const at = (id: string) => all.indexOf(id);
        const merged = groups.map((g) => {
          const out: Record<string, RankCell> = {};
          for (const ds of Object.keys(ranks[at(g.ids[0]!)]!.ds)) {
            const cells = g.ids.map((id) => ranks[at(id)]!.ds[ds]);
            if (cells.some((c) => !c)) continue;
            const p = cells.reduce((a, c) => a + (c![1] ?? c![0]), 0) / cells.length;
            out[ds] = [p, null, 0, null, 0];
          }
          return out;
        });
        homes = groups.map((g) => {
          const hs = g.ids.map((id) => ranks[at(id)]!.homes);
          return hs.every((h) => h != null && h > 0) ? hs.reduce<number>((a, h) => a + (h ?? 0), 0) : null;
        });
        perHome = new Set(Object.keys(ranks[0]!.ds).filter((ds) => ranks.every((r) => r!.ds[ds]?.[1] != null)));
        counts = groups.map((g) => {
          const out: Record<string, number> = {};
          for (const id of g.ids) for (const [ds, c] of Object.entries(rows[at(id)]!)) out[ds] = (out[ds] ?? 0) + c[1];
          return out;
        });
        const keep = (ds: string) =>
          LIVING.has(ds) &&
          !SHOWN.has(ds) &&
          !factList.some((f) => f.dataset === ds) &&
          !!LAYER_INFO[ds] &&
          !!boot.root.datasets[ds] &&
          !indexEntry(ds)?.archived &&
          (indexEntry(ds)?.tier ?? 1) === 1;
        diffs = differences(merged, keep, 6);
      }
    }
    const ok = facts.filter((x): x is NonNullable<typeof x> => !!x && x.reads.some((m) => m));
    return { rent, capped, rentPeriod: rents?.period, facts: ok, diffs, counts, homes, perHome };
  }, [all.join(), !!places, topic?.key]).data;
  const names = groups.map((g) => g.name.split("-")[0]!.trim());
  const shown = names.map((n, i) => (names.some((o, j) => j !== i && o === n) ? groups[i]!.name : n));
  const go = (ds: string, cat?: string) =>
    nav(
      {
        layers: [ds, "boro"],
        sel: all.map((id) => `nta:${id}`),
        level: "nta",
        cat,
        rank: undefined,
        steps: [],
        query: undefined,
      },
      { push: true },
    );
  const cols = `repeat(${groups.length}, minmax(0,1fr))`;
  // Asked about one judgment, the lead is that judgment's measures alone.
  const leadFacts = d && topic ? d.facts.filter((x) => topic.facts.some((t) => factKey(t) === factKey(x.f))) : d?.facts;
  const lead = d
    ? compareLead(
        shown,
        topic && !topic.rent ? undefined : d.rent,
        leadFacts!.map((x) => x.reads),
        perOf,
        topic ? andList(leadFacts!.map((x) => x.f.words)) : undefined,
      )
    : undefined;
  const period = d?.facts[0]?.period;
  return (
    <Answer
      label={msg.pl_cmpm_label()}
      kick={period ? msg.pl_cmpm_kick_period({ n: String(groups.length), period }) : msg.pl_cmpm_kick({ n: String(groups.length) })}
      headline={lead ?? shown.join(" vs ")}
      lede={
        d === undefined
          ? msg.pl_cmpm_loading()
          : d.diffs.length ? `${msg.pl_cmpm_lede()} ${msg.pl_cmpm_lede_gaps()}` : msg.pl_cmpm_lede()
      }
      note={
        d
          ? `${msg.pl_cmpm_note()}${d.facts.some((x) => x.f.dataset === "rodents") ? ` ${msg.pl_cmpm_rat_note()}` : ""}`
          : undefined
      }
      next={
        ask
          ? groups.map((g, i) => ({
              label: (topic?.label ?? msg.pl_cmpm_is_safe)({ name: shown[i]! }),
              go: () => ask((topic?.ask ?? ((n: string) => `is ${n} safe`))(g.name)),
            }))
          : undefined
      }
    >
      {d ? (
        <>
          <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: cols }}>
            {shown.map((n) => (
              <span key={n} {...stylex.props(s.hcol, st.v)}>
                {n}
              </span>
            ))}
          </div>
          <ol {...stylex.props(s.rows)} aria-label={msg.pl_cmpm_label()}>
            {d.rent && d.rent.some((v) => v != null) ? (
              <li>
                <button
                  type="button"
                  onClick={() => go("rent")}
                  {...stylex.props(s.row, s.button)}
                  style={{ gridTemplateColumns: cols }}
                >
                  <span {...stylex.props(s.who, st.span)}>
                    <span {...stylex.props(s.name, s.strong)}>{msg.pl_cmpm_median_rent()}</span>
                    <span {...stylex.props(s.sub)}>{msg.pl_cmpm_today({ period: d.rentPeriod ?? msg.pl_cmpm_latest() })}</span>
                  </span>
                  {d.rent.map((v, i) => (
                    <span key={i} {...stylex.props(s.val, s.strong)}>
                      {v == null ? msg.pl_ctrend_no_estimate() : `${usd(v)}${d.capped[i] ? "+" : ""}`}
                    </span>
                  ))}
                </button>
                {d.rent.some((v) => v == null) ? (
                  <p {...stylex.props(s.sub, st.note)}>
                    {msg.pl_cmpm_no_median({ names: andList(shown.filter((_, i) => d.rent![i] == null)) })}
                  </p>
                ) : null}
              </li>
            ) : null}
            {d.facts.map((x) => (
              <Fact key={factKey(x.f)} reads={x.reads} per={x.f.per} cols={cols} go={() => go(x.f.dataset, x.f.cat)} />
            ))}
            {d.diffs.map((x) => {
              const per = d.perHome.has(x.ds) && d.homes.every((h) => h != null);
              return (
              <li key={x.ds}>
                <button
                  type="button"
                  onClick={() => go(x.ds)}
                  {...stylex.props(s.row, s.button)}
                  style={{ gridTemplateColumns: cols }}
                >
                  <span {...stylex.props(s.who, st.span)}>
                    <span {...stylex.props(s.name)}>{LAYER_INFO[x.ds]?.name ?? x.ds}</span>
                    <span {...stylex.props(s.sub)}>
                      {per ? msg.pl_cmpm_differs_homes() : msg.pl_cmpm_differs({ n: String(Math.round(x.gap)) })}
                    </span>
                  </span>
                  {x.pcts.map((p, i) => (
                    <span key={i} {...stylex.props(st.v)}>
                      <span {...stylex.props(s.val, i === x.hi && s.strong)}>
                        {per ? rate(((d.counts[i]?.[x.ds] ?? 0) * 1000) / d.homes[i]!) : count(d.counts[i]?.[x.ds] ?? 0)}
                      </span>
                      <span {...stylex.props(s.sub)}>{msg.pl_cmpm_ord({ n: Math.round(p) })}</span>
                    </span>
                  ))}
                </button>
              </li>
              );
            })}
          </ol>
        </>
      ) : null}
    </Answer>
  );
}

function Fact({
  reads,
  per,
  cols,
  go,
}: {
  reads: (MeasureRead | undefined)[];
  per: "residents" | "homes";
  cols: string;
  go: () => void;
}) {
  const m0 = reads.find((m) => m)!;
  return (
    <li>
      <button type="button" onClick={go} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: cols }}>
        <span {...stylex.props(s.who, st.span)}>
          <span {...stylex.props(s.name)}>{upperFirst(m0.words)}</span>
          <span {...stylex.props(s.sub)}>
            {(per === "homes" ? msg.pl_cmpm_per_homes : msg.pl_cmpm_per_residents)({ typical: rate(m0.city) })}
          </span>
        </span>
        {reads.map((m, i) => (
          <span key={i} {...stylex.props(st.v)}>
            <span {...stylex.props(s.val, m?.side === "worse" && s.strong)}>{m ? rate(m.rate) : "–"}</span>
            <span {...stylex.props(s.sub)}>
              {m
                ? m.side === "worse"
                  ? msg.pl_cmpm_above()
                  : m.side === "better"
                    ? msg.pl_cmpm_below()
                    : msg.pl_cmpm_near()
                : ""}
            </span>
          </span>
        ))}
      </button>
    </li>
  );
}
