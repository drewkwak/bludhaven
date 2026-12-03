// The golden search list: real searches (from QA, the first-timer rounds, the Ask evals and the
// search report) and the everyday phrasings around them, each with what it should show. A search is
// right when its answer kind is one of `want`, its subject matches `about` and its place is `at`.
//
// want  answer kinds that are right (evals/search/answer.ts), "|" between several
// about a pattern the answer's subject must match (a dataset id, a kind, a help kind)
// at    a place phrase the answer must be about, read with the app's own place reader
// held  false when Pier holds no data for it: the only right answer then says so (dont-have)
//
// Each case is in the dev half or the held-out half by a hash of its words (split.ts), so a design
// tuned on the dev half is graded on searches it never saw.
export interface Case {
  q: string;
  want: string;
  about?: string;
  at?: string;
  group: string;
  src?: string;
  /** Typed in the search bar of this page (lib/handoff): its place and the name the page shows. */
  from?: { ref: string; label: string };
}

/** A case's name in the floor (baseline.json): its words, and the page it was typed on. */
export const caseKey = (c: Pick<Case, "q" | "from">) => (c.from ? `${c.q} @ ${c.from.ref}` : c.q);

const c =
  (group: string) =>
  (q: string, want: string, about?: string, at?: string, src?: string): Case => ({ q, want, about, at, group, src });

const building = c("building");
const place = c("place");
const measure = c("measure");
const kind = c("kind");
const help = c("help");
const verdict = c("verdict");
const rank = c("rank");
const compare = c("compare");
const trend = c("trend");
const special = c("special");
const nothave = c("dont-have");
const unread = c("unread");
const messy = c("messy");
/** Typed in the search bar of a page: about that page's place unless it names another or the city. */
const onPage =
  (ref: string, label: string) =>
  (q: string, want: string, about?: string, at?: string, src?: string): Case => ({ q, want, about, at, group: "page", src, from: { ref, label } });
const onEsb = onPage("bbl:1009720001", "350 5th Avenue");
const onZip = onPage("zip:10001", "ZIP 10001");

