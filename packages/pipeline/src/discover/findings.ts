// Findings from passing tests: the sentence and caveat templates, review status across nights, and
// the Brief's cards. Pure, so the tests can check the words (ADR 0014: no model writes these).
import { findingId, type Finding, type FindingCard, type FindingsFile } from "@bludhaven/schema";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2025-03" -> "March 2025". */
export const monthWords = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
/** Month index (year × 12 + month − 1) <-> "YYYY-MM". */
export const ymOf = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;

/** 2.43 -> "2.4 times"; 0.38 -> "38%". */
export function ratioWords(r: number) {
  if (!Number.isFinite(r)) return "many times";
  return r >= 1 ? `${r >= 10 ? Math.round(r) : (Math.round(r * 10) / 10).toFixed(1)} times` : `${Math.round(r * 100)}%`;
}

/** What records cannot tell, by dataset; the default fits any count of records. */
const BIAS: Record<string, string> = {
  nypd: "Recorded complaints reflect reporting and policing as well as crime.",
  arrests: "Arrests reflect where police work as well as what happens.",
  "311x": "311 requests depend on who calls, not only on conditions.",
  dobviol: "Violations reflect where inspectors went as well as conditions.",
  dobcomplaints: "Complaints depend on who calls, not only on conditions.",
  restaurants: "Inspections follow a schedule and complaints, not a random sample.",
  rodents: "Inspections follow complaints and city programs such as rat mitigation zones, not a survey of rats.",
  sales: "Sales are recorded weeks to months after they close, and a building of condos sells unit by unit.",
  ecb: "Violations reflect where inspectors went as well as conditions.",
  dobbispermits: "Permits reflect paperwork filed, not work done.",
  dobbisjobs: "Filings reflect paperwork filed, not work done.",
  dobfilings: "Filings reflect paperwork filed, not work done.",
};
/** What a building lane's records cannot tell (network findings, ADR 0020). */
const LANE_BIAS: Record<string, string> = {
  hpdviol: "Violations follow complaints and inspections as well as conditions.",
  hpdcomp: "Complaints depend on who calls, not only on conditions.",
  litig: "Cases depend on tenants and HPD bringing them.",
  bedbug: "Owners report bedbugs themselves, so honest reporting can look worse.",
  rodent: "Inspections follow complaints and city programs.",
  dobviol: "Violations reflect where inspectors went as well as conditions.",
  ecb: "Violations reflect where inspectors went as well as conditions.",
  dobcomp: "Complaints depend on who calls, not only on conditions.",
  evict: "Evictions follow court cases, which depend on rents and tenants as well as the owner.",
  "311": "311 requests depend on who calls, not only on conditions.",
};
export const caveatFor = (dataset: string, kind: Finding["kind"]) =>
  kind === "data_change"
    ? "A jump this sudden is often a change in how records are kept. Place findings that start this month are held back."
    : kind === "network"
      ? `Buildings like them means the same borough, number of homes and age. It shows recorded numbers, not why. ${LANE_BIAS[dataset] ?? "Records depend on how and where they are collected."}`
      : `It shows a change in recorded numbers, not why it happened. ${BIAS[dataset] ?? "Records depend on how and where they are collected."}`;

export function sentence(f: Pick<Finding, "kind" | "label" | "place" | "ratio" | "since" | "from" | "to">) {
  const up = f.ratio >= 1;
  if (f.kind === "network") return `In ${f.from.slice(0, 4)}, buildings in ${f.place} had ${ratioWords(f.ratio)} the ${f.label} per home of buildings like them.`;
  if (f.kind === "data_change")
    return `Citywide, ${f.label} ${up ? "jumped" : "dropped"} to ${ratioWords(f.ratio)} ${up ? "their earlier level" : "of their earlier level"} in ${monthWords(f.since!)}.`;
  if (f.kind === "changepoint")
    return up
      ? `Since ${monthWords(f.since!)}, ${f.label} in ${f.place} have run ${ratioWords(f.ratio)} their earlier share of the city's total.`
      : `Since ${monthWords(f.since!)}, ${f.label} in ${f.place} have fallen to ${ratioWords(f.ratio)} of their earlier share of the city's total.`;
  return up
    ? `From ${monthWords(f.from)} to ${monthWords(f.to)}, ${f.label} in ${f.place} ran ${ratioWords(f.ratio)} their usual share of the city's total.`
    : `From ${monthWords(f.from)} to ${monthWords(f.to)}, ${f.label} in ${f.place} fell to ${ratioWords(f.ratio)} of their usual share of the city's total.`;
}

