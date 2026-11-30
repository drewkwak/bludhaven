// Page titles the pages show. Head tags (titles, descriptions, JSON-LD) are built in ../seo/pages.
import { formatBbl } from "@bludhaven/schema/building";
import { prettyAddress } from "./format";
import type { BuildingView, PlaceView } from "./types";

/**
 * The name a building goes by, when it has one: an official landmark's (Empire State Building, QA-206),
 * else a residential complex's (Stuyvesant Town).
 */
export const lotName = (st: BuildingView["status"]) =>
  st?.landmark?.landmark?.trim() || st?.named?.name?.trim() || st?.complex?.name?.trim() || undefined;

export function buildingTitle(v: BuildingView) {
  return prettyAddress(v.lot.a) ?? `Lot ${formatBbl(v.bbl)}`;
}

/**
 * A building page's name and the line under it: an official landmark by its name, then the address
 * the person typed, then the tax lot's (QA-206, QA-165).
 */
export function headerNames(named: string | undefined, typed: string | undefined, listedAs: string) {
  const title = named ?? typed ?? listedAs;
  const under = named ? (typed ? `${typed} · tax lot listed as ${listedAs}` : listedAs) : typed ? `Tax lot listed as ${listedAs}` : null;
  return { title, under };
}

export const placeTitle = (v: PlaceView) => (v.kind === "tract" ? v.name.replace("Census tract", "Tract") : v.name);

