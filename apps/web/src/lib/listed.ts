// Which datasets the site counts as its own: the ones /catalog lists. Every page that states how many
// datasets Pier has (home, guide, donate, catalog, a place's dossier) counts with this one rule, so
// the numbers cannot drift apart. Plumbing (the base map, the nearby index), paused datasets and
// derived files the catalog does not describe (lookups, tiles) are left out.

/** Datasets that are part of the site's plumbing, not data a reader looks up. */
export const PLUMBING: ReadonlySet<string> = new Set(["geo", "around"]);

/** The ids of the root manifest's datasets that the catalog lists. `named` says whether the catalog describes an id. */
export function listedDatasets(
  datasets: Readonly<Record<string, { paused?: boolean }>>,
  named: (id: string) => boolean,
): string[] {
  return Object.entries(datasets)
    .filter(([k, e]) => !PLUMBING.has(k) && !e.paused && named(k))
    .map(([k]) => k);
}
