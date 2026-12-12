// Serializable server -> client view types for building, place, and network dossiers.
import type { LaneKey, Lot } from "@bludhaven/schema/building";
import type { NetworkFile, NetworkKey } from "@bludhaven/schema/owners";
import type { StandoutLevel } from "@bludhaven/schema";
import type { Stand } from "./stand";
import type { OpenViolation } from "./openviol";

export interface Worth { level: StandoutLevel | "lot"; id: string; items: { m: string; text: string; facts: string }[]; also: string | null }
export type PlaceKind = "tract" | "nta" | "zip";
export interface RentSeries {
  level: PlaceKind; baseYear: number | null;
  points: { year: number; period: string; v: number | null; m: number | null; top: boolean }[];
  source: string; refreshed: string | null;
  compare?: { key: "typical" | "parent"; label: string; values: (number | null)[] }[];
  stand?: { amount: Stand | null; change: Stand | null; basePeriod: string | null };
}
export interface LaneMeta { key: LaneKey; sources: string[]; first: number | null; last: number | null; lots: number }

export interface BuildingView {
  bbl: string; lot: Lot;
  place: { tract: string | null; tractName: string | null; nta: string | null; ntaName: string | null; borough: string };
  rent: RentSeries | null;
  owner: { name: string; n: number; units: number; lots: [string, string | null, number | null][] } | null;
  around: { lots: number; units: number; top: [string, string | null, number | null, number, number][] } | null;
  block?: [bbl: string, address: string | null, units: number | null][];
  network?: NetworkSummary | null;
  worth?: Worth | null;
  worthLot?: Worth | null;
  openViol?: { open: Partial<Record<"C" | "B" | "A" | "I", number>>; worst: OpenViolation[]; onFloors?: { cls: string; story: number }[] } | null;
  footprints?: string | null;
  trip?: { graph: string; names: string | null; places: string | null } | null;
  planned?: PlanNear[] | null;
  near?: import("../compare/data.server").LotNear | null;
  status?: import("./headlines").LotStatus | null;
  sun?: { lot: import("./stage/hologram/lotsun").LotSun; days: import("./stage/hologram/lotsun").LotSunDays } | null;
  subway?: import("../../lib/subway").SubwayFacts | null;
  asp?: import("../park/data.server").AspNear | null;
  restroom?: import("../restrooms/data.server").RestroomNear | null;
  businesses?: import("../business/lot.server").LotBusinesses | null;
  utilities?: { internet: import("./utilityWords").InternetView | null; energy: import("./utilityWords").EnergyView | null; nycha: boolean; homes: boolean } | null;
  home?: { pool: import("./headlines").Headline[]; basics: import("./BuildingCards").Basics; better?: { here: number; list: import("./betterNearby").Better[]; vs?: import("./betterNearby").BetterVs } | null } | null;
  housing?: import("./headlines").HousingKind;
  lastDeed?: { d: string; usd: number; lots: number; part: boolean } | null;
  life?: import("./life").Life | null;
  map?: string | null;
  meta: {
    set: string; plutoAsOf: string | null; owners: boolean; lots: number; lanes: LaneMeta[]; refreshed: string;
    measures?: { key: string; first: number | null; last: number | null; lots: number; asOf?: string | null }[];
    rentstab?: { first: number; last: number; lots: number; sources: string[] } | null;
  };
}

export interface PlaceEvents {
  ds: string; label: string; unit: string; years: number[]; values: (number | null)[]; typical: (number | null)[];
  partialYear: number | null; through: string | null; crosswalked: boolean; refreshed: string; source: string;
  capped?: { year: number; count: number; counted: number }[];
}
export interface PlaceView {
  kind: PlaceKind; id: string; name: string;
  parents: { kind: "nta" | "borough"; id: string; name: string }[];
  children: { kind: "tract"; id: string; name: string; rent: { v: number | null; m: number | null; top: boolean } | null }[];
  rent: RentSeries | null; events: PlaceEvents[];
  lots: { lots: number; units: number; top: [string, string | null, number | null, number, number][] } | null;
  buildingsRefreshed: string | null;
  at?: [number, number] | null; borough?: string | null;
  nearby?: { kind: PlaceKind; id: string; name: string; sub?: string }[];
  worth?: Worth | null; map?: string | null;
}

export interface NetworkSummary {
  id: string; name: string; office: boolean; n: number; units: number; orgs: number;
  via: NetworkKey[]; lots: [bbl: string, address: string | null, units: number | null][]; record?: NetworkRecord | null;
}
export interface NetworkRecord {
  from: number; to: number; homes: number; lots: number; violations: number; per100: number;
  ranked: boolean; minHomes: number; pct: number | null; median: number | null; complaints: number | null;
  worst?: { bbl: string; address: string | null; homes: number; violations: number } | null;
}
export interface NetworkView {
  file: NetworkFile; refreshed: string; networks: number | null; city: string | null; ground: string | null;
  record?: NetworkRecord | null; lotViolations?: Record<string, number> | null;
}
export interface PlanNear {
  job: string; bbl?: string; address: string | null; stories: number; heightM: number; status: "approved" | "permitted";
  since: string; distM: number; side: string; cell: [number, number]; rings: number[][];
}
