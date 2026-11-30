// A place of several neighborhoods named the way people say it (QA-262): "Astoria (North)-Ditmars-Steinway",
// "Astoria (Central)" and "Astoria (East)-Woodside (North)" are Astoria, and Bedford-Stuyvesant's West and
// East are Bedford-Stuyvesant. The words the names share, cut at a word's end; else the names listed.

/** The names listed in a sentence: "A and B", "A, B and C". */
export const listNames = (ns: readonly string[]) =>
  ns.length < 3 ? ns.join(" and ") : `${ns.slice(0, -1).join(", ")} and ${ns.at(-1)}`;

/** The words several neighborhood names begin with, or undefined when they share no whole name. */
export function sharedName(ns: readonly string[]): string | undefined {
  if (!ns.length) return undefined;
  // "Old Astoria-Hallets Point" is part of Astoria: read without its "Old" when the others share the rest.
  if (ns.length > 1 && ns.some((x) => /^Old\s/.test(x)) && ns.some((x) => !/^Old\s/.test(x))) {
    const shared = sharedName(ns.map((x) => x.replace(/^Old\s+/, "")));
    if (shared) return shared;
  }
  if (ns.length === 1) return ns[0]!.replace(/\s*\([^)]*\)$/, "");
  let n = 0;
  while (ns.every((x) => x[n] !== undefined && x[n] === ns[0]![n])) n++;
  // Back off to the end of a whole word: "Bushwick (" is Bushwick; "Harlem" in "Harlem (South)" is whole.
  const cut = ns.every((x) => x.length === n || !/[A-Za-z0-9']/.test(x[n]!))
    ? n
    : ns[0]!.slice(0, n).search(/[^A-Za-z0-9']*[A-Za-z0-9']*$/);
  const name = ns[0]!.slice(0, cut).replace(/[\s(\-,/]+$/, "");
  // Whole names only: what follows in each is a qualifier, "(West)" or "-Woodside", not another word ("East Village").
  const qualified = ns.every((x) => /^(\s*[(-]|\s*$)/.test(x.slice(name.length)));
  return qualified && /[A-Za-z]{3}/.test(name) ? name : undefined;
}

/** The name for the places together: the shared name, else the list. */
export const groupName = (ns: readonly string[]) => sharedName(ns) ?? listNames(ns);
