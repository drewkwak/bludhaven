// The words typed chains are read from (lib/chainRead): measures, levels, boroughs, rules, the
// words a chain may carry beside them, and those a loose reading never passes over. Pure data.
import type { ChainGrain, ChainNorm, Keep, MeasureRef } from "@bludhaven/schema";

/** Measures a chain can read, longest phrases first: each has area cubes (see lib/chainLoad). */
export const INCOME: MeasureRef = { dataset: "acs", cat: "median_household_income" };
export const RENT: MeasureRef = { dataset: "rent" };
export const CRIME: MeasureRef = { dataset: "nypd" };
export const HEAT: MeasureRef = { dataset: "311x", cat: "heat-hot-water" };
/** Measures that are a value every area has, not a count of things. */
export const VALUES = new Set(["acs", "rent"]);
/** Words that carry their own rule with them: "low-income", "wealthy". */
export const RULED: [RegExp, MeasureRef, Keep][] = [
  [/(?:low|lower|lowest|poor|poorer|poorest)[- ]income|poor(?:er|est)?|working[- ]class|low[- ]wage/, INCOME, "below"],
  [
    /(?:high|higher|highest)[- ]income|wealthy|wealthier|wealthiest|rich|richer|richest|affluent|well[- ]off|well[- ]to[- ]do/,
    INCOME,
    "above",
  ],
  [/(?:high|higher|highest)[- ]rents?|expensive|pricey|pricier/, RENT, "above"],
  [/(?:low|lower|lowest|cheap|cheaper)[- ]rents?|cheap|cheaper|cheapest|inexpensive/, RENT, "below"],
  // "Least safe", "most dangerous": crime reported to the NYPD, above the city's rate (QA-439).
  [
    /(?:the )?(?:least|less) safe|unsafe|(?:the )?(?:most |more )?dangerous|high[- ]crime|crime[- ]ridden|sketch(?:y|ier|iest)/,
    CRIME,
    "above",
  ],
  [/(?:the )?(?:safest|safer)|(?:the )?most safe|safe|low[- ]crime/, CRIME, "below"],
  // "Where it's cold inside", "people freezing": no-heat complaints above the city's rate (QA-448).
  [
    /(?:it s |is it |it is |its )?(?:cold|freezing)(?: inside| indoors| at home| in (?:the |their )?(?:apartments?|homes?|buildings?))|(?:cold|freezing|unheated) (?:apartments?|homes?|buildings?)|(?:people |tenants |residents )?(?:are |getting |get )?freezing/,
    HEAT,
    "above",
  ],
];

