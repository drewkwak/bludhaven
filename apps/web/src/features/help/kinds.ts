// The kinds of free help switched on (Food, Health, ... Restrooms), shared by the map's Help layer,
// its side panel and the search box. Kept in the link's hash (#hk=food,wifi) so a shared link shows
// the same kinds; no hk means every kind.
import { useSyncExternalStore } from "react";
import { hashWithKinds, kindsFromHash } from "../../lib/helpKinds";

let kinds: Set<number> | null = null;
const subs = new Set<() => void>();
const read = () => (kinds ??= kindsFromHash(typeof location === "undefined" ? "" : location.hash));

/** Show exactly these kinds (indexes into HELP_KINDS). */
export function setHelpKinds(next: Iterable<number>) {
  kinds = new Set(next);
  if (typeof location !== "undefined") {
    const h = hashWithKinds(location.hash, kinds);
    if (h !== location.hash) history.replaceState(history.state, "", `${location.pathname}${location.search}${h}`);
  }
  for (const f of subs) f();
}

/**
 * A tap on a kind. With every kind on it shows that kind alone (someone looking for food wants the
 * food); after that it adds or removes the kind. Removing the last one turns every kind back on.
 */
export function toggleHelpKind(k: number, all: number) {
  const now = read();
  const next = new Set(now.size === all ? [] : now);
  if (now.size === all) next.add(k);
  else if (next.has(k)) next.delete(k);
  else next.add(k);
  setHelpKinds(next.size ? next : Array.from({ length: all }, (_, i) => i));
}

export function useHelpKinds(): ReadonlySet<number> {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    read,
    read,
  );
}
