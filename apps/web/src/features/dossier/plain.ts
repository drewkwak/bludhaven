// The city's words in plain ones, for the home report: each term a renter might not know is said in
// words where it appears, not behind a hover (plain-language pass, Nov 30).

/** What each tax break is for. Both make the owner keep the rentals rent-stabilized while it runs. */
export const TAX_BREAK_FOR: Record<string, string> = {
  "J-51": "a city property tax cut for renovating",
  "421-a": "a city property tax cut for building new apartments",
};

/** "J-51 is a city property tax cut for renovating. ", or nothing for a program without words here. */
export const taxBreakIs = (prog: string) => (TAX_BREAK_FOR[prog] ? `${prog} is ${TAX_BREAK_FOR[prog]}. ` : "");

/** Rent stabilization in one sentence, for a headline that turns on it. */
export const STABILIZED_MEANS =
  "A stabilized rent can only rise by what the city's Rent Guidelines Board allows each year, and the tenant can always renew.";

/** Class C, in words, for the first time a report says it. */
export const CLASS_C_MEANS =
  "Class C is the city's most serious kind, such as no heat, lead paint or a blocked fire exit.";

/** A record lane in a sentence, in words: the agency named by what it does, not its initials (Karen round 29: "403 HPD complaints"). */
export const LANE_WORDS: Record<string, string> = {
  hpdviol: "housing code violations",
  hpdcomp: "tenant complaints to the city's housing agency",
  dobviol: "Buildings Department violations",
  ecb: "Buildings Department tickets",
  dobcomp: "complaints to the Buildings Department",
  permits: "work permits",
  filings: "plans filed for construction work",
  // "161 311 requests" ran two numbers together (QA r60).
  "311": "requests to 311",
};