export const MEASURES: [RegExp, MeasureRef][] = [
  // "311 complaints about noise" is noise, not 311 and noise.
  [/(?:311 )?(?:complaints?|calls?|reports?) (?:about|for|over|of) noise(?: at night)?/, { dataset: "noise311" }],
  [/(?:median )?(?:household )?incomes?|earnings/, INCOME],
  [/(?:median )?(?:gross )?rents?(?: prices?| costs?| levels?)?|housing costs?/, RENT],
  [
    /(?:night ?time |late ?night |overnight )noise(?: complaints?)?|noise(?: complaints?)? (?:at night|after dark|overnight)/,
    { dataset: "noise311", cat: "night" },
  ],
  [
    /(?:daytime |day ?time )noise(?: complaints?)?|noise(?: complaints?)? (?:during the day|by day)/,
    { dataset: "noise311", cat: "day" },
  ],
  [/(?:311 )?noise(?: complaints?| reports?| calls?)?|noisy/, { dataset: "noise311" }],
  [/liquor stores?/, { dataset: "liquor", cat: "liquor-store" }],
  [/(?:liquor|alcohol) licen[cs]es?/, { dataset: "liquor" }],
  [
    /bars?(?: and restaurants?)?(?: licen[cs]es?| liquor licen[cs]es?)?|bar licen[cs]es?|nightlife/,
    { dataset: "liquor", cat: "food-and-beverage-business" },
  ],
  [
    /(?:cannabis|weed|marijuana) (?:dispensar(?:y|ies)|shops?|stores?)|dispensar(?:y|ies)|cannabis(?: licen[cs]es?)?/,
    { dataset: "cannabis" },
  ],
  [/failed rat inspections?|rat activity/, { dataset: "rodents", cat: "failed-for-rat-activity" }],
  [
    /(?:rat|rodent) (?:inspections?|complaints?|sightings?|reports?|problems?|issues?|infestations?)|rats|rodents/,
    { dataset: "rodents" },
  ],
  [/(?:hpd|housing) complaints?|tenant complaints?/, { dataset: "hpdcomplaints" }],
  [/(?:hpd |housing |housing code |code )?violations/, { dataset: "hpd" }],
  [/(?:dob|building) violations/, { dataset: "dobviol" }],
  [
    /(?:311 )?(?:no heat|heat(?: and hot water)?|hot water)(?: complaints?)?/,
    { dataset: "311x", cat: "heat-hot-water" },
  ],
  [/(?:311 )?illegal parking(?: complaints?)?/, { dataset: "311x", cat: "illegal-parking" }],
  [/(?:311 )?blocked driveways?(?: complaints?)?/, { dataset: "311x", cat: "blocked-driveway" }],
  [
    /(?:311 )?(?:street conditions?|potholes?|bad streets?)(?: complaints?)?/,
    { dataset: "311x", cat: "street-condition" },
  ],
  [/(?:311 )?abandoned (?:vehicles?|cars?)(?: complaints?)?/, { dataset: "311x", cat: "abandoned-vehicle" }],
  [/(?:311 )?plumbing(?: complaints?)?/, { dataset: "311x", cat: "plumbing" }],
  [
    /elevator(?: complaints?| outages?| problems?)?/,
    { dataset: "dobcomplaints", cat: "elevator-defective-inoperative" },
  ],
  [/illegal (?:conversions?|apartments?|units?)/, { dataset: "dobcomplaints", cat: "illegal-conversion" }],
  [
    /after ?hours (?:construction|work)(?: complaints?)?/,
    { dataset: "dobcomplaints", cat: "after-hours-work-illegal" },
  ],
  [/(?:dob|building|construction) complaints?/, { dataset: "dobcomplaints" }],
  [
    /(?:restaurants? (?:with )?(?:an? )?)?(?:c|bad|low|failing|poor) grades?|c graded restaurants?|restaurants? graded c/,
    { dataset: "grades", cat: "c" },
  ],
  [/(?:graded )?restaurants?(?: grades?| inspections?)?/, { dataset: "grades" }],
  [/311(?: complaints?| calls?| requests?| reports?)?/, { dataset: "311x" }],
  [/(?:felony )?assaults?/, { dataset: "crimetypes", cat: "felony-assault" }],
  [/robber(?:y|ies)|muggings?/, { dataset: "crimetypes", cat: "robbery" }],
  [/burglar(?:y|ies)|break ?ins?/, { dataset: "crimetypes", cat: "burglary" }],
  [/car thefts?|stolen cars?|auto thefts?|vehicle thefts?/, { dataset: "crimetypes", cat: "car-theft" }],
  [/murders?|homicides?/, { dataset: "crimetypes", cat: "murder" }],
  [/felon(?:y|ies)(?: complaints?)?/, { dataset: "nypd", cat: "felony" }],
  [/crimes?|crime complaints?|(?:nypd|police) complaints?/, { dataset: "nypd" }],
  [/shootings?/, { dataset: "shootings" }],
  [/arrests?/, { dataset: "arrests" }],
  [
    /pedestrians? (?:injur(?:ies|ed)|hurt)|pedestrian injur(?:y|ies)/,
    { dataset: "collisions", cat: "pedestrians_injured" },
  ],
  [/cyclists? (?:injur(?:ies|ed)|hurt)/, { dataset: "collisions", cat: "cyclists_injured" }],
  [/traffic deaths?|crash deaths?/, { dataset: "collisions", cat: "killed" }],
  [/(?:car |traffic )?(?:crashes|collisions)/, { dataset: "collisions" }],
  [/evictions?|(?:tenants |people |families )?(?:get |getting |got |are |being )?evicted/, { dataset: "evictions" }],
  [/bed ?bugs?(?: reports?)?/, { dataset: "bedbugs", cat: "infested_units" }],
  [/(?:street )?trees/, { dataset: "trees" }],
  [/(?:vacant|empty) (?:storefronts?|stores?)/, { dataset: "storefronts", cat: "vacant" }],
  [/storefronts?/, { dataset: "storefronts" }],
  [/citi ?bike(?: trips?| rides?)?|bike share(?: trips?)?/, { dataset: "citibike" }],
  [
    /(?:ambulance|ems)(?: calls?| runs?| dispatch(?:es)?| incidents?| responses?)?|medical emergenc(?:y|ies)(?: calls?)?/,
    { dataset: "ems" },
  ],
  [/(?:building |structural )?fires/, { dataset: "fdny", cat: "structural-fires" }],
  [
    /(?:fdny|fire department|fire)(?: calls?| incidents?| dispatch(?:es)?| runs?| responses?)|fdny/,
    { dataset: "fdny" },
  ],
  [/(?:day ?cares?|child ?care)(?: centers?| programs?)?/, { dataset: "childcare" }],
  [/(?:construction|building) permits?|dob permits?|permits/, { dataset: "dob" }],
  [/affordable (?:housing|homes|units|apartments)/, { dataset: "affordable" }],
  [/(?:home |property )?sales/, { dataset: "sales" }],
  [/housing court(?: cases?)?|(?:hpd )?litigations?/, { dataset: "litigations" }],
];

