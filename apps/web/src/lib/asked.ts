// The address a person asked for, carried in a link (?n= on /compare, ?a= on /b) so the page can
// show it: a lot is named by PLUTO's one address ("338 5 AVENUE"), and the person may have searched
// another address on the same lot ("350 5th Ave"). The lot's own address stays on the page beside it.

/** An address as typed or picked, or undefined when the text isn't one: a house number and a street, kept short. */
export function cleanAsked(s: unknown): string | undefined {
  if (typeof s !== "string") return undefined;
  const a = s.split(",")[0]!.replace(/\s+/g, " ").trim();
  return /^\d+[A-Za-z]?(?:-\d+)?\s+[A-Za-z0-9][A-Za-z0-9 .'-]{1,48}$/.test(a) ? a : undefined;
}

/** The names for a compare link, one per entity, "" where there is none; undefined when there are none. */
export const namesParam = (names: (string | undefined)[]) =>
  names.some(Boolean) ? names.map((x) => (x ? (cleanAsked(x) ?? "") : "")).join("|") : undefined;

/** The asked names to carry in a link: the shown title where it was asked for, else none. */
export const askedNames = (es: { title: string; listed?: string }[]) => es.map((e) => (e.listed ? e.title : undefined));

/** The house number an address starts with ("350", "34-12", "12A"), upper-cased. */
const houseNumber = (x: string | null | undefined) => /^\s*(\d+[A-Z]?(?:-\d+)?)\s/i.exec(x ?? "")?.[1]?.toUpperCase();

/**
 * Is a typed address one this lot is listed under? Its house number must be the lot's or one of its
 * other addresses', so a link can't name a page with words of its own choosing.
 */
export const askedOnLot = (asked: string, lot: { a: string | null; aka?: string[] }) => {
  const n = houseNumber(asked);
  return !!n && [lot.a, ...(lot.aka ?? [])].some((x) => houseNumber(x) === n);
};
