// Page titles the pages show. Head tags (titles, descriptions, JSON-LD) are built in ../seo/pages.
import { formatBbl } from "@bludhaven/schema/building";
import { prettyAddress } from "./format";
import type { BuildingView, PlaceView } from "./types";
import { m } from "../../paraglide/messages.js";

/**
 * The name a building goes by, when it has one: an official landmark's (Empire State Building, QA-206),
 * else a residential complex's (Stuyvesant Town).
 */
export const lotName = (st: BuildingView["status"]) =>
  st?.landmark?.landmark?.trim() || st?.named?.name?.trim() || st?.complex?.name?.trim() || undefined;

export function buildingTitle(v: BuildingView) {
  return prettyAddress(v.lot.a) ?? m.bld_lot_title({ bbl: formatBbl(v.bbl) });
}

/**
 * A building page's name and the line under it: an official landmark by its name, then the address
 * the person typed, then the tax lot's (QA-206, QA-165).
 */
export function headerNames(named: string | undefined, typed: string | undefined, listedAs: string) {
  const title = named ?? typed ?? listedAs;
  const under = named ? (typed ? m.bld_listed_as_after({ typed, listed: listedAs }) : listedAs) : typed ? m.bld_listed_as({ listed: listedAs }) : null;
  return { title, under };
}

/**
 * A tract's name as the page writes it: the city's "Census tract 76" reads "Tract 76" ("Sector censal
 * 76"), or "tract 76" inside a sentence.
 */
export const tractLabel = (name: string, inSentence = false) =>
  name.replace("Census tract", inSentence ? m.bld_tract_word_lower() : m.bld_tract_word());

export const placeTitle = (v: PlaceView) => (v.kind === "tract" ? tractLabel(v.name) : v.name);

