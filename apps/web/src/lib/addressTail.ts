// "8911 Merrick Blvd Jamaica", "350 5th Ave Midtown": an address with only its neighborhood after it
// is that address in the neighborhood's borough, not a question about it (messy-address pass, Nov 30).
import { addressesIn } from "./addresses";
import type { Places } from "./data";
import { parseQuestion } from "./parse";

const BORO_OF_NTA: Record<string, string> = {
  MN: "Manhattan",
  BX: "Bronx",
  BK: "Brooklyn",
  QN: "Queens",
  SI: "Staten Island",
};

/** "8911 merrick blvd, Queens" for "8911 merrick blvd jamaica"; undefined when anything else follows the address. */
export function addressInPlace(text: string, places: Places): string | undefined {
  const a = addressesIn(text);
  if (a.length !== 1) return undefined;
  const at = text.toLowerCase().indexOf(a[0]!.toLowerCase());
  if (at < 0 || text.slice(0, at).trim()) return undefined;
  const tail = text.slice(at + a[0]!.length).replace(/^[\s,]+|[\s,.]+$/g, "");
  if (!tail || tail.split(/\s+/).length > 4) return undefined;
  const p = parseQuestion(tail, places);
  if (!p.place || p.compare || Object.keys(p.patch).length) return undefined;
  const boro =
    p.place.kind === "borough"
      ? p.place.name
      : p.place.kind === "nta"
        ? BORO_OF_NTA[p.place.id.slice(0, 2)]
        : undefined;
  return boro ? `${a[0]}, ${boro}` : undefined;
}

/** The same number and street in more than one borough among the suggestions ("89 E 42 St" in Manhattan and Brooklyn). */
export function inSeveralBoroughs(labels: string[]): boolean {
  const first = labels[0]?.split(",")[0]?.trim().toLowerCase();
  if (!first) return false;
  const boros = new Set(
    labels
      .filter((l) => l.split(",")[0]!.trim().toLowerCase() === first)
      .map((l) =>
        l
          .split(",")[1]
          ?.trim()
          .replace(/\s*\d{5}$/, ""),
      ),
  );
  return boros.size > 1;
}

/** Sorts Manhattan's row of an address found in several boroughs first: the one people usually mean. */
export const manhattanFirst = (label: string): number => (/\b(Manhattan|New York)\b/.test(label) ? 0 : 1);
