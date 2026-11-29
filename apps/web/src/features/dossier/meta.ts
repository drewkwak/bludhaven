// Page titles the pages show. Head tags (titles, descriptions, JSON-LD) are built in ../seo/pages.
import { formatBbl } from "@bludhaven/schema/building";
import { prettyAddress } from "./format";
import type { BuildingView, PlaceView } from "./types";

export function buildingTitle(v: BuildingView) {
  return prettyAddress(v.lot.a) ?? `Lot ${formatBbl(v.bbl)}`;
}

export const placeTitle = (v: PlaceView) => (v.kind === "tract" ? v.name.replace("Census tract", "Tract") : v.name);

