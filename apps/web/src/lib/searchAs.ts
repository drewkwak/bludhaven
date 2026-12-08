// What the next search is for. Two values for the page, shared by the home box and the header's box:
// the kind the reader picked ("auto" until they pick one), and what the search reads the words as
// while they type (features/search/SearchAs shows it as a tag in the box, with the other readings).
import { useSyncExternalStore } from "react";
import type { SearchAs } from "../features/search/route";

/** What the words in the box read as on Auto; null while the box is empty or nothing is read yet. */
export type Reading = Exclude<SearchAs, "auto"> | null;

let current: SearchAs = "auto";
let reading: Reading = null;
const told = new Set<() => void>();
const tell = () => {
  for (const f of told) f();
};

export const searchAsNow = () => current;
const readingNow = () => reading;

export function setSearchAs(as: SearchAs) {
  if (as === current) return;
  current = as;
  tell();
}

export function setReading(r: Reading) {
  if (r === reading) return;
  reading = r;
  tell();
}

const watch = (f: () => void) => {
  told.add(f);
  return () => told.delete(f);
};

export const useSearchAs = (): [SearchAs, (as: SearchAs) => void] => [
  useSyncExternalStore(watch, searchAsNow, () => "auto" as const),
  setSearchAs,
];

export const useReading = (): Reading => useSyncExternalStore(watch, readingNow, () => null);
