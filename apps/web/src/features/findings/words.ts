// Plain words around a finding: its kind, how sure we are, a short headline for share cards, and
// the map view that reopens its evidence. Pure, so the pages, the share card and tests agree.
import { DEFAULT_SEARCH, serializeSearch, type Finding, type LayerId } from "@bludhaven/schema";

export const KIND_WORDS: Record<Finding["kind"], string> = {
  anomaly: "Unusual months",
  changepoint: "A shift",
  data_change: "A change in the records",
  network: "A landlord's buildings",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2025-03" -> "Mar 2025". */
export const shortMonth = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/** 2.43 -> "2.4×"; 0.38 -> "0.38×". */
export const times = (r: number) => (!Number.isFinite(r) ? "many ×" : `${r >= 10 ? Math.round(r) : r >= 1 ? (Math.round(r * 10) / 10).toFixed(1) : (Math.round(r * 100) / 100).toFixed(2)}×`);

/** How the finding held up, in one line a reader can trust without the statistics. */
export function certainty(f: Pick<Finding, "kind" | "p_confirm">) {
  if (f.kind === "data_change") return "A pattern in the records themselves, not a test result";
  if (f.kind === "network") return "Found in the latest full year, then held the year before, across several of its buildings";
  return "Found in alternate months, then held in the other months";
}

/** A short title for a share card or a list: what moved, by how much. */
export function headline(f: Pick<Finding, "kind" | "label" | "ratio">) {
  const up = f.ratio >= 1;
  if (f.kind === "data_change") return `${f.label}: a citywide ${up ? "jump" : "drop"} in one month`;
  if (f.kind === "network") return `${f.label} at ${times(f.ratio)} the rate of buildings like theirs`;
  return `${f.label} at ${times(f.ratio)} ${f.kind === "anomaly" ? "the usual share" : "the earlier share"}`;
}

/** The map view (as a URL) that shows the finding's data in its place. */
export function mapHref(f: Pick<Finding, "go" | "level" | "geo_id">) {
  // A network finding opens the network's own page: its lots on the map and what links them.
  if (f.level === "network") return `/o/${encodeURIComponent(f.geo_id)}`;
  const s = serializeSearch({ ...DEFAULT_SEARCH, layers: f.go.layers as LayerId[], ...(f.go.focus ? { focus: f.go.focus } : {}), ...(f.go.cat ? { cat: f.go.cat } : {}) });
  return `/?${new URLSearchParams(Object.entries(s).map(([k, v]) => [k, String(v)]))}`;
}

