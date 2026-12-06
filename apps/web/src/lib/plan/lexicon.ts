// The typed map of what a search can say, as the reader marks it word by word. Every word of a
// search is one of these or it is unread, and a search with an unread word is never answered as if
// it had been read: it is said back ("we don't have that", "couldn't read that") or it goes to Ask.
//
// A subject's type decides how it is shown, not the words used for it: a kind of place is dots with
// cards, a measure is shading over areas, a building fact is the building's report. A new dataset
// joins by adding its words here (or to the word lists this reads: DATASET_WORDS, the help words, the
// businesses index), and every phrasing that uses them is read the same way.
import { DATASET_WORDS } from "../parse";
import { HELP_WORD, HELP_WORDS } from "../helpAsk";
import { CENSUS_RE } from "../people";

export type SubjectType = "measure" | "kind" | "building" | "people" | "help";
export type AskId = "rank" | "compare" | "trend" | "judge" | "count" | "list" | "about" | "change";

export type Sense =
  | { tag: "subject"; type: SubjectType; id: string; cat?: string }
  | { tag: "ask"; id: AskId }
  | { tag: "time" }
  | { tag: "rel" }
  | { tag: "filler" }
  | { tag: "greet" }
  /** A plain word for a kind of place with no kind of its own ("shops", "places", "spots"). */
  | { tag: "head" }
  /** Something people ask Pier for that it holds no data on, and the nearest thing it does hold. */
  | { tag: "gap"; id: string; what: string; near?: string };

/** A pattern over the normalized search padded with spaces, and what the words it covers are. */
export type Line = [RegExp, Sense];

const ask = (id: AskId): Sense => ({ tag: "ask", id });

/** What people ask that Pier holds nothing for. `near` is a search Pier can answer, with {place}. */
export const GAPS: Line[] = [
  [/ (weather|forecast|temperature|rain(ing)?|snow(ing)?) /, { tag: "gap", id: "weather", what: "weather" }],
  [
    / (mayor|governor|senator|council ?(member|man|woman)|elected officials?|congress\w*|politicians?) /,
    { tag: "gap", id: "officials", what: "elected officials" },
  ],
  [/ (jobs?|hiring|job openings?|careers?|employment) /, { tag: "gap", id: "jobs", what: "job listings" }],
  [/ (airbnbs?|short term rentals?|vrbo) /, { tag: "gap", id: "airbnb", what: "short-term rentals" }],
  [/ (uber|lyft|taxi fares?|cab fares?|ride ?share) /, { tag: "gap", id: "rides", what: "ride prices" }],
  [
    / (stocks?|stock price|share price|crypto\w*|bitcoin|nasdaq|dow jones) /,
    { tag: "gap", id: "markets", what: "markets" },
  ],
  [/ (write|poem|poems|story|stories|essay|joke|jokes|song|lyrics) /, { tag: "gap", id: "writing", what: "writing" }],
  [
    / (concerts?|shows?|festivals?|things to do|what to do|events? (this|tonight|today)|this weekend|tonight) /,
    { tag: "gap", id: "events", what: "events" },
  ],
  [/ (broker fees?|brokers? fees?|no fee) /, { tag: "gap", id: "fees", what: "broker fees", near: "rent in {place}" }],
  [/ (buy|purchase|shopping|mattress\w*|furniture to buy) /, { tag: "gap", id: "shopping", what: "shopping" }],
  [/ (gyms?|fitness|yoga|pilates|crossfit) /, { tag: "gap", id: "gyms", what: "gyms" }],
  [
    / ((dog|pet|cat)s? friendly|pets? allowed|allows? (dogs?|pets?|cats?)) /,
    { tag: "gap", id: "pets", what: "pet policies", near: "rent in {place}" },
  ],
  [
    / ((apartments?|units?|rooms?|places|homes?|houses?|studios?|condos?) (for rent|for sale|available)|listings?|open houses?|available apartments?) /,
    { tag: "gap", id: "listings", what: "apartment listings", near: "rent in {place}" },
  ],
  [
    / (school (ratings?|rankings?|scores?|grades?)|test scores?|best schools?|good schools?) /,
    { tag: "gap", id: "schools", what: "school ratings" },
  ],
  [
    / (section 8|housing vouchers?|apply for (housing|section 8|nycha)|housing connect|voucher) /,
    { tag: "gap", id: "vouchers", what: "applications", near: "free legal help in {place}" },
  ],
  [
    / (commute|commutes|how long (to|does it take)|travel time|get to) /,
    { tag: "gap", id: "commute", what: "travel times", near: "subway near {place}" },
  ],
  [
    // "is the L train running", "subway delays": live service, which the MTA posts and Pier doesn't hold.
    / (trains?|subways?|lines?)( \w+){0,3} (running|delays?|delayed|suspended|on time|service changes?|status) | (delays?|service changes?|status|suspensions?) (on|of|for) (the )?(\w+ )?(trains?|lines?|subways?) | subway (delays?|status|service) /,
    { tag: "gap", id: "service", what: "live train service; the MTA's own site has it", near: "subway" },
  ],
  [
    / (upstairs|downstairs|next door) (neighbor|neighbour)s? |(neighbor|neighbour)s? /,
    { tag: "gap", id: "neighbor", what: "one neighbor's noise", near: "noise in {place}" },
  ],
];

