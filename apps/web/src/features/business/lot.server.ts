// Server-only read for a building page's "Businesses here" (ADR 0024): the lot's rows from the
// businesses set's lots file (one per tax block) and the index's inspection actions they point at.
import type { BusinessIndex, LotFile } from "@bludhaven/schema/businesses";
import { immutable, json, manifest } from "../dossier/data.server";
import { businessTitle } from "../../lib/businessSearch";
import { onLot, type OnLot } from "./onLot";

/** The Socrata tables the rows come from, for their dates: DOHMH inspections and DCWP licenses. */
const FOOD = "43nn-pn8j";
const LICENSES = "w7w3-xahh";

export interface LotBusinesses {
  /** Names already in sign case ("Joe's Pizza"), so the page needs no name code of its own. */
  rows: OnLot[];
  /** Each source's last update (YYYY-MM-DD). */
  food: string | null;
  dcwp: string | null;
}

/** The businesses on a lot, or null when the set has no lots files or nothing is on the lot. */
export async function lotBusinesses(bbl: string): Promise<LotBusinesses | null> {
  const f = (await manifest("businesses").catch(() => undefined))?.files;
  if (!f?.lots || !f.index) return null;
  const path = `${f.lots}${bbl.slice(0, 6)}.json`;
  const lot = (await immutable(path, () => json<LotFile>(path)).catch(() => undefined))?.lots?.[bbl];
  if (!lot?.length) return null;
  const idx = await immutable(f.index, () => json<BusinessIndex>(f.index!)).catch(() => undefined);
  if (!idx) return null;
  return {
    rows: onLot(lot, idx.actions).map((r) => ({ ...r, name: businessTitle(r.name) })),
    food: idx.as_of[FOOD] ?? null,
    dcwp: idx.as_of[LICENSES] ?? null,
  };
}
