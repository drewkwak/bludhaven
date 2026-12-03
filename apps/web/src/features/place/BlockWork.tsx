// "Is there construction planned next door?" (usefulness Q13): the lots on the building's tax block
// with DOB job filings (work someone has applied to do) or permits issued (work cleared to start) in
// the last two years, nearest first, each opening that lot's building page at its records.
import * as stylex from "@stylexjs/stylex";
import { askedBuilding } from "../../lib/askedBuilding";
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
import { localHref } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";
import { openPage } from "../../lib/instantLinks";
import { rentsHomes, useLotHomes } from "./lotHomes";

const MONTHS = 24;
const NEXT_DOOR = 40;
const COLS = "minmax(0,1fr) 64px 64px";
const st = stylex.create({ end: { textAlign: "end" }, h: { margin: "14px 0 4px" }, kind: { color: color.fg2 }, wrap: { whiteSpace: "normal" } });
const addr = (r: Pick<WorkRow, "a" | "bbl">) => (r.a ? titleCase(r.a) : msg.pl_lot_title({ bbl: formatBbl(r.bbl) }));
/** "a new building (2 → 7 stories)" when the projects set describes the lot's largest job. */
const jobWords = (j: LotJobs) => `${(/^[aeiou]/i.test(j.kind) ? msg.pl_work_job_an : msg.pl_work_job_a)({ kind: j.kind.toLowerCase() })}${j.scale.length ? ` (${j.scale.join(", ")})` : ""}`;
const away = (m: number | null) => (m == null ? msg.pl_rats_on_block() : m < NEXT_DOOR ? msg.pl_work_next_door({ m: String(Math.round(m)) }) : msg.pl_rats_away({ m: String(Math.round(m / 5) * 5) }));

export function BlockWork({ bbl, q, boot, ask }: { bbl: string; q?: string; boot: Boot; ask?: (q: string) => void }) {
  const homes = useLotHomes(boot, bbl);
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
  const here = askedBuilding(q) ?? (d?.here ? addr(d.here) : msg.pl_lot({ bbl: formatBbl(bbl) }));
  useLotRing(boot, bbl, d !== undefined ? msg.pl_work_ring({ here }) : undefined);
  const what = (r: WorkRow) => {
    const filed = r.filings ? msg.pl_work_filed({ count: r.filings, n: count(r.filings) }) : "";
    const issued = r.permits ? msg.pl_work_issued({ count: r.permits, n: count(r.permits) }) : "";
    return filed && issued ? msg.pl_work_both({ filed, issued }) : filed || issued;
  };
  return (
    <Answer
      label={msg.pl_work_label()}
      kick={msg.pl_work_kick({ block: String(Number(bbl.slice(1, 6))) })}
      headline={d ? (
        near.length ? (() => {
          const j = job(near[0]!.bbl);
          const v = { count: near.length, n: count(near.length), lot: addr(near[0]!), what: what(near[0]!), month: monthName(near[0]!.last), job: j ? jobWords(j) : "" };
          return j ? msg.pl_work_next_door_job(v) : msg.pl_work_next_door_headline(v);
        })()
        : first ? msg.pl_work_nothing_next_door({ count: d.rows.length, n: count(d.rows.length), here, nearest: addr(first), away: away(first.m) })
        : msg.pl_work_none({ block: String(Number(bbl.slice(1, 6))), here })
      ) : msg.pl_work_around({ here })}
      lede={d === undefined ? msg.pl_work_loading() : d === null ? msg.pl_block_missing()
        : msg.pl_work_lede({ months: String(MONTHS), lots: msg.pl_rats_lots({ count: d.lots, n: count(d.lots) }), m: String(NEXT_DOOR) })}
      note={d ? (jobs ? `${msg.pl_work_note()} ${msg.pl_work_note_jobs()}` : msg.pl_work_note()) : undefined}
      next={ask ? [
        // New buildings approved nearby, drawn in the building's sun view with the sun they would take (ADR 0025).
        ...(boot.root.datasets.planned ? [{ label: msg.pl_work_next_sun(), go: () => openPage(`/b/${bbl}#sunlight`) }] : []),
        { label: msg.pl_rats_label(), go: () => ask("are there rats on this street") },
        ...(rentsHomes(homes) ? [{ label: msg.pl_next_good_building(), go: () => ask("is this a good building to rent in") }] : []),
      ] : undefined}
    >
      {d ? (
        <>
          {d.here ? (
            <a href={localHref(laneHref(bbl, "filings"))} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
              <span {...stylex.props(s.who)}><span {...stylex.props(s.name, s.strong)}>{here}</span><span {...stylex.props(s.sub)}>{d.here.last >= 0 ? msg.pl_work_this_building_month({ month: monthName(d.here.last) }) : msg.pl_work_this_building()}</span><JobLine j={job(bbl)} /></span>
              <span {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>{count(d.here.filings)}</span><span {...stylex.props(s.sub, st.end)}>{msg.pl_work_col_filed()}</span></span>
              <span {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>{count(d.here.permits)}</span><span {...stylex.props(s.sub, st.end)}>{msg.pl_work_col_permits()}</span></span>
            </a>
          ) : null}
          {d.rows.length ? (
            <>
              <p {...stylex.props(s.kick, st.h)}>{msg.pl_work_on_block()}</p>
              <ol {...stylex.props(s.rows)}>
                {d.rows.slice(0, 12).map((r) => (
                  <li key={r.bbl}>
                    <a href={localHref(laneHref(r.bbl, "filings"))} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
                      <span {...stylex.props(s.who)}>
                        <span {...stylex.props(s.name, r.m != null && r.m < NEXT_DOOR && s.strong)}>{addr(r)}</span>
                        <span {...stylex.props(s.sub)}>{r.m == null ? msg.pl_work_row_block({ month: monthName(r.last) }) : msg.pl_work_row_m({ m: String(Math.round(r.m)), month: monthName(r.last) })}</span>
                        <JobLine j={job(r.bbl)} />
                      </span>
                      <span {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>{count(r.filings)}</span><span {...stylex.props(s.sub, st.end)}>{msg.pl_work_col_filed()}</span></span>
                      <span {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>{count(r.permits)}</span><span {...stylex.props(s.sub, st.end)}>{msg.pl_work_col_permits()}</span></span>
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
      <span {...stylex.props(st.kind)}>{j.kind}</span>{j.scale.length ? ` · ${j.scale.join(" · ")}` : ""}{j.words ? ` · ${j.words}` : ""}{j.jobs > 1 ? ` · ${msg.pl_work_jobs({ count: j.jobs, n: count(j.jobs) })}` : ""}
    </span>
  );
}
