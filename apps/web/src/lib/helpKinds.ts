// The kinds of free help switched on, as the link carries them (`#hk=food,wifi`). Kept apart from
// lib/help so the search bar and the map's first view load it without the opening-hours code.
import { HELP_KINDS, type HelpKind } from "@bludhaven/schema/help";

/** The kinds in the link's `#hk=food,wifi`; all kinds when it names none it knows. */
export function kindsFromHash(hash: string): Set<number> {
  const m = /(?:^#|&)hk=([a-z,-]+)/.exec(hash);
  const ks = (m?.[1] ?? "")
    .split(",")
    .map((k) => HELP_KINDS.indexOf(k as HelpKind))
    .filter((i) => i >= 0);
  return new Set(ks.length ? ks : HELP_KINDS.map((_, i) => i));
}

/** The hash with `hk=` set to these kinds, or removed when they are all of them. */
export function hashWithKinds(hash: string, kinds: ReadonlySet<number>): string {
  const rest = hash
    .replace(/^#/, "")
    .split("&")
    .filter((p) => p && !p.startsWith("hk="));
  if (kinds.size && kinds.size < HELP_KINDS.length)
    rest.push(`hk=${HELP_KINDS.filter((_, i) => kinds.has(i)).join(",")}`);
  return rest.length ? `#${rest.join("&")}` : "";
}

/** The place a question named (`#hn=Flushing`), for the list's heading. */
export function nameFromHash(hash: string): string | undefined {
  const m = /(?:^#|&)hn=([^&]+)/.exec(hash);
  if (!m) return undefined;
  try {
    return decodeURIComponent(m[1]!).slice(0, 60) || undefined;
  } catch {
    return undefined;
  }
}
