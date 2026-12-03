// "Is 1 Stuyvesant Oval a good building to rent in?" (QA-74): the call in plain words first ("Mostly
// yes", "Mixed", "Think twice"), with its reasons; then each tenant-facing record, the building's own
// count with its comparison per home against the rest of the tax block in words, the rates folded away (lib/buildingVerdict), the owner, and what records can't say.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema";
import { blockOf, formatBbl, type BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "../../lib/boot";
import { networkOfLot } from "../../lib/building";
import { LANE_WORDS, reasons, VERDICT_WORDS, verdictOf, versusWords, type LaneRead, type PeerFile } from "../../lib/buildingVerdict";
import { useAnswerMap } from "../../lib/answerPaint";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { Answer, s } from "./Answer";
import { titleCase } from "./failing";
import { addressesIn, namedBuilding } from "../../lib/addresses";
import { addressWords } from "../../lib/addressWords";
import { Spark } from "./Spark";
import { laneHref } from "../dossier/links";
import { localHref } from "../../lib/i18n";
import { intlLocale } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

const YEARS = 3;
const COLS = "minmax(0,1fr) 64px 64px";
// One number per row, the building's own count, so nobody has to work out which column is which (QA-105).
const ONE = "minmax(0,1fr) auto";
const st = stylex.create({
  end: { textAlign: "end" },
  wrap: { whiteSpace: "normal" },
  more: { cursor: "pointer", listStylePosition: "inside" },
});
const rate = (v: number | null) =>
  v == null
    ? "–"
    : v === 0
      ? "0"
      : v < 1
        ? v.toFixed(2)
        : v < 10
          ? v.toFixed(1)
          : Math.round(v).toLocaleString(intlLocale());
const BORO = ["", "Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"];
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

export function BuildingVerdict({ bbl, q = "", boot, ask }: { bbl: string; q?: string; boot: Boot; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "buildings");
    const block = m?.files?.lots
      ? await pubJson<BlockFile>(`${m.files.lots}${blockOf(bbl)}.json`).catch(() => null)
      : null;
    if (!block) return null;
    const to = new Date().getFullYear();
    // A big complex alone on its block reads against buildings its size in its borough (QA-126).
    const peers = m?.files?.peers ? await pubJson<PeerFile>(m.files.peers).catch(() => null) : null;
    const v = verdictOf(block.lots, bbl, to - (YEARS - 1), to, peers);
    if (!v) return null;
    const owner = boot.root.datasets.owners ? await networkOfLot(boot, bbl).catch(() => undefined) : undefined;
    const lot = block.lots[bbl];
    return { v, owner, at: lot?.lon != null && lot.lat != null ? ([lot.lon, lot.lat] as const) : undefined };
  }, [bbl]).data;
  const v = d?.v;
  // Named as asked (QA-104): "350 5th Ave" resolved to a lot the city lists as "338 5 AVENUE".
  // As asked: "1 City Point", not the lot's "138 Willoughby Street" (QA-84).
  const typed = addressesIn(q, 1)[0] ?? namedBuilding(q);
  const here = typed ? addressWords(typed) : v?.address ? addressWords(titleCase(v.address)) : msg.pl_lot({ bbl: formatBbl(bbl) });
  const noHomes = v?.call === "thin" && !v.units;
  // The map goes to the building (QA-86): one ring on it, rent grayed under it, the legend naming it.
  useAnswerMap(d?.at ? { kind: "points", points: [[d.at[0], d.at[1], 1]], title: msg.pl_bv_map_title({ here }), unit: msg.pl_bv_map_unit() } : null, [d, here, bbl]);
  return (
    <Answer
      label={msg.pl_bv_label()}
      kick={v ? msg.pl_bv_kick_years({ here, boro: BORO[+bbl[0]!] ?? "NYC", from: String(v.years[0]), to: String(v.years.at(-1)) }) : `${here}, ${BORO[+bbl[0]!] ?? "NYC"}`}
      headline={
        v
          ? noHomes
            ? msg.pl_bv_no_homes({ here, boro: BORO[+bbl[0]!] ?? "NYC" })
            : msg.pl_bv_headline({ verdict: VERDICT_WORDS[v.call], here, boro: BORO[+bbl[0]!] ?? "NYC", reasons: reasons(v) })
          : msg.pl_bv_question({ here })
      }
      lede={
        d === undefined
          ? msg.pl_lane_loading()
          : d === null
            ? msg.pl_bv_missing()
            : (() => {
                const x = v!;
                const base = { years: String(YEARS), units: count(x.units ?? 0), peers: x.peers ?? "", lots: count(x.blockLots), homes: count(x.blockHomes) };
                const first = x.peers
                  ? x.units ? msg.pl_bv_lede_peers_units(base) : msg.pl_bv_lede_peers(base)
                  : x.units ? msg.pl_bv_lede_block_units(base) : msg.pl_bv_lede_block(base);
                return [
                  first,
                  x.peers ? msg.pl_bv_counts_peers() : msg.pl_bv_counts_block(),
                  d.owner ? msg.pl_bv_owner({ name: titleCase(d.owner.name) }) : "",
                ]
                  .filter(Boolean)
                  .join(" ");
              })()
      }
      note={v ? msg.pl_bv_note() : undefined}
      next={
        ask
          ? [
              ...(d?.owner
                ? [
                    {
                      label: msg.pl_next_landlord_violations(),
                      go: () => ask("does this landlord have a lot of violations"),
                    },
                  ]
                : []),
              {
                label: msg.pl_bv_next_heat(),
                go: () => ask("has this building had heat complaints in winter"),
              },
              { label: msg.pl_bv_next_stabilized(), go: () => ask("is this building rent stabilized") },
            ]
          : undefined
      }
    >
      {v ? (
        <>
          <ol {...stylex.props(s.rows)} aria-label={msg.pl_bv_records_aria({ years: String(YEARS) })}>
            {v.lanes.map((l) => (
              <LaneRow key={l.lane} l={l} bbl={bbl} units={v.units} />
            ))}
          </ol>
          <details>
            <summary {...stylex.props(s.sub, st.more)}>{v.peers ? msg.pl_bv_per100_peers() : msg.pl_bv_per100_block()}</summary>
            <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: COLS }}>
              <span />
              <span {...stylex.props(s.hcol, st.end)}>{msg.pl_col_here()}</span>
              <span {...stylex.props(s.hcol, st.end)}>{v.peers ? msg.pl_bv_col_size() : msg.pl_col_block()}</span>
            </div>
            <ol {...stylex.props(s.rows)} aria-label={msg.pl_bv_per100_aria()}>
              {v.lanes.map((l) => (
                <li key={l.lane} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
                  <span {...stylex.props(s.name)}>{cap(LANE_WORDS[l.lane])}</span>
                  <span {...stylex.props(s.val)}>{rate(l.per100)}</span>
                  <span {...stylex.props(s.val)}>{rate(l.block100)}</span>
                </li>
              ))}
            </ol>
          </details>
          {/* The address as asked goes along (?a=), so the page is titled as this link names it (QA-88). */}
          <a href={localHref(`/b/${bbl}${typed ? `?${new URLSearchParams({ a: typed })}` : ""}`)} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: "minmax(0,1fr)" }}>
            <span {...stylex.props(s.who)}>
              <span {...stylex.props(s.name, s.strong)}>{msg.pl_bv_every({ here })}</span>
              <span {...stylex.props(s.sub)}>{msg.pl_bv_open_page()}</span>
            </span>
          </a>
        </>
      ) : null}
    </Answer>
  );
}

function LaneRow({
  l,
  bbl,
  units,
}: {
  l: LaneRead;
  bbl: string;
  units: number | null;
}) {
  return (
    <li>
      <a
        href={localHref(laneHref(bbl, l.lane.split(".")[0]))}
        {...stylex.props(s.row, s.anchor)}
        style={{ gridTemplateColumns: ONE }}
      >
        <span {...stylex.props(s.who)}>
          <span {...stylex.props(s.name, l.side === "worse" && s.strong)}>{cap(LANE_WORDS[l.lane])}</span>
          <span {...stylex.props(s.sub, st.wrap)}>{versusWords(l)}</span>
        </span>
        <span {...stylex.props(s.cell)}>
          <span {...stylex.props(s.val, l.side === "worse" && s.strong)}>{count(l.n)}</span>
          {units && l.cmpHomes ? (
            <Spark values={l.byYear} typical={l.blockByYear.map((n) => (n * units) / l.cmpHomes)} w={56} />
          ) : null}
        </span>
      </a>
    </li>
  );
}
