// "Has this building had heat complaints in winter?" (usefulness Q5): the building's HPD heat and hot
// water complaints in each heat season (October 1 to May 31, when the housing code requires heat),
// the months they came in, and the same per home for the other apartment buildings on its block.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema";
import { blockOf, formatBbl, monthIndex, monthOf, type BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { HEAT_CAT, heatSeasons, seasonName, seasonOf } from "../../lib/heatSeason";
import { medianOf } from "../../lib/gentrify";
import { pageLoad } from "../../lib/pageLoad";
import { pubJson } from "../../lib/pub";
import { Answer, s } from "./Answer";
import { titleCase } from "./failing";
import { Spark } from "./Spark";
import { laneHref } from "../dossier/links";
import { useLotRing } from "./lotRing";

const SEASONS = 7;
const COLS = "minmax(0,1fr) 72px";
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const per100 = (n: number, u: number) => (n * 100) / u;

export function HeatSeason({ bbl, boot, ask }: { bbl: string; boot: Boot; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "buildings");
    const block = m?.files?.lots ? await pubJson<BlockFile>(`${m.files.lots}${blockOf(bbl)}.json`).catch(() => null) : null;
    const lot = block?.lots[bbl];
    if (!block || !lot) return null;
    // Without the category the lane can't tell heat from a leak; say so rather than count every complaint.
    const categorized = Object.values(block.lots).some((l) => Object.keys(l.e).some((k) => k.startsWith("hpdcomp:")));
    const now = new Date();
    const last = monthIndex(now.getFullYear(), now.getMonth() + 1);
    const open = seasonOf(last) != null;
    const first = (seasonOf(last) ?? monthOf(last).year - 1) - (SEASONS - 1);
    const h = heatSeasons(lot.e[HEAT_CAT], first, last);
    // The last full season, per 100 homes, for the other apartment buildings on the block.
    const full = h.seasons[h.seasons.length - (open ? 2 : 1)];
    const rates = (b: BlockFile) => (full ? Object.entries(b.lots).filter(([k, l]) => k !== bbl && (l.u ?? 0) >= 3).map(([, l]) => {
      const x = heatSeasons(l.e[HEAT_CAT], full.start, monthIndex(full.start + 1, 5)).seasons[0]!;
      return per100(x.n, l.u!);
    }) : []);
    let others = rates(block);
    // A complex that is its own block (Stuyvesant Town is one lot on a superblock) has nobody on the block
    // to set it against: the blocks numbered next to it, which the city numbers along the street (QA-232).
    const nearby = others.length < 3 && full;
    if (nearby) {
      const b0 = blockOf(bbl), n = Number(b0.slice(1));
      const ids = [-3, -2, -1, 1, 2, 3].map((k) => n + k).filter((x) => x > 0).map((x) => `${b0[0]}${String(x).padStart(5, "0")}`);
      const near = await Promise.all(ids.map((id) => pubJson<BlockFile>(`${m!.files!.lots}${id}.json`).catch(() => null)));
      others = [...others, ...near.flatMap((x) => (x ? rates(x) : []))];
    }
    return { ...h, open, categorized, address: lot.a, units: lot.u, full, others: others.length >= 3 ? medianOf(others) : undefined, nOthers: others.length, nearby: !!nearby };
  }, [bbl]).data;
  const here = d?.address ? titleCase(d.address) : `lot ${formatBbl(bbl)}`;
  useLotRing(boot, bbl, d !== undefined ? `Heat and hot water: ${here}` : undefined);
  const cur = d?.open ? d.seasons[d.seasons.length - 1] : undefined;
  const total = d?.seasons.reduce((a, x) => a + x.n, 0) ?? 0;
  const worst = d?.seasons.reduce((a, x) => (x.n > a.n ? x : a), d.seasons[0]!);
  const months = (ms: number[]) => [...new Set(ms.map((m) => monthOf(m).month))].sort((a, b) => ((a + 2) % 12) - ((b + 2) % 12)).map((x) => MON[x - 1]).join(", ");
  return (
    <Answer
      label="Heat complaints in winter"
      kick={`Records · HPD heat and hot water complaints · ${d ? `${d.seasons.length} heat seasons` : "the building"}`}
      headline={d ? (!d.categorized ? `Heat complaints at ${here}`
        : total === 0 ? <>No heat or hot water complaints to HPD at {here} in the last {d.seasons.length} heat seasons.</>
        // "Is this common?" first, as a rate against the typical building, so the counts below read against it (QA-232).
        : d.full && d.units && d.others != null ? (() => {
          const mine = per100(d.full.n, d.units), r = d.others > 0 ? mine / d.others : mine > 0 ? Infinity : 1;
          const cmp = r >= 1.25 ? "more than" : r <= 0.8 ? "fewer than" : "about the same as";
          return <>In {seasonName(d.full.start)}, {here} had {mine.toFixed(1)} heat or hot water complaints per 100 homes, {cmp} the typical apartment building {d.nearby ? "on the blocks around it" : "on its block"} ({d.others.toFixed(1)}).</>;
        })()
        : <>{here} had {count(total)} heat or hot water {total === 1 ? "complaint" : "complaints"} to HPD over the last {d.seasons.length} heat seasons{worst && worst.n ? `, most in ${seasonName(worst.start)} (${count(worst.n)})` : ""}{cur ? `; ${count(cur.n)} so far this season` : ""}.</>)
        : `Heat complaints at ${here}`}
      lede={d === undefined ? "Reading the building's complaints…" : d === null ? "The building records for this lot aren't published yet."
        : !d.categorized ? "HPD complaints are counted for this building, but the published records don't yet say which were about heat, so this can't separate them. The building page shows all its HPD complaints by month."
        : <>Complaints to HPD about heat or hot water in each heat season, October 1 to May 31, when landlords must keep apartments at 68°F by day and 62°F at night{d.full && d.units && d.others == null ? `. Per 100 homes in ${seasonName(d.full.start)}, this building had ${per100(d.full.n, d.units).toFixed(1)}` : ""}{d.others != null ? `. The typical building is the middle of ${d.nOthers} apartment buildings ${d.nearby ? "on the blocks around it" : "on its block"}` : ""}. In all, {count(total)} {total === 1 ? "complaint" : "complaints"} over the last {d.seasons.length} heat seasons{cur ? `, ${count(cur.n)} so far this season` : ""}.</>}
      note={d?.categorized ? `A complaint is one call about one apartment: a building-wide outage can bring dozens, and a tenant who calls every cold night counts each time. ${d.summer ? `${count(d.summer)} more came outside the season, mostly about hot water.` : ""} No heat or hot water now: report it to 311 (call or online). HPD can inspect and issue violations, and when the owner doesn't fix it, make emergency repairs and bill the owner.` : undefined}
      next={[
        // "Is this common?" for a building with no others on its block to set it against (Stuy Town is one
        // lot on a superblock): the home report ranks its heat complaints among every building (QA-232).
        { label: "How it compares with other buildings", go: () => pageLoad(`/compare?${new URLSearchParams({ e: `lot:${bbl}` })}`) },
        ...(ask ? [{ label: "Is this a good building to rent in?", go: () => ask("is this a good building to rent in") }, { label: "Who owns this building?", go: () => ask("who owns this building") }] : []),
      ]}
    >
      {d?.categorized ? (
        <>
          <p {...stylex.props(s.big)}><span {...stylex.props(s.bigV)}>{count(total)}</span> in {d.seasons.length} seasons <Spark values={d.seasons.map((x) => x.n)} w={96} h={20} /></p>
          <ol {...stylex.props(s.rows)}>
            {d.seasons.slice().reverse().map((x, i) => (
              <li key={x.start}>
                <a href={laneHref(bbl, "hpdcomp")} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
                  <span {...stylex.props(s.who)}>
                    <span {...stylex.props(s.name, x === worst && x.n > 0 && s.strong)}>{seasonName(x.start)}{i === 0 && d.open ? " (so far)" : ""}</span>
                    <span {...stylex.props(s.sub)}>{x.n ? months(x.months) : "none"}</span>
                  </span>
                  <span {...stylex.props(s.val, x === worst && x.n > 0 && s.strong)}>{count(x.n)}</span>
                </a>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </Answer>
  );
}
