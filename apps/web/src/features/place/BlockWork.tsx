// "Is there construction planned next door?" (usefulness Q13): the lots on the building's tax block
// with DOB job filings (work someone has applied to do) or permits issued (work cleared to start) in
// the last two years, nearest first, each opening that lot's building page at its records.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema";
import { blockOf, formatBbl, monthIndex } from "@bludhaven/schema/building";
import type { BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "../../lib/boot";
import { blockWork, monthName, type WorkRow } from "../../lib/blockWork";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { Answer, s } from "./Answer";
import { titleCase } from "./failing";

const MONTHS = 24;
const NEXT_DOOR = 40;
const COLS = "minmax(0,1fr) 64px 64px";
const st = stylex.create({ end: { textAlign: "end" }, h: { margin: "14px 0 4px" } });
const addr = (r: Pick<WorkRow, "a" | "bbl">) => (r.a ? titleCase(r.a) : `Lot ${formatBbl(r.bbl)}`);
const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;
const away = (m: number | null) => (m == null ? "on the block" : m < NEXT_DOOR ? `next door, ${Math.round(m)} m` : `${Math.round(m / 5) * 5} m away`);

export function BlockWork({ bbl, boot, ask }: { bbl: string; boot: Boot; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "buildings");
    if (!m?.files?.lots) return null;
    const block = await pubJson<BlockFile>(`${m.files.lots}${blockOf(bbl)}.json`).catch(() => null);
    if (!block) return null;
    const now = new Date();
    const to = monthIndex(now.getFullYear(), now.getMonth() + 1);
    return blockWork(block.lots, bbl, to - (MONTHS - 1), to);
  }, [bbl]).data;
  const near = d?.rows.filter((r) => r.m != null && r.m < NEXT_DOOR) ?? [];
  const first = d?.rows[0];
  const here = d?.here ? addr(d.here) : `lot ${formatBbl(bbl)}`;
  const what = (r: WorkRow) => [r.filings ? plural(r.filings, "job filed", "jobs filed") : "", r.permits ? plural(r.permits, "permit issued", "permits issued") : ""].filter(Boolean).join(" and ");
  return (
    <Answer
      label="Construction on this block"
      kick={`Records · DOB filings and permits · block ${Number(bbl.slice(1, 6))}`}
      headline={d ? (
        near.length ? <>{plural(near.length, "lot next door has", "lots next door have")} work on file: {addr(near[0]!)} had {what(near[0]!)} in the last two years, the latest in {monthName(near[0]!.last)}.</>
        : first ? <>Nothing filed next door to {here} in the last two years; {plural(d.rows.length, "other lot", "other lots")} on the block {d.rows.length === 1 ? "has" : "have"} work on file, the nearest {addr(first)}, {away(first.m)}.</>
        : <>No job filed and no permit issued on block {Number(bbl.slice(1, 6))} in the last two years, around {here}.</>
      ) : `Construction around ${here}`}
      lede={d === undefined ? "Reading the block's building records…" : d === null ? "The building records for this block aren't published yet."
        : <>Each lot on the tax block with a DOB job filing (work someone has applied to do) or a permit issued (work cleared to start) in the last {MONTHS} months, nearest first, from {monthName(d.from)}, with the latest month beside. {plural(d.lots, "lot", "lots")} on the block; next door means a lot within {NEXT_DOOR} m of this one.</>}
      note={d ? "Counts are records, not projects: one job can carry several filings and permits, and a permit for a boiler or a sign counts the same as one for a new floor. What each job is, and lots across the street, are not in this view yet. Open a lot for its records." : undefined}
      next={ask ? [{ label: "Rats on this block", go: () => ask("are there rats on this street") }, { label: "Is this a good building to rent in?", go: () => ask("is this a good building to rent in") }] : undefined}
    >
      {d ? (
        <>
          {d.here ? (
            <a href={`/b/${bbl}#strip`} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
              <span {...stylex.props(s.who)}><span {...stylex.props(s.name, s.strong)}>{here}</span><span {...stylex.props(s.sub)}>this building{d.here.last >= 0 ? ` · ${monthName(d.here.last)}` : ""}</span></span>
              <span {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>{count(d.here.filings)}</span><span {...stylex.props(s.sub, st.end)}>filed</span></span>
              <span {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>{count(d.here.permits)}</span><span {...stylex.props(s.sub, st.end)}>permits</span></span>
            </a>
          ) : null}
          {d.rows.length ? (
            <>
              <p {...stylex.props(s.kick, st.h)}>On the block, nearest first</p>
              <ol {...stylex.props(s.rows)}>
                {d.rows.slice(0, 12).map((r) => (
                  <li key={r.bbl}>
                    <a href={`/b/${r.bbl}#strip`} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
                      <span {...stylex.props(s.who)}>
                        <span {...stylex.props(s.name, r.m != null && r.m < NEXT_DOOR && s.strong)}>{addr(r)}</span>
                        <span {...stylex.props(s.sub)}>{r.m == null ? "on the block" : `${Math.round(r.m)} m`} · {monthName(r.last)}</span>
                      </span>
                      <span {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>{count(r.filings)}</span><span {...stylex.props(s.sub, st.end)}>filed</span></span>
                      <span {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>{count(r.permits)}</span><span {...stylex.props(s.sub, st.end)}>permits</span></span>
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