/** "Restaurants", "cafes", "pizza": DOHMH's inspected restaurants, which list each place with its cuisine. */
export const FOOD: Line[] = [
  [
    / (restaurants?|restaurnts?|eater(y|ies)|places to eat|food|takeout|take out|dining|eat|eating|diners?|bistros?) /,
    { tag: "subject", type: "kind", id: "restaurants" },
  ],
  // The Health Department's grades and inspections are of restaurants: "health grades in Astoria".
  [
    / (health (grades?|inspections?|inspectors?|codes?|safety|ratings?|scores?|violations?|department)|food safety|letter grades?|[abc] grades?|grades? [abc]|grades?|graded) /,
    { tag: "subject", type: "kind", id: "restaurants" },
  ],
  // Cuisines and food words, read as restaurants of that kind; the list keeps the word to filter on.
  [
    / (cafes?|coffee( shops?)?|tea|bakery|bakeries|bagels?|delis?|pizza( places?| shops?)?|pizzerias?|sushi|ramen|tacos?|burgers?|chinese|japanese|korean|thai|indian|mexican|italian|french|caribbean|jamaican|halal|kosher|vegan|vegetarian|brunch|breakfast|dumplings?|bodegas?|juice( bars?)?|ice cream|donuts?|chicken|seafood) /,
    { tag: "subject", type: "kind", id: "restaurants" },
  ],
];

/** Asks: what is wanted of the subject. */
export const ASKS: Line[] = [
  [/ (compare|compared|comparing|vs|versus|or|than|difference between|between) /, ask("compare")],
  [
    / (most|least|more|less|highest|lowest|fewest|biggest|largest|smallest|top|bottom|worst|best|cheapest|cheap|priciest|expensive|most expensive|affordable|inexpensive|noisiest|loudest|quietest|safest|cleanest|dirtiest|fastest|slowest|rank\w*|hot ?spots?|leading) /,
    ask("rank"),
  ],
  [
    / (going (up|down)|go up|go down|ris(e|es|en|ing)|rose|grew|grow\w*|increas\w*|decreas\w*|climb\w*|jump\w*|soar\w*|fall\w*|fell|drop\w*|declin\w*|trend\w*|over (time|the years)|getting (worse|better|safer)|lately|recently|these days|anymore|still|up or down|chang\w*|since|evolv\w*|transform\w*|shift\w*|new) /,
    ask("trend"),
  ],
  [
    / (is it|is|are|was|does|do|should i|would|safe|good|bad|nice|like|worth|livable|ok|okay|good place|place to live|to live|live|living|move|moving|family friendly|for families|families|kids) /,
    ask("judge"),
  ],
  [
    / (how many|how much|number of|count|counts|total|amount|median|average|typical|cost|costs|price|prices|pay) /,
    ask("count"),
  ],
  [/ (show( me)?|list|find|where (is|are)|where|which|what are|map|see|view|look up|search|get) /, ask("list")],
  [
    / (tell me about|about|overview|everything|all about|info|information|details|profile|summary|stats|statistics|data|facts) /,
    ask("about"),
  ],
];

