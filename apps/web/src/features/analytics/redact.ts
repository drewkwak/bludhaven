// Redaction for the question log (ADR 0017). Runs on the server before anything is written, for
// questions Ask answered and for questions the browser answered alike. It is deliberately greedy:
// a street name lost to [name] costs a little signal; a person's name kept costs their privacy.

// Common US first names (the most frequent few hundred given names, short list). A name followed
// by a capitalized word ("Maria Lopez") is redacted; place names rarely start with one.
const FIRST = new Set(
  `james john robert michael william david richard joseph thomas charles christopher daniel matthew anthony mark donald steven paul andrew joshua kenneth kevin brian george timothy ronald edward jason jeffrey ryan jacob gary nicholas eric jonathan stephen larry justin scott brandon benjamin samuel gregory alexander frank patrick raymond jack dennis jerry tyler aaron jose adam nathan henry douglas zachary peter kyle noah ethan jeremy walter christian keith roger terry austin sean gerald carl harold dylan arthur lawrence jordan jesse bryan billy bruce gabriel joe logan alan juan albert willie elijah wayne randy vincent mason roy ralph bobby russell bradley philip eugene carlos luis miguel angel jorge pedro ahmed mohammed muhammad ali wei li chen yan mary patricia jennifer linda elizabeth barbara susan jessica sarah karen lisa nancy betty sandra margaret ashley kimberly emily donna michelle carol amanda melissa deborah stephanie dorothy rebecca sharon laura cynthia amy kathleen angela shirley brenda emma anna pamela nicole samantha katherine christine helen debra rachel carolyn janet maria catherine heather diane olivia julie joyce victoria ruth virginia lauren kelly christina joan evelyn judith andrea hannah megan cheryl jacqueline martha madison teresa gloria sara janice ann kathryn abigail sophia frances jean alice judy isabella julia grace amber denise danielle marilyn beverly charlotte natalie theresa diana brittany doris kayla alexis lori marie rosa ana carmen sofia lucia yuki fatima aisha priya`.split(" "),
);

/** Capitalized words that start places, buildings and agencies, so "Grand Street" is not a name. */
const PLACEISH = /^(street|st|avenue|ave|road|rd|place|pl|boulevard|blvd|parkway|pkwy|park|heights|hill|hills|village|square|sq|houses|towers|plaza|bridge|island|beach|point|gardens|terrace|court|ct|lane|ln|drive|dr|way|expressway|houses|center|school|hospital|library|station)$/i;

const CUE = /\b(my (?:landlord|super|superintendent|neighbou?r|tenant|roommate|ex|wife|husband|boss|broker|agent|son|daughter|mother|father|mom|dad)(?: is| named| called)?|named|called|name is|i am|i'm|mr\.?|mrs\.?|ms\.?|dr\.?|miss)\s+((?:[A-Z][a-z'’-]+)(?:\s+[A-Z][a-z'’-]+)?)/g;

const RULES: [RegExp, string][] = [
  [/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g, "[email]"],
  [/\bhttps?:\/\/\S+|\bwww\.\S+/gi, "[url]"],
  // Phone numbers: (212) 555-0100, 212-555-0100, 212.555.0100, +1 212 555 0100, 2125550100.
  [/(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, "[phone]"],
  // Apartments and units: apt 4B, apartment 12, unit 3F, #5C, suite 200, floor 3 rear.
  [/\b(?:apt|apartment|unit|suite|ste|rm|room)\.?\s*#?\s*[\w-]{1,6}\b/gi, "[unit]"],
  [/#\s*\d+[a-z]?\b/gi, "[unit]"],
  // A house number and street: "350 5th Ave", "123-45 Queens Blvd", "10 W 74th St".
  [/\b\d{1,5}(?:-\d{1,4})?\s+(?:[nsewNSEW]\.?\s+|(?:north|south|east|west)\s+)?(?:[A-Za-z0-9'’.]+\s+){0,3}?(?:street|st|avenue|ave|av|road|rd|place|pl|boulevard|blvd|parkway|pkwy|drive|dr|lane|ln|court|ct|terrace|ter|way|broadway|plaza|concourse|highway|hwy|turnpike|tpke|expressway|loop|square|sq|oval)\b\.?/gi, "[address]"],
  // Social security and other long ids; years and ZIPs (4 and 5 digits) are kept.
  [/\b\d{3}-\d{2}-\d{4}\b/g, "[number]"],
  [/\b\d{6,}\b/g, "[number]"],
];

/** The question with personal details replaced by [email], [phone], [unit], [address], [name], [number]. */
export function redact(q: string): string {
  let s = q.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, 300);
  for (const [re, tag] of RULES) s = s.replace(re, tag);
  s = s.replace(CUE, (_m, cue: string) => `${cue} [name]`);
  s = s.replace(/\b([A-Z][a-z'’-]+)\s+([A-Z][a-z'’-]+)\b/g, (m, a: string, b: string) => (FIRST.has(a.toLowerCase()) && !PLACEISH.test(b) ? "[name]" : m));
  return s;
}

/** The grouping key: lowercase words, tags kept ("rent near [address]"). */
export function normalizeQuestion(q: string): string {
  return q.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9[\] ]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Only place ids at tract grain or coarser: tract, nta, zip, borough, cd (a lot or a point is dropped). */
export function coarsePlace(p: string | undefined): string {
  if (!p) return "";
  const m = /^(tract|nta|zip|borough|cd|boro):([A-Za-z0-9]{1,12})$/.exec(p.trim());
  return m ? `${m[1]}:${m[2]}` : "";
}

/** Words that say what a number counts, so "2 bedroom" and "311 complaints" keep their number. */
const COUNTS = /^(?:bed(?:room)?s?|br|bd|baths?|bathrooms?|rooms?|units?|apartments?|apts|stor(?:y|ies)|floors?|years?|yrs?|months?|weeks?|days?|hours?|hrs?|min(?:ute)?s?|blocks?|miles?|mi|feet|ft|percent|pct|k|grand|dollars?|bucks|complaints?|calls?|violations?|people|kids|dogs?|cats?|train|line|bus|express|local|am|pm|and|or|to|vs|of)$/i;

/**
 * House numbers out (ADR 0035): a number in front of a word goes, unless the word says what it
 * counts or the number is a year or a ZIP. "12 smith" is "smith"; "2 bedroom" and "11211 rent" stay.
 */
export function stripHouseNumbers(s: string): string {
  return s
    .replace(/\b(\d{1,5}(?:-\d{1,4})?)(\s+)([A-Za-z][\w'’]*)/g, (m, n: string, _sp: string, word: string) =>
      COUNTS.test(word) || /^(?:19|20)\d\d$/.test(n) || /^1[01]\d{3}$/.test(n) ? m : word)
    .replace(/\s+/g, " ")
    .trim();
}
