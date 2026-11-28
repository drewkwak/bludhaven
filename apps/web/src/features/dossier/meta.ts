// Page titles and descriptions. Small on purpose: route head() imports this, not the pages.
import { usd } from "@bludhaven/schema/format";
import { formatBbl, monthOf } from "@bludhaven/schema/building";
import { buildingClass, prettyAddress } from "./format";
import type { BuildingView, PlaceView } from "./types";

export function buildingTitle(v: BuildingView) {
  return prettyAddress(v.lot.a) ?? `Lot ${formatBbl(v.bbl)}`;
}

export const buildingDescription = (v: BuildingView) => {
  const kind = buildingClass(v.lot.c);
  const y = monthOf(Math.max(...v.meta.lanes.map((l) => l.last ?? 0)));
  return `${buildingTitle(v)}, ${v.place.borough}: ${kind ?? "building"}${v.lot.u != null ? ` with ${v.lot.u} homes` : ""}. Owner, HPD and DOB records month by month through ${y.year}, and rent in its tract.`;
};

export const placeTitle = (v: PlaceView) => (v.kind === "tract" ? v.name.replace("Census tract", "Tract") : v.name);

export const placeDescription = (v: PlaceView) => {
  const pts = v.rent?.points.filter((p) => p.v != null) ?? [];
  const l = pts[pts.length - 1];
  return `${placeTitle(v)}${v.parents.length ? `, ${v.parents.map((p) => p.name).join(", ")}` : ""}: ${l ? `median rent ${usd(l.v!, l.m)} (${l.period}), ` : ""}HPD, DOB, 311 and crime records by year, and its busiest buildings.`;
};
