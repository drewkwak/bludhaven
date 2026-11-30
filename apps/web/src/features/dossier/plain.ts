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
  "Stabilized rent rises only by the yearly Rent Guidelines Board cap, with a right to renew.";

/** Class C, in words, for the first time a report says it. */
export const CLASS_C_MEANS =
  "Class C is the most serious: no heat, lead paint, blocked exits.";
