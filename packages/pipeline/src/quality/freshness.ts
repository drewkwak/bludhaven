// bun pipeline freshness: is what Pier shows as new as what the city has? The last step of the daily
// refresh. For each set people rely on being current it compares the city's own last-updated time
// with the one our copy was built from, and fails the run when a set has fallen behind, so a set that
// quietly drops out of the refresh is noticed in days and not weeks. Writes pub/freshness.json,
// which the site's owner alert reads.
import { decodeDataset, decodeRoot } from "@bludhaven/schema";
import { log } from "../log";
import { parsed } from "../publish/loose";
import { openStore, PUB } from "../publish/publish";
import type { Store } from "../publish/store";
import { viewMeta } from "../sources/socrata/meta";

/** Dataset -> days our copy may trail the city's (or, for a set built from others, days since it was built). */
export const KEEP_CURRENT: Record<string, number> = {
  // What a building page counts and lists.
  hpdopen: 3,
  lotrecords: 3,
  buildings: 10,
  lotstatus: 10,
  // The housing maps.
  hpd: 3,
  evictions: 3,
  "311": 3,
  dob: 3,
  affordable: 10,
  // Built from the others.
  landlords: 4,
  around: 4,
  standouts: 4,
  placeviews: 4,
  // The refresh's "sets" job: a failure there doesn't fail the run, so a set that keeps failing shows here.
  alpr: 45,
  lotdeeds: 14,
  subway: 14,
  asp: 14,
  restrooms: 14,
  facilityplaces: 14,
  help: 7,
  violence: 7,
  placenames: 7,
};

export interface Behind {
  dataset: string;
  /** The city table that has moved on, or null when the set itself is old. */
  source: string | null;
  days: number;
  allowed: number;
}
export interface Freshness {
  v: 1;
  checked_at: string;
  behind: Behind[];
}

const DAY = 86_400_000;
const SOCRATA_ID = /^[a-z0-9]{4}-[a-z0-9]{4}$/;

/**
 * One set against the city's times (table id -> ms): the table it trails by the most, if too far. A
 * table the city updated after our build counts from the build at most: one that changes monthly is a
 * month newer than ours the day it changes. An update our build should have had counts in full.
 */
export function behindBy(
  { dataset, allowed }: Pick<Behind, "dataset" | "allowed">,
  m: { refreshed_at: string; source_updated_at: Record<string, string> },
  city: ReadonlyMap<string, number>,
  now: number,
): Behind | undefined {
  const built = Date.parse(m.refreshed_at);
  const tables = Object.entries(m.source_updated_at).flatMap(([source, at]) => {
    const theirs = city.get(source) ?? Number.NaN;
    const gap = (theirs - Date.parse(at)) / DAY;
    const days = theirs > built ? Math.min(gap, (now - built) / DAY) : gap;
    return Number.isFinite(days) ? [{ source, days }] : [];
  });
  const gaps = tables.length > 0 ? tables : [{ source: null, days: (now - built) / DAY }];
  const worst = gaps.reduce((a, b) => (b.days > a.days ? b : a));
  return worst.days > allowed
    ? { dataset, source: worst.source, days: Math.round(worst.days * 10) / 10, allowed }
    : undefined;
}

export async function checkFreshness(
  store: Store = openStore(),
  now = Date.now(),
  updated = async (id: string) => (await viewMeta(id)).rowsUpdatedAt * 1000,
) {
  const json = async (p: string) => parsed(await store.get(PUB + p));
  const root = decodeRoot(await json("manifest.json"));
  const behind: Behind[] = [];
  const city = new Map<string, number>();
  for (const [ds, allowed] of Object.entries(KEEP_CURRENT)) {
    const e = root.datasets[ds];
    if (!e) {
      log(`freshness: ${ds} is not published`);
      continue;
    }
    const m = decodeDataset(await json(e.manifest));
    for (const id of Object.keys(m.source_updated_at))
      if (SOCRATA_ID.test(id) && !city.has(id)) {
        // A table the city took down has no time to compare with; the set's own checks cover it.
        const at = await updated(id).catch(() => undefined);
        if (at !== undefined) city.set(id, at);
      }
    const b = behindBy({ dataset: ds, allowed }, m, city, now);
    if (b) behind.push(b);
  }
  const report: Freshness = { v: 1, checked_at: new Date(now).toISOString(), behind };
  await store.put(`${PUB}freshness.json`, JSON.stringify(report), "application/json");
  return report;
}

export async function runFreshness() {
  const { behind } = await checkFreshness();
  if (!behind.length) return log(`freshness: ${Object.keys(KEEP_CURRENT).length} sets are current`);
  const lines = behind.map(
    (b) =>
      `${b.dataset}: ${b.source ? `the city's ${b.source} is ${b.days} days newer than ours` : `built ${b.days} days ago`} (allowed ${b.allowed})`,
  );
  throw new Error(`freshness: ${behind.length} sets have fallen behind:\n  ${lines.join("\n  ")}`);
}
