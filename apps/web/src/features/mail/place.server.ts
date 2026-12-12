// A Watch's building named the way its page names it, read on the server from the buildings set,
// so an email never carries a name a visitor typed.
import { blockOf } from "@bludhaven/schema/building";
import { blockFile, buildingsFiles } from "../dossier/data.server";
import { prettyAddress } from "../dossier/format";
import { isBbl } from "./shape";

/** The lot's address ("1 Stuyvesant Oval"), or undefined for a lot the buildings set lacks. */
export async function placeOf(bbl: string): Promise<string | undefined> {
  if (!isBbl(bbl)) return undefined;
  const b = await buildingsFiles().catch(() => undefined);
  if (!b) return undefined;
  const lot = (await blockFile(`${b.lots}${blockOf(bbl)}.json`).catch(() => undefined))?.lots[bbl];
  if (!lot) return undefined;
  return prettyAddress(lot.a) ?? `${bbl.slice(0, 1)}-${bbl.slice(1, 6)}-${bbl.slice(6)}`;
}
