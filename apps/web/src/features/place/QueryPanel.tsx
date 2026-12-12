// The panel for a question Ask answered on its own (ADR 0015): lazy-loads only the matching engine chunk.
import { lazy, Suspense, type ComponentType } from "react";
import { placeAsked } from "../../lib/crime";
import type { MeasureRef, Query } from "@bludhaven/schema";
import type { Need } from "../../lib/askLocal";
import { boroughNtas, placeVerdictOf } from "../../lib/placeVerdict";
import type { Boot } from "../../lib/boot";
import type { Places } from "../../lib/data";
import { BORO_OF_FIPS } from "../../lib/monthly";
import { measuresOf, multiRanked, profiled } from "../../lib/profileRef";
import type { Nav } from "../shell/Workspace";
import { m as msg } from "../../paraglide/messages.js";

const from = <M, K extends keyof M>(load: () => Promise<M>, k: K) =>
  lazy(async () => ({ default: (await load())[k] as ComponentType<Record<string, unknown>> })) as unknown as M[K];

const loadRanks = () => import("./specs/ranks");
const loadTopics = () => import("./specs/topics");
const loadTrends = () => import("./specs/trends");
const loadLot = () => import("./specs/lot");

const R = {
  LandlordRank: from(loadRanks, "LandlordRank"), LandlordStanding: from(loadRanks, "LandlordStanding"),
  MultiRank: from(loadRanks, "MultiRank"), EnvironmentRank: from(loadRanks, "EnvironmentRank"),
  IntersectionRank: from(loadRanks, "IntersectionRank"), Response311: from(loadRanks, "Response311"),
  ShareRank: from(loadRanks, "ShareRank"), TopLots: from(loadRanks, "TopLots"),
  AffordableRank: from(loadRanks, "AffordableRank"), GentrifyRank: from(loadRanks, "GentrifyRank"),
  HealthRank: from(loadRanks, "HealthRank"), BikeLaneEffect: from(loadRanks, "BikeLaneEffect"),
  StabCount: from(loadRanks, "StabCount"), StabLoss: from(loadRanks, "StabLoss"),
  NewHomes: from(loadRanks, "NewHomes"), WalkRank: from(loadRanks, "WalkRank"),
  CuisineRank: from(loadRanks, "CuisineRank"), SubwayCrime: from(loadRanks, "SubwayCrime"),
  CategoryRank: from(loadRanks, "CategoryRank"), PrecinctRank: from(loadRanks, "PrecinctRank"),
};
const T = {
  ProfilePanel: from(loadTopics, "ProfilePanel"), KindPlaces: from(loadTopics, "KindPlaces"),
  StandoutsTop: from(loadTopics, "StandoutsTop"), RestaurantList: from(loadTopics, "RestaurantList"),
  Birthplace: from(loadTopics, "Birthplace"), HateCrimes: from(loadTopics, "HateCrimes"),
  RentVerdict: from(loadTopics, "RentVerdict"), PlaceVerdict: from(loadTopics, "PlaceVerdict"),
  RelateRent: from(loadTopics, "RelateRent"), NeedPanel: from(loadTopics, "NeedPanel"),
  CameraCount: from(loadTopics, "CameraCount"), CrimeKinds: from(loadTopics, "CrimeKinds"),
  Violence: from(loadTopics, "Violence"),
};
const Tr = {
  MonthChanged: from(loadTrends, "MonthChanged"), YearToDate: from(loadTrends, "YearToDate"),
  YearPeak: from(loadTrends, "YearPeak"), ChangeSince: from(loadTrends, "ChangeSince"),
  NightNoise: from(loadTrends, "NightNoise"), PlaceTrend: from(loadTrends, "PlaceTrend"),
  RentSeason: from(loadTrends, "RentSeason"),
};
const L = {
  HeatSeason: from(loadLot, "HeatSeason"), NearestSubway: from(loadLot, "NearestSubway"),
  BlockWork: from(loadLot, "BlockWork"), LotLane: from(loadLot, "LotLane"),
  BuildingVerdict: from(loadLot, "BuildingVerdict"), LotFact: from(loadLot, "LotFact"),
  BlockRats: from(loadLot, "BlockRats"),
};
const CompareMost = from(() => import("./Compare"), "CompareMost");
const MeasurePanel = from(() => import("./Measures"), "MeasurePanel");