export const TIME: Line[] = [
  // A span back from today, in any count and unit: "the last 30 days", "past few weeks", "since 2020".
  [
    / ((last|past|previous|prior|recent|next|coming|first) ((\d+|a|one|two|three|few|couple|couple of|several|many) )?(hours?|days?|nights?|weeks?|months?|years?|decades?)|(this|last|past|next) (week|weekend)|(\d+|a|one|two|three|few|couple|couple of|several) (hours?|days?|weeks?|months?|years?) ago|since (19|20)\d{2}|year to date|ytd|so far|recently|lately|these days|nowadays|days?|weeks?|hours?) /,
    { tag: "time" },
  ],
  [
    / ((19|20)\d{2}s?|this year|last year|previous year|this month|last month|per year|a year|yearly|annual\w*|monthly|today|yesterday|now|current\w*|at night|night\w*|overnight|late|evenings?|mornings?|after dark|weekends?|weekdays?|winter|summer|spring|fall|month|months|year|years|decade|decades) /,
    { tag: "time" },
  ],
];

export const RELS: Line[] = [
  [
    / (in|near|nearby|around|by|close to|next to|within|inside|outside|across|of|for|on|at|from|to|with|without|per|me|here|there|this|that|my|our) /,
    { tag: "rel" },
  ],
];

/** Words that carry nothing a search needs. */
export const FILLER: Line[] = [
  [
    / (the|a|an|and|any|some|all|every|each|please|pls|plz|whats|what|whos|who|how|why|when|which|i|im|we|you|your|it|its|they|them|their|there|is|are|was|were|be|been|can|could|would|should|will|do|does|did|have|has|had|get|got|give|tell|know|want|wanna|need|looking|look|like|just|really|very|so|also|too|much|many|lot|lots|of|to|for|on|at|in|me|my|our|us|this|that|these|those|than|then|if|or|and|but|not|no|yes|any|anything|something|stuff|things?|area|areas|neighborhood|neighborhoods|neighbourhood|neighbourhoods|hood|place|places|part|parts|city|town|nyc|new york|new york city|ny|people|one|ones|good|great|bad|nice|okay|ok|go|going|around|nearby|near|close|closest|nearest|right|now|currently|exactly|data|number|numbers|kind|type|level|levels|rate|rates|map|north|south|east|west|central|upper|lower|downtown|uptown|use|usage|public|local|big|small|open|free|car|cars|vehicles?) /,
    { tag: "filler" },
  ],
];

export const GREETS: Line[] = [
  [
    / (hi|hey|hello|yo|sup|thanks|thank you|thx|ty|test|testing|lol|lmao|ok|okay|cool|nice|hmm+|um+|uh+|what|help) /,
    { tag: "greet" },
  ],
];

/** Plain words for a kind of place that name no kind themselves. */
export const HEADS: Line[] = [
  [
    / (shops?|stores?|spots?|sites?|sightings?|places?|locations?|centers?|centres?|offices?|businesses|venues?|joints?|options?) /,
    { tag: "head" },
  ],
];

/** Building words: what a building's report answers. */
export const BUILDING: Line[] = [
  [
    / (building|buildings|bldg|apartment|apartments|apt|unit|landlord|landlords|owner|owners|owns|owned|sold|sale|deed|mortgage|sun|sunlight|light|floors?|built|year built|units|stories|elevator|lobby|super|management|manager|rent stabili[sz]ed|stabili[sz]ed|rent controlled|rent regulated|regulated|stabilization) /,
    { tag: "subject", type: "building", id: "building" },
  ],
];

