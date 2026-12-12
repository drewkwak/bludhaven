// Active help kinds synced with URL hash (#hk=food,wifi).
import { useSyncExternalStore } from "react";
import { hashWithKinds, kindsFromHash } from "../../lib/helpKinds";

let kinds: Set<number> | null = null;
let seen = "";
const subs = new Set<() => void>();
const hkOf = (hash: string) => /(?:^#|&)hk=[^&]*/.exec(hash)?.[0] ?? "";
const read = () => {
  const hash = typeof location === "undefined" ? "" : location.hash;
  const key = hkOf(hash);
  if (!kinds || key !== seen) { seen = key; kinds = kindsFromHash(hash); }
  return kinds;
};
if (typeof window !== "undefined") {
  const changed = () => { if (hkOf(location.hash) !== seen) for (const f of subs) f(); };
  window.addEventListener("hashchange", changed);
  window.addEventListener("popstate", changed);
}

export function setHelpKinds(next: Iterable<number>) {
  kinds = new Set(next);
  if (typeof location !== "undefined") {
    const h = hashWithKinds(location.hash, kinds);
    if (h !== location.hash) history.replaceState(history.state, "", `${location.pathname}${location.search}${h}`);
    seen = hkOf(location.hash);
  }
  for (const f of subs) f();
}

export function toggleHelpKind(k: number, all: number) {
  const now = read();
  const next = new Set(now.size === all ? [] : now);
  if (now.size === all) next.add(k);
  else if (next.has(k)) next.delete(k);
  else next.add(k);
  setHelpKinds(next.size ? next : Array.from({ length: all }, (_, i) => i));
}

export const useHelpKinds = (): ReadonlySet<number> => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), read, read);
export const currentHelpKinds = (): ReadonlySet<number> => read();
