// "Has this building had heat complaints in winter?" (usefulness Q5): the building's HPD heat and hot
// water complaints in each heat season (October 1 to May 31, when the housing code requires heat),
// the months they came in, and the same per home for the other apartment buildings on its block.
import * as stylex from "@stylexjs/stylex";
import { askedBuilding } from "../../lib/askedBuilding";
import { count } from "@bludhaven/schema";
import { blockOf, formatBbl, monthIndex, monthOf, type BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { HEAT_CAT, heatSeasons, seasonName, seasonOf } from "../../lib/heatSeason";
import { median } from "../../lib/math";
import { pubJson } from "../../lib/pub";
import { Answer, s } from "./Answer";
import { titleCase } from "./failing";
import { Spark } from "./Spark";
import { laneHref } from "../dossier/links";
import { useLotRing } from "./lotRing";
import { intlLocale, localHref } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";
import { Rich } from "../../lib/rich";
import type { ReactNode } from "react";
import { openPage } from "../../lib/instantLinks";
import { rentsHomes, useLotHomes } from "./lotHomes";
import { listSep } from "../../lib/andList";

const SEASONS = 7;
const COLS = "minmax(0,1fr) 72px";
/** "Jan", "Feb", … in the page's language. */
const mon = (month: number) => new Date(Date.UTC(2000, month - 1, 15)).toLocaleString(intlLocale(), { month: "short", timeZone: "UTC" });
const per100 = (n: number, u: number) => (n * 100) / u;

export function HeatSeason({ bbl, q, boot, ask }: { bbl: string; q?: string; boot: Boot; ask?: (q: string) => void }) {
  const homes = useLotHomes(boot, bbl);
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
    // Widened in steps until there are enough to compare with: a superblock's neighbors can be a
    // highway, a park or offices.
    if (nearby) {
      const b0 = blockOf(bbl), n = Number(b0.slice(1));
      let done = 0;
      for (const reach of [3, 10, 25]) {
        const ks = Array.from({ length: reach - done }, (_, i) => done + i + 1).flatMap((k) => [-k, k]);
        const ids = ks.map((k) => n + k).filter((x) => x > 0).map((x) => `${b0[0]}${String(x).padStart(5, "0")}`);
        const near = await Promise.all(ids.map((id) => pubJson<BlockFile>(`${m!.files!.lots}${id}.json`).catch(() => null)));
        others = [...others, ...near.flatMap((x) => (x ? rates(x) : []))];
        done = reach;
        if (others.length >= 3) break;
      }
    }
    return { ...h, open, categorized, address: lot.a, units: lot.u, full, others: others.length >= 3 ? median(others) : undefined, nOthers: others.length, nearby: !!nearby };
  }, [bbl]).data;
  const here = askedBuilding(q) ?? (d?.address ? titleCase(d.address) : msg.pl_lot({ bbl: formatBbl(bbl) }));
  useLotRing(boot, bbl, d !== undefined ? msg.pl_heat_ring({ here }) : undefined);
  const cur = d?.open ? d.seasons[d.seasons.length - 1] : undefined;
  const total = d?.seasons.reduce((a, x) => a + x.n, 0) ?? 0;
  const worst = d?.seasons.reduce((a, x) => (x.n > a.n ? x : a), d.seasons[0]!);
  const months = (ms: number[]) => [...new Set(ms.map((m) => monthOf(m).month))].sort((a, b) => ((a + 2) % 12) - ((b + 2) % 12)).map(mon).join(listSep());
  return (
    <Answer
      label={msg.pl_heat_label()}
      kick={d ? msg.pl_heat_kick_seasons({ n: String(d.seasons.length) }) : msg.pl_heat_kick()}
      headline={d ? (!d.categorized ? msg.pl_heat_at({ here })
        : total === 0 ? msg.pl_heat_none({ here, seasons: String(d.seasons.length) })
        // "Is this common?" first, as a rate against the typical building, so the counts below read against it (QA-232).
        : d.full && d.units && d.others != null ? (() => {
          const mine = per100(d.full.n, d.units), r = d.others > 0 ? mine / d.others : mine > 0 ? Infinity : 1;
          const v = { season: seasonName(d.full.start), here, rate: mine.toFixed(1), typical: d.nearby ? msg.pl_heat_typical_nearby() : msg.pl_heat_typical_block(), others: d.others.toFixed(1) };
          const line = r >= 1.25 ? msg.pl_heat_cmp_more(v) : r <= 0.8 ? msg.pl_heat_cmp_fewer(v) : msg.pl_heat_cmp_same(v);
          // A season under way leads: "this winter" is the one people ask about (QA r41).
          return cur ? `${msg.pl_heat_so_far_lead({ n: count(cur.n), season: seasonName(cur.start) })} ${line}` : line;
        })()
        : (() => {
          const v = { count: total, n: count(total), here, seasons: String(d.seasons.length), worst: worst ? seasonName(worst.start) : "", k: worst ? count(worst.n) : "", cur: cur ? count(cur.n) : "" };
          const most = !!(worst && worst.n);
          return most ? (cur ? msg.pl_heat_total_most_cur(v) : msg.pl_heat_total_most(v)) : cur ? msg.pl_heat_total_cur(v) : msg.pl_heat_total(v);
        })())
        : msg.pl_heat_at({ here })}
      lede={d === undefined ? msg.pl_heat_loading() : d === null ? msg.pl_lot_missing()
        : !d.categorized ? msg.pl_heat_uncategorized()
        : [
          msg.pl_heat_lede(),
          d.full && d.units && d.others == null ? msg.pl_heat_lede_rate({ season: seasonName(d.full.start), rate: per100(d.full.n, d.units).toFixed(1) }) : "",
          (cur ? msg.pl_heat_lede_all_cur : msg.pl_heat_lede_all)({ count: total, n: count(total), seasons: String(d.seasons.length), cur: cur ? count(cur.n) : "" }),
        ].filter(Boolean).join(" ")}
      note={d?.categorized ? [msg.pl_heat_note(), d.summer ? msg.pl_heat_note_summer({ n: count(d.summer) }) : "", msg.pl_heat_note_call()].filter(Boolean).join(" ") : undefined}
      next={[
        // "Is this common?" for a building with no others on its block to set it against (Stuy Town is one
        // lot on a superblock): the home report ranks its heat complaints among every building (QA-232).
        { label: msg.pl_heat_next_compare(), go: () => openPage(`/compare?${new URLSearchParams({ e: `lot:${bbl}` })}`) },
        ...(ask ? [...(rentsHomes(homes) ? [{ label: msg.pl_next_good_building(), go: () => ask("is this a good building to rent in") }] : []), { label: msg.pl_next_who_owns(), go: () => ask("who owns this building") }] : []),
      ]}
    >
      {d?.categorized ? (
        <>
          <p {...stylex.props(s.big)}>{<Rich parts={(msg.pl_heat_big).parts({ n: count(total), seasons: String(d.seasons.length) })} tags={BIG} />} <Spark values={d.seasons.map((x) => x.n)} w={96} h={20} /></p>
          <ol {...stylex.props(s.rows)}>
            {d.seasons.slice().reverse().map((x, i) => (
              <li key={x.start}>
                <a href={localHref(laneHref(bbl, "hpdcomp"))} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
                  <span {...stylex.props(s.who)}>
                    <span {...stylex.props(s.name, x === worst && x.n > 0 && s.strong)}>{i === 0 && d.open ? msg.pl_heat_season_so_far({ season: seasonName(x.start) }) : seasonName(x.start)}</span>
                    <span {...stylex.props(s.sub)}>{x.n ? months(x.months) : msg.pl_heat_none_short()}</span>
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

// The big figure inside a message ({#big}…{/big}).
const BIG = { big: (c: ReactNode) => <span {...stylex.props(s.bigV)}>{c}</span> };