/** Measures and building facts from the dataset words the map draws (lib/parse DATASET_WORDS). */
export function measureLines(): Line[] {
  const out: Line[] = [];
  for (const [re, ds, cat] of DATASET_WORDS) {
    // The trailing word list in parse is about topics, not datasets ("safe", "loud"): those are judges too.
    out.push([
      new RegExp(
        re.source
          .replace(/^ \(/, " (")
          .replace(
            /\) $/,
            ")(?: (complaints?|reports?|requests?|calls?|cases?|incidents?|data|levels?|rates?|map|inspections?|grades?|scores?))? ",
          ),
        "g",
      ),
      { tag: "subject", type: ds === "restaurants" ? "kind" : "measure", id: ds, ...(cat ? { cat } : {}) },
    ]);
  }
  out.push([
    / (rents?|rental|rentals|renting|housing costs?|home values?|value|values|prices?|costs?|expensive|cheap\w*|affordab\w*) /,
    { tag: "subject", type: "measure", id: "rent" },
  ]);
  out.push([
    / (income|incomes|earn|make|wealth\w*|poor|poverty|rich) /,
    { tag: "subject", type: "people", id: "income" },
  ]);
  out.push([
    / (air quality|pollution|asthma|canopy|shade|leafy|greenest|walkab\w*|pedestrian friendly|floods?|flooding|flood zone|sandy|heat vulnerability) /,
    { tag: "subject", type: "measure", id: "health" },
  ]);
  out.push([
    / (crime|crimes|criminal|safe|safer|safest|unsafe|safety|dangerous|danger|sketchy|murders?|homicides?|robbery|robberies|burglar\w*|assaults?|theft|thefts|stolen|precincts?) /,
    { tag: "subject", type: "measure", id: "nypd" },
  ]);
  // Hate crimes by precinct (lib/hate): the crime words with the motive named in front or after.
  out.push([
    / (hate crimes?|hate incidents?|hate attacks?|hate violence|bias crimes?|bias incidents?|(anti ?)?(asian|jewish|black|hispanic|latino|muslim|arab|white|gay|lgbtq?|trans|transgender|religious) (hate crimes?|attacks?|crimes?|incidents?|violence)|(attacks?|crimes?|incidents?|violence) against (asians?|asian americans|jews|jewish people|black people|muslims|arabs|latinos|hispanics|gay people|lgbtq? people|trans people)) /,
    { tag: "subject", type: "measure", id: "precincts", cat: "hate" },
  ]);
  out.push([/ (antisemit\w*|anti semit\w*|homophob\w*|transphob\w*|islamophob\w*|xenophob\w*) /, { tag: "subject", type: "measure", id: "precincts", cat: "hate" }]);
  out.push([
    / (noise|noisy|loud|louder|loudest|quiet|quieter|quietest) /,
    { tag: "subject", type: "measure", id: "311x", cat: "noise" },
  ]);
  out.push([/ (bike (lanes?|routes?|paths?)|protected lanes?|lanes?) /, { tag: "subject", type: "measure", id: "bikelanes" }]);
  out.push([/ (subway stations?|stations?|stops?|trains?|lines?) /, { tag: "subject", type: "measure", id: "subway" }]);
  return out;
}

/** The help kinds (lib/helpAsk), each a kind of place shown on the Free help layer. */
export function helpLines(): Line[] {
  return HELP_WORDS.flatMap((w) => {
    const sense = { tag: "subject", type: "help", id: w.kind } as const;
    const set: Line = [new RegExp(` (?:${w.re.source.replace(/\\b/g, "")}) `, "g"), sense];
    // "Mental health help": one of the kind's things with a word asking for help.
    const thing: Line[] = w.thing
      ? [[new RegExp(` (?:${w.thing.source.replace(/\\b/g, "")}) (?:${HELP_WORD.source.replace(/\\b/g, "")}) `, "g"), sense]]
      : [];
    return [set, ...thing];
  });
}

/** "Who lives here", "median income": the census block for a place. */
export const PEOPLE: Line[] = [
  [new RegExp(` (?:${CENSUS_RE.source.replace(/\\b/g, "")}) `, "g"), { tag: "subject", type: "people", id: "people" }],
];
