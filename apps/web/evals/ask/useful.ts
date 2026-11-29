// The usefulness set: fifty questions real people ask, each with the answer they actually want to
// see, written in the view grammar (ADR 0015 view grammar). The 170 cases in cases.ts check that Ask
// opens the right view. These check that the view is worth opening.
//
// Each answer is scored out of 6, one point each:
//   lead     It opens on the answer: the named place, building or value. Not a citywide map to read.
//   fit      The entity and measure match the ideal: a building question answered at the lot.
//   fair     It compares against something that means something: typical place, per home, the city, last year.
//   drill    It names the records behind it (buildings, owners, restaurants, intersections) when asked about them.
//   honest   Margins or caveats are shown. A refusal happens only when the data truly lacks the answer, and it offers the nearest.
//   next     It offers follow-ups a person would click.
//
// `today` is the score from the live staging answer where `measured` is set (2026-11-29, 06:20 UTC).
// Unmeasured scores are read from what the route, the compiled view and the renderers show; the
// re-score of 2026-11-29 (PRs #58, #72, #74) is read against local data, since staging does not yet hold
// the buildings, owners, ACS and landlords sets these routes read. `needs` names what
// must exist before the ideal is possible: a grammar piece, an answer shape, or data.
import type { Op } from "@bludhaven/schema";

export type Who = "renter" | "neighborhood" | "safety" | "daily" | "housing-justice" | "health" | "civic";
/** What is on screen when the question is asked: "this building" needs a building. */
export type Ctx = "building" | "tract" | "nta" | "none";

export interface Ideal {
  op: Op;
  /** The entity kind, or "scope" when it is a place the question names. */
  entity: "lot" | "network" | "rec" | "tract" | "nta" | "zip" | "borough" | "city" | "scope" | "intersection" | "precinct";
  /** Dataset ids, or a preset (@home, @all). */
  measures: string[];
  norm?: "per.homes" | "per.residents" | "typical";
  /** What the answer shows, in plain words: the render the grammar should pick. */
  shows: string;
}

export interface UsefulCase {
  n: number;
  who: Who;
  q: string;
  ctx: Ctx;
  ideal: Ideal;
  needs: string[];
  today: { score: number; measured: boolean; note: string };
}

const C = (n: number, who: Who, q: string, ctx: Ctx, ideal: Ideal, needs: string[], today: UsefulCase["today"]): UsefulCase => ({ n, who, q, ctx, ideal, needs, today });
const e = (score: number, note: string) => ({ score, measured: false, note });

const CARD = "Building report card: address, homes, year built, owner; each lane (HPD violations, complaints, DOB, evictions, sales, 311) as a count over the last 3 years against the typical building of its size; the worst records named; the owner network.";

