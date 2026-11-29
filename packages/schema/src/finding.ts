// C10: findings. The nightly discovery job (packages/pipeline/src/discover) writes one findings file;
// the Brief, the findings page and (later) Ask read it. A finding's sentence is written by a template
// from the numbers here, never by a model (ADR 0014). Free of Effect: the browser imports it.

export const FINDINGS_SCHEMA_VERSION = 1;

/**
 * What kind of pattern. `network`: an owner network whose buildings run far above buildings like
 * them (ADR 0020); never published without a person's review. Leading indicators and event chains
 * come later (plan, phases 3–4).
 */
export const FINDING_KINDS = ["anomaly", "changepoint", "data_change", "network"] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];

/**
 * review: passed every test, waiting for a person (the first batch, or when auto-publish is off).
 * published: shown everywhere. retired: no longer holds on the current data; kept with the reason.
 */
export const FINDING_STATUSES = ["review", "published", "retired"] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];

export interface Finding {
  /** Stable across nights for the same hypothesis: kind, dataset, measure, level and place. URL-safe. */
  id: string;
  kind: FindingKind;
  status: FindingStatus;
  dataset: string;
  /** The measure as cubes name it: "complaints" or "complaints.felony". */
  measure: string;
  /** The category key inside the dataset, when the measure is one category. */
  cat?: string;
  /** A place, the city, or an owner network (C4 owners: geo_id is the network id). */
  level: "nta" | "zip" | "city" | "network";
  geo_id: string;
  /** The place's name as people say it ("Bushwick (East)", "ZIP 11216", "New York City"), or the network's. */
  place: string;
  /** What is counted, in plain words ("felony complaints", "DOB violations"). */
  label: string;
  /** Changepoint and data change: the first month at the new level (YYYY-MM). */
  since?: string;
  /** The months the claim is about (YYYY-MM, inclusive). */
  from: string;
  to: string;
  /** Records in the claimed months, and what the place's earlier share of the city implies. */
  observed: number;
  expected: number;
  /** observed ÷ expected, as a rate ratio, with its 90% interval. */
  ratio: number;
  ratio_lo: number;
  ratio_hi: number;
  /** Benjamini–Hochberg adjusted p on the discovery half, and the confirming half's own p. A data change is not a test: both are 0. */
  q: number;
  p_confirm: number;
  /** Monthly counts and the expected line for the evidence figure: [YYYY-MM, observed, expected]. */
  months: [string, number, number][];
  /** The finding as one sentence, from a template. */
  text: string;
  /** What the finding does not show. */
  caveat: string;
  /** The view that reopens the evidence (a partial C7 search). */
  go: { layers: string[]; focus?: string; cat?: string; year?: number };
  /** The night it first passed, and the latest night it held (YYYY-MM-DD). */
  first_seen: string;
  last_seen: string;
  retired_reason?: string;
}

export interface FindingFamilyStats {
  /** Hypotheses tested on the discovery half. */
  tested: number;
  /** Passed Benjamini–Hochberg at the family's level. */
  discovered: number;
  /** Then held on the confirming half. */
  confirmed: number;
}

export interface FindingsFile {
  schema_version: typeof FINDINGS_SCHEMA_VERSION;
  generated_at: string;
  /** dataset -> the manifest version the scan read, so every finding traces to its data. */
  data_versions: Record<string, string>;
  /** The false-discovery target each family was tested at. */
  fdr: number;
  families: Partial<Record<FindingKind, FindingFamilyStats>>;
  findings: Finding[];
}

/** The Brief's inline copy in the findings manifest headline: the top published findings, small. */
export type FindingCard = Pick<Finding, "id" | "kind" | "text" | "caveat" | "go" | "ratio" | "dataset" | "place"> & {
  /** The last 24 months: observed, and what the place's earlier share implies. */
  values: number[];
  typical: number[];
};

const ID_RE = /^[a-z_]+~[a-z0-9_.-]+~[a-z0-9_.-]+~(nta|zip|city|network)~[A-Za-z0-9]+$/;
export const isFindingId = (s: string) => ID_RE.test(s);
/** A finding's page. */
export const findingPath = (id: string) => `/f/${encodeURIComponent(id)}`;
export const findingId = (f: Pick<Finding, "kind" | "dataset" | "measure" | "level" | "geo_id">) =>
  `${f.kind}~${f.dataset}~${f.measure}~${f.level}~${f.geo_id}`;

/** Checks a findings file's shape where it is read (the pipeline and the server); throws on a bad one. */
export function checkFindingsFile(x: unknown): FindingsFile {
  const f = x as FindingsFile;
  if (!f || f.schema_version !== FINDINGS_SCHEMA_VERSION || !Array.isArray(f.findings)) throw new Error("not a findings file");
  for (const g of f.findings) {
    if (!isFindingId(g.id)) throw new Error(`bad finding id: ${String(g.id)}`);
    if (!FINDING_KINDS.includes(g.kind) || !FINDING_STATUSES.includes(g.status)) throw new Error(`bad finding ${g.id}`);
    if (![g.observed, g.expected, g.ratio, g.q, g.p_confirm].every(Number.isFinite)) throw new Error(`finding ${g.id} has a missing number`);
    if (typeof g.text !== "string" || !g.text || typeof g.caveat !== "string") throw new Error(`finding ${g.id} has no sentence`);
  }
  return f;
}
