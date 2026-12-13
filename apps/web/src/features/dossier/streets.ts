// Every building in a census tract, by street (buildings `files.streets`): the tract page's
// directory, so each building page is linked from a page the place index reaches in a few steps.
import { prettyAddress } from "./format";

/** One tract's file: [bbl, DOF address, homes] for every lot with an address, in BBL order. */
export interface TractStreetsFile {
  v: 1;
  lots: [bbl: string, address: string, homes: number][];
}

/** A street and its buildings: [bbl, house number] in house-number order. */
export type StreetRow = [street: string, lots: [bbl: string, number: string][]];

/** "49 WEST 33 STREET" -> ["49", "WEST 33 STREET"]; Queens hyphens kept ("37-12"); no number -> "". */
export function splitAddress(a: string): [number: string, street: string] {
  const x = a.replace(/\s+/g, " ").trim();
  const [, num, street] = /^(\d+[A-Z]?(?:-\d+[A-Z]?)?(?:\s1\/2)?)\s(.+)$/i.exec(x) ?? [];
  return num != null && street != null ? [num.toUpperCase(), street] : ["", x];
}

/** House numbers in walking order: 2 before 10, 37-02 before 37-10, plain before lettered. */
const houseKey = (n: string) => n.split(/[-\s]/).map((p) => Number.parseInt(p, 10) || 0);
const byHouse = (a: string, b: string) => {
  const x = houseKey(a),
    y = houseKey(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return a.localeCompare(b);
};

/** Spelled-out ordinals DOF sometimes writes ("FIFTH AVENUE" beside "5 AVENUE"), as numbers. */
const ORDINAL: Record<string, string> = { FIRST: "1", SECOND: "2", THIRD: "3", FOURTH: "4", FIFTH: "5", SIXTH: "6", SEVENTH: "7", EIGHTH: "8", NINTH: "9", TENTH: "10", ELEVENTH: "11", TWELFTH: "12" };
const STREET_WORD = /^(ST|STREET|AVE|AV|AVENUE|PL|PLACE|RD|ROAD|DR|DRIVE|TER|TERRACE|LN|LANE|CT|COURT)$/;
const numbered = (street: string) => {
  const w = street.toUpperCase().split(" ");
  return w.map((x, i) => (ORDINAL[x] != null && STREET_WORD.test(w[i + 1] ?? "") ? ORDINAL[x] : x)).join(" ");
};

/** The street as the page writes it: "WEST 33 STREET" -> "West 33rd Street"; "FIFTH AVENUE" -> "5th Avenue". */
export const prettyStreet = (street: string) => (prettyAddress(`1 ${numbered(street)}`) ?? street).replace(/^1 /, "");

/**
 * The tract's lots grouped by street, streets in alphabetical order of their written name and
 * buildings in house-number order. A lot without a house number keeps its whole address as the
 * street, so a named place ("CENTRAL PARK") still gets its own row.
 */
export function streetRows(file: TractStreetsFile): StreetRow[] {
  const by = new Map<string, [string, string][]>();
  for (const [bbl, a] of file.lots) {
    if (!a) continue;
    const [num, street] = splitAddress(a);
    const name = prettyStreet(street);
    const list = by.get(name);
    if (list) list.push([bbl, num]);
    else by.set(name, [[bbl, num]]);
  }
  return [...by.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))
    .map(([street, lots]) => [street, lots.sort((x, y) => byHouse(x[1], y[1]) || x[0].localeCompare(y[0]))]);
}