export const USEFUL: UsefulCase[] = [
  // ── Renters and buyers ────────────────────────────────────────────────────────────────────────
  C(1, "renter", "Is 123 Main St a good building to rent in?", "none",
    { op: "profile", entity: "lot", measures: ["@home"], norm: "per.homes", shows: CARD },
    ["address route in Ask", "lot profile with percentiles among lots of similar size"],
    e(5, "Opens the building page (no model call): the report card (open violations by class, bedbugs, rats, stabilized homes, last sale), the owner and landlord network, then \"Still open\": the worst open HPD violations by name, class C first, each with its apartment and month issued (hpdopen, data PR #141).")),
  C(2, "renter", "Compare 475 Tompkins Ave and 300 Jefferson Ave", "none",
    { op: "compare", entity: "lot", measures: ["@home"], norm: "per.homes", shows: "Two report cards side by side, lane by lane, the worse one marked per home, with each owner." },
    ["address route in Ask", "compare N at the lot (Compare two homes thread)"],
    e(5, "Opens the home view (no model call). Two buildings side by side with the plain-words digest.")),
  C(3, "renter", "Who owns this building, and what else do they own?", "building",
    { op: "records", entity: "network", measures: ["pluto"], shows: "The owner of record and the network it belongs to (ADR 0013): lots, homes, boroughs, its worst buildings by violations per home, with the map ringing every lot." },
    ["Ask context: the building on screen", "network entity in Ask (refusal rule must allow owners of record)"],
    e(5, "Opens the building page at its landlord network: the network named, its lots and homes, the evidence, and every lot one click away.")),
  C(4, "renter", "Does this landlord have a lot of violations?", "building",
    { op: "profile", entity: "network", measures: ["hpd", "dobviol", "ecb", "litigations"], norm: "per.homes", shows: "The network's violations per home against all networks of similar size, with its worst buildings named." },
    ["Ask context: the building on screen", "network percentiles"],
    e(5, "The building's landlord network against every network of 50+ homes: rate per 100 homes, percentile rail, the typical rate, its rank, then its five worst buildings on the same measure and months per 100 homes, each opening its report card (read from its 60 largest lots; not yet seen against real owners data).")),
  C(5, "renter", "Has this building had heat complaints in winter?", "building",
    { op: "trend", entity: "lot", measures: ["hpdcomplaints.heat"], shows: "Heat complaints at this lot each winter (Oct to May), the latest winter against the typical building of its size, and the dates of the last few." },
    ["Ask context: the building on screen", "monthly lane categories at the lot (hpdcomp:heat)"],
    e(5, "Heat and hot water complaints by heat season (October to May), the months they came, per 100 homes against the block's other apartment buildings. Needs the hpdcomp heat category (data PR #125).")),
  C(6, "renter", "Are there bedbug reports at this address?", "building",
    { op: "records", entity: "lot", measures: ["bedbugs"], shows: "The building's own bedbug filings by year: units infested, eradicated and reinfested, with the filing dates." },
    ["Ask context: the building on screen", "bedbugs as a building lane (it is filed per building)"],
    e(5, "Opens the building page at its records: the building's own bedbug filings with units and months.")),
  C(7, "renter", "How many evictions has this building had?", "building",
    { op: "records", entity: "lot", measures: ["evictions"], shows: "The count since 2017 with the year of each, against the typical building of its size, and the neighborhood's rate." },
    ["Ask context: the building on screen"],
    e(5, "Marshal-executed evictions at the building by year over ten years, per 100 homes against the rest of its tax block's homes each year, the total and latest month, opening the records; the same panel answers any building lane named (violations, complaints, court cases, bedbugs). Block, not buildings of its size or the neighborhood.")),
  C(8, "renter", "What school zone is this address in?", "building",
    { op: "records", entity: "lot", measures: ["lotfacts", "schools"], shows: "The zoned elementary and middle schools by name, with their School Quality Report ratings and distance, plus the nearest alternatives." },
    ["Ask context: the building on screen", "Ask can read lotfacts (zones landed in #52, schools in #54)"],
    e(5, "Opens the home view led by the answer (/compare?…&at=schools): \"Zoned for P.S. 9 (elementary, 4 min walk) and …\", then each zoned school by name from the DOE zones with ELA, math or graduation against similar schools and its walk, and under each level the three nearest schools it isn't zoned for, within 2 km, with the same results. High school is by application, and the answer says so.")),
  C(9, "renter", "Is this block in a flood zone?", "building",
    { op: "records", entity: "lot", measures: ["floodzones"], shows: "Whether the lot is in the 1% and 0.2% FEMA flood zones and the stormwater flood maps, with the nearest FloodNet sensor's readings." },
    ["data: FEMA flood zones and DEP stormwater maps per lot"],
    e(5, "Opens the home view (no model call). FEMA flood zone and stormwater maps at the building's point.")),
  C(10, "renter", "How far is the nearest subway?", "building",
    { op: "records", entity: "lot", measures: ["lotfacts"], shows: "The nearest entrances with lines and walking distance, and stations within ten minutes." },
    ["Ask context: the building on screen", "Ask can read lotfacts (nearest entrance landed in #52)"],
    e(5, "The building's nearest entrance with its lines and walk, every station within a 10-minute walk with lines and minutes, and how many stations a weekday-morning half hour reaches. Needs the transit set (data PR #134).")),
  C(11, "renter", "How noisy is this block at night?", "building",
    { op: "profile", entity: "lot", measures: ["311x.noise"], shows: "Noise complaints within a block, by hour of day with night marked, against the typical block; the top kinds (party, music, construction)." },
    ["Ask context: the building on screen", "radius entity (around a lot)", "hour-of-day breakdown"],
    e(5, "311 noise between 10 pm and 7 am in the building's tract per 1,000 residents against every tract, the night share against the city's, years before. Tract, not block. Needs noise311 (data PR #125).")),
  C(12, "renter", "Are there rats on this street?", "building",
    { op: "records", entity: "lot", measures: ["rodents"], shows: "Rodent inspections on the block and the lot, with active rat signs and their dates, against the neighborhood." },
    ["Ask context: the building on screen", "radius entity", "rodents as a building lane"],
    e(5, "Health Department rodent inspections over three years on the building and every lot of its tax block, how many found rats and when, lots with rats first and nearest first with distance, each opening its records; the far side of the street and the neighborhood's rate are not beside.")),
  C(13, "renter", "Is there construction planned next door?", "building",
    { op: "records", entity: "lot", measures: ["dobfilings", "dobbispermits"], shows: "Open job filings and permits on the lot and its block neighbors: what kind, how big, when filed." },
    ["Ask context: the building on screen", "block neighbors in Ask (the building page has them)"],
    e(5, "Lots on the block with DOB job filings or permits issued in the last 24 months, nearest first, each described by its largest job (kind, stories and homes before and after, the filing's words), opening its records. Lots across the street are on other blocks. Needs the projects set (data PR #134).")),
  C(14, "renter", "What did this building last sell for?", "building",
    { op: "records", entity: "lot", measures: ["sales"], shows: "The last sales with price, date and price per unit, against the neighborhood's median for similar buildings." },
    ["Ask context: the building on screen", "sale prices in the sales lane (counts only today)"],
    e(5, "Opens the building page at its sales: every recorded sale with month and price.")),

  // ── Neighborhoods ─────────────────────────────────────────────────────────────────────────────
  C(15, "neighborhood", "Tell me everything about this tract", "tract",
    { op: "profile", entity: "tract", measures: ["@all"], norm: "per.homes", shows: "Standouts first (top or bottom 5%, clear of chance), findings, landlord networks, then every dataset by theme." },
    ["profile (PR #58)"],
    e(5, "Profile, no model call: standouts with percentile rails, findings, every dataset by theme.")),
  C(16, "neighborhood", "Where is rent rising fastest?", "none",
    { op: "rank", entity: "tract", measures: ["rent"], shows: "Top ten places by real rent change with margins, only clear rises counted, each named, with the city's change for scale." },
    [],
    e(5, "From the command line, a rise or fall in any wording (rising, grew, declining) ranks the change: the ten largest clear rises after inflation, changes inside their margin left out, each named and outlined, the typical tract's rise and how many rose or fell clearly beside; \"falling fastest\" ranks the falls.")),
  C(17, "neighborhood", "Cheapest neighborhoods near Midtown with low crime", "none",
    { op: "rank", entity: "nta", measures: ["rent", "nypd"], norm: "per.residents", shows: "Neighborhoods within a commute of Midtown, ranked by rent, with crime per 1,000 residents beside it, filtered to below the city's typical rate." },
    ["two-measure filter in rank (join exists for tracts)", "near X: distance or travel time from a place", "per residents (ACS)"],
    e(5, "Neighborhoods by median rent within a 30-minute weekday-morning subway trip of the named place (or the minutes asked), waits and transfers included, kept to felonies per resident at or below the typical neighborhood, crime on a rail beside. Needs the transit set (data PR #134).")),
  C(18, "neighborhood", "Astoria vs Long Island City", "none",
    { op: "compare", entity: "nta", measures: ["@all"], norm: "per.homes", shows: "Side by side on the measures where they differ most (rent, crime, 311, construction, schools), each with its margin, the differences ranked." },
    ["compare N with @all and a 'biggest differences' sort"],
    e(5, "Every ranked dataset by the gap between the places' percentiles among all neighborhoods, largest first, rent leading, each place's count beside; no margins on the record counts.")),
  C(19, "neighborhood", "How has Bushwick changed since 2010?", "none",
    { op: "trend", entity: "nta", measures: ["@all"], shows: "Rent, population and race, evictions, sales and permits since 2010, each as a small line against the city, with level shifts called out." },
    ["trend with many measures (small multiples)", "ACS demographics over time"],
    e(5, "Rent's typical tract against the city's, then every yearly count with enough records, ordered by how far its change strayed from the city's, each a small line beside the city's; population and race over time are not in it yet.")),
  C(20, "neighborhood", "Which neighborhoods are gentrifying?", "none",
    { op: "rank", entity: "nta", measures: ["rent", "sales", "dobfilings", "acs"], shows: "A transparent composite: real rent rise, sales and new building above the city, income change; each component shown, no black box." },
    ["composite rank with its parts shown", "ACS income and education"],
    e(4, "A stated composite: neighborhoods that started below the typical rent, ranked by mean percentile of real rent rise, new-building filings per home and sale-price change, each on its own rail; no census income or education change yet.")),
  C(21, "neighborhood", "Where are rents still affordable in Brooklyn?", "none",
    { op: "rank", entity: "tract", measures: ["rent"], shows: "Bottom ten Brooklyn neighborhoods by median rent, with each one's rise since 2019, so 'still' is answered." },
    [],
    e(5, "Cheapest neighborhoods in Brooklyn by median rent, each with its change after inflation since the earliest survey on file and the typical neighborhood's beside, so 'still' is answered; the surveys share a year.")),
  C(22, "neighborhood", "Safest neighborhoods for families", "none",
    { op: "rank", entity: "nta", measures: ["nypd.felony", "collisions", "shootings"], norm: "per.residents", shows: "Ranked by violent crime and traffic injuries per resident, with schools and parks beside, the per-resident caveat for commercial areas stated." },
    ["per residents", "multi-measure rank", "parks and school quality by area"],
    e(5, "Ranks neighborhoods on felonies, shootings and pedestrians hurt per 1,000 residents by mean percentile, each measure on its rail with the per-resident caveat; asked for families or kids, park land's share and how many of its K-8 schools score at or above similar schools ride beside the order (schools need the next sets:schools build, which places each school in its NTA).")),
  C(23, "neighborhood", "Most walkable areas with parks", "none",
    { op: "rank", entity: "nta", measures: ["parks", "subway", "storefronts"], shows: "Park area within a 10-minute walk, transit access and storefront density, ranked, with the method stated." },
    ["data: park polygons, walk access", "multi-measure rank"],
    e(5, "Neighborhoods by the mean percentile of open shops, subway entries and street trees per km² of land and the share that is park, each measure on its own rail; a stated proxy, not a walk score. Needs the area set (data PR #127).")),
  C(24, "neighborhood", "Where are new apartments being built?", "none",
    { op: "rank", entity: "nta", measures: ["affordable", "dobfilings.nb"], shows: "New-building filings and completed units by neighborhood over five years, with the largest projects named." },
    ["new-building units from DOB job filings (count today, not units)"],
    e(5, "Neighborhoods by net new apartments over five years from City Planning's Housing Database (demolitions counted against), per 1,000 existing homes and each one's largest project beside, then the largest projects citywide named from HPD with stage and affordable homes. Needs the projects set (data PR #134).")),

  // ── Safety ────────────────────────────────────────────────────────────────────────────────────
  C(25, "safety", "Is crime going up in my neighborhood?", "nta",
    { op: "trend", entity: "nta", measures: ["nypd"], shows: "Monthly felonies over three years with the same months a year earlier, a clear-or-not verdict, and the city's trend beside it." },
    ["Ask context: the place on screen"],
    e(5, "The neighborhood on screen (or named) by year: the last full year against one and three years before, each a clear rise, clear fall or about level, the city's change beside. Yearly, not monthly, below the borough.")),
  C(26, "safety", "Most dangerous intersections in Queens", "none",
    { op: "rank", entity: "intersection", measures: ["collisions"], shows: "Top intersections by people killed or injured over three years, each named by its cross streets, with a map pin and the mode (pedestrian, cyclist)." },
    ["intersection entity (collisions have coordinates and cross streets)"],
    e(5, "Intersections ranked by people killed then injured over 5 years, filtered to the borough named, each with crashes, pedestrians and cyclists hurt, mapping its neighborhood.")),
  C(27, "safety", "Where do cyclists get hit most?", "none",
    { op: "rank", entity: "intersection", measures: ["collisions.cyclist"], shows: "Corridors and intersections with the most cyclist injuries, against Citi Bike trips for exposure." },
    ["intersection entity", "cyclist category in collisions", "exposure from Citi Bike trips"],
    e(5, "Intersections ranked by cyclists injured, each with the best DOT bike route within 25 m (protected, painted, shared or none) and its year, and how many of the worst have none. Trip exposure (Citi Bike) is not counted. Needs the bike join (data PR #134).")),
  C(28, "safety", "Shootings in the Bronx this year vs last", "none",
    { op: "trend", entity: "borough", measures: ["shootings"], shows: "Year to date against the same days last year, with the Poisson verdict, and the precincts that moved most." },
    ["year-to-date comparison (same days)"],
    e(5, "January through the last full month, this year against the same months of every earlier year (monthly set), called clear only beyond twice the Poisson spread; precincts that moved most are not beside it yet.")),
  C(29, "safety", "Which precincts have the most complaints?", "none",
    { op: "rank", entity: "precinct", measures: ["nypd"], norm: "per.residents", shows: "Precincts ranked by complaints per resident and by count, with the precinct house named." },
    ["precinct grain"],
    e(5, "Precincts ranked by complaints per 1,000 residents for the latest full year, the count and residents beside, with the commuter caveat; precinct houses not named.")),

  // ── Food and daily life ───────────────────────────────────────────────────────────────────────
  C(30, "daily", "Restaurants that failed inspection near me", "tract",
    { op: "records", entity: "rec", measures: ["restaurants"], shows: "Failing restaurants nearest the selection, worst first: grade, score, closures, the violations cited, with distance." },
    ["Ask context: the place on screen", "near me: radius from a point"],
    e(5, "Failing restaurants within 800 m of the selection (widened to 1.6 km when none), across neighborhood lines, nearest first, each with its distance, grade or closure, score, address and the critical violation on hover.")),
  C(31, "daily", "Which restaurants have been closed by the health department?", "none",
    { op: "records", entity: "rec", measures: ["restaurants.closed"], shows: "Recent closures by date with the reason cited and whether they reopened." },
    ["records op in Ask for a set"],
    e(5, "Every restaurant closed in the last 12 months, most recent closure first, each marked reopened or still closed with the violation cited, and how many reopened in the headline; citywide from closures.json (written by the next restaurants refresh; until then, those closed today), in a place from its own file.")),
  C(32, "daily", "Best food safety grades in the East Village", "nta",
    { op: "records", entity: "rec", measures: ["restaurants"], shows: "A-graded restaurants with the lowest scores and clean histories, by cuisine." },
    ["records op with a sort"],
    e(5, "A grades in the named neighborhood, fewest points first, then no critical violation, then never closed, then the cleanest of each cuisine, each asking for that cuisine's list; a cuisine named in the question keeps the list to it.")),
  C(33, "daily", "Where are the most 311 complaints about noise?", "none",
    { op: "rank", entity: "tract", measures: ["311x.noise"], norm: "per.homes", shows: "Top places per 1,000 homes and by count, the main kinds of noise, and the hours." },
    ["per homes in rank"],
    e(5, "Noise rank per 1,000 residents, count beneath.")),
  C(34, "daily", "Illegal parking hotspots", "none",
    { op: "rank", entity: "tract", measures: ["311x.illegal-parking"], shows: "Top blocks for illegal parking complaints, the share closed with a summons." },
    [],
    e(5, "Census tracts ranked by illegal parking requests per 1,000 residents (the category matched from the question's words), count and the share of each tract's 311 requests that are illegal parking against the city's share beside, a rail against every tract; summonses issued are not in the data.")),
  C(35, "daily", "Where are street trees dying?", "none",
    { op: "rank", entity: "nta", measures: ["trees"], shows: "Share of street trees in poor health or dead, by neighborhood, with counts and the census year." },
    ["tree health as a measure, not a count"],
    e(5, "Neighborhoods ranked by the share of street trees in poor health or dead, each with its count of all trees, the city share and the census year stated.")),

  // ── Landlords and housing justice ─────────────────────────────────────────────────────────────
  C(36, "housing-justice", "Worst landlords in NYC", "none",
    { op: "rank", entity: "network", measures: ["hpd", "litigations", "evictions"], norm: "per.homes", shows: "Owner networks ranked by open violations per home (min size stated), each with its homes, worst buildings and boroughs." },
    ["network entity and rank in Ask", "refusal rule must allow owners of record"],
    e(5, "Landlords ranked per 100 homes (networks of 50+ homes), each row linking to its network page.")),
  C(37, "housing-justice", "Which landlords file the most evictions?", "none",
    { op: "rank", entity: "network", measures: ["evictions"], norm: "per.homes", shows: "Networks by executed evictions per home and by count." },
    ["network entity and rank"],
    e(5, "Landlords ranked by executed evictions per 100 homes.")),
  C(38, "housing-justice", "Buildings with the most open violations", "none",
    { op: "rank", entity: "lot", measures: ["hpd"], norm: "per.homes", shows: "Top buildings by open HPD class C violations per home, named, with owner and link to each report card." },
    ["lot rank (busiest lots exist per tract and ZIP)", "open vs closed status"],
    e(5, "Buildings ranked by open HPD violations, or per home among buildings with 6 or more, class C beside, each opening its report card, each with its landlord network or owner of record (where the display rule allows), and the network holding several of them named; from the command line too.")),
  C(39, "housing-justice", "Where are rent-stabilized units disappearing?", "none",
    { op: "rank", entity: "nta", measures: ["stabilized"], shows: "Change in stabilized units by neighborhood from DHCR building lists and tax bills, the largest losses named." },
    ["data: rent-stabilized unit counts per building over time"],
    e(4, "Neighborhoods by stabilized units lost on tax bills between the first and last years on file, share lost beside, and the buildings citywide that lost the most, each opening its report card; tax-bill gaps caveated.")),
  C(40, "housing-justice", "Do evictions track rent increases?", "none",
    { op: "relate", entity: "tract", measures: ["evictions", "rent"], norm: "per.homes", shows: "Scatter of eviction rate against real rent change, with the correlation, its confidence and the outliers named." },
    [],
    e(5, "The join's scatter by rank with the rank correlation in words, its 95% interval (saying so when it includes no link), the not-causation line, and the places furthest off the pattern named on both sides, each selecting its area; \"track\", \"follow\" and \"related\" now count as join words. Read from code: the scatter needs a model answer, so not seen locally.")),

  // ── Health and environment ────────────────────────────────────────────────────────────────────
  C(41, "health", "Asthma rates by neighborhood", "none",
    { op: "map", entity: "nta", measures: ["community-health-indicator.asthma"], shows: "Asthma ER visits per 10,000 by neighborhood, the highest named, with the city rate." },
    ["map the community health indicators by measure"],
    e(4, "Community districts ranked by the Health Department's age-adjusted adult asthma ED visit rate per 10,000, the city rate and each district's change beside, rows selecting the district's neighborhoods; district grain, not NTA. Any of the portal's 264 indicators answers the same way.")),
  C(42, "health", "Where is air quality worst?", "none",
    { op: "rank", entity: "nta", measures: ["air-quality"], shows: "Fine particles and nitrogen dioxide by neighborhood from the Community Air Survey." },
    ["data: NYC Community Air Survey"],
    e(4, "Community districts ranked by fine particles from the Community Air Survey, NO2 beside, the city value, each district's neighborhoods selectable; district grain only.")),
  C(43, "health", "Hottest neighborhoods in summer", "none",
    { op: "rank", entity: "nta", measures: ["heat-vulnerability"], shows: "Heat vulnerability index and surface temperature, with tree cover beside." },
    ["data: heat vulnerability index, surface temperature"],
    e(4, "Community districts by daytime summer surface temperature (satellite, Health Department portal), the city value beside, rows selecting each district's neighborhoods; heat vulnerability answers separately; no tree cover beside.")),
  C(44, "health", "Where are the fewest trees?", "none",
    { op: "rank", entity: "nta", measures: ["trees"], norm: "per.homes", shows: "Street trees per block mile or canopy share, lowest first." },
    ["denominator: street length or area"],
    e(5, "Health neighborhoods by tree canopy share, lowest first, the city share beside and what shade does; from the command line or Ask. District grain, not block.")),
  C(45, "health", "Which areas have the most ambulance calls?", "none",
    { op: "rank", entity: "zip", measures: ["ems"], norm: "per.residents", shows: "EMS incidents per 1,000 residents by ZIP, with the top call types." },
    ["per residents"],
    e(5, "ZIP codes (the grain EMS is counted at) ranked by EMS incidents per 1,000 residents, count and each ZIP's most common call type with its share beside, a rail against every ZIP; read from local code against the published shape, not yet seen on staging.")),

  // ── Curious and civic ─────────────────────────────────────────────────────────────────────────
  C(46, "civic", "What's unusual about my neighborhood right now?", "nta",
    { op: "profile", entity: "nta", measures: ["@all"], norm: "per.homes", shows: "The profile's standouts, then the latest year's biggest clear changes, then findings for the place." },
    ["profile (PR #58)", "standouts by change, not only by level"],
    e(5, "Profile standouts for the neighborhood, then the counts that moved most in the latest year against the city's move in the same dataset, then findings and every dataset by theme.")),
  C(47, "civic", "What changed in NYC this month?", "none",
    { op: "trend", entity: "city", measures: ["@all"], shows: "Datasets whose latest month is clearly above or below the same month in past years, largest first, from the nightly scan." },
    ["a monthly change scan across datasets (the discovery scan has the parts)"],
    e(5, "Every monthly dataset's latest full month against the same month in up to three earlier years, listed when beyond 3× the Poisson spread, largest first, each with its last two years as a line.")),
  C(48, "civic", "Where do 311 complaints go unanswered longest?", "none",
    { op: "rank", entity: "nta", measures: ["311x.response"], shows: "Median days to close by neighborhood and by agency, the slowest complaint types named." },
    ["311 resolution time as a measure"],
    e(5, "Neighborhoods ranked by average days to close for the latest full year, the city average and the closed count beside, for all requests or any kind named (matched on the 311 categories' words), then the slowest kinds citywide, each asking for its own rank; the agency handling each kind is not named.")),
  C(49, "civic", "Does a new bike lane reduce crashes?", "none",
    { op: "relate", entity: "scope", measures: ["collisions", "bike-lanes"], shows: "Before and after crash counts on streets that got a lane, against similar streets that didn't, with the caveat that it isn't a controlled study." },
    ["data: bike lane install dates", "before/after with a comparison group"],
    e(4, "Neighborhoods that got a protected lane, cyclists injured three years before and after, against the same years in neighborhoods with almost none, the median difference and how many did better, with the not-a-study caveats; neighborhood grain, not street segments.")),
  C(50, "civic", "What's the weirdest pattern in the data?", "none",
    { op: "records", entity: "city", measures: ["findings"], shows: "The strongest published findings, each as its figure card with the caveat, and a link to all." },
    ["a find_findings tool in Ask"],
    e(5, "The city's strongest standouts from the nightly scan, each a place against its borough with the ratio and count, selectable on the map, then the top published findings as cards with their sentence, caveat and 24-month line, each opening its finding page, and a link to all findings.")),
];

export const usefulTotal = (cases = USEFUL) => cases.reduce((a, c) => a + c.today.score, 0);