export const GRAINS: [RegExp, ChainGrain][] = [
  [/zip ?codes?|zips?|zipcodes?|postal codes?/, "zip"],
  [/census tracts?|tracts?/, "tract"],
  [/neighbou?rhoods?|nabes|hoods/, "nta"],
];

export const AREAS =
  /areas?|places|parts of (?:the )?(?:city|town|nyc)|communities|districts|sections of (?:the )?city/;

export const BOROUGHS: [RegExp, string][] = [
  [/(?:the )?bronx|(?:the )?bx/, "36005"],
  [/brooklyn|bklyn|bk/, "36047"],
  [/manhattan/, "36061"],
  [/queens/, "36081"],
  [/staten island/, "36085"],
];

const NUM = String.raw`(\d{1,6}(?:\.\d+)?)`;
/** Rules a step can carry, tried in order; `n` reads the number from the match. */
export const RULES: [RegExp, Keep, ((m: RegExpExecArray) => number)?][] = [
  // "Rats and noise both run high": the rule is every measure's (see chainRead shared).
  [
    /both (?:run |are |rank |come in |score |go |running |being )?(?:very )?(?:high|higher|heavy)|(?:are|run) both high/,
    "above",
  ],
  [
    /both (?:run |are |rank |come in |score |go |running |being )?(?:very )?(?:low|lower|light)|(?:are|run) both low/,
    "below",
  ],
  // "Not many evictions", "hardly any bars": few, before "many" and "any" read alone.
  [/not (?:many|much|a lot of|lots of|high|very high|very many)|hardly any|barely any|very few/, "below"],
  // "Rats worst and incomes lowest": a superlative after its measure, before the next or the end.
  [/(?:is|are) (?:the )?(?:highest|worst)|(?:highest|worst|most)(?= $| and | but | in | on )/, "above"],
  [/(?:is|are) (?:the )?lowest|lowest(?= $| and | but | in | on )/, "below"],
  [new RegExp(String.raw`top ${NUM}|${NUM} (?:most|highest|worst)`), "top", (m) => Number(m[1] ?? m[2])],
  [new RegExp(String.raw`bottom ${NUM}|${NUM} (?:fewest|lowest|least)`), "bottom", (m) => Number(m[1] ?? m[2])],
  [
    new RegExp(String.raw`${NUM} ?\+|${NUM} or more|${NUM} and (?:up|over|above)|at least ${NUM}`),
    "ge",
    (m) => Number(m[1] ?? m[2] ?? m[3] ?? m[4]),
  ],
  [
    new RegExp(String.raw`(?:more|greater) than ${NUM}|over ${NUM}|above ${NUM}`),
    "ge",
    (m) => Number(m[1] ?? m[2] ?? m[3]) + 1,
  ],
  [
    new RegExp(String.raw`${NUM} or (?:fewer|less)|at most ${NUM}|no more than ${NUM}`),
    "le",
    (m) => Number(m[1] ?? m[2] ?? m[3]),
  ],
  [
    new RegExp(String.raw`(?:fewer|less) than ${NUM}|under ${NUM}|below ${NUM}`),
    "le",
    (m) => Math.max(0, Number(m[1] ?? m[2] ?? m[3]) - 1),
  ],
  [
    /(?:both (?:run |are |rank |remain |come in |score |go |being |running )?)?(?:above|over|higher than|more than|worse than|exceeds?|exceeding|exceeded|surpass(?:es|ing)?|outpac(?:e|es|ing)|tops?|beats?) (?:the )?(?:(?:city ?(?:wide )?|citywide |nyc |new york |city s )?(?:average|avg|typical|median|norm|rate)s?(?: rates?)?|(?:city ?wide|citywide|city|nyc|new york)(?: s)?)|above[ -](?:average|median)|higher[ -]than[ -]average|elevated|disproportionately high/,
    "above",
  ],
  [
    /(?:both (?:run |are |rank |remain |come in |score |go |being |running )?)?(?:below|under|lower than|less than|fewer than|better than|beneath|trails?|trailing) (?:the )?(?:(?:city ?(?:wide )?|citywide |nyc |new york |city s )?(?:average|avg|typical|median|norm|rate)s?(?: rates?)?|(?:city ?wide|citywide|city|nyc|new york)(?: s)?)|below[ -](?:average|median)|lower[ -]than[ -]average|disproportionately low/,
    "below",
  ],
  // "Rent is above the city rate and crime is below": a side said after its measure.
  [/(?:is|are|runs?|stays?) (?:above|over|higher)/, "above"],
  [/(?:is|are|runs?|stays?) (?:below|under|lower)/, "below"],
  [/without(?: any)?|no|zero|none/, "none"],
  // "Any shootings", "at least one shooting": the areas that have some (QA-467).
  [/(?<!(?:is|are) there )any(?! (?:relation|relationship|link|connection|correlation|pattern|overlap))|at least (?:one|a|an)|some/, "any"],
  // "High crime", "lots of bars", "few trees": against the city's rate, after any number was read.
  [/(?:very |really )?(?:high|heavy|lots of|a lot of|plenty of|tons of|many|so many|is high|are high)/, "above"],
  // "Where noise is bad": a harm said to be bad runs above the city.
  [/(?:is|are|gets?|got) (?:really |very |so )?(?:bad|worse|terrible|awful|a problem|rampant)/, "above"],
  // "Bad heat problems", "serious rat problems": after "is bad", so a harm said to be bad stays with its own measure.
  [/(?:really |very )?(?:bad|serious|severe|major|big)/, "above"],
  [/(?:very |really )?(?:low|few|very few|little|light|is low|are low|are few|is rare|are rare|rare)/, "below"],
];

