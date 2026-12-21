// The panel for a question Ask answered on its own (ADR 0015): which one a query opens. Loaded only
// when there is a query, so none of this code is in the map's first view; each panel loads on its own.
import { lazy, Suspense } from "react";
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

const ProfilePanel = lazy(() => import("./Profile").then((m) => ({ default: m.ProfilePanel })));
const LandlordRank = lazy(() => import("./Landlords").then((m) => ({ default: m.LandlordRank })));
const LandlordStanding = lazy(() => import("./Landlords").then((m) => ({ default: m.LandlordStanding })));
const MultiRank = lazy(() => import("./MultiRank").then((m) => ({ default: m.MultiRank })));
const EnvironmentRank = lazy(() => import("./Environment").then((m) => ({ default: m.EnvironmentRank })));
const KindPlaces = lazy(() => import("./KindPlaces").then((m) => ({ default: m.KindPlaces })));
const IntersectionRank = lazy(() => import("./Intersections").then((m) => ({ default: m.IntersectionRank })));
const Response311 = lazy(() => import("./Response311").then((m) => ({ default: m.Response311 })));
const StandoutsTop = lazy(() => import("./WorthKnowing").then((m) => ({ default: m.StandoutsTop })));
const ShareRank = lazy(() => import("./ShareRank").then((m) => ({ default: m.ShareRank })));
const RestaurantList = lazy(() => import("./RestaurantList").then((m) => ({ default: m.RestaurantList })));
const TopLots = lazy(() => import("./TopLots").then((m) => ({ default: m.TopLots })));
const AffordableRank = lazy(() => import("./AffordableRank").then((m) => ({ default: m.AffordableRank })));
const GentrifyRank = lazy(() => import("./GentrifyRank").then((m) => ({ default: m.GentrifyRank })));
const HealthRank = lazy(() => import("./HealthRank").then((m) => ({ default: m.HealthRank })));
const BikeLaneEffect = lazy(() => import("./BikeLaneEffect").then((m) => ({ default: m.BikeLaneEffect })));
const StabCount = lazy(() => import("./StabCount").then((m) => ({ default: m.StabCount })));
const StabLoss = lazy(() => import("./StabLoss").then((m) => ({ default: m.StabLoss })));
const NewHomes = lazy(() => import("./NewHomes").then((m) => ({ default: m.NewHomes })));
const MonthChanged = lazy(() => import("./MonthChanged").then((m) => ({ default: m.MonthChanged })));
const YearToDate = lazy(() => import("./YearToDate").then((m) => ({ default: m.YearToDate })));
const Birthplace = lazy(() => import("./Birthplace").then((m) => ({ default: m.Birthplace })));
const HateCrimes = lazy(() => import("./HateCrimes").then((m) => ({ default: m.HateCrimes })));
const YearPeak = lazy(() => import("./YearPeak").then((m) => ({ default: m.YearPeak })));
const ChangeSince = lazy(() => import("./ChangeSince").then((m) => ({ default: m.ChangeSince })));
const NightNoise = lazy(() => import("./NightNoise").then((m) => ({ default: m.NightNoise })));
const HeatSeason = lazy(() => import("./HeatSeason").then((m) => ({ default: m.HeatSeason })));
const PlaceTrend = lazy(() => import("./PlaceTrend").then((m) => ({ default: m.PlaceTrend })));
const WalkRank = lazy(() => import("./WalkRank").then((m) => ({ default: m.WalkRank })));
const CuisineRank = lazy(() => import("./CuisineRank").then((m) => ({ default: m.CuisineRank })));
const SubwayCrime = lazy(() => import("./SubwayCrime").then((m) => ({ default: m.SubwayCrime })));
const NearestSubway = lazy(() => import("./NearestSubway").then((m) => ({ default: m.NearestSubway })));
const BlockWork = lazy(() => import("./BlockWork").then((m) => ({ default: m.BlockWork })));
const CompareMost = lazy(() => import("./CompareMost").then((m) => ({ default: m.CompareMost })));
const LotLane = lazy(() => import("./LotLane").then((m) => ({ default: m.LotLane })));
const RentSeason = lazy(() => import("./RentSeason").then((m) => ({ default: m.RentSeason })));
const RentVerdict = lazy(() => import("./RentVerdict").then((m) => ({ default: m.RentVerdict })));
const PlaceVerdict = lazy(() => import("./PlaceVerdict").then((m) => ({ default: m.PlaceVerdict })));
const BuildingVerdict = lazy(() => import("./BuildingVerdict").then((m) => ({ default: m.BuildingVerdict })));
const LotFact = lazy(() => import("./LotFact").then((m) => ({ default: m.LotFact })));
const BlockRats = lazy(() => import("./BlockRats").then((m) => ({ default: m.BlockRats })));
const CategoryRank = lazy(() => import("./CategoryRank").then((m) => ({ default: m.CategoryRank })));
const RelateRent = lazy(() => import("./RelateRent").then((m) => ({ default: m.RelateRent })));
const NeedPanel = lazy(() => import("./NeedPanel").then((m) => ({ default: m.NeedPanel })));
const CameraCount = lazy(() => import("./CameraCount").then((m) => ({ default: m.CameraCount })));
const MeasurePanel = lazy(() => import("./Measures").then((m) => ({ default: m.MeasurePanel })));
const PrecinctRank = lazy(() => import("./Precincts").then((m) => ({ default: m.PrecinctRank })));
const CrimeKinds = lazy(() => import("./CrimeKinds").then((m) => ({ default: m.CrimeKinds })));
const Violence = lazy(() => import("./Violence").then((m) => ({ default: m.Violence })));

