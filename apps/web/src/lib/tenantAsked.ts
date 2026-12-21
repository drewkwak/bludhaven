// Searches about a problem with the asker's own home or landlord ("no heat what do i do", "can my
// landlord evict me", "how do i get my security deposit back") open the tenant help page at that
// topic. Counts and places ("evictions in Bushwick", "heat complaints in the Bronx"), a building's own
// record ("mold complaints at 350 5th Ave") and where the help is stay with the search. Small and
// pure, so the search box can test every search without loading the page.

export type TenantTopic =
  "heat" | "eviction" | "lockout" | "rent" | "repairs" | "mold" | "pests" | "lead" | "deposit" | "harassment";

/** A count, a ranking, a record or a named place: a question about the city's data. */
const DATA =
  /\b(complaints?|violations?|most|worst|fewest|highest|lowest|map|rates?|per|average|how many|number of|which|neighbou?rhoods?|zip|boroughs?|buildings? with|trends?|over time|since|near|nearby|history|statistics|stats|lawyers?|attorneys?|office|bnb|normal|common)\b|\b(at|in)\s+(?!(my|our|the|a|an|this|court|housing|nyc|new york|winter|the winter|\d+ (days|months|weeks))\b)[a-z0-9]|\b\d+(-\d+)?\s+(w|e|n|s|west|east|north|south)?\s*\w+\s+(st|street|ave|avenue|rd|road|blvd|pl|place|pkwy|dr|drive|oval)\b/i;

/** The building's record, not the asker's own trouble: "does my building have bedbugs". */
const RECORD = /^\s*(is|are|does|do|did|has|have)\b.*\b(building|block|street)\b/i;

/** The asker's own home or landlord, or a question about what the law allows or what to do. */
const MINE =
  /\b(my|our)\s+(?:\w+\s+){0,2}?(apartment|apt|home|house|unit|place|room|bedroom|bathroom|kitchen|ceiling|walls?|kids?|child|baby|landlord|super|lease|rent|deposit|heat|heating|hot water|radiators?)\b|\b(i|we)('m| am| are| have| got| get|'ve)\b|\bme\b/i;
const HOW =
  /\b(what (do|can|should|to)|how (do|can|to|long|much|often)|who (do|can|should) i call|can (i|a|my|the|they)|is it (legal|illegal)|legal(ly)?|illegal(ly)?|allowed|rights?|the law|laws?|rules?|report|won'?t|will not|refus\w+|doesn'?t|isn'?t|not working|broken|help with)\b/i;

const LANDLORD = /\b(landlords?|supers?|management|owner)\b/i;

/** In the order tried: "my landlord locked me out and cut the heat" is a lockout first. `alone`: clear with no asking words. */
const TOPICS: readonly { topic: TenantTopic; words: RegExp; alone?: RegExp }[] = [
  {
    topic: "lockout",
    words:
      /\b(locked (me |us )?out|lock(ing|s)? (me|us) out|lock-?outs?|chang\w+ (my |the |our )?locks?|illegal evictions?)\b/i,
    alone: /\b(illegal(ly)? (evict\w*|lock\w*)|landlord (locked|chang\w+))\b/i,
  },
  {
    topic: "harassment",
    words:
      /\b(harass\w*|buy-?outs?|threaten\w*|intimidat\w*|(trying|wants?) (to get )?(me|us) (out|to (leave|move))|cut off (my|our|the))\b/i,
    alone: /\b(landlord|tenant) harass\w*\b/i,
  },
  { topic: "deposit", words: /\bdeposits?\b/i, alone: /\bsecurity deposit\b/i },
  {
    topic: "eviction",
    words:
      /\b(evict\w*|marshal|kick\w* (me |us )?out|throw\w* (me|us) out|housing court|behind on (my |the )?rent|(can'?t|cannot) pay (my |the )?rent)\b/i,
    alone:
      /\b(eviction (notice|process|help)|being evicted|getting evicted|behind on rent|(can'?t|cannot) pay (my |the )?rent)\b/i,
  },
  {
    topic: "rent",
    words:
      /\b(rais\w*|increas\w*|hik\w*)\b.*\brents?\b|\brents?\b.*\b(rais\w*|increas\w*|hik\w*|go(ing)? up|went up)\b/i,
    alone: /\b(landlord|they|lease renewal)\b.*\brais\w*\b.*\brent\b|\b(legal|allowed|max(imum)?) rent increase\b/i,
  },
  {
    topic: "heat",
    words:
      /\b((no|without|cut off|turn\w* (on|off)) (my |our |the )?(heat|heating|hot water)|(heat|heating|hot water|radiators?)\b.*\b(off|out|broken|not working|isn'?t|doesn'?t|won'?t|on|legal|temperature|law|rules?)|(cold|freezing) (apartment|apt|home|room))\b|\b(apartment|apt|home|room)\b.*\b(cold|freezing)\b/i,
    alone: /\b(heat (laws?|rules?|season)|landlord\b.*\bheat)\b/i,
  },
  { topic: "lead", words: /\b(lead (paint|poisoning)|peeling paint|paint (is )?(peeling|chipping))\b/i },
  { topic: "mold", words: /\b(mou?ldy?|mildew)\b/i },
  {
    topic: "pests",
    words: /\b(bed ?bugs?|(cock)?roach(es)?|mice|mouse|rats?|pests?|infest\w*|exterminat\w*|vermin)\b/i,
  },
  {
    topic: "repairs",
    words: /\b(repairs?|fix\w*|leak\w*|collaps\w*|falling|no (gas|water|electricity|power)|broken)\b/i,
    alone: /\blandlord\b.*\b(won'?t|will not|refus\w+|doesn'?t|not|never|ignor\w+)\b.*\b(fix\w*|repairs?)\b/i,
  },
];

/** Topics whose words also name things elsewhere (a bus repair, a deposit at a bank): the home or landlord must be named. */
const NEEDS_HOME = new Set<TenantTopic>(["repairs", "harassment", "deposit", "lockout"]);
const HOME = /\b(apartment|apt|home|unit|ceiling|bathroom|kitchen|landlord|super|rent|lease|tenants?)\b/i;

const asksFor = (q: string, t: (typeof TOPICS)[number]): boolean => {
  if (!t.words.test(q)) return false;
  if (t.alone?.test(q)) return true;
  if (NEEDS_HOME.has(t.topic) && !HOME.test(q)) return false;
  return MINE.test(q) || HOW.test(q) || LANDLORD.test(q);
};

/** The topic a search about the asker's own home or landlord is about, or undefined. */
export function tenantAsked(q: string): TenantTopic | undefined {
  const s = q.replace(/[’]/g, "'").trim();
  if (DATA.test(s) || RECORD.test(s)) return undefined;
  return TOPICS.find((t) => asksFor(s, t))?.topic;
}
