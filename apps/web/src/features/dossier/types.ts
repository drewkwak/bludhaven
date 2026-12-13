// What the building and place pages receive from the server: plain, serializable, already trimmed.
import type { LaneKey, Lot } from "@bludhaven/schema/building";
import type { NetworkFile, NetworkKey } from "@bludhaven/schema/owners";
import type { Stand } from "./stand";
import type { StandoutLevel } from "@bludhaven/schema";
import type { OpenViolation } from "./openviol";
import type { StreetRow } from "./streets";

/** Worth knowing (ADR 0018) for one place: what clears the bar, already worded on the server. */
export interface Worth { level: StandoutLevel | "lot"; id: string; items: { m: string; text: string; facts: string }[]; also: string | null }

export type PlaceKind = "tract" | "nta" | "zip";

export interface RentSeries {
  level: "tract" | "nta" | "zip";
  baseYear: number | null;
  /** One point per published estimate; v and m are real dollars a month (m is the 90% margin). */
  points: { year: number; period: string; v: number | null; m: number | null; top: boolean }[];
  source: string;
  refreshed: string | null;
  /** Reference lines on the same years as points: the typical place of this kind, and the neighborhood. */
  compare?: { key: "typical" | "parent"; label: string; values: (number | null)[] }[];
  /** Where the latest estimate, and the change since basePeriod, stand among every place of this kind. */
  stand?: { amount: Stand | null; change: Stand | null; basePeriod: string | null };
}

export interface LaneMeta {
  key: LaneKey;
  sources: string[];
  /** Months since 2000-01 of the first and last record loaded. */
  first: number | null;
  last: number | null;
  lots: number;
}

export interface BuildingView {
  bbl: string;
  lot: Lot;
  place: { tract: string | null; tractName: string | null; nta: string | null; ntaName: string | null; borough: string };
  rent: RentSeries | null;
  owner: { name: string; n: number; units: number; lots: [string, string | null, number | null][] } | null;
  around: { lots: number; units: number; top: [string, string | null, number | null, number, number][] } | null;
  /** Other lots on the same tax block, for links: [bbl, address, homes]. */
  block?: [bbl: string, address: string | null, units: number | null][];
  /** The owner network the lot is in (ADR 0013), if any. */
  network?: NetworkSummary | null;
  /** Worth knowing about the lot's tract. */
  worth?: Worth | null;
  /** Worth knowing about the lot itself, against buildings like it (ADR 0020). */
  worthLot?: Worth | null;
  /** The worst still-open HPD violations by name (the hpdopen set), with open counts by class; absent when not published. */
  openViol?: {
    open: Partial<Record<"C" | "B" | "A" | "I", number>>; worst: OpenViolation[];
    /** Of every open violation published by name (up to ten), the ones HPD placed on a floor: for the 3D view. */
    onFloors?: { cls: string; story: number }[];
  } | null;
  /** The footprints set's cell folder (ADR 0022), when published: the 3D view reads the cells around the lot. */
  footprints?: string | null;
  /** The transit set's trip graph, when published: the Subway panel plans trips from the building. */
  trip?: { graph: string; names: string | null; places: string | null } | null;
  /** Approved or permitted new buildings that could shade this one (the planned set, ADR 0025), nearest first. */
  planned?: PlanNear[] | null;
  /** Where the lot sits (lotfacts): zoned schools, nearest subway, parks and flood maps, for the home report. */
  near?: import("../compare/data.server").LotNear | null;
  /** The building's standing with the city (lotstatus set), for the home report. */
  status?: import("./headlines").LotStatus | null;
  /** The lot's sunlight brief worked out ahead (lotsun set), shown before the 3D view could work it out. */
  sun?: { lot: import("./stage/hologram/lotsun").LotSun; days: import("./stage/hologram/lotsun").LotSunDays } | null;
  /** The subway from this address (subway set): station, trains above ground, elevators, delays, late nights. */
  subway?: import("../../lib/subway").SubwayFacts | null;
  /** Street cleaning on the curbs out front (asp set): the nearest blocks' sides and their signs. */
  asp?: import("../park/data.server").AspNear | null;
  /** The nearest public restroom the city lists as open (restrooms set), within a walk. */
  restroom?: import("../restrooms/data.server").RestroomNear | null;
  /** Restaurants and licensed businesses on this lot (businesses set, ADR 0024). */
  businesses?: import("../business/lot.server").LotBusinesses | null;
  /** Internet on the lot's census block (broadband set) and the energy grade, in words (utilityWords.ts); only while shown. */
  utilities?: {
    internet: import("./utilityWords").InternetView | null;
    energy: import("./utilityWords").EnergyView | null;
    /** NYCHA homes: the city's free internet program is worth asking about. */
    nycha: boolean;
    /** Does anyone live here (housingKind is not "none")? */
    homes: boolean;
  } | null;
  /** The home report's candidates (headlines.ts), worked out on the server, and the basics row; the page adds sunlight and picks. */
  home?: {
    pool: import("./headlines").Headline[];
    basics: import("./HomeReport").Basics;
    /** Similar rental buildings within a ten-minute walk that clearly do better (betterNearby.ts). */
    better?: { here: number; list: import("./betterNearby").Better[]; vs?: import("./betterNearby").BetterVs } | null;
  } | null;
  /** Rental, co-op, condo, public or none (headlines.ts housingKind), worked out on the server. */
  housing?: import("./headlines").HousingKind;
  /** The newest ACRIS deed with a real price (lotdeeds), so the report card and the timeline agree (QA-189). */
  lastDeed?: { d: string; usd: number; lots: number; part: boolean } | null;
  /** The life of the building (life.ts): dated lines, oldest first, from deeds, loans, tax bills and city records. */
  life?: import("./life").Life | null;
  /** The street map's URL (/streetmap.svg), when the basemap is published and the lot has a point. */
  map?: string | null;
  meta: {
    set: string; plutoAsOf: string | null; owners: boolean; lots: number; lanes: LaneMeta[]; refreshed: string;
    /** Lane measures in this build (ADR 0017); hpdviol.open carries the time its snapshot was pulled. Absent in older builds. */
    measures?: { key: string; first: number | null; last: number | null; lots: number; asOf?: string | null }[];
    /** Rent-stabilized unit years in this build, and whom to credit. */
    rentstab?: { first: number; last: number; lots: number; sources: string[] } | null;
  };
}

