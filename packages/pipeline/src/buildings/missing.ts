import { fieldsOf, listOf, parsed } from "../publish/loose";

/** Everything a buildings manifest's headline says a build has: lanes, each lane's tables, measures, stabilized units. */
function partsOf(headline: unknown): string[] {
  const h = fieldsOf(headline);
  const keyOf = (x: unknown) => String(fieldsOf(x).key);
  return [
    ...listOf(h.lanes).flatMap((l) => [
      keyOf(l),
      ...listOf(fieldsOf(l).sources).map((s) => `${keyOf(l)} (${String(s)})`),
    ]),
    ...listOf(h.measures).map(keyOf),
    ...(h.rentstab === null || h.rentstab === undefined ? [] : ["rentstab"]),
  ];
}

/** What the live build (its manifest file) has that the next one's headline lacks. */
export function missingFrom(live: Uint8Array | string | undefined, next: unknown): string[] {
  const has = new Set(partsOf(next));
  return partsOf(fieldsOf(parsed(live)).headline).filter((k) => !has.has(k));
}
