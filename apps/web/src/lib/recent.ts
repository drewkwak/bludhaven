// The last few searches typed on this device, offered when the search box is opened (in place of the
// Casefile sidebar). Kept in this browser only; nothing leaves the device.
import { useSyncExternalStore } from "react";

const KEY = "bh-recent";
const MAX = 5;
let list: string[] | null = null;
const subs = new Set<() => void>();
const EMPTY: string[] = [];

function load(): string[] {
  if (list) return list;
  try {
    const got: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    list = Array.isArray(got) ? got.filter((x): x is string => typeof x === "string").slice(0, MAX) : [];
  } catch {
    list = [];
  }
  return list;
}

function save(next: string[]) {
  list = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage off: the list still works for this page */
  }
  subs.forEach((f) => f());
}

/** Adds a search at the top; the same words again move up instead of repeating. */
export function addRecent(text: string) {
  const t = text.trim().replace(/\s+/g, " ");
  if (t.length < 2 || t.length > 200) return;
  save([t, ...load().filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, MAX));
}

/** Drops one search from the list. */
export function removeRecent(text: string) {
  save(load().filter((x) => x !== text));
}

/** Empties the list on this device. */
export function clearRecent() {
  save([]);
}

export function useRecent(): string[] {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => (typeof window === "undefined" ? EMPTY : load()),
    () => EMPTY,
  );
}
