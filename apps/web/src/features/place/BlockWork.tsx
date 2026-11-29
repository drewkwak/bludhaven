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
import { jobBlockOf, jobShardOf, jobsByLot, type JobShard, type LotJobs } from "../../lib/projects";
import { pubJson } from "../../lib/pub";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { Answer, s } from "./Answer";
import { titleCase } from "./failing";
import { laneHref } from "../dossier/links";
import { useLotRing } from "./lotRing";
import { pageLoad } from "../../lib/pageLoad";

const MONTHS = 24;
const NEXT_DOOR = 40;
const COLS = "minmax(0,1fr) 64px 64px";
const st = stylex.create({ end: { textAlign: "end" }, h: { margin: "14px 0 4px" }, kind: { color: color.fg2 }, wrap: { whiteSpace: "normal" } });
const addr = (r: Pick<WorkRow, "a" | "bbl">) => (r.a ? titleCase(r.a) : `Lot ${formatBbl(r.bbl)}`);
const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;
/** ", the largest a new building (2 → 7 stories): ..." when the projects set describes the lot's jobs. */
const jobPhrase = (j: LotJobs | undefined) => (j ? `; the largest is ${article(j.kind)}${j.scale.length ? ` (${j.scale.join(", ")})` : ""}` : "");
const article = (k: string) => `${/^[aeiou]/i.test(k) ? "an" : "a"} ${k.toLowerCase()}`;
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
  // What each job is: the projects set's job rows for this tax block, after the counts are on screen.
  const jobs = useAsync(async () => {
    if (!d) return null;
    const m = await loadManifest(boot.root, boot.datasets, "projects");
    if (!m?.files?.jobs) return null;
    const shard = await pubJson<JobShard>(`${m.files.jobs}${jobShardOf(bbl)}`).catch(() => null);
    const from = new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth() - (MONTHS - 1), 1)).toISOString().slice(0, 10);
    return jobsByLot(shard?.[jobBlockOf(bbl)] ?? [], from);
  }, [bbl, !!d]).data;
  const job = (k: string) => jobs?.get(k);
  const near = d?.rows.filter((r) => r.m != null && r.m < NEXT_DOOR) ?? [];
  const first = d?.rows[0];
  const here = d?.here ? addr(d.here) : `lot ${formatBbl(bbl)}`;
  useLotRing(boot, bbl, d !== undefined ? `Construction on the block: ${here}` : undefined);
  const what = (r: WorkRow) => [r.filings ? plural(r.filings, "job filed", "jobs filed") : "", r.permits ? plural(r.permits, "permit issued", "permits issued") : ""].filter(Boolean).join(" and ");
  return (
    <Answer
      label="Construction on this block"
      kick={`Records · DOB filings and permits · block ${Number(bbl.slice(1, 6))}`}
      headline={d ? (
        near.length ? <>{plural(near.length, "lot next door has", "lots next door have")} work on file: {addr(near[0]!)} had {what(near[0]!)} in the last two years, the latest in {monthName(near[0]!.last)}{jobPhrase(job(near[0]!.bbl))}.</>
        : first ? <>Nothing filed next door to {here} in the last two years; {plural(d.rows.length, "other lot", "other lots")} on the block {d.rows.length === 1 ? "has" : "have"} work on file, the nearest {addr(first)}, {away(first.m)}.</>
        : <>No job filed and no permit issued on block {Number(bbl.slice(1, 6))} in the last two years, around {here}.</>
      ) : `Construction around ${here}`}
      lede={d === undefined ? "Reading the block's building records…" : d === null ? "The building records for this block aren't published yet."
        : <>Each lot on the tax block with a DOB job filing (work someone has applied to do) or a permit issued (work cleared to start) in the last {MONTHS} months, nearest first, from {monthName(d.from)}, with the latest month beside. {plural(d.lots, "lot", "lots")} on the block; next door means a lot within {NEXT_DOOR} m of this one.</>}
      note={d ? `Counts are records, not projects: one job can carry several filings and permits, and a permit for a boiler or a sign counts the same as one for a new floor. ${jobs ? "Each lot is described by its largest job in that time, in the filing's own words; lots across the street are on other blocks and not shown." : "Lots across the street are on other blocks and not shown."} Open a lot for its records.` : undefined}
      next={ask ? [
        // New buildings approved nearby, drawn in the building's sun view with the sun they would take (ADR 0025).
        ...(boot.root.datasets.planned ? [{ label: "New buildings going up nearby, and the sun they'd take", go: () => pageLoad(`/b/${bbl}#sunlight`) }] : []),
        { label: "Rats on this block", go: () => ask("are there rats on this street") },
        { label: "Is this a good building to rent in?", go: () => ask("is this a good building to rent in") },
      ] : undefined}
    >
      {d ? (
        <>
          {d.here ? (
            <a href={laneHref(bbl, "filings")} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
              <span {...stylex.props(s.who)}><span {...stylex.props(s.name, s.strong)}>{here}</span><span {...stylex.props(s.sub)}>this building{d.here.last >= 0 ? ` · ${monthName(d.here.last)}` : ""}</span><JobLine j={job(bbl)} /></span>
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
                    <a href={laneHref(r.bbl, "filings")} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
                      <span {...stylex.props(s.who)}>
                        <span {...stylex.props(s.name, r.m != null && r.m < NEXT_DOOR && s.strong)}>{addr(r)}</span>
                        <span {...stylex.props(s.sub)}>{r.m == null ? "on the block" : `${Math.round(r.m)} m`} · {monthName(r.last)}</span>
                        <JobLine j={job(r.bbl)} />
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

/** The lot's largest job: kind and scale, then the filing's own words. */
function JobLine({ j }: { j: LotJobs | undefined }) {
  if (!j) return null;
  return (
    <span {...stylex.props(s.sub, st.wrap)}>
      <span {...stylex.props(st.kind)}>{j.kind}</span>{j.scale.length ? ` · ${j.scale.join(" · ")}` : ""}{j.words ? ` · ${j.words}` : ""}{j.jobs > 1 ? ` · ${count(j.jobs)} jobs` : ""}
    </span>
  );
}
