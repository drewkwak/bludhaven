// Plain words around a finding: its kind, how sure we are, a short headline for share cards, and
// the map view that reopens its evidence. Pure, so the pages, the share card and tests agree.
import { DEFAULT_SEARCH, serializeSearch, type Finding, type LayerId } from "@bludhaven/schema";
import { intlLocale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

/** A finding's kind in words, read in the page's language each time. */
export const KIND_WORDS: Record<Finding["kind"], string> = {
  get anomaly() { return m.side_find_kind_anomaly(); },
  get changepoint() { return m.side_find_kind_changepoint(); },
  get data_change() { return m.side_find_kind_data_change(); },
  get network() { return m.side_find_kind_network(); },
};

/** A "YYYY-MM" month as a date, mid-month UTC, for Intl. */
const at = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 15));
/** "2025-03" -> "Mar 2025" ("mar 2025" in Spanish). */
export const shortMonth = (ym: string) => new Intl.DateTimeFormat(intlLocale(), { timeZone: "UTC", month: "short", year: "numeric" }).format(at(ym));
/** "2025-03" -> "Mar". */
export const monthOnly = (ym: string) => new Intl.DateTimeFormat(intlLocale(), { timeZone: "UTC", month: "short" }).format(at(ym));

/** 2.43 -> "2.4×"; 0.38 -> "0.38×". */
export const times = (r: number) => (!Number.isFinite(r) ? m.side_find_times_many() : m.side_find_times({ x: r >= 10 ? String(Math.round(r)) : r >= 1 ? (Math.round(r * 10) / 10).toFixed(1) : (Math.round(r * 100) / 100).toFixed(2) }));

/** How the finding held up, in one line a reader can trust without the statistics. */
export function certainty(f: Pick<Finding, "kind" | "p_confirm">) {
  if (f.kind === "data_change") return m.side_find_sure_data();
  if (f.kind === "network") return m.side_find_sure_network();
  return m.side_find_sure();
}

/** A short title for a share card or a list: what moved, by how much. */
export function headline(f: Pick<Finding, "kind" | "label" | "ratio">) {
  const up = f.ratio >= 1;
  if (f.kind === "data_change") return (up ? m.side_find_head_jump : m.side_find_head_drop)({ label: f.label });
  if (f.kind === "network") return m.side_find_head_network({ label: f.label, times: times(f.ratio) });
  return (f.kind === "anomaly" ? m.side_find_head_usual : m.side_find_head_earlier)({ label: f.label, times: times(f.ratio) });
}

/** The map view (as a URL) that shows the finding's data in its place. */
export function mapHref(f: Pick<Finding, "go" | "level" | "geo_id">) {
  // A network finding opens the network's own page: its lots on the map and what links them.
  if (f.level === "network") return `/o/${encodeURIComponent(f.geo_id)}`;
  const s = serializeSearch({ ...DEFAULT_SEARCH, layers: f.go.layers as LayerId[], ...(f.go.focus ? { focus: f.go.focus } : {}), ...(f.go.cat ? { cat: f.go.cat } : {}) });
  return `/?${new URLSearchParams(Object.entries(s).map(([k, v]) => [k, String(v)]))}`;
}


// Source category codes, as the city's datasets spell them, in plain words (QA-13). The scan names a
// finding after its category, so "Sidewalk Shed/Supported Scaffold/Inadequate/Defect/None/NO" would
// otherwise reach the page as prose.
const CODE_WORDS: [RegExp, string][] = [
  [/Sidewalk Shed\/Supported Scaffold(?:\/\w+(?: \w+)*)*/g, "Sidewalk shed or scaffold defects"],
  [/Building Shaking\/Vibrating\/Struct(?:ural)? Stability Affected/g, "Building shaking or structural damage"],
  [/Permit: None \(Building\/PA\/Demo etc\.\)/g, "Work without a permit"],
  [/\bfailed for other reason\b/gi, "failed for another reason"],
];
const FILLER = /^(none|no|yes|n\/a|na|other|etc\.?)$/i;
const ABBR: Record<string, string> = { struct: "structural", bldg: "building", const: "construction", maint: "maintenance" };
/** "Elevator/Escalator/None" -> "Elevator or escalator": a slash-joined code read as words. */
function codeToWords(code: string) {
  const parts = code.split("/").map((x) => x.trim()).filter((x) => x && !FILLER.test(x));
  const words = parts.slice(0, 2).join(" or ").split(" ").map((w, i) => {
    const k = w.toLowerCase();
    const plain = ABBR[k] ?? w;
    // Keep acronyms (DOB, HPD); lower capitalized words after the first.
    return i > 0 && /^[A-Z][a-z]/.test(plain) ? plain.toLowerCase() : plain;
  });
  return words.join(" ");
}
/** A finding's label or sentence with any raw category code rewritten in words; the first letter is kept. */
export function plainCodes(s: string) {
  let out = s;
  for (const [re, w] of CODE_WORDS) out = out.replace(re, (m) => (m[0] === m[0]!.toLowerCase() ? w[0]!.toLowerCase() + w.slice(1) : w));
  // Any other slash-joined code of capitalized words: "Heat/Hot Water/None".
  out = out.replace(/\b[A-Z][A-Za-z]*(?: [A-Za-z]+)*(?:\/[A-Za-z][A-Za-z]*(?: [A-Za-z]+)*)+/g, (m) => (/^[A-Z]{2,}(\/[A-Z]{2,})*$/.test(m) ? m : codeToWords(m)));
  return out;
}
/** A finding (or its card) with its words cleaned; its label starts with a capital. */
export function plainFinding<T extends { label?: string; text?: string; caveat?: string }>(f: T): T {
  const label = f.label === undefined ? undefined : plainCodes(f.label);
  return {
    ...f,
    ...(label !== undefined ? { label: label.charAt(0).toUpperCase() + label.slice(1) } : {}),
    ...(f.text !== undefined ? { text: plainCodes(f.text) } : {}),
    ...(f.caveat !== undefined ? { caveat: plainCodes(f.caveat) } : {}),
  };
}

/** Strongest first: a rise of 7.5× before one of 3.8×, a fall to 0.2× counted as 5×. */
export const byStrength = <T extends { ratio: number }>(a: T, b: T) => Math.max(b.ratio, 1 / b.ratio) - Math.max(a.ratio, 1 / a.ratio);
