// The building as the question named it ("350 5th Ave", "Empire State Building"), so an answer about
// a tax lot says the address asked, not the lot's first address on file ("338 5th Avenue").
import { addressesIn, namedBuilding } from "./addresses";
import { addressWords } from "./addressWords";

export function askedBuilding(q: string | undefined): string | undefined {
  if (!q) return undefined;
  const typed = addressesIn(q, 1)[0] ?? namedBuilding(q);
  return typed ? addressWords(typed) : undefined;
}