export const CASES: Case[] = [
  // An address or a building by name: its report.
  building("350 5th Ave", "building|choose"),
  building("350 5th avenue manhattan", "building"),
  building("1 Stuyvesant Oval", "building"),
  building("10 Richmond Terrace, Staten Island", "building"),
  building("10 Richmond Terrace, Staten Island, New York", "building"),
  building("1 Bay St Staten Island NY 10301", "building"),
  building("Empire State Building", "building"),
  building("empire state bldg", "building"),
  building("stuy town", "building|place"),
  building("Barclays Center", "building|place"),
  building("Rockefeller Center", "building|place"),
  building("grand central", "building|place|page"),
  building("who owns 350 5th ave", "building"),
  building("who is the landlord of stuyvesant town", "building"),
  building("bedbugs at 1 stuyvesant oval", "building"),
  building("any bedbugs at 350 5th ave", "building", "lane-bedbug", undefined, "QA-336"),
  building("how many evictions at 350 5th ave", "building", "lane-evict"),
  building("heat complaints at 350 5th ave", "building"),
  building("is 1 stuyvesant oval a good building to rent", "building"),
  building("when was the empire state building sold", "building"),
  building("is 350 5th ave in a flood zone", "page|building", "compare"),
  building("flood map for 1 stuyvesant oval", "building|page"),
  building("how much sun does 1 stuyvesant oval get", "building"),
  building("nearest subway to 350 5th ave", "building"),
  building("rats at 1 stuyvesant oval", "building"),
  building("noise complaints at 350 5th ave", "building"),
  building("who owns 350 5th ave", "building|say|model"),
  building("violations at 350 5th ave", "building"),
  building("Co-op City", "building|place"),
  building("Queensbridge Houses", "building|place"),
  building("30 Rockefeller Plaza", "building|choose"),
  building("1 Broadway", "building|choose"),
  building("is the landlord of stuy town bad", "building"),
  building("compare 350 5th ave and 1 stuyvesant oval", "building|compare"),

  // A place on its own: that place.
  place("Bushwick", "place", undefined, "Bushwick"),
  place("bed stuy", "place", undefined, "bed stuy"),
  place("Bed-Stuy", "place", undefined, "Bed-Stuy"),
  place("williamsburg", "place", undefined, "williamsburg"),
  place("Astoria", "place", undefined, "Astoria"),
  place("park slope", "place", undefined, "park slope"),
  place("harlem", "place", undefined, "harlem"),
  place("the bronx", "place", undefined, "the bronx"),
  place("brooklyn", "place", undefined, "brooklyn"),
  place("11211", "place"),
  place("10001", "place"),
  place("uws", "place", undefined, "upper west side"),
  place("LES", "place", undefined, "lower east side"),
  place("fidi", "place", undefined, "financial district"),
  place("dumbo", "place", undefined, "dumbo"),
  place("crown heights", "place", undefined, "crown heights"),
  place("flushing", "place", undefined, "flushing"),
  place("jackson heights", "place", undefined, "jackson heights"),
  place("red hook", "place", undefined, "red hook"),
  place("greenpoint", "place", undefined, "greenpoint"),
  place("sunset park", "place", undefined, "sunset park"),
  place("east village", "place", undefined, "east village"),
  place("long island city", "place", undefined, "long island city"),
  place("prospect lefferts gardens", "place", undefined, "prospect lefferts gardens"),
  place("mott haven", "place", undefined, "mott haven"),
  place("tell me about astoria", "place|verdict", undefined, "astoria"),
  place("what's bushwick like", "place|verdict", undefined, "bushwick"),
  place("who lives in astoria", "place", "people", "astoria"),
  place("percentage of black people in bed stuy from 2020 to now", "place", "people", "bed stuy"),
  place("how has the black population in harlem changed", "place", "people", "harlem"),
  place("share of white residents in williamsburg since 2015", "place", "people", "williamsburg"),
  place("asian population in flushing", "place", "people", "flushing"),

  // A measure in a place: that measure, shaded, for that place (or an answer about it).
  measure("bike lanes", "area|page|dots|rank|model", "bike", undefined, "QA-26"),
  measure("rats in bushwick", "area|verdict|compare", "rodent|311", "bushwick"),
  measure("rat complaints in bed stuy", "area|verdict|compare", "rodent|311", "bed stuy"),
  measure("noise in the east village", "area|verdict|compare", "noise|311", "east village"),
  measure("noise complaints in williamsburg", "area|verdict|compare", "noise|311", "williamsburg"),
  measure("crime in harlem", "area|verdict|compare|dots", "nypd|crime", "harlem"),
  measure("rent in astoria", "area|verdict|compare|place", "rent", "astoria"),
  measure("median rent in park slope", "area|verdict|compare|place", "rent", "park slope"),
  measure("rent in 11211", "area|verdict|compare|place", "rent"),
  measure("evictions in the bronx", "area|verdict|compare", "eviction", "the bronx"),
  measure("311 complaints in flushing", "area|verdict|compare", "311", "flushing"),
  measure("heat complaints in washington heights", "area|verdict|compare", "heat|311|hpd", "washington heights"),
  measure("bedbugs in bed-stuy", "area|verdict|compare", "bedbug", "bed-stuy"),
  measure("car crashes in midtown", "area|verdict|compare|dots|rank", "collision|intersection", "midtown"),
  measure("construction permits in williamsburg", "area|verdict|compare", "dob|permit", "williamsburg"),
  measure("hpd violations in crown heights", "area|verdict|compare", "hpd", "crown heights"),
  measure("trees in park slope", "area|verdict|compare|dots", "tree", "park slope"),
  measure("air quality in the south bronx", "area|verdict|compare|rank", "ehdp|environment|air|pm", "south bronx"),
  measure("noise complaints near 350 5th ave", "area|verdict|compare|building", "noise|311"),
  measure("rat complaints near the empire state building", "area|verdict|compare|building", "rodent|311"),
  measure("illegal parking in astoria", "area|verdict|compare", "311", "astoria"),
  measure("sales prices in bushwick", "area|verdict|compare", "sale", "bushwick"),
  measure("home prices in harlem", "area|verdict|compare", "sale", "harlem"),
  measure("rent stabilized apartments in the east village", "area|verdict|compare", "rentstab|stab", "east village"),
  measure("affordable housing in east new york", "area|verdict|compare|dots", "affordable", "east new york"),
  measure("ambulance calls in brownsville", "area|verdict|compare", "ems", "brownsville"),
  measure("housing court cases in the bronx", "area|verdict|compare", "litigation", "the bronx"),
  measure("how many people live in astoria", "place|area|verdict", undefined, "astoria"),
  measure("income in bed stuy", "area|verdict|place|compare", "income|acs|people", "bed stuy"),
  measure("noise at night in bushwick", "area|verdict|compare|trend", "noise", "bushwick"),
  measure("noise complaints in astoria in the morning", "area|verdict|compare|trend", "noise", "astoria", "QA-374"),
  measure("rats, noise and heat in bed-stuy", "area|verdict|compare", undefined, "bed-stuy"),
  measure("citi bike in williamsburg", "area|dots|verdict|compare", "citibike", "williamsburg"),
  measure("energy use in midtown", "area|verdict|compare", "energy", "midtown"),

  // A kind of place in a place: the places as dots with a card each.
  kind("cafe in bed stuy", "dots", "restaurant|coffee|cafe", "bed stuy", "QA"),
  kind("cafes in bed stuy", "dots", "restaurant|coffee|cafe", "bed stuy"),
  kind("coffee shops in williamsburg", "dots", "restaurant|coffee|cafe", "williamsburg"),
  kind("restaurants in Astoria", "dots", "restaurant", "astoria", "QA-323"),
  kind("health grades in astoria", "dots", "restaurant", "astoria"),
  kind("restaurants with a C grade in astoria", "dots", "restaurants:failing", "astoria"),
  kind("cafes with the best grades in williamsburg", "dots", "restaurants:best", "williamsburg"),
  kind("pizza places in bushwick", "dots", "restaurant|pizza", "bushwick"),
  kind("bakeries in greenpoint", "dots", "restaurant|bakery", "greenpoint"),
  kind("chinese food in flushing", "dots", "restaurant|chinese", "flushing"),
  kind("bars in the east village", "dots", "liquor|bar|restaurant", "east village"),
  kind("laundromats in astoria", "dots", "laund", "astoria"),
  kind("libraries near grand central", "dots", "librar"),
  kind("parks in the bronx", "dots", "park", "the bronx"),
  kind("schools in park slope", "dots", "school", "park slope"),
  kind("daycare in crown heights", "dots", "child|day", "crown heights"),
  kind("pharmacies in harlem", "dots", "pharm", "harlem"),
  kind("smoke shops in bed-stuy", "dots", "tobacco|smoke", "bed-stuy", "QA-166"),
  kind("cannabis dispensaries in manhattan", "dots", "cannabis", "manhattan"),
  kind("hospitals in queens", "dots", "hospital|health", "queens"),
  kind("grocery stores in harlem", "dots", "food|grocer|retail", "harlem"),
  kind("supermarkets in the south bronx", "dots", "food|grocer|retail|supermarket", "south bronx"),
  kind("farmers markets in brooklyn", "dots", "farmer|market", "brooklyn"),
  kind("community gardens in bushwick", "dots", "garden|greenthumb", "bushwick"),
  kind("playgrounds in park slope", "dots", "playground|park", "park slope"),
  kind("hotels in midtown", "dots", "hotel", "midtown"),
  kind("museums in manhattan", "dots", "museum|cultural|dcla", "manhattan"),
  kind("polling sites in astoria", "dots", "poll|voting", "astoria"),
  kind("atms in flushing", "dots", "atm|bank", "flushing"),
  kind("ev chargers in queens", "dots", "ev|charg|fuel", "queens"),
  kind("firehouses in brooklyn", "dots", "fire", "brooklyn"),
  kind("police precincts in the bronx", "dots|area", "precinct", "the bronx"),
  kind("subway stations in astoria", "dots|page", "subway|station", "astoria"),
  kind("churches in harlem", "dots", "church|worship", "harlem"),
  kind("pawn shops in the bronx", "dots", "pawn", "the bronx"),
  kind("delis in williamsburg", "dots", "restaurant|deli", "williamsburg"),
  kind("bodegas in bushwick", "dots", "restaurant|food|retail|grocer|bodega", "bushwick"),
  kind("food trucks in midtown", "dots|dont-have", "vend|truck"),
  kind("senior centers in the bronx", "dots", "senior|aging|older", "the bronx"),
  kind("where can i get a covid test in queens", "dots|dont-have|help", undefined, "queens"),
  kind("public pools in brooklyn", "dots", "pool", "brooklyn"),
  kind("dog parks in manhattan", "dots|dont-have", "dog|park", "manhattan"),
  kind("restaurants near me", "dots", "restaurant"),
  kind("cafes near me", "dots", "restaurant|coffee|cafe", undefined, "QA-323"),
  kind("restaurants near the empire state building", "dots", "restaurant"),
  kind("vegan restaurants in williamsburg", "dots", "restaurant|vegan|vegetarian", "williamsburg"),
  kind("tattoo shops in bushwick", "dots|dont-have", "tattoo"),
  kind("hair salons in harlem", "dots|dont-have", "salon|barber|appearance", "harlem"),
  kind("nail salons in flushing", "dots|dont-have", "nail|salon|appearance", "flushing"),
  kind("gas stations in staten island", "dots|dont-have", "gas|fuel"),
  kind("car washes in queens", "dots|dont-have", "car.wash"),
  kind("dry cleaners in park slope", "dots", "laund|clean", "park slope"),
  kind("locksmiths in astoria", "dots", "locksmith", "astoria"),

  // Free help: the Help layer, on the kind asked, at the place asked.
  help("food pantry near me", "help", "food"),
  help("public restrooms near Union Square", "help", "restrooms.*hn=Union%20Square(&| |$)", undefined, "QA-334"),
  help("free wifi near bryant park", "help", "wifi.*hn=Bryant"),
  help("food pantry near flushing", "help", "food.*hn=Flushing-Willets"),
  help("soup kitchen in bushwick", "help", "food"),
  help("free food in the bronx", "help", "food"),
  help("i'm hungry", "help", "food"),
  help("free clinic in harlem", "help", "health"),
  help("where can i see a doctor for free in harlem", "help", "health", undefined, "QA-322"),
  help("homeless shelter in the bronx", "help", "shelter"),
  help("i need somewhere to sleep tonight in the bronx", "help", "shelter", undefined, "QA-318"),
  help("free lawyer for my eviction in brooklyn", "help", "legal", undefined, "QA-317"),
  help("tenant lawyer", "help", "legal"),
  help("bathroom near union square", "help", "restroom"),
  help("public restrooms in midtown", "help", "restroom"),
  help("free wifi in queens", "help", "wifi"),
  help("help", "help", undefined, undefined, "QA-326"),
  help("i need help", "help"),
  help("where can i apply for food stamps", "help|dots", "food|snap|benefit"),
  help("domestic violence help in brooklyn", "help|dots", "legal|justice|violence"),
  help("mental health help in queens", "help|dots", "health|mental"),

  // A judgment on a place.
  verdict("is williamsburg safe", "verdict|area|compare", "nypd|crime|safe", "williamsburg"),
  verdict("is bushwick loud at night", "verdict|area|compare|trend", "noise", "bushwick"),
  verdict("is harlem dangerous", "verdict|area|compare", "nypd|crime|safe", "harlem"),
  verdict("is astoria a good place to live", "verdict|place|compare", undefined, "astoria"),
  verdict("are there a lot of rats in bed stuy", "verdict|area|compare", "rodent|rat|311", "bed stuy"),
  verdict("is the east village noisy", "verdict|area|compare", "noise", "east village"),
  verdict("is it safe to walk home at night near the empire state building", "verdict|area|compare", "nypd|crime|safe"),
  verdict("is crown heights expensive", "verdict|area|compare", "rent", "crown heights"),
  verdict("is greenpoint toxic", "page|verdict", "greenpoint|toxic|environment"),
  verdict("is it loud at night in the east village", "verdict|area|compare|trend", "noise", "east village", "QA-325"),
  verdict("how safe is park slope", "verdict|area|compare", "nypd|crime|safe", "park slope"),
  verdict("does mott haven flood", "verdict|area|page|compare", "flood|environment", "mott haven"),

  // A rank across places.
  rank("cheapest neighborhood in queens", "rank", "rent", "queens"),
  rank("cheapest neighborhood in manhattan", "rank", "rent", "manhattan"),
  rank("safest neighborhood in brooklyn", "rank", "nypd|crime|safe", "brooklyn"),
  rank("where are rents rising fastest", "rank|area", "rent"),
  rank("quietest neighborhoods in manhattan", "rank|area", "noise", "manhattan"),
  rank("worst landlords in the bronx", "rank", "landlord"),
  rank("buildings with the most violations", "rank", "building|hpd|open"),
  rank("most dangerous intersections in brooklyn", "rank|dots", "intersection|collision", "brooklyn"),
  rank("where are the most rats", "rank|area", "rodent|rat|311"),
  rank("greenest neighborhoods", "rank|area", "tree|canopy|ehdp|share"),
  rank("most walkable areas", "rank", "walk|area"),
  rank("which neighborhoods are gentrifying", "rank", "rent|gentrif"),
  rank("where are 311 complaints ignored longest", "rank", "311"),
  rank("illegal parking hotspots", "rank|area", "311"),
  rank("where is rent still affordable in brooklyn", "rank", "rent", "brooklyn"),
  rank("best neighborhoods for families", "rank|dont-have", undefined),
  rank("where is new housing being built", "rank", "housing|net_units|new"),
  rank("where are rent stabilized apartments disappearing", "rank", "rentstab"),
  rank("restaurants with the best grades in the east village", "dots|rank", "restaurant", "east village"),
  rank("restaurants that failed inspection in astoria", "dots", "restaurant", "astoria"),
  rank("most expensive neighborhoods", "rank", "rent|sale"),

  // Places side by side.
  compare("which is safer, williamsburg or bushwick", "compare", "nypd", "bushwick", "QA-335"),
  compare("is astoria or harlem quieter", "compare", "311x", "harlem"),
  compare("astoria vs long island city", "compare", undefined, "astoria"),
  compare("compare bushwick and williamsburg", "compare", undefined, "bushwick"),
  compare("Astoria vs Harlem for rent and safety", "compare", "rent|nypd|safe", "astoria", "QA-332"),
  compare("astoria vs harlem for rent, noise and rats", "compare", "rent", "astoria"),
  compare("greenpoint vs bushwick on safety and rent", "compare", "nypd|rent", "greenpoint"),
  compare("park slope or prospect heights", "compare|place", undefined, "park slope"),
  compare("rent in astoria vs bushwick", "compare", "rent", "astoria"),
  compare("is bushwick safer than bed stuy", "compare|verdict", "nypd|crime|safe", "bushwick"),
  compare("harlem vs washington heights rent", "compare", "rent", "harlem"),
  compare("compare crime in the bronx and brooklyn", "compare|area", "nypd|crime"),
  compare("is queens safer than the bronx", "compare", "nypd|crime|safe"),
  rank("most dangerous neighborhoods in the bronx", "rank", "nypd|crime|safe", "the bronx"),
  help("legal help in the bronx", "help|dots", "legal"),
  measure("noise hotspots", "area|rank", "noise"),
  compare("my friend lives in stuy town, is it a good deal compared to the east village?", "compare|building|verdict"),

  // A direction over time.
  trend("is crime going up in crown heights", "trend", "nypd|crime", "crown heights"),
  trend("rent in bushwick over time", "trend|area|place", "rent", "bushwick"),
  trend("are evictions rising in the bronx", "trend", "eviction", "the bronx"),
  trend("how has williamsburg changed since 2010", "trend|compare|area|place", undefined, "williamsburg"),
  trend("shootings in the bronx this year vs last", "trend|area|compare", "shoot|violence"),
  trend("is noise getting worse in the east village", "trend", "noise|311", "east village"),
  trend("rent change in harlem", "trend|area|place", "rent", "harlem"),
  trend("what changed this month", "trend|area|rank"),
  // A year range on one count: that count year by year over the years named (lib/yearRange).
  trend("show me the noise complaints from 2016 to 2025", "trend", "311x|noise"),
  trend("noise complaints 2016-2025", "trend", "311x|noise"),
  trend("noise complaints from 2018 through 2024", "trend", "311x|noise"),
  trend("rats between 2018 and 2022", "trend", "rodent"),
  trend("evictions in the bronx from 2017 to 2024", "trend", "eviction", "the bronx"),
  trend("shootings from 2015 to 2023", "trend", "shoot|violence"),
  trend("heat complaints in brooklyn 2019 to 2025", "trend", "heat|311|hpd", "brooklyn"),
  trend("noise complaints in astoria from 2020 to 2024", "trend", "311x|noise", "astoria"),
  trend("collisions since 2019", "trend", "collision"),

  // Pages and map layers of their own.
  // What help a household can get: the benefits checkup. Where the help is stays with the Help layer.
  special("what benefits do i qualify for", "page", "benefits", undefined, "benefits"),
  special("am i eligible for snap", "page", "benefits", undefined, "benefits"),
  special("how do i apply for medicaid", "page", "benefits", undefined, "benefits"),
  special("help paying my heating bill", "page", "benefits", undefined, "benefits"),
  special("benefits", "page", "benefits", undefined, "benefits"),
  special("alternate side parking", "page", "asp"),
  special("is my car ok on 1st ave and e 17th st", "page", "asp"),
  special("street cleaning near stuyvesant town tomorrow", "page", "asp"),
  special("traffic cameras", "page|dots|area", "trafficcam"),
  special("license plate readers in brooklyn", "dots|area|page", "alpr"),
  special("atlantic av station", "page"),
  special("when is the next L train at Bedford Av", "page", undefined, undefined, "QA-331"),
  special(
    "is it safe to walk from grand central to the empire state building at night?",
    "compare|verdict|area",
    "nypd|crime|safe|violence",
  ),
  special("flushing main st", "page|place"),
  special("shootings in brownsville", "dots|area|verdict|compare", "shoot|violence", "brownsville"),
  special("murders in east new york", "dots|area|verdict|compare", "murder|violence", "east new york"),

  // What Pier holds no data for: say so, and offer the nearest real thing.
  nothave("weather in brooklyn", "dont-have"),
  nothave("who is the mayor of new york", "dont-have"),
  nothave("apartments for rent in astoria", "dont-have|rank|area", "rent"),
  nothave("gyms in park slope", "dont-have|dots"),
  nothave("airbnbs in williamsburg", "dont-have"),
  nothave("jobs in brooklyn", "dont-have"),
  nothave("uber prices", "dont-have"),
  nothave("best sushi in manhattan", "dont-have|dots", "restaurant|sushi|japanese"),
  nothave("dog friendly apartments in bushwick", "dont-have"),
  nothave("what's the stock price of apple", "dont-have"),
  nothave("write me a poem about brooklyn", "dont-have"),
  nothave("how do i apply for section 8", "dont-have|help"),
  nothave("movie theaters in queens", "dont-have|dots"),
  nothave("concerts this weekend", "dont-have"),
  nothave("how long is the commute from astoria to midtown", "dont-have|verdict|area|rank"),
  nothave("school ratings in park slope", "dont-have|dots|area"),
  nothave("broker fees in manhattan", "dont-have"),
  nothave("where to buy a mattress", "dont-have"),
  nothave("noise from my upstairs neighbor", "dont-have|help|building|need"),
  nothave("cost of living in nyc", "dont-have|area|place"),

  // Not words, or not a question: say it couldn't read it, with examples.
  unread("asdfgh", "unread", undefined, undefined, "QA-327"),
  unread("asdfgh qwerty", "unread"),
  unread("qwerty", "unread"),
  unread("jjjj", "unread"),
  unread("????", "unread"),
  unread("hi", "unread|say"),
  unread("hello", "unread|say"),
  unread("test", "unread|say"),
  unread("lol", "unread|say"),
  unread("thanks", "unread|say"),
  unread("the", "unread|say"),

  // Misspellings, nicknames and shorthand.
  messy("rats in willamsburg", "area|compare|verdict", "rodents|rats", "williamsburg", "QA-337"),
  messy("noise in astorria", "area|compare|verdict", "311x", "astoria"),
  messy("bedstuy rats", "area|verdict|compare", "rodent|311", "bed stuy"),
  messy("wiliamsburg rent", "area|verdict|compare|place", "rent", "williamsburg"),
  messy("brookyln rent", "area|verdict|compare|rank|place", "rent", "brooklyn"),
  messy("astria", "place", undefined, "astoria"),
  messy("cafes in bedstuy", "dots", "restaurant|coffee|cafe", "bed stuy"),
  messy("restaurnts in harlem", "dots", "restaurant", "harlem"),
  messy("crown hts noise", "area|verdict|compare", "noise", "crown heights"),
  messy("ues rent", "area|verdict|compare|place", "rent", "upper east side"),
  messy("plg", "place", undefined, "prospect lefferts gardens"),
  messy("lic restaurants", "dots", "restaurant", "long island city"),
  messy("350 fith ave", "choose|building"),
  messy("bushwik", "place", undefined, "bushwick"),
  messy("is bedstuy safe?", "verdict|area|compare", "nypd|crime|safe", "bed stuy"),
  messy("rats bushwick", "area|verdict|compare", "rodent|311", "bushwick"),
  messy("Noise. Williamsburg.", "area|verdict|compare", "noise", "williamsburg"),
  // The start page's examples, word for word (features/guide/goals.ts): one tap must never dead-end.
  // test/start-examples.test.ts checks each one is here.
  special("1 Stuyvesant Oval, Manhattan", "building", undefined, undefined, "start-page"),
  special("Can I park my car at 1st Ave & E 17th St right now?", "page|area|dont-have", "asp|park", undefined, "start-page"),
  special("How much sun does 1 Stuyvesant Oval, Manhattan get?", "building", undefined, undefined, "start-page"),
  special("Is Bushwick safe?", "verdict|area|compare", "nypd|crime|safe", "bushwick", "start-page"),
  special("Rent in Astoria?", "place|area|verdict", "rent", "astoria", "start-page"),
  special("Is Joe's Pizza, Carmine St clean?", "building", "biz:40575863", undefined, "QA-349"),
  special("is joe's pizza clean?", "choose", undefined, undefined, "QA-349"),
  special("Williamsburg vs Bushwick", "compare", undefined, undefined, "start-page"),
  special("Free help near Union Square", "help", undefined, undefined, "start-page"),
  special("Rats near 350 5th Ave?", "area|building", "rodent|311", undefined, "start-page"),
  nothave("is the L train running", "dont-have", undefined, undefined, "QA-353"),
  nothave("subway delays", "dont-have", undefined, undefined, "QA-353"),
  nothave("loud neighbors bushwick", "dont-have", undefined, undefined, "QA-354"),
  building("heat complaints in my building 350 5th ave", "building", undefined, undefined, "QA-356"),
  // Typed in the search bar of a building's or a place's page: answered there, not over the city map.
  onEsb("internet?", "building", "utilities", undefined, "QA, Dec 2"),
  onEsb("what internet can I get", "building", "utilities"),
  onEsb("is there fiber", "building", "utilities"),
  onEsb("who owns it", "building", "1009720001"),
  // The building in the past: the page's Then view (aerials by year) and its tax photos.
  onEsb("what did this building look like in 1924", "building", "then"),
  onEsb("what did it look like in 1940", "building", "then"),
  onEsb("old photos of this building", "building", "then"),
  onEsb("what was here before", "building", "then"),
  onEsb("show me the block from the air in 1951", "building", "then"),
  onEsb("is it noisy", "building|page|verdict"),
  onEsb("bedbugs", "building", "1009720001"),
  onEsb("rent in bushwick", "area|verdict|compare|place", "rent", "bushwick"),
  onEsb("where are the most rats", "rank|area", "rodent|rat|311"),
  onZip("internet?", "place|area|need|model|dont-have"),
];
