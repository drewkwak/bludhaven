// "How many evictions has this building had?" (usefulness Q7), and the same question about any lane
// a building page draws: the building's count by year over the last ten years, per 100 homes against
// the other homes on its tax block over the same years, each year a row; the strip opens beside.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema";
import { BUILDING_LANES, blockOf, formatBbl, type BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "../../lib/boot";
import { monthName } from "../../lib/blockWork";
import { loadManifest, useAsync } from "../../lib/data";
import { laneYears } from "../../lib/lotLane";
import { pubJson } from "../../lib/pub";
import { Answer, s } from "./Answer";
import { titleCase } from "./failing";
import { addressesIn, namedBuilding } from "../../lib/addresses";
import { addressWords } from "../../lib/addressWords";
import { Spark } from "./Spark";
import { laneHref } from "../dossier/links";
import { lowerName } from "../../lib/lowerName";
import { useLotRing } from "./lotRing";
import { localHref } from "../../lib/i18n";

const YEARS = 10;
const COLS = "minmax(0,1fr) 64px 64px";
/** A lot alone on its block: no Block column. */
const COLS_ALONE = "minmax(0,1fr) 64px";
const st = stylex.create({ end: { textAlign: "end" } });
const per100 = (n: number, u: number) => (n * 100) / u;
const rate = (v: number) => (v === 0 ? "0" : v < 1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString("en-US"));

export function LotLane({ bbl, lane, q = "", boot, ask }: { bbl: string; lane: string; q?: string; boot: Boot; ask?: (q: string) => void }) {
  const lanes = BUILDING_LANES.find((l) => l.key === lane) ?? { key: lane, label: "Records", group: "", source: "the city" };
  // Bedbugs count the apartments owners reported infested, as the building verdict does: a filing is
  // a yearly report made whether or not any were found, so a count of filings reads as infestations.
  const units = lane === "bedbug";
  const meta = units ? { ...lanes, label: "Apartments reported with bedbugs" } : lanes;
  const series = units ? "bedbug.units" : lane;
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "buildings");
    const block = m?.files?.lots ? await pubJson<BlockFile>(`${m.files.lots}${blockOf(bbl)}.json`).catch(() => null) : null;
    if (!block) return null;
    const to = new Date().getFullYear();
    const y = laneYears(block.lots, bbl, series, to - (YEARS - 1), to);
    if (!y) return null;
    // A year with no owner's report is not a year with no bedbugs: the filings say which years were reported.
    const filed = units ? laneYears(block.lots, bbl, lane, to - (YEARS - 1), to)?.here : undefined;
    return { ...y, filed };
  }, [bbl, series]).data;
  const what = lowerName(meta.label);
  // The building as asked ("1 Stuyvesant Oval"), not the tax lot's first address ("240 1st Avenue").
  const typed = addressesIn(q, 1)[0] ?? namedBuilding(q);
  const here = typed ? addressWords(typed) : d?.a ? titleCase(d.a) : `lot ${formatBbl(bbl)}`;
  useLotRing(boot, bbl, d !== undefined ? `${meta.label}: ${here}` : undefined);
  const homes = d?.units && d.units > 0 ? d.units : undefined;
  const mine = d && homes ? per100(d.total, homes) : undefined;
  // A lot alone on its tax block (a whole development, a tower) has no block to set it against.
  const alone = !!d && (d.blockLots === 0 || d.blockUnits === 0);
  const theirs = d && !alone ? per100(d.block.reduce((a, b) => a + b, 0), d.blockUnits) : undefined;
  const than = mine != null && theirs != null ? (theirs === 0 ? (mine > 0 ? "where the rest of the block has none" : "") : mine > theirs * 1.5 ? `, ${rate(mine / theirs)} times the rest of the block per home` : mine < theirs / 1.5 ? `, fewer per home than the rest of the block` : `, about the rest of the block's rate per home`) : "";
  const first = d?.years[0];
  return (
    <Answer
      label={meta.label}
      kick={`Records · ${what} · ${d ? `${first}–${d.years[d.years.length - 1]}` : "this building"}`}
      headline={d ? (
        d.total ? <>{count(d.total)} {what} at {here} since {first}{mine != null ? `, ${rate(mine)} per 100 homes` : ""}{than ? `${than.startsWith(",") ? "" : ", "}${than}` : ""}; the latest in {monthName(d.last)}.</>
        : <>No {what} at {here} since {first}{theirs ? `; the rest of the block had ${rate(theirs)} per 100 homes` : ""}.</>
      ) : `${meta.label} at ${here}`}
      lede={d === undefined ? "Reading the building's records…" : d === null ? "The building records for this block aren't published yet."
        : <>Each year's {what} on the lot from {first}, from {meta.group === "Housing code" ? "HPD" : "the city's"} records (source {meta.source}){alone ? <>. No other building with homes shares its tax block, so there is no block to compare it with{homes ? `; it has ${count(homes)} homes` : ""}.</> : <>, against the other {count(d.blockLots)} buildings with homes on the tax block ({count(d.blockUnits)} homes){homes ? `; this one has ${count(homes)}` : ""}. Per 100 homes.</>}</>}
      note={d ? `Records, not verified events.${lane === "evict" ? " Evictions: marshal-executed, from 2017." : ""}${units ? " From the owner's yearly bedbug report for each building on the lot, which counts the apartments found with bedbugs." : ""}` : undefined}
      next={ask ? [{ label: "Is this a good building to rent in?", go: () => ask("is this a good building to rent in") }, { label: "Does this landlord have a lot of violations?", go: () => ask("does this landlord have a lot of violations") }] : undefined}
    >
      {d ? (
        <>
          {homes && d.total ? <p {...stylex.props(s.big)}><span {...stylex.props(s.bigV)}>{rate(mine!)}</span> per 100 homes{theirs != null ? ` · rest of the block ${rate(theirs)}` : ""}</p> : null}
          <a href={localHref(laneHref(bbl, lane))} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
            <span {...stylex.props(s.who)}><span {...stylex.props(s.name, s.strong)}>By year</span><span {...stylex.props(s.sub)}>open its records</span></span>
            <Spark values={d.here} typical={homes && d.blockUnits ? d.block.map((v) => (v * homes) / d.blockUnits) : undefined} w={56} />
            <span {...stylex.props(s.cell)}><span {...stylex.props(s.val, s.strong)}>{count(d.total)}</span><span {...stylex.props(s.sub, st.end)}>in all</span></span>
          </a>
          <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: alone ? COLS_ALONE : COLS }}><span /><span {...stylex.props(s.hcol)}>Here</span>{alone ? null : <span {...stylex.props(s.hcol)}>Block</span>}</div>
          <ol {...stylex.props(s.rows)}>
            {d.years.map((y, i) => ({ y, n: d.here[i]!, b: d.block[i]!, none: d.filed?.[i] === 0 })).filter((r, i, all) => all.slice(0, i + 1).some((x) => x.n > 0 || x.b > 0)).reverse().map((r) => (
              <li key={r.y}>
                <span {...stylex.props(s.row)} style={{ gridTemplateColumns: alone ? COLS_ALONE : COLS }}>
                  <span {...stylex.props(s.who)}><span {...stylex.props(s.name, r.n > 0 && s.strong)}>{r.y}</span><span {...stylex.props(s.sub)}>{r.none ? "No report filed" : `${count(r.n)} here`}{alone ? "" : ` · ${count(r.b)} block`}</span></span>
                  <span {...stylex.props(s.cell)}><span {...stylex.props(s.val, r.n > 0 && s.strong)}>{r.none ? "–" : homes ? rate(per100(r.n, homes)) : "–"}</span></span>
                  {alone ? null : <span {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>{d.blockUnits ? rate(per100(r.b, d.blockUnits)) : "–"}</span></span>}
                </span>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </Answer>
  );
}
