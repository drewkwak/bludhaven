// The building page's record types in everyday words, for someone who doesn't know the agencies:
// "Housing code violations" before "HPD violations". The agency's own name stays in the tooltip.
export const PLAIN_LANES: Record<string, { many: string; one: string }> = {
  hpdviol: { many: "Housing code violations", one: "housing code violation" },
  // The dataset has one row per problem, and one call to HPD often lists several, so a row is a problem, not a complaint.
  hpdcomp: { many: "Housing problems reported", one: "housing problem reported" },
  litig: { many: "Housing court cases", one: "housing court case" },
  bedbug: { many: "Bedbug filings", one: "bedbug filing" },
  rodent: { many: "Rat inspections", one: "rat inspection" },
  dobviol: { many: "Building code violations", one: "building code violation" },
  ecb: { many: "Building code fines", one: "building code fine" },
  dobcomp: { many: "Building complaints", one: "building complaint" },
  permits: { many: "Permits issued", one: "permit issued" },
  filings: { many: "Construction filings", one: "construction filing" },
  sales: { many: "Sales", one: "sale" },
  evict: { many: "Evictions", one: "eviction" },
  // "161 311 calls" ran two numbers together (QA r60).
  "311": { many: "Requests to 311", one: "request to 311" },
};

/** The plain name for a lane, falling back to its own label. */
export const plainLane = (key: string, label: string) => PLAIN_LANES[key]?.many ?? label;

/** "2 housing code violations", "1 housing problem reported": the count's noun in plain words. */
export const plainCount = (key: string, label: string, n: number) => {
  const p = PLAIN_LANES[key];
  if (!p) return label.toLowerCase();
  return n === 1 ? p.one : p.many.replace(/^(?!\d)\w/, (c) => c.toLowerCase());
};
