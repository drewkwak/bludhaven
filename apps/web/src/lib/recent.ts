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
  // "Is Bushwick safe" and "is bushwick safe?" are one search: case and a closing mark don't make a new one.
  const key = (x: string) => x.toLowerCase().replace(/[\s?.!¿¡]+$/u, "");
  save([t, ...load().filter((x) => key(x) !== key(t))].slice(0, MAX));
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

const never = () => () => {};

/**
 * False on the server and while the page hydrates, true once this browser's list can be read. Until
 * then the guide draws placeholder rows that recentSlotScript sizes to this device's list, so the
 * searches arriving after hydration fill rows already on screen instead of pushing the page down.
 */
export function useRecentRead(): boolean {
  return useSyncExternalStore(never, () => true, () => false);
}

/** The most rows the placeholder draws: one per search the list can keep. */
export const RECENT_MAX = MAX;

/**
 * Run inline right after the placeholder group with that id, before the first paint: shows the group
 * when this device keeps searches and hides the rows past their count. Reads only the count.
 */
export function recentSlotScript(id: string): string {
  return `try{var l=JSON.parse(localStorage.getItem(${JSON.stringify(KEY)})||"[]"),n=0;if(Array.isArray(l))for(var i=0;i<l.length;i++)if(typeof l[i]=="string")n++;n=Math.min(n,${MAX});var g=document.getElementById(${JSON.stringify(id)});if(g&&n>0){g.style.display="";var r=g.getElementsByTagName("li");for(var j=n;j<r.length;j++)r[j].style.display="none"}}catch(e){}`;
}
