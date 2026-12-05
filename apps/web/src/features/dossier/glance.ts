// The building page at a glance: every headline about a home falls into one of six groups, and each
// group shows one short line (its most important headline, or a plain fact when nothing stands out).
// The page shows the six lines first and one group's detail at a time, so a person finds street
// cleaning or the landlord without scrolling past everything else. Pure, so it is tested without a page.
import type { Headline, Tone } from "./headlines";
import { m } from "../../paraglide/messages.js";

export type GroupKey = "building" | "pests" | "rent" | "landlord" | "transit" | "street" | "biz";

/** The groups in order, each with its label in the page's language. */
export const GROUPS: readonly { key: GroupKey; label: () => string }[] = [
  { key: "building", label: m.bld_group_building },
  { key: "pests", label: m.bld_group_pests },
  { key: "rent", label: m.bld_group_rent },
  { key: "landlord", label: m.bld_group_landlord },
  { key: "transit", label: m.bld_group_transit },
  { key: "street", label: m.bld_group_street },
  // Shown only on a lot with businesses (BuildingPage): restaurants and licensed shops at the address.
  { key: "biz", label: m.bld_group_biz },
];

const BY_KEY: Record<string, GroupKey> = {
  rats: "pests",
  bedbugs: "pests",
  flood: "pests",
  sandy: "pests",
  storm: "pests",
  stab: "rent",
  "stab-lost": "rent",
  taxbreak: "rent",
  "taxbreak-end": "rent",
  evict: "rent",
  landlord: "landlord",
  reg: "landlord",
  conh: "landlord",
  sale: "landlord",
  sold: "landlord",
  watch: "landlord",
  planned: "street",
};

/** The group a headline belongs to: subway headlines go with getting around, ownership with the landlord, the rest with the building. */
export function groupOf(h: Pick<Headline, "key" | "tag">): GroupKey {
  if (h.key.startsWith("subway")) return "transit";
  if (h.key === "kind" && h.tag === "ownership") return "landlord";
  return BY_KEY[h.key] ?? "building";
}

/**
 * The first clause of a headline, for its group's line: "Rats were found on 4 of the last 19
 * inspections, most recently this month." reads "Rats were found on 4 of the last 19 inspections".
 * A clause too short to stand alone keeps the next one.
 */
export function shortLine(title: string): string {
  const t = title.trim().replace(/[.]$/, "");
  const parts = t.split(/, (?=[a-z])|; | — /);
  let out = parts[0]!;
  for (let i = 1; i < parts.length && out.length < 24; i++) out += `, ${parts[i]}`;
  return out;
}

export interface Glance {
  key: GroupKey;
  label: string;
  /** The group's one line. */
  line: string;
  /** Its most important headline's tone; none when the line is a plain fact. */
  tone: Tone | null;
  items: Headline[];
}

/**
 * The six groups for a home (seven with businesses on the lot), each with its headlines in the order given (most important first) and
 * its line: the first headline's first clause, or `fallback[key]` when the group has none.
 */
export function glanceGroups(pool: readonly Headline[], fallback: Partial<Record<GroupKey, string | null>>): Glance[] {
  // Businesses have no headlines: the group is there only when the lot has some to list.
  return GROUPS.filter(({ key }) => key !== "biz" || !!fallback.biz).map(({ key, label }) => {
    const items = pool.filter((h) => groupOf(h) === key);
    const top = items[0];
    return {
      key,
      label: label(),
      items,
      line: top ? shortLine(top.title) : fallback[key] || m.bld_group_nothing(),
      tone: top ? top.tone : null,
    };
  });
}

/** The group opened first: the one holding the most important headline, else the building. */
export function firstGroup(pool: readonly Headline[]): GroupKey {
  return pool[0] ? groupOf(pool[0]) : "building";
}