export const NORMS: [RegExp, Exclude<ChainNorm, "d">][] = [
  [
    /per (?:person|people|resident|residents|capita|head|1 ?000 (?:people|residents)|10 ?000(?: (?:people|residents))?)|by population|population adjusted|(?:relative|compared) to (?:the )?population|adjusted for population|for (?:their|its|the) population/,
    "res",
  ],
  [/per (?:home|homes|apartment|apartments|unit|units|household|households|1 ?000 homes)/, "homes"],
  [/per (?:square (?:mile|kilometer|km)|sq ?(?:mi|km)|km2|acre)|density/, "km2"],
  [/in total|total|raw count|overall count/, "raw"],
];

/** Words a chain search may carry beside its measures, rules, level and borough. */
export const KNOWN = new Set(
  (
    "a an the and or with that have has having had also plus then than which what where whats show me list find map " +
    "see give get compare comparing vs versus are is were be do does there their them those these of in for by on to at " +
    "all every each city nyc new york citywide wide across most many more lots lot high highest higher heavy fewest fewer least lowest lower less " +
    "worst best large big number numbers count counts rate rates level levels ranked rank ranking order ordered sorted sort how " +
    "complaints complaint reports report calls call licenses license any some both too as well correlation correlate " +
    "correlated link linked relationship related relate between overlap overlaps overlapping intersect coincide line up lines go together match matches against along together alongside same filter filtered " +
    "keep only just add stack stacked layer layered also plus please i want to see like would can could you " +
    "but while yet whereas few little low lower fewer problem problems issue issues rates per where when who " +
    "about how much versus x each across throughout among within side over time both either hpd dob nypd fdny"
  ).split(" "),
);

