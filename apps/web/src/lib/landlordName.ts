// A landlord named in a search ("Pinnacle", "Acme Management LLC", "who owns Roadrunner Realty"): the
// owner network's page (/o) when one network carries the name, a pick when several do. Read from the
// landlords index's names files (packages/pipeline/src/indexes/landlords.ts), which file each network
// under its own name and the organizations on its lots.
import { nameKeys, nameWords } from "@bludhaven/schema/businesses";

/** [name as shown, network id, lots, homes, 1 when the name is an organization the network links]. */
export type LandlordRow = [name: string, id: string, lots: number, homes: number, org?: 1];

export interface LandlordFiles {
  /** The names folder of the published landlords index, if it has one. */
  dir: () => Promise<string | undefined>;
  rows: (path: string) => Promise<LandlordRow[]>;
}

/** Words that ask for a landlord, never part of the name asked for. */
const ASKING = new Set(
  (
    "landlord landlords owner owners owned owns own who whos is are was the a an by of buildings building " +
    "find search look up show me my for what does do named called network portfolio company companies list"
  ).split(" "),
);
/** Words many landlords' names carry: matched when typed, but never enough on their own. */
const GENERIC = new Set(
  "management mgmt realty real estate group properties property associates holdings llc inc corp co and nyc ny new york".split(
    " ",
  ),
);

/** A search that says it wants a landlord: then a landlord's name is read before a business's. */
export const landlordAsked = (q: string) =>
  /\b(landlords?|owners?|owned by|owns|management|mgmt|realty|properties|holdings)\b/i.test(q);

export interface LandlordHit {
  id: string;
  name: string;
  lots: number;
  homes: number;
}

/** Networks whose name, or an organization's, has every distinctive word typed; biggest first. */
export async function landlordsNamed(q: string, files: LandlordFiles, max = 8): Promise<LandlordHit[]> {
  const words = nameWords(q).filter((w) => !ASKING.has(w));
  const need = words.filter((w) => !GENERIC.has(w));
  if (!need.length || need.every((w) => w.length < 3)) return [];
  const dir = await files.dir();
  if (dir === undefined) return [];
  // The file of the longest whole word (the last may be cut short): the fewest names to read.
  const whole = need.length > 1 && need.at(-1) === words.at(-1) ? need.slice(0, -1) : need;
  const key = nameKeys(whole.reduce((a, b) => (b.length > a.length ? b : a)))[0];
  if (!key) return [];
  const rows = await files.rows(`${dir}${key}.json`).catch((): LandlordRow[] => []);
  const last = words.at(-1);
  // Every word typed is a word of the name; the last may be cut short, as it is while typing.
  const fits = (name: string) => {
    const ws = nameWords(name);
    return words.every((w) => ws.some((x) => x === w || (w === last && w.length >= 3 && x.startsWith(w))));
  };
  const by = new Map<string, LandlordHit & { exact: boolean; own: boolean }>();
  for (const [name, id, lots, homes, org] of rows) {
    if (!fits(name)) continue;
    const exact = nameWords(name).filter((w) => !GENERIC.has(w)).length === need.length;
    const had = by.get(id);
    // A network found by its own name shows that name; else the organization's.
    if (!had || (!org && !had.own) || (exact && !had.exact)) by.set(id, { id, name, lots, homes, exact, own: !org });
  }
  return [...by.values()]
    .sort((a, b) => Number(b.exact) - Number(a.exact) || b.homes - a.homes || b.lots - a.lots)
    .slice(0, max)
    .map(({ id, name, lots, homes }) => ({ id, name, lots, homes }));
}
