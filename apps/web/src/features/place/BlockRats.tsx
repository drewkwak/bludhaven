// "Are there rats on this street?" (usefulness Q12): the Health Department's rodent inspections on
// the building's tax block over the last three years: the building's own, then every other lot
// inspected, those where rats were found first and nearest first, each opening that lot's records.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema";
import { blockOf, formatBbl, monthIndex, type BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "../../lib/boot";
import { blockRats, type RatRow } from "../../lib/blockRats";
import { monthName } from "../../lib/blockWork";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { Answer, s } from "./Answer";
import { titleCase } from "./failing";
import { laneHref } from "../dossier/links";
import { useLotRing } from "./lotRing";

const MONTHS = 36;
const COLS = "minmax(0,1fr) 52px 44px";
const st = stylex.create({ end: { textAlign: "end" }, h: { margin: "14px 0 4px" } });
const addr = (r: Pick<RatRow, "a" | "bbl">) => (r.a ? titleCase(r.a) : `Lot ${formatBbl(r.bbl)}`);
const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;
const away = (m: number | null) => (m == null ? "on the block" : `${Math.round(m / 5) * 5} m away`);

export function BlockRats({ bbl, boot, ask }: { bbl: string; boot: Boot; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "buildings");
    if (!m?.files?.lots) return null;
    const block = await pubJson<BlockFile>(`${m.files.lots}${blockOf(bbl)}.json`).catch(() => null);
    if (!block) return null;
    const now = new Date();
    const to = monthIndex(now.getFullYear(), now.getMonth() + 1);
    return blockRats(block.lots, bbl, to - (MONTHS - 1), to);
  }, [bbl]).data;
  const here = d?.here?.a ? titleCase(d.here.a) : `lot ${formatBbl(bbl)}`;
  useLotRing(boot, bbl, d !== undefined ? `Rats on the block: ${here}` : undefined);
  const block = Number(bbl.slice(1, 6));
  const others = d?.rows.filter((r) => r.rats > 0) ?? [];
  const mine = d?.here && d.here.rats > 0 ? d.here : undefined;
  const headline = !d ? `Rats around ${here}`
    : mine ? <>Rats were found at {here} {mine.rats === 1 ? "once" : `${count(mine.rats)} times`} in the last three years, the latest in {monthName(mine.lastRats)}{others.length ? `; ${plural(others.length, "other lot", "other lots")} on the block had rats too` : ""}.</>
    : others.length ? <>No rats found at {here}, but {plural(others.length, "lot", "lots")} on the block had rats in the last three years, the nearest {addr(others[0]!)}, {away(others[0]!.m)}, in {monthName(others[0]!.lastRats)}.</>
    : d.inspected ? <>No rats found on block {block} in the last three years: {plural(d.inspected, "lot was", "lots were")} inspected, {d.here?.inspections ? `${here} among them` : `not ${here}`}.</>
    : <>No rodent inspection on block {block} in the last three years, around {here}.</>;
  return (
    <Answer
      label="Rats on this block"
      kick={`Records · Health Department rodent inspections · block ${block}`}
      headline={headline}
      lede={d === undefined ? "Reading the block's inspections…" : d === null ? "The building records for this block aren't published yet."
        : <>Every Health Department rodent inspection (initial and compliance) on the tax block in the last {MONTHS} months, from {monthName(d.from)}: how many were made and how many found active rat signs. {plural(d.lots, "lot", "lots")} on the block, {count(d.inspected)} inspected, {count(d.withRats)} with rats. Lots with rats come first, nearest first.</>}
      note={d ? "Inspections follow complaints and the city's rat mitigation zones, so a block nobody called about can go uninspected: no inspection is not the same as no rats. A tax block is the lots between four streets; the far side of the street is another block. Baiting and cleanups are not counted." : undefined}
      next={ask ? [{ label: "Is this a good building to rent in?", go: () => ask("is this a good building to rent in") }, { label: "Construction on this block", go: () => ask("is there construction planned next door") }] : undefined}
    >
      {d ? (
        <>
          {d.here ? (
            <a href={laneHref(bbl, "rodent")} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
              <span {...stylex.props(s.who)}><span {...stylex.props(s.name, s.strong)}>{here}</span><span {...stylex.props(s.sub)}>{d.here.lastRats >= 0 ? `this building · rats ${monthName(d.here.lastRats)}` : d.here.last >= 0 ? `checked ${monthName(d.here.last)}` : "this building · never checked"}</span></span>
              <span {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>{count(d.here.inspections)}</span><span {...stylex.props(s.sub, st.end)}>checks</span></span>
              <span {...stylex.props(s.cell)}><span {...stylex.props(s.val, d.here.rats > 0 && s.strong)}>{count(d.here.rats)}</span><span {...stylex.props(s.sub, st.end)}>rats</span></span>
            </a>
          ) : null}
          {d.rows.length ? (
            <>
              <p {...stylex.props(s.kick, st.h)}>On the block</p>
              <ol {...stylex.props(s.rows)}>
                {d.rows.slice(0, 12).map((r) => (
                  <li key={r.bbl}>
                    <a href={laneHref(r.bbl, "rodent")} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
                      <span {...stylex.props(s.who)}>
                        <span {...stylex.props(s.name, r.rats > 0 && s.strong)}>{addr(r)}</span>
                        <span {...stylex.props(s.sub)}>{away(r.m)} · {r.rats > 0 ? `rats ${monthName(r.lastRats)}` : `checked ${monthName(r.last)}`}</span>
                      </span>
                      <span {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>{count(r.inspections)}</span><span {...stylex.props(s.sub, st.end)}>checks</span></span>
                      <span {...stylex.props(s.cell)}><span {...stylex.props(s.val, r.rats > 0 && s.strong)}>{count(r.rats)}</span><span {...stylex.props(s.sub, st.end)}>rats</span></span>
                    </a>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
        </>
      ) : null}
    </Answer>
  );
}