/**
 * Words a loose reading never passes over: change over time, a negation, a place or a date would
 * each change what was asked, so a search with one is left to Ask.
 */
export const RISKY =
  /^(?:ris\w*|rose|lost|go(?:es|ing)|climb\w*|spik\w*|jump\w*|los(?:e|es|ing)|gain\w*|increas\w*|decreas\w*|grew|grow\w*|fell|fall\w*|drop\w*|declin\w*|chang\w*|went|gone|since|before|after|during|years?|months?|weeks?|days?|today|yesterday|last|past|recent\w*|trend\w*|wait\w*|long|longer|longest|fast\w*|slow\w*|quick\w*|time|times|respon\w*|takes?|took|how|not|never|dont|doesnt|isnt|arent|wasnt|without|near|nearby|street|avenue|ave|st|blvd|road|my|our|this|here|why|cause\w*|because|predict\w*|\d\S*)$/;

/**
 * A change over time ("went up", "is going down", "rose sharply"): a stack holds no change, so the
 * whole phrase is said as left out, never one word of it (demo round 8).
 */
export const CHANGE =
  /(?:has |have |is |are )?(?:went|go(?:es|ing)?|gone) (?:up|down)|(?:rose|risen|rising|rises|rise|increas\w*|decreas\w*|declin\w*|dropp\w*|fell|falling|grew|growing|climb\w*|spik\w*|jump\w*)(?: (?:up|sharply|a lot|fast|quickly))?/;

/** Measures people stack that no chain holds: they still mark a search as a stack, for Ask. */
export const UNHELD =
  /rent[- ]?(?:stabiliz|regulat)\w*(?: apartments?| units?| homes?| housing)?|(?:stabiliz|regulat)\w*(?: apartments?| units?| homes?| housing)?|asthma|(?:bad |dirty |poor |clean )?air(?: quality| pollution)?|pollution|trucks?(?: traffic)?|garbage|trash|litter|graffiti|schools?|rent burden(?:ed)?|homeless(?:ness)?|shelters?|obesity|diabetes|overdoses?|poverty|unemployment|jobs|(?:near (?:the |a )?)?subway(?: ridership| stations?)?|parks?|heat vulnerability|restaurant violations?/;

/**
 * In a stack, "the most crashes" and "fewer trees" cut against the city's rate (QA-425). One measure
 * alone stays a ranking ("ZIP codes with the most rats").
 */
export function superlative(before: string): "above" | "below" | undefined {
  if (/ (?:the )?(?:most|more|highest|higher|worst|worse|biggest|bigger)$/.test(before)) return "above";
  if (/ (?:the )?(?:fewest|least|fewer|less|lowest|lower|smallest)$/.test(before)) return "below";
  return undefined;
}

/** "More heat complaints than the city (average)": the measure, then its side against the city (QA-470). */
export const CITY_CMP =
  / (more|higher|greater|fewer|less|lower) ((?:\S+ ){1,4}?)than (?:the )?(?:rest of the )?(?:(?:city ?wide|citywide|city|nyc|new york)(?: s)?(?: (?:average|avg|rate|median|norm|typical)s?)?|(?:average|avg|typical|normal|usual|norm)s?)(?= )/g;
export const cityCmp = (_: string, w: string, m: string) => ` ${m}${/more|higher|greater/.test(w) ? "above" : "below"} average`;
