// The city's evictions table (6z8x-wfk4) marks each row residential or commercial, and spells it two
// ways: "Residential"/"Commercial" and, in most 2026 rows from some marshals, "R"/"C". Every pull of
// residential evictions uses the one filter here, so the counts on the map, the counts on a building
// and its named records agree.

import { fieldsOf } from "../../publish/loose";

export const EVICTIONS = "6z8x-wfk4";
const RESIDENTIAL = ["RESIDENTIAL", "R"];
const COMMERCIAL = ["COMMERCIAL", "C"];

/** SoQL: a residential eviction, however the row spells it. */
export const RESIDENTIAL_EVICTION = `upper(trim(residential_commercial_ind)) in (${RESIDENTIAL.map((c) => `'${c}'`).join(", ")})`;

/** Rows with an unreadable kind that a pull puts up with before it stops. */
const STRAY = 25;

/** The kinds in the table that are neither residential nor commercial, once they cover enough rows to matter. */
export function unknownKinds(rows: readonly unknown[]) {
  const kinds = rows.map((r) => {
    const { residential_commercial_ind: kind, n } = fieldsOf(r);
    return { kind: typeof kind === "string" ? kind.trim() : "", n: Number(n) };
  });
  const odd = kinds.filter((k) => ![...RESIDENTIAL, ...COMMERCIAL].includes(k.kind.toUpperCase()));
  return odd.reduce((n, k) => n + k.n, 0) > STRAY ? odd.map((k) => k.kind || "(blank)") : [];
}

/**
 * Stops a pull when the city starts using a kind this file doesn't know, since the filter would
 * quietly drop those rows. `read` runs one SoQL query against the table.
 */
export async function checkEvictionKinds(read: (params: Record<string, string>) => Promise<readonly unknown[]>) {
  const odd = unknownKinds(
    await read({ $select: "residential_commercial_ind, count(*) as n", $group: "residential_commercial_ind" }),
  );
  if (odd.length)
    throw new Error(
      `${EVICTIONS}: unknown residential_commercial_ind ${odd.map((k) => JSON.stringify(k)).join(", ")}; add it to sources/socrata/evictions.ts`,
    );
}
