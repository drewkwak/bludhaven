// What is being built (usefulness Q13, Q24), from the projects set: every DOB job filed in three
// years, by tax block, and the largest housing projects per neighborhood over five. Pure: panels load
// the files and read them through these.
import { m as msg } from "../paraglide/messages.js";

/** [bbl, source, job, type, status, filed, stories before, after, homes before, after, cost, description, address]. */
export type JobRow = [bbl: string, source: "now" | "bis", job: string | null, type: string | null, status: string | null, filed: string,
  st0: number | null, st1: number | null, u0: number | null, u1: number | null, cost: number | null, desc: string | null, address: string | null];
/** jobs/<first 4 BBL digits>.json: tax block (first 6 digits) -> rows, newest first. */
export type JobShard = Record<string, JobRow[]>;
/** [name (HPD) | null, address, bbl, job type, status, net homes, proposed homes, filed, completed, NTA, affordable homes]. */
export type HousingRow = [name: string | null, address: string | null, bbl: string | null, type: string | null, status: string | null,
  net: number | null, prop: number | null, filed: string | null, done: string | null, nta: string | null, affordable: number | null];
export interface HousingFile { since: number; city: HousingRow[]; nta: Record<string, { top: HousingRow[]; projects: number; net_homes: number }> }

/** The shard file and block key of a BBL. */
export const jobShardOf = (bbl: string) => `${bbl.slice(0, 4)}.json`;
export const jobBlockOf = (bbl: string) => bbl.slice(0, 6);

/**
 * A job's kind, from either system's spelling: DOB NOW writes words ("New Building", "Alteration CO",
 * "Full Demolition"), BIS writes codes (NB, A1, A2, A3, DM). `weight` orders how much a job changes
 * a building, so a lot is described by its largest job rather than its newest boiler permit.
 */
export function jobKind(type: string | null): { label: string; weight: number } {
  const t = (type ?? "").trim().toUpperCase();
  if (/^NB\b|NEW BUILDING/.test(t) && !/EXISTING ELEMENTS/.test(t)) return { label: msg.tpl_job_new(), weight: 5 };
  if (/^DM\b|DEMOLITION/.test(t)) return { label: msg.tpl_job_demo(), weight: 4 };
  if (/EXISTING ELEMENTS/.test(t)) return { label: msg.tpl_job_rebuild(), weight: 4 };
  if (/^A1\b|ALTERATION CO|ALT-CO/.test(t)) return { label: msg.tpl_job_major(), weight: 3 };
  if (/^A2\b|^ALTERATION$/.test(t)) return { label: msg.tpl_job_alt(), weight: 2 };
  if (/^A3\b/.test(t)) return { label: msg.tpl_job_minor(), weight: 1 };
  if (/SIGN|SG\b/.test(t)) return { label: msg.tpl_job_sign(), weight: 0 };
  return { label: t ? t.charAt(0) + t.slice(1).toLowerCase() : msg.tpl_job_other(), weight: 1 };
}

/** "2 → 7 stories", "+22 homes": what the filing says it changes; empty when it changes neither. */
export function jobScale(r: JobRow): string[] {
  const out: string[] = [];
  const [st0, st1, u0, u1] = [r[6], r[7], r[8], r[9]];
  if (st1 != null && st1 > 0 && st1 !== st0) out.push(st0 ? `${st0} → ${st1} stories` : `${st1} stories`);
  if (u1 != null && u1 !== (u0 ?? 0)) {
    const d = u1 - (u0 ?? 0);
    out.push(u0 ? `${d > 0 ? "+" : "−"}${Math.abs(d)} ${Math.abs(d) === 1 ? "home" : "homes"}` : `${u1} ${u1 === 1 ? "home" : "homes"}`);
  }
  return out;
}

/** "GUT RENOVATION OF  APARTMENT 4B" as "Gut renovation of apartment 4B": sentence case, words kept. */
export function jobWords(desc: string | null, max = 120): string | null {
  const s = (desc ?? "").replace(/\s+/g, " ").trim();
  if (!s) return null;
  const lower = s === s.toUpperCase() ? s.toLowerCase().replace(/\b(\d+[a-z])\b/g, (m) => m.toUpperCase()) : s;
  const t = lower.charAt(0).toUpperCase() + lower.slice(1);
  return t.length > max ? `${t.slice(0, max - 1).replace(/\s+\S*$/, "")}…` : t;
}

export interface LotJobs { bbl: string; jobs: number; lead: JobRow; kind: string; scale: string[]; words: string | null }

/**
 * Per lot of the block, its jobs filed on or after `from` (ISO day), described by its weightiest job
 * (newest among equals). The rows arrive newest first, so the first of each weight wins.
 */
export function jobsByLot(rows: readonly JobRow[], from: string): Map<string, LotJobs> {
  const out = new Map<string, LotJobs & { w: number }>();
  for (const r of rows) {
    if (r[5] < from) continue;
    const k = jobKind(r[3]);
    const o = out.get(r[0]);
    if (!o) out.set(r[0], { bbl: r[0], jobs: 1, lead: r, kind: k.label, scale: jobScale(r), words: jobWords(r[11]), w: k.weight });
    else {
      o.jobs++;
      if (k.weight > o.w) Object.assign(o, { lead: r, kind: k.label, scale: jobScale(r), words: jobWords(r[11]), w: k.weight });
    }
  }
  return new Map([...out].map(([b, { w: _w, ...v }]) => [b, v]));
}

const BORO = ["", "Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"];
/** "Manhattan block 35, lot 10": a tax lot in words, for a project with no name or address (QA-83). */
export const lotWords = (bbl: string) => `${BORO[+bbl[0]!] ?? "NYC"} block ${+bbl.slice(1, 6)}, lot ${+bbl.slice(6)}`;
/** A housing project's display name: HPD's project name, else its address, else its lot in words. */
export const projectName = (p: HousingRow) => p[0] ?? p[1] ?? (p[2] ? lotWords(p[2]) : "A project");
/** "Completed 2024", "Permitted", "Filed 2023": the project's stage in City Planning's words. */
export function projectStage(p: HousingRow): string {
  if (p[8]) return `completed ${p[8].slice(0, 4)}`;
  const st = (p[4] ?? "").replace(/^\d+\.\s*/, "").toLowerCase();
  return st ? `${st}${p[7] ? `, filed ${p[7].slice(0, 4)}` : ""}` : p[7] ? `filed ${p[7].slice(0, 4)}` : "";
}

/**
 * Net units can be negative (a demolition removes homes), and the pipeline's sum lands in the cube's
 * unsigned 16-bit cells as two's complement: 65,534 is −2. A place never nets 32,768 homes in a year.
 */
export const signed16 = (v: number) => (v >= 0x8000 ? v - 0x10000 : v);
