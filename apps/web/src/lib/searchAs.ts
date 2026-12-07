// What the next search is for, picked in a search box's "searching for" menu (features/search/SearchAs).
// One value for the page: the home box and the header's box show the same pick, and the header's
// search, which runs what either box sends, reads it.
import { useSyncExternalStore } from "react";
import type { SearchAs } from "../features/search/route";

let current: SearchAs = "auto";
const told = new Set<() => void>();

export const searchAsNow = () => current;

export function setSearchAs(as: SearchAs) {
  if (as === current) return;
  current = as;
  for (const f of told) f();
}

const watch = (f: () => void) => {
  told.add(f);
  return () => told.delete(f);
};

export const useSearchAs = (): [SearchAs, (as: SearchAs) => void] => [
  useSyncExternalStore(watch, searchAsNow, () => "auto" as const),
  setSearchAs,
];