export type Fresh = Omit<Finding, "id" | "status" | "first_seen" | "last_seen" | "text" | "caveat">;

/** Tonight's passing findings, given last night's file: statuses, first-seen dates and retirements. */
export function merge(fresh: Fresh[], prev: FindingsFile | undefined, opts: { approved: Set<string>; autopublish: boolean; today: string; /** Kinds whose scan did not run: kept as they were, not retired. */ skipped?: ReadonlySet<string> }): Finding[] {
  const before = new Map((prev?.findings ?? []).map((f) => [f.id, f]));
  const out: Finding[] = [];
  const seen = new Set<string>();
  for (const x of fresh) {
    const id = findingId(x);
    if (seen.has(id)) continue;
    seen.add(id);
    const p = before.get(id);
    const live = p && p.status !== "retired";
    // A network finding names a landlord: only a person's approval publishes it (ADR 0020).
    const status = live && p.status === "published" ? "published" : opts.approved.has(id) || (opts.autopublish && x.kind !== "network") ? "published" : "review";
    out.push({ ...x, id, status, text: sentence(x), caveat: caveatFor(x.dataset, x.kind), first_seen: live ? p.first_seen : opts.today, last_seen: opts.today });
  }
  // A published finding that no longer passes is retired with the reason; one still in review just drops.
  for (const p of prev?.findings ?? []) {
    if (seen.has(p.id)) continue;
    // A scan that could not run (no lot warehouse on this machine) says nothing about its findings.
    if (opts.skipped?.has(p.kind) && p.status !== "retired") out.push({ ...p, status: p.status === "published" || opts.approved.has(p.id) ? "published" : "review" });
    else if (p.status === "published") out.push({ ...p, status: "retired", retired_reason: `Did not hold on the data of ${opts.today}.` });
    else if (p.status === "retired") out.push(p);
  }
  const retired = out.filter((f) => f.status === "retired").sort((a, b) => b.last_seen.localeCompare(a.last_seen)).slice(200);
  return out.filter((f) => !retired.includes(f));
}

/** How much a finding deserves the Brief: a large, well-counted, recent change. */
export function score(f: Finding, latest: string) {
  const size = Math.abs(Math.log(Number.isFinite(f.ratio) ? f.ratio : 10));
  const mass = Math.log10(10 + f.observed + f.expected);
  const start = f.since ?? f.from;
  const age = (Number(latest.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + Number(latest.slice(5, 7)) - Number(start.slice(5, 7));
  return size * mass * (age <= 24 ? 1.5 : 1);
}

/** The top published place findings, one per dataset, small enough to inline in the manifest. */
export function cards(findings: Finding[], n = 3): FindingCard[] {
  const latest = findings.reduce((a, f) => (f.to > a ? f.to : a), "0000-00");
  const pick: Finding[] = [];
  for (const f of findings.filter((f) => f.status === "published" && f.kind !== "data_change").sort((a, b) => score(b, latest) - score(a, latest))) {
    if (pick.some((p) => p.dataset === f.dataset)) continue;
    pick.push(f);
    if (pick.length === n) break;
  }
  return pick.map((f) => ({ id: f.id, kind: f.kind, text: f.text, caveat: f.caveat, go: f.go, ratio: f.ratio, dataset: f.dataset, place: f.place, values: f.months.slice(-24).map((m) => m[1]), typical: f.months.slice(-24).map((m) => m[2]) }));
}
