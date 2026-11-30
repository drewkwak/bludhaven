// The lot an address belongs to, by the city's own listing (QA-198). The geocoder answers an address with
// the building it found there, which can be a neighbour on the same block: "2342 1st Ave" comes back as
// the condo on Wagner Houses' block, and "341 8th Ave" as Penn South's condo billing lot, while PLUTO
// lists each address as its own lot. When another lot on the block is listed under the asked address and
// this one isn't, that lot is the one the person meant.
import type { BlockFile } from "@bludhaven/schema/building";
import { cleanAsked } from "../../lib/asked";
import { sameAddress } from "../../lib/askedName";

/** A condo's billing lot (75xx): the page for the building is the lot PLUTO lists the address under. */
const billing = (bbl: string) => /^75\d\d$/.test(bbl.slice(6));

/** The other lot on the block that PLUTO lists under the asked address, when this lot isn't listed under it. */
export function lotListedAt(block: BlockFile, bbl: string, asked: string | undefined): string | undefined {
  const a = cleanAsked(asked);
  if (!a) return undefined;
  const here = block.lots[bbl];
  if (here?.a && sameAddress(a, here.a)) return undefined;
  // Only a lot PLUTO places on the map: a condo's base lot can linger in the file with an address but no
  // point, zip or footprint, a thinner page than the lot the geocoder found (QA-204).
  const hits = Object.entries(block.lots).filter(
    ([k, l]) => k !== bbl && !!l.a && l.lon != null && sameAddress(a, l.a),
  );
  // Several lots under one address (a condo's billing and base lots): the building, then the most homes.
  hits.sort(([ka, la], [kb, lb]) => Number(billing(ka)) - Number(billing(kb)) || (lb.u ?? 0) - (la.u ?? 0));
  return hits[0]?.[0];
}
