// "Is 1 Stuyvesant Oval a good building to rent in?" (QA-74): the call in plain words first ("Mostly
// yes", "Mixed", "Think twice"), with its reasons; then each tenant-facing record, the building's own
// count with its comparison per home against the rest of the tax block in words, the rates folded away (lib/buildingVerdict), the owner, and what records can't say.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema";
import { blockOf, formatBbl, type BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "../../lib/boot";
import { networkOfLot } from "../../lib/building";
import { LANE_WORDS, nearbyBlocks, reasons, VERDICT_WORDS, verdictOf, versusWords, type LaneRead, type Scope } from "../../lib/buildingVerdict";
import { useAnswerMap } from "../../lib/answerPaint";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { Answer, s } from "./Answer";
import { titleCase } from "./failing";
import { addressesIn, namedBuilding } from "../../lib/addresses";
import { addressWords } from "../../lib/addressWords";
import { Spark } from "./Spark";
import { laneHref } from "../dossier/links";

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
          : Math.round(v).toLocaleString("en-US");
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
    let v = verdictOf(block.lots, bbl, to - (YEARS - 1), to);
    if (!v) return null;
    // A building that is most of its block (Stuyvesant Town) has no neighbors there to compare with:
    // the blocks on either side join the comparison.
    if (v.call === "thin" && v.units) {
      const more = await Promise.all(nearbyBlocks(bbl).map((b) => pubJson<BlockFile>(`${m!.files!.lots}${b}.json`).catch(() => null)));
      const lots = Object.assign({}, ...more.map((f) => f?.lots ?? {}), block.lots);
      v = verdictOf(lots, bbl, to - (YEARS - 1), to, "nearby") ?? v;
    }
    const owner = boot.root.datasets.owners ? await networkOfLot(boot, bbl).catch(() => undefined) : undefined;
    const lot = block.lots[bbl];
    return { v, owner, at: lot?.lon != null && lot.lat != null ? ([lot.lon, lot.lat] as const) : undefined };
  }, [bbl]).data;
  const v = d?.v;
  // Named as asked (QA-104): "350 5th Ave" resolved to a lot the city lists as "338 5 AVENUE".
  // As asked: "1 City Point", not the lot's "138 Willoughby Street" (QA-84).
  const typed = addressesIn(q, 1)[0] ?? namedBuilding(q);
  const here = typed ? addressWords(typed) : v?.address ? addressWords(titleCase(v.address)) : `lot ${formatBbl(bbl)}`;
  const noHomes = v?.call === "thin" && !v.units;
  // The map goes to the building (QA-86): one ring on it, rent grayed under it, the legend naming it.
  useAnswerMap(d?.at ? { kind: "points", points: [[d.at[0], d.at[1], 1]], title: `Verdict: ${here}`, unit: "ringed on the map" } : null, [d, here, bbl]);
  return (
    <Answer
      label="Is it a good building to rent in"
      kick={`${here}, ${BORO[+bbl[0]!] ?? "NYC"}${v ? ` · city records ${v.years[0]}–${v.years.at(-1)}` : ""}`}
      headline={
        v ? (
          <>
            {noHomes
              ? <>No homes here: the city lists no homes at {here}, {BORO[+bbl[0]!] ?? "NYC"}, so there is nothing to judge as a rental.</>
              : <>{VERDICT_WORDS[v.call]}: {here}, {BORO[+bbl[0]!] ?? "NYC"}, has {reasons(v)}</>}
          </>
        ) : (
          `Is ${here} a good building to rent in?`
        )
      }
      lede={
        d === undefined ? (
          "Reading the building's records…"
        ) : d === null ? (
          "The building records for this block aren't published yet, so there is no verdict."
        ) : (
          <>
            Each number below is this building's count over {YEARS} years; the words beside it compare that per home
            {v!.units ? ` (it has ${count(v!.units)})` : ""} with the other {count(v!.blockLots)} buildings with homes
            {v!.scope === "nearby" ? " on its block and the blocks around it" : " on its tax block"} ({count(v!.blockHomes)} homes). A record counts against it only when it is at least half
            again their rate and more than a stray one or two.{" "}
            {d.owner ? <>Its owner's network, {titleCase(d.owner.name)}, is one question away.</> : null}
          </>
        )
      }
      note={
        v
          ? "Records are what tenants and inspectors filed, not how a building feels to live in: a quiet building with a careless landlord can have no records, and a well-run building with vocal tenants can have many. Rent, light, noise and the landlord's manner aren't in them. Visit, and ask current tenants. Sources: HPD housing-code violations and complaints, HPD housing litigation, owners' yearly bedbug filings to HPD, and city marshal evictions."
          : undefined
      }
      next={
        ask
          ? [
              ...(d?.owner
                ? [
                    {
                      label: "Does this landlord have a lot of violations?",
                      go: () => ask("does this landlord have a lot of violations"),
                    },
                  ]
                : []),
              {
                label: "Has it had heat complaints in winter?",
                go: () => ask("has this building had heat complaints in winter"),
              },
              { label: "Is it rent stabilized?", go: () => ask("is this building rent stabilized") },
            ]
          : undefined
      }
    >
      {v ? (
        <>
          <ol {...stylex.props(s.rows)} aria-label={`This building's records over ${YEARS} years, against ${v.scope === "nearby" ? "nearby buildings" : "its block"}`}>
            {v.lanes.map((l) => (
              <LaneRow key={l.lane} l={l} bbl={bbl} units={v.units} blockHomes={v.blockHomes} scope={v.scope} />
            ))}
          </ol>
          <details>
            <summary {...stylex.props(s.sub, st.more)}>Per 100 homes, here and {v.scope === "nearby" ? "nearby" : "on the block"}</summary>
            <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: COLS }}>
              <span />
              <span {...stylex.props(s.hcol, st.end)}>Here</span>
              <span {...stylex.props(s.hcol, st.end)}>{v.scope === "nearby" ? "Nearby" : "Block"}</span>
            </div>
            <ol {...stylex.props(s.rows)} aria-label="Per 100 homes, here and on the rest of the block">
              {v.lanes.map((l) => (
                <li key={l.lane} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
                  <span {...stylex.props(s.name)}>{cap(LANE_WORDS[l.lane])}</span>
                  <span {...stylex.props(s.val)}>{rate(l.per100)}</span>
                  <span {...stylex.props(s.val)}>{rate(l.block100)}</span>
                </li>
              ))}
            </ol>
          </details>
          <a href={`/b/${bbl}`} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: "minmax(0,1fr)" }}>
            <span {...stylex.props(s.who)}>
              <span {...stylex.props(s.name, s.strong)}>Every record for {here}</span>
              <span {...stylex.props(s.sub)}>open the building's page</span>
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
  blockHomes,
  scope,
}: {
  l: LaneRead;
  bbl: string;
  units: number | null;
  blockHomes: number;
  scope: Scope;
}) {
  return (
    <li>
      <a
        href={laneHref(bbl, l.lane.split(".")[0])}
        {...stylex.props(s.row, s.anchor)}
        style={{ gridTemplateColumns: ONE }}
      >
        <span {...stylex.props(s.who)}>
          <span {...stylex.props(s.name, l.side === "worse" && s.strong)}>{cap(LANE_WORDS[l.lane])}</span>
          <span {...stylex.props(s.sub, st.wrap)}>{versusWords(l, scope)}</span>
        </span>
        <span {...stylex.props(s.cell)}>
          <span {...stylex.props(s.val, l.side === "worse" && s.strong)}>{count(l.n)}</span>
          {units && blockHomes ? (
            <Spark values={l.byYear} typical={l.blockByYear.map((n) => (n * units) / blockHomes)} w={56} />
          ) : null}
        </span>
      </a>
    </li>
  );
}
