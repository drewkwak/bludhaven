// Groups building headlines into the six (or seven) glance squares.
import type { Headline, Tone } from "./headlines";
import { m } from "../../paraglide/messages.js";

export type GroupKey = "building" | "pests" | "rent" | "landlord" | "transit" | "street" | "biz";
export const GROUPS: readonly { key: GroupKey; label: () => string }[] = [
  { key: "building", label: m.bld_group_building }, { key: "pests", label: m.bld_group_pests },
  { key: "rent", label: m.bld_group_rent }, { key: "landlord", label: m.bld_group_landlord },
  { key: "transit", label: m.bld_group_transit }, { key: "street", label: m.bld_group_street },
  { key: "biz", label: m.bld_group_biz },
];
const BY_KEY: Record<string, GroupKey> = {
  rats: "pests", bedbugs: "pests", flood: "pests", sandy: "pests", storm: "pests",
  stab: "rent", "stab-lost": "rent", taxbreak: "rent", "taxbreak-end": "rent", evict: "rent",
  landlord: "landlord", reg: "landlord", conh: "landlord", sale: "landlord", sold: "landlord", watch: "landlord", planned: "street",
};

export const groupOf = (h: Pick<Headline, "key" | "tag">): GroupKey =>
  h.key.startsWith("subway") ? "transit" : h.key === "kind" && h.tag === "ownership" ? "landlord" : (BY_KEY[h.key] ?? "building");

export function shortLine(title: string): string {
  const parts = title.trim().replace(/[.]$/, "").split(/, (?=[a-z])|; | — /);
  let out = parts[0]!;
  for (let i = 1; i < parts.length && out.length < 24; i++) out += `, ${parts[i]}`;
  return out;
}

export interface Glance { key: GroupKey; label: string; line: string; tone: Tone | null; items: Headline[] }

export function glanceGroups(pool: readonly Headline[], fallback: Partial<Record<GroupKey, string | null>>): Glance[] {
  return GROUPS.filter(({ key }) => key !== "biz" || !!fallback.biz).map(({ key, label }) => {
    const items = pool.filter((h) => groupOf(h) === key), top = items[0];
    return { key, label: label(), items, line: top ? shortLine(top.title) : fallback[key] || m.bld_group_nothing(), tone: top ? top.tone : null };
  });
}

export const firstGroup = (pool: readonly Headline[]): GroupKey => (pool[0] ? groupOf(pool[0]) : "building");
