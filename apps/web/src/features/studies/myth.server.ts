// The claim-by-claim study layout (renter.server.ts): what people say, held up against the public
// records one claim at a time, then what it means for someone renting, block by block.

export type Verdict = "myth" | "mostly myth" | "partly true" | "true";

export type MythStudy = {
  kind: "myth";
  slug: string;
  approved: boolean;
  /** The page's crumb; "Myth check" when left out. */
  crumb?: string;
  kicker: string;
  /** The display figure and what it counts. */
  figure: string;
  figureNote: string;
  title: string;
  lede: string;
  claims: {
    claim: string;
    verdict: Verdict;
    answer: string;
    evidence: string;
    see?: { href: string; label: string };
  }[];
  /** The place against every other neighborhood: its value, the typical one, and its rank (1 = most). */
  measures: {
    title: string;
    body: string;
    /** Head of the first column; "Measure" when left out. */
    rowHead?: string;
    /** Column heads for the three figures; "Here", "Typical" and "Rank" when left out. */
    cols?: [string, string, string];
    /** extra, when given, fills the third column in place of the rank. */
    rows: { label: string; place: number; typical: number; unit: string; rank?: number; of?: number; extra?: string; note: string }[];
  };
  /** A link under the lede and in Next, such as the address lookup. */
  lookup?: { href: string; label: string };
  /** What it means where you live: who it applies to, what it means, and what to do. */
  blocks: { title: string; body: string; rows: { where: string; share: string; means: string; todo: string; see?: { href: string; label: string } }[] };
  history?: { title: string; rows: { when: string; what: string }[] };
  sure: string;
  notShown: string;
  method: string[];
  sources: { name: string; note: string }[];
  date: string;
};