function compareSides(query: Query, places: Places | undefined): { cmp?: string[]; sides?: { name: string; ids: string[] }[] } {
  if (query.op !== "compare" || query.entities.length < 2) return {};
  if (query.entities.every((e) => e.kind === "nta")) return { cmp: query.entities.map((e) => e.id) };
  if (!places || !query.entities.every((e) => e.kind === "borough")) return {};
  const sides = query.entities.map((e) => ({ name: places.borough[e.id]?.[0] ?? e.id, ids: boroughNtas(e.id, places.nta) }));
  return { cmp: sides.flatMap((x) => x.ids), sides };
}

export function QueryPanel({ query, q, boot, places, nav, ask, focus }: { query: Query; q?: string; boot: Boot; places: Places | undefined; nav: Nav; ask: (q: string) => void; focus?: string }) {
  const m0 = query.measures[0], m1 = query.measures[1], ds = m0 && "dataset" in m0 ? m0 : undefined, one = query.entities[0];
  const area = profiled(query), pv = placeVerdictOf(query), several = measuresOf(query);
  const share = query.op === "rank" && ds?.dataset === "share" && ds.cat ? { base: ds.cat, cats: query.measures.slice(1).flatMap((m) => ("dataset" in m && m.dataset === ds.cat && m.cat ? [m.cat] : [])) } : undefined;
  const afford = query.op === "rank" && ds?.dataset === "rent" && !!m1 && "dataset" in m1 && m1.dataset === "nypd";
  const gentrify = query.op === "rank" && ds?.dataset === "rent" && !!m1 && "dataset" in m1 && m1.dataset === "dobbisjobs";
  const multi = share || afford || gentrify ? undefined : multiRanked(query, q);
  const net = query.op === "profile" && one?.kind === "network" ? one.id : undefined;
  const { cmp, sides: boroSides } = compareSides(query, places);
  const since = query.op === "trend" && query.entities.every((e) => e.kind === "nta") && query.measures.some((m) => "preset" in m && m.preset === "all") ? query.entities.map((e) => e.id).join("+") : undefined;
  const monthAll = query.op === "trend" && one?.kind === "city" && query.measures.some((m) => "preset" in m && m.preset === "all");
  const ytdM = query.op === "trend" && query.time.kind === "span" && query.time.to === query.time.from + 1 && query.time.to === new Date().getFullYear() && (one?.kind === "city" || one?.kind === "borough") ? query.measures.find((m): m is MeasureRef => "dataset" in m) : undefined;
  const yearsM = query.op === "trend" && (query.time.kind === "series" || (query.time.kind === "span" && !ytdM)) && query.entities.length === 1 && (one?.kind === "city" || one?.kind === "borough") ? query.measures.find((m): m is MeasureRef => "dataset" in m) : undefined;
  const ek = query.entities.map((e) => `${e.kind}:${e.id}`).join(), boro = query.entities.find((e) => e.kind === "borough")?.id;
  const whereOne = one?.kind === "borough" ? places?.borough[one.id]?.[0] ?? msg.pl2_the_borough() : msg.pl2_new_york_city();
  let el = null;

  if (query.op === "records" && ds?.dataset === "kinds" && q) el = <T.KindPlaces key={`${ds.cat}:${ek}:${q}`} q={q} at={query.entities} boot={boot} places={places} />;
  else if (several) el = <MeasurePanel key={`${focus}:${several.length}`} boot={boot} places={places} focusId={focus} refs={several} nav={nav} />;
  else if (query.op === "records" && ds?.dataset === "ask" && ds.cat) el = <T.NeedPanel key={`${ds.cat}:${q}`} need={ds.cat as Need} q={q} places={places} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "rent" && ds.cat === "season") el = <Tr.RentSeason key={ek} at={query.entities} q={q} places={places} ask={ask} />;
  else if (monthAll) el = <Tr.MonthChanged boot={boot} nav={nav} ask={ask} />;
  else if (ytdM && one) el = <Tr.YearToDate key={`${ytdM.dataset}.${ytdM.cat}.${one.id}`} dataset={ytdM.dataset} cat={ytdM.cat} boro={one.kind === "borough" ? BORO_OF_FIPS[one.id] : undefined} where={whereOne} boot={boot} nav={nav} ask={ask} />;
  else if (yearsM && one) el = <Tr.YearPeak key={`${yearsM.dataset}.${yearsM.cat}.${one.id}.${query.time.kind === "span" ? `${query.time.from}-${query.time.to ?? ""}` : ""}`} dataset={yearsM.dataset} cat={yearsM.cat} range={query.time.kind === "span" ? query.time : undefined} boro={one.kind === "borough" ? BORO_OF_FIPS[one.id] : undefined} where={whereOne} boot={boot} nav={nav} />;
  else if (since) el = <Tr.ChangeSince key={since} id={since} from={query.time.kind === "span" ? query.time.from : undefined} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (pv?.topic === "rent") el = <T.RentVerdict key={pv.ids.join()} ids={pv.ids} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (pv?.borough) {
    const ids = places ? boroughNtas(pv.borough, places.nta) : [], name = ids.length ? places!.nta[ids[0]!]?.[1] : undefined;
    el = ids.length ? <T.PlaceVerdict key={`${pv.topic}:${pv.borough}`} topic={pv.topic} ids={ids} name={name === "Bronx" ? msg.pl2_the_bronx() : name} boot={boot} places={places} nav={nav} ask={ask} /> : null;
  } else if (pv) el = <T.PlaceVerdict key={`${pv.topic}:${pv.ids.join()}`} topic={pv.topic} ids={pv.ids} q={q} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (cmp) {
    const lead = query.measures.flatMap((m) => ("dataset" in m ? [m] : []));
    el = <CompareMost key={`${cmp.join()}:${lead.map((m) => `${m.dataset}.${m.cat ?? ""}`).join()}`} ids={cmp} sides={boroSides} lead={lead} q={q} boot={boot} places={places} nav={nav} ask={ask} />;
  } else if (query.op === "trend" && ds?.dataset === "noise311" && (ds.cat === "night" || ds.cat === "day") && one && (one.kind === "lot" || one.kind === "tract" || one.kind === "nta")) el = <Tr.NightNoise key={`${ds.cat}:${ek}`} hour={ds.cat} at={{ kind: one.kind, ids: query.entities.filter((e) => e.kind === one.kind).map((e) => e.id) }} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "trend" && query.time.kind === "series" && ds && one && (one.kind === "tract" || one.kind === "nta" || one.kind === "zip") && query.entities.every((e) => e.kind === one.kind)) el = <Tr.PlaceTrend key={`${ds.dataset}.${ds.cat}:${ek}`} level={one.kind} ids={query.entities.map((e) => e.id)} dataset={ds.dataset} cat={ds.cat} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (area) el = <T.ProfilePanel key={`${area.level}:${area.id}`} level={area.level} id={area.id} boot={boot} places={places} nav={nav} />;
  else if (net) el = <R.LandlordStanding key={net} id={net} measure={ds?.cat ?? "hpdviol"} boot={boot} />;
  else if (share?.cats.length) el = <R.ShareRank key={`${share.base}:${share.cats.join(",")}`} dataset={share.base} cats={share.cats} q={q} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (gentrify) el = <R.GentrifyRank boot={boot} places={places} nav={nav} ask={ask} />;
  else if (afford) el = <R.AffordableRank key={q} q={q} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (multi) el = <R.MultiRank key={`${multi.dir}:${multi.level}`} {...multi} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "buildings" && ds.cat === "heat" && one?.kind === "lot") el = <L.HeatSeason key={one.id} bbl={one.id} q={q} boot={boot} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "buildings" && ds.cat?.startsWith("lane-") && one?.kind === "lot") el = <L.LotLane key={`${one.id}:${ds.cat}`} bbl={one.id} lane={ds.cat.slice(5)} q={q} boot={boot} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "buildings" && ds.cat === "verdict" && one?.kind === "lot") el = <L.BuildingVerdict key={one.id} bbl={one.id} q={q} boot={boot} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "buildings" && (ds.cat === "owner" || ds.cat === "sale") && one?.kind === "lot") el = <L.LotFact key={`${one.id}.${ds.cat}`} bbl={one.id} kind={ds.cat} q={q} boot={boot} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "buildings" && ds.cat === "rats" && one?.kind === "lot") el = <L.BlockRats key={one.id} bbl={one.id} q={q} boot={boot} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "transit" && ds.cat === "near" && one?.kind === "lot") el = <L.NearestSubway key={one.id} bbl={one.id} q={q} boot={boot} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "buildings" && ds.cat === "work" && one?.kind === "lot") el = <L.BlockWork key={one.id} bbl={one.id} q={q} boot={boot} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "crimetypes") el = <T.CrimeKinds key={ek} at={placeAsked(query.entities, q, places)} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "violence" && (ds.cat === "murder" || ds.cat === "shooting")) el = <T.Violence key={`${ds.cat}:${ek}`} t={ds.cat} at={placeAsked(query.entities, q, places)} boot={boot} places={places} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "alpr") el = <T.CameraCount key={`${one?.kind}:${one?.id}:${q}`} at={one} q={q} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "restaurants" && (ds.cat === "closed" || ds.cat === "failing" || ds.cat === "best" || ds.cat === "pests" || ds.cat === "all")) el = <T.RestaurantList key={`${ds.cat}:${one?.id ?? ""}`} kind={ds.cat} at={one && (one.kind === "nta" || one.kind === "tract" || one.kind === "zip") ? { level: one.kind, id: one.id } : undefined} q={q} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "buildings" && ds.cat === "open") el = <R.TopLots key={query.norm.kind} perHome={query.norm.kind === "per"} boot={boot} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "ehdp" && ds.cat && /^\d+-\d+(-low)?$/.test(ds.cat)) el = <R.HealthRank key={`${ds.cat}:${ek}`} ind={Number(ds.cat.split("-")[0])} measure={Number(ds.cat.split("-")[1])} low={ds.cat.endsWith("-low")} boro={boro} boot={boot} nav={nav} ask={ask} />;
  else if (query.op === "relate" && ds?.dataset && m1 && "dataset" in m1 && m1.dataset === "rent") el = <T.RelateRent key={ds.dataset} dataset={ds.dataset} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "relate" && ds?.dataset === "bikelanes") el = <R.BikeLaneEffect boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "rentstab" && ds.cat === "units") el = <R.StabCount key={ek} at={placeAsked(query.entities, q, places)} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "rentstab" && ds.cat === "lost") el = <R.StabLoss boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "housing-database-project-level" && ds.cat === "net_units") el = <R.NewHomes boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ((ds?.dataset === "area" && ds.cat === "walk") || ds?.dataset === "subwaycrime")) el = ds.dataset === "subwaycrime" ? <R.SubwayCrime key={ds.cat} cat={ds.cat} boot={boot} ask={ask} /> : <R.WalkRank boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "standouts") el = <T.StandoutsTop boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && (ds?.dataset === "landlords" || ds?.dataset === "cuisines")) el = ds.dataset === "cuisines" ? <R.CuisineRank key={`${ds.cat}${one?.id ?? ""}`} cat={ds.cat} borough={boro} boot={boot} places={places} nav={nav} ask={ask} /> : <R.LandlordRank key={`${ds.cat}${one?.id ?? ""}`} measure={ds.cat ?? "hpdviol"} boro={boro} boot={boot} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "environment") el = <R.EnvironmentRank key={ds.cat} cat={ds.cat ?? "pm25"} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "intersections") el = <R.IntersectionRank key={`${ds.cat}:${ek}`} by={ds.cat === "cyc" || ds.cat === "ped" ? ds.cat : "severity"} q={q} at={placeAsked(query.entities, q, places)} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "311x" && ds.cat?.startsWith("days_open")) el = <R.Response311 key={ds.cat} cat={ds.cat.slice("days_open-".length) || undefined} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "birthplace") el = <T.Birthplace key={`${ds.cat}:${ek}`} cat={ds.cat ?? "all"} at={query.entities} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (ds?.dataset === "precincts" && (ds.cat === "hate" || ds.cat?.startsWith("hate_"))) el = <T.HateCrimes key={`${ds.cat}:${ek}`} bias={ds.cat.slice(5) || undefined} at={query.entities} boot={boot} places={places} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "precincts") { const [measure, cat] = (ds.cat ?? "complaints").split("-"); el = <R.PrecinctRank key={ds.cat} measure={measure!} cat={cat?.toUpperCase()} q={q} boot={boot} ask={ask} />; }
  else if (query.op === "rank" && ds && query.measures.length === 1 && query.norm.kind === "per" && query.norm.denominator === "residents" && query.entities.every((e) => e.kind === "city")) el = <R.CategoryRank key={`${ds.dataset}.${ds.cat}:${q}`} dataset={ds.dataset} cat={ds.cat} q={q} boot={boot} places={places} nav={nav} ask={ask} />;
  return el ? <Suspense fallback={null}>{el}</Suspense> : null;
}
