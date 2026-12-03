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
import { getLocale, intlLocale, localHref } from "../../lib/i18n";
import { plainLane } from "../dossier/plainLanes";
import { m as msg } from "../../paraglide/messages.js";
import { Rich } from "../../lib/rich";
import type { ReactNode } from "react";
import { rentsHomes } from "./lotHomes";

const YEARS = 10;
const COLS = "minmax(0,1fr) 64px 64px";
/** A lot alone on its block: no Block column. */
const COLS_ALONE = "minmax(0,1fr) 64px";
const st = stylex.create({ end: { textAlign: "end" } });
const per100 = (n: number, u: number) => (n * 100) / u;
const rate = (v: number) => (v === 0 ? "0" : v < 1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString(intlLocale()));

export function LotLane({ bbl, lane, q = "", boot, ask }: { bbl: string; lane: string; q?: string; boot: Boot; ask?: (q: string) => void }) {
  const lanes = BUILDING_LANES.find((l) => l.key === lane) ?? { key: lane, label: msg.pl_lane_records(), group: "", source: msg.pl_lane_source_city() };
  // Bedbugs count the apartments owners reported infested, as the building verdict does: a filing is
  // a yearly report made whether or not any were found, so a count of filings reads as infestations.
  const units = lane === "bedbug";
  // The lane's own label is the agency's English name; other languages read the building page's plain name.
  const meta = units ? { ...lanes, label: msg.pl_lane_bedbug_units() } : getLocale() === "en" ? lanes : { ...lanes, label: plainLane(lane, lanes.label) };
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
  const here = typed ? addressWords(typed) : d?.a ? titleCase(d.a) : msg.pl_lot({ bbl: formatBbl(bbl) });
  useLotRing(boot, bbl, d !== undefined ? `${meta.label}: ${here}` : undefined);
  const homes = d?.units && d.units > 0 ? d.units : undefined;
  const mine = d && homes ? per100(d.total, homes) : undefined;
  // A lot alone on its tax block (a whole development, a tower) has no block to set it against.
  const alone = !!d && (d.blockLots === 0 || d.blockUnits === 0);
  const theirs = d && !alone ? per100(d.block.reduce((a, b) => a + b, 0), d.blockUnits) : undefined;
  // How this building's rate sits against the rest of the block, when both are known.
  const than = mine != null && theirs != null ? (theirs === 0 ? (mine > 0 ? "none" : "") : mine > theirs * 1.5 ? "times" : mine < theirs / 1.5 ? "fewer" : "about") : "";
  const first = d?.years[0];
  const total = (): string => {
    const v = { n: count(d!.total), what, here, first: String(first), month: monthName(d!.last) };
    if (mine == null) return msg.pl_lane_total(v);
    const w = { ...v, rate: rate(mine) };
    if (than === "none") return msg.pl_lane_total_block_none(w);
    if (than === "times") return msg.pl_lane_total_times({ ...w, times: rate(mine / theirs!) });
    if (than === "fewer") return msg.pl_lane_total_fewer(w);
    if (than === "about") return msg.pl_lane_total_about(w);
    return msg.pl_lane_total_rate(w);
  };
  const records = meta.group === "Housing code" ? msg.pl_lane_records_hpd() : msg.pl_lane_records_city();
  return (
    <Answer
      label={meta.label}
      kick={d ? msg.pl_lane_kick_years({ what, first: String(first), last: String(d.years[d.years.length - 1]) }) : msg.pl_lane_kick({ what })}
      headline={d ? (
        d.total ? total()
        : theirs ? msg.pl_lane_none_block({ what, here, first: String(first), rate: rate(theirs) }) : msg.pl_lane_none({ what, here, first: String(first) })
      ) : msg.pl_lane_at({ label: meta.label, here })}
      lede={d === undefined ? msg.pl_lane_loading() : d === null ? msg.pl_block_missing()
        : alone
          ? homes ? msg.pl_lane_lede_alone_homes({ what, first: String(first), records, source: meta.source, homes: count(homes) }) : msg.pl_lane_lede_alone({ what, first: String(first), records, source: meta.source })
          : homes ? msg.pl_lane_lede_block_homes({ what, first: String(first), records, source: meta.source, lots: count(d.blockLots), units: count(d.blockUnits), homes: count(homes) })
          : msg.pl_lane_lede_block({ what, first: String(first), records, source: meta.source, lots: count(d.blockLots), units: count(d.blockUnits) })}
      note={d ? [msg.pl_lane_note(), lane === "evict" ? msg.pl_lane_note_evict() : "", units ? msg.pl_lane_note_bedbug() : ""].filter(Boolean).join(" ") : undefined}
      next={ask ? [...(rentsHomes(d ? (d.units ?? undefined) : undefined) ? [{ label: msg.pl_next_good_building(), go: () => ask("is this a good building to rent in") }] : []), { label: msg.pl_next_landlord_violations(), go: () => ask("does this landlord have a lot of violations") }] : undefined}
    >
      {d ? (
        <>
          {homes && d.total ? <p {...stylex.props(s.big)}>{theirs != null
            ? <Rich parts={(msg.pl_lane_big_block).parts({ rate: rate(mine!), block: rate(theirs) })} tags={BIG} />
            : <Rich parts={(msg.pl_lane_big).parts({ rate: rate(mine!) })} tags={BIG} />}</p> : null}
          <a href={localHref(laneHref(bbl, lane))} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
            <span {...stylex.props(s.who)}><span {...stylex.props(s.name, s.strong)}>{msg.pl_lane_by_year()}</span><span {...stylex.props(s.sub)}>{msg.pl_lane_open_records()}</span></span>
            <Spark values={d.here} typical={homes && d.blockUnits ? d.block.map((v) => (v * homes) / d.blockUnits) : undefined} w={56} />
            <span {...stylex.props(s.cell)}><span {...stylex.props(s.val, s.strong)}>{count(d.total)}</span><span {...stylex.props(s.sub, st.end)}>{msg.pl_lane_in_all()}</span></span>
          </a>
          <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: alone ? COLS_ALONE : COLS }}><span /><span {...stylex.props(s.hcol)}>{msg.pl_col_here()}</span>{alone ? null : <span {...stylex.props(s.hcol)}>{msg.pl_col_block()}</span>}</div>
          <ol {...stylex.props(s.rows)}>
            {d.years.map((y, i) => ({ y, n: d.here[i]!, b: d.block[i]!, none: d.filed?.[i] === 0 })).filter((r, i, all) => all.slice(0, i + 1).some((x) => x.n > 0 || x.b > 0)).reverse().map((r) => (
              <li key={r.y}>
                <span {...stylex.props(s.row)} style={{ gridTemplateColumns: alone ? COLS_ALONE : COLS }}>
                  <span {...stylex.props(s.who)}><span {...stylex.props(s.name, r.n > 0 && s.strong)}>{r.y}</span><span {...stylex.props(s.sub)}>{alone
                    ? r.none ? msg.pl_lane_row_none() : msg.pl_lane_row_here({ n: count(r.n) })
                    : r.none ? msg.pl_lane_row_none_block({ b: count(r.b) }) : msg.pl_lane_row_here_block({ n: count(r.n), b: count(r.b) })}</span></span>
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

// The big figure inside a message ({#big}…{/big}).
const BIG = { big: (c: ReactNode) => <span {...stylex.props(s.bigV)}>{c}</span> };
