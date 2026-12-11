// When the one-time donation card (Ask.tsx, DonateNudge) appears: on a visitor's third different
// building or business page in one New York day, then not again for 30 days. Pure, so it is tested
// without a browser; the state lives in the visitor's own localStorage and never leaves it.

/** Distinct pages in one day before the card shows. */
export const NUDGE_AT = 3;
/** How long the card stays away once it has shown. */
export const NUDGE_QUIET_MS = 30 * 24 * 60 * 60 * 1000;
export const NUDGE_KEY = "pier.ask";

export interface NudgeState {
  /** The New York date the pages were counted on, YYYY-MM-DD. */
  day: string;
  /** The page paths seen that day. */
  seen: string[];
  /** Epoch ms before which the card stays away. */
  quiet?: number;
}

/** Today in New York, YYYY-MM-DD. */
export const nyDay = (now: number) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

/** A stored state, checked: anything malformed starts over. */
export function readNudge(raw: string | null): NudgeState | undefined {
  try {
    const x: unknown = JSON.parse(raw ?? "null");
    if (typeof x !== "object" || x === null) return undefined;
    const day: unknown = Reflect.get(x, "day");
    const seen: unknown = Reflect.get(x, "seen");
    const quiet: unknown = Reflect.get(x, "quiet");
    if (typeof day !== "string" || !Array.isArray(seen)) return undefined;
    const paths = seen.filter((p): p is string => typeof p === "string").slice(-20);
    return { day, seen: paths, ...(typeof quiet === "number" ? { quiet } : {}) };
  } catch {
    return undefined;
  }
}

/** Counts a page view and says whether the card shows on it, with the day's page count. */
export function visit(
  prev: NudgeState | undefined,
  path: string,
  now: number,
): { state: NudgeState; show: boolean; n: number } {
  const day = nyDay(now);
  const seen = prev && prev.day === day ? prev.seen : [];
  const next = seen.includes(path) ? seen : [...seen, path].slice(-20);
  const quiet = prev?.quiet !== undefined && prev.quiet > now ? prev.quiet : undefined;
  const show = quiet === undefined && next.length >= NUDGE_AT;
  const until = show ? now + NUDGE_QUIET_MS : quiet;
  const state: NudgeState = { day, seen: next, ...(until === undefined ? {} : { quiet: until }) };
  return { state, show, n: next.length };
}