/** Places side by side: neighborhoods, or boroughs ("Bronx vs Brooklyn evictions") each summed from its neighborhoods. */
function compareSides(query: Query, places: Places | undefined): { cmp?: string[]; sides?: { name: string; ids: string[] }[] } {
  if (query.op !== "compare" || query.entities.length < 2) return {};
  if (query.entities.every((e) => e.kind === "nta")) return { cmp: query.entities.map((e) => e.id) };
  if (!places || !query.entities.every((e) => e.kind === "borough")) return {};
  const sides = query.entities.map((e) => ({ name: places.borough[e.id]?.[0] ?? e.id, ids: boroughNtas(e.id, places.nta) }));
  return { cmp: sides.flatMap((x) => x.ids), sides };
}

/** `ask` runs a follow-up question the way the command line does. */
export function QueryPanel({ query, q, boot, places, nav, ask, focus }: { query: Query; q?: string; boot: Boot; places: Places | undefined; nav: Nav; ask: (q: string) => void; focus?: string }) {
  const m0 = query.measures[0];
  const ds = m0 && "dataset" in m0 ? m0 : undefined;
  const area = profiled(query);
  const share = query.op === "rank" && ds?.dataset === "share" && ds.cat ? { base: ds.cat, cats: query.measures.slice(1).flatMap((m) => ("dataset" in m && m.dataset === ds.cat && m.cat ? [m.cat] : [])) } : undefined;
  const m1 = query.measures[1];
  const afford = query.op === "rank" && ds?.dataset === "rent" && !!m1 && "dataset" in m1 && m1.dataset === "nypd";
  const gentrify = query.op === "rank" && ds?.dataset === "rent" && !!m1 && "dataset" in m1 && m1.dataset === "dobbisjobs";
  const multi = share || afford || gentrify ? undefined : multiRanked(query, q);
  const net = query.op === "profile" && query.entities[0]?.kind === "network" ? query.entities[0].id : undefined;
  const { cmp, sides: boroSides } = compareSides(query, places);
  const pv = placeVerdictOf(query);
  let el = null;
  const since = query.op === "trend" && query.entities.every((e) => e.kind === "nta") && query.measures.some((m) => "preset" in m && m.preset === "all") ? query.entities.map((e) => e.id).join("+") : undefined;
  const one = query.entities[0];
  const monthAll = query.op === "trend" && one?.kind === "city" && query.measures.some((m) => "preset" in m && m.preset === "all");
  const ytdM = query.op === "trend" && query.time.kind === "span" && query.time.to === query.time.from + 1 && query.time.to === new Date().getFullYear() && (one?.kind === "city" || one?.kind === "borough") ? query.measures.find((m): m is MeasureRef => "dataset" in m) : undefined;
  // One count year by year, citywide or in a borough ("which year had the most noise complaints"): lib/askFits overTimeOf.
  // "From 2016 to 2025" is the same answer over the years named (lib/yearRange).
  const yearsM = query.op === "trend" && (query.time.kind === "series" || (query.time.kind === "span" && !ytdM)) && query.entities.length === 1 && (one?.kind === "city" || one?.kind === "borough") ? query.measures.find((m): m is MeasureRef => "dataset" in m) : undefined;
  // lib/askLocal's NEED: a building or place to pick, or data not published yet.
  const several = measuresOf(query);
  // A kind of place in an area: the places themselves, before any reading of the area as a profile.
  if (query.op === "records" && ds?.dataset === "kinds" && q) el = <KindPlaces key={`${ds.cat}:${query.entities.map((e) => `${e.kind}:${e.id}`).join()}:${q}`} q={q} at={query.entities} boot={boot} places={places} />;
  else if (several) el = <MeasurePanel key={`${focus}:${several.length}`} boot={boot} places={places} focusId={focus} refs={several} nav={nav} />;
  else if (query.op === "records" && ds?.dataset === "ask" && ds.cat) el = <NeedPanel key={`${ds.cat}:${q}`} need={ds.cat as Need} q={q} places={places} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "rent" && ds.cat === "season") el = <RentSeason key={query.entities.map((e) => e.id).join()} at={query.entities} q={q} places={places} ask={ask} />;
  else if (monthAll) el = <MonthChanged boot={boot} nav={nav} ask={ask} />;
  else if (ytdM && one) el = <YearToDate key={`${ytdM.dataset}.${ytdM.cat}.${one.id}`} dataset={ytdM.dataset} cat={ytdM.cat} boro={one.kind === "borough" ? BORO_OF_FIPS[one.id] : undefined} where={one.kind === "borough" ? places?.borough[one.id]?.[0] ?? msg.pl2_the_borough() : msg.pl2_new_york_city()} boot={boot} nav={nav} ask={ask} />;
  else if (yearsM && one) el = <YearPeak key={`${yearsM.dataset}.${yearsM.cat}.${one.id}.${query.time.kind === "span" ? `${query.time.from}-${query.time.to ?? ""}` : ""}`} dataset={yearsM.dataset} cat={yearsM.cat} range={query.time.kind === "span" ? query.time : undefined} boro={one.kind === "borough" ? BORO_OF_FIPS[one.id] : undefined} where={one.kind === "borough" ? places?.borough[one.id]?.[0] ?? msg.pl2_the_borough() : msg.pl2_new_york_city()} boot={boot} nav={nav} />;
  else if (since) el = <ChangeSince key={since} id={since} from={query.time.kind === "span" ? query.time.from : undefined} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (pv?.topic === "rent") el = <RentVerdict key={pv.ids.join()} ids={pv.ids} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (pv?.borough) {
    const ids = places ? boroughNtas(pv.borough, places.nta) : [];
    const name = ids.length ? places!.nta[ids[0]!]?.[1] : undefined;
    el = ids.length ? <PlaceVerdict key={`${pv.topic}:${pv.borough}`} topic={pv.topic} ids={ids} name={name === "Bronx" ? msg.pl2_the_bronx() : name} boot={boot} places={places} nav={nav} ask={ask} /> : null;
  } else if (pv) el = <PlaceVerdict key={`${pv.topic}:${pv.ids.join()}`} topic={pv.topic} ids={pv.ids} q={q} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (cmp) {
    // A judgment asked of both places leads with its measures ("is Bushwick vs Greenpoint safe").
    const lead = query.measures.flatMap((m) => ("dataset" in m ? [m] : []));
    el = <CompareMost key={`${cmp.join()}:${lead.map((m) => `${m.dataset}.${m.cat ?? ""}`).join()}`} ids={cmp} sides={boroSides} lead={lead} q={q} boot={boot} places={places} nav={nav} ask={ask} />;
  }
  else if (query.op === "trend" && ds?.dataset === "noise311" && (ds.cat === "night" || ds.cat === "day") && one && (one.kind === "lot" || one.kind === "tract" || one.kind === "nta")) el = <NightNoise key={`${ds.cat}:${query.entities.map((e) => e.id).join()}`} hour={ds.cat} at={{ kind: one.kind, ids: query.entities.filter((e) => e.kind === one.kind).map((e) => e.id) }} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "trend" && query.time.kind === "series" && ds && one && (one.kind === "tract" || one.kind === "nta" || one.kind === "zip") && query.entities.every((e) => e.kind === one.kind)) el = <PlaceTrend key={`${ds.dataset}.${ds.cat}:${query.entities.map((e) => e.id).join()}`} level={one.kind} ids={query.entities.map((e) => e.id)} dataset={ds.dataset} cat={ds.cat} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (area) el = <ProfilePanel key={`${area.level}:${area.id}`} level={area.level} id={area.id} boot={boot} places={places} nav={nav} />;
  else if (net) el = <LandlordStanding key={net} id={net} measure={ds?.cat ?? "hpdviol"} boot={boot} />;
  else if (share?.cats.length) el = <ShareRank key={`${share.base}:${share.cats.join(",")}`} dataset={share.base} cats={share.cats} q={q} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (gentrify) el = <GentrifyRank boot={boot} places={places} nav={nav} ask={ask} />;
  else if (afford) el = <AffordableRank key={q} q={q} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (multi) el = <MultiRank key={`${multi.dir}:${multi.level}`} {...multi} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "buildings" && ds.cat === "heat" && one?.kind === "lot") el = <HeatSeason key={one.id} bbl={one.id} q={q} boot={boot} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "buildings" && ds.cat?.startsWith("lane-") && one?.kind === "lot") el = <LotLane key={`${one.id}:${ds.cat}`} bbl={one.id} lane={ds.cat.slice(5)} q={q} boot={boot} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "buildings" && ds.cat === "verdict" && one?.kind === "lot") el = <BuildingVerdict key={one.id} bbl={one.id} q={q} boot={boot} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "buildings" && (ds.cat === "owner" || ds.cat === "sale") && one?.kind === "lot") el = <LotFact key={`${one.id}.${ds.cat}`} bbl={one.id} kind={ds.cat} q={q} boot={boot} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "buildings" && ds.cat === "rats" && one?.kind === "lot") el = <BlockRats key={one.id} bbl={one.id} q={q} boot={boot} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "transit" && ds.cat === "near" && one?.kind === "lot") el = <NearestSubway key={one.id} bbl={one.id} q={q} boot={boot} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "buildings" && ds.cat === "work" && one?.kind === "lot") el = <BlockWork key={one.id} bbl={one.id} q={q} boot={boot} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "crimetypes") el = <CrimeKinds key={query.entities.map((e) => `${e.kind}:${e.id}`).join()} at={placeAsked(query.entities, q, places)} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "violence" && (ds.cat === "murder" || ds.cat === "shooting")) el = <Violence key={`${ds.cat}:${query.entities.map((e) => `${e.kind}:${e.id}`).join()}`} t={ds.cat} at={placeAsked(query.entities, q, places)} boot={boot} places={places} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "alpr") el = <CameraCount key={`${one?.kind}:${one?.id}:${q}`} at={one} q={q} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "records" && ds?.dataset === "restaurants" && (ds.cat === "closed" || ds.cat === "failing" || ds.cat === "best" || ds.cat === "pests" || ds.cat === "all")) el = <RestaurantList key={`${ds.cat}:${one?.id ?? ""}`} kind={ds.cat} at={one && (one.kind === "nta" || one.kind === "tract" || one.kind === "zip") ? { level: one.kind, id: one.id } : undefined} q={q} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "buildings" && ds.cat === "open") el = <TopLots key={query.norm.kind} perHome={query.norm.kind === "per"} boot={boot} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "ehdp" && ds.cat && /^\d+-\d+(-low)?$/.test(ds.cat)) el = <HealthRank key={`${ds.cat}:${query.entities.map((e) => e.id).join()}`} ind={Number(ds.cat.split("-")[0])} measure={Number(ds.cat.split("-")[1])} low={ds.cat.endsWith("-low")} boro={query.entities.find((e) => e.kind === "borough")?.id} boot={boot} nav={nav} ask={ask} />;
  else if (query.op === "relate" && ds?.dataset && m1 && "dataset" in m1 && m1.dataset === "rent") el = <RelateRent key={ds.dataset} dataset={ds.dataset} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "relate" && ds?.dataset === "bikelanes") el = <BikeLaneEffect boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "rentstab" && ds.cat === "units") el = <StabCount key={query.entities.map((e) => `${e.kind}:${e.id}`).join()} at={placeAsked(query.entities, q, places)} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "rentstab" && ds.cat === "lost") el = <StabLoss boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "housing-database-project-level" && ds.cat === "net_units") el = <NewHomes boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ((ds?.dataset === "area" && ds.cat === "walk") || ds?.dataset === "subwaycrime")) el = ds.dataset === "subwaycrime" ? <SubwayCrime key={ds.cat} cat={ds.cat} boot={boot} ask={ask} /> : <WalkRank boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "standouts") el = <StandoutsTop boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && (ds?.dataset === "landlords" || ds?.dataset === "cuisines")) el = ds.dataset === "cuisines" ? <CuisineRank key={`${ds.cat}${query.entities[0]?.id ?? ""}`} cat={ds.cat} borough={query.entities.find((e) => e.kind === "borough")?.id} boot={boot} places={places} nav={nav} ask={ask} /> : <LandlordRank key={`${ds.cat}${query.entities[0]?.id ?? ""}`} measure={ds.cat ?? "hpdviol"} boro={query.entities.find((e) => e.kind === "borough")?.id} boot={boot} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "environment") el = <EnvironmentRank key={`${ds.cat}:${one?.id ?? ""}`} cat={ds.cat ?? "pm25"} at={query.entities} q={q} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "intersections") el = <IntersectionRank key={`${ds.cat}:${query.entities.map((e) => `${e.kind}:${e.id}`).join()}`} by={ds.cat === "cyc" || ds.cat === "ped" ? ds.cat : "severity"} q={q} at={placeAsked(query.entities, q, places)} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "311x" && ds.cat?.startsWith("days_open")) el = <Response311 key={ds.cat} cat={ds.cat.slice("days_open-".length) || undefined} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "birthplace") el = <Birthplace key={`${ds.cat}:${query.entities.map((e) => `${e.kind}:${e.id}`).join()}`} cat={ds.cat ?? "all"} at={query.entities} boot={boot} places={places} nav={nav} ask={ask} />;
  else if (ds?.dataset === "precincts" && (ds.cat === "hate" || ds.cat?.startsWith("hate_"))) el = <HateCrimes key={`${ds.cat}:${query.entities.map((e) => `${e.kind}:${e.id}`).join()}`} bias={ds.cat.slice(5) || undefined} at={query.entities} boot={boot} places={places} ask={ask} />;
  else if (query.op === "rank" && ds?.dataset === "precincts") {
    // "complaints-f": the measure and its law category (F, M, V), as the set keys it.
    const [measure, cat] = (ds.cat ?? "complaints").split("-");
    el = <PrecinctRank key={ds.cat} measure={measure!} cat={cat?.toUpperCase()} q={q} boot={boot} ask={ask} />;
  }
  // Any other rank of one count per resident ("illegal parking hotspots", "most ambulance calls"): places by rate, what their records are made of.
  else if (query.op === "rank" && ds && query.measures.length === 1 && query.norm.kind === "per" && query.norm.denominator === "residents" && query.entities.every((e) => e.kind === "city")) el = <CategoryRank key={`${ds.dataset}.${ds.cat}:${q}`} dataset={ds.dataset} cat={ds.cat} q={q} boot={boot} places={places} nav={nav} ask={ask} />;
  return el ? <Suspense fallback={null}>{el}</Suspense> : null;
}