export interface PlaceEvents {
  ds: string;
  label: string;
  unit: string;
  years: number[];
  values: (number | null)[];
  /** The median area of the same kind, each year. */
  typical: (number | null)[];
  partialYear: number | null;
  through: string | null;
  crosswalked: boolean;
  refreshed: string;
  source: string;
  /** Spots in this place whose yearly count was capped (one address booking thousands): what they had, and what counts. */
  capped?: { year: number; count: number; counted: number }[];
}

export interface PlaceView {
  kind: PlaceKind;
  id: string;
  name: string;
  parents: { kind: "nta" | "borough"; id: string; name: string }[];
  children: { kind: "tract"; id: string; name: string; rent: { v: number | null; m: number | null; top: boolean } | null }[];
  rent: RentSeries | null;
  events: PlaceEvents[];
  lots: { lots: number; units: number; top: [string, string | null, number | null, number, number][] } | null;
  /** A tract's every addressed building, by street (buildings files.streets); null elsewhere or before it is published. */
  streets?: StreetRow[] | null;
  buildingsRefreshed: string | null;
  /** [lon, lat] of a point inside the place. */
  at?: [number, number] | null;
  /** The borough, also for a ZIP (from its nearest tract). */
  borough?: string | null;
  /** Places to link to: tracts in the same neighborhood, neighborhoods nearby, nearby ZIPs. */
  nearby?: { kind: PlaceKind; id: string; name: string; sub?: string }[];
  worth?: Worth | null;
  /** The place map's URL (/placemap.svg), when the basemap and the place's tiles are published. */
  map?: string | null;
}

/** A building page's view of its owner network: who, how big, and what links this lot. */
export interface NetworkSummary {
  id: string;
  name: string;
  office: boolean;
  n: number;
  units: number;
  orgs: number;
  /** The keys that link this lot. */
  via: NetworkKey[];
  /** The network's largest other lots: [bbl, address, homes]. */
  lots: [bbl: string, address: string | null, units: number | null][];
  /** Its housing-code record from the landlords index, when that index has the network. */
  record?: NetworkRecord | null;
}

/** A landlord network's HPD record over the landlords index window (months as y*12+m-1, like the index). */
export interface NetworkRecord {
  from: number; to: number;
  homes: number; lots: number;
  violations: number; per100: number;
  /** Ranked only with min_homes or more: then pct is the share of ranked networks with a lower rate. */
  ranked: boolean; minHomes: number; pct: number | null; median: number | null;
  complaints: number | null;
  /** Its worst building on HPD violations per home over the same months (3 homes or more), when the index has one. */
  worst?: { bbl: string; address: string | null; homes: number; violations: number } | null;
}

export interface NetworkView {
  file: NetworkFile;
  refreshed: string;
  /** How many networks the build found, for scale. */
  networks: number | null;
  /** Every tax lot in the city frame (CITY_FRAME), the ground the footprint is drawn on. */
  city: string | null;
  /** Land, water and borough lines in the same frame, drawn from the map's borough tiles: always there when the map is. */
  ground: string | null;
  /** Its housing-code record from the landlords index (ADR 0015), when the index has it. */
  record?: NetworkRecord | null;
  /** HPD violations per lot over the record's months; a lot not listed has none. Null before the index has them. */
  lotViolations?: Record<string, number> | null;
}

/** A planned building near a lot (ADR 0025): its filing, how far and which way from the lot, and its outline. */
export interface PlanNear {
  job: string;
  /** The planned building's tax lot, for its page. Absent in builds before Nov 30. */
  bbl?: string;
  address: string | null;
  stories: number;
  /** Permitted height, metres. */
  heightM: number;
  status: "approved" | "permitted";
  since: string;
  /** From the lot's point to the nearest corner of the planned lot, metres, and the compass word for its direction. */
  distM: number;
  side: string;
  /** The footprint cell its rings are stored against, and the rings (decimetres, as in the tile). */
  cell: [number, number];
  rings: number[][];
}
