// Listed studies as the rest of the app sees them: a title, one line and the places they are about.
// Kept apart from the study data (*.server.ts) so place pages and the map's panel can link to a study
// without shipping it; the words that ask for one are in asked.ts. Only approved studies go here, and
// the test holds the two lists together.

export type StudyCard = {
  slug: string;
  title: string;
  line: string;
  /** 2020 neighborhoods (NTA codes) and ZIP codes the study is about. */
  nta: string[];
  zip: string[];
};

/** Every approved study, listed or not. */
export const ALL_STUDY_CARDS: StudyCard[] = [
  {
    slug: "is-greenpoint-toxic",
    title: "Is Greenpoint toxic?",
    line: "The landfill story is mostly a myth and the tap water is fine. The oil spill, the solvent plume and the creek are real, and flooding is the water risk to plan for. What it means on your block.",
    nta: ["BK0101"],
    zip: ["11222"],
  },
  {
    slug: "you-might-be-rent-stabilized",
    title: "You might be rent-stabilized",
    line: "Half the apartments in rental buildings built since 2005 are stabilized, mostly in new towers. Where stabilized homes came and went since 2007, and how to check yours.",
    nta: ["QN0201", "BX0101", "BK0102", "BK0401", "BK0202", "MN0401", "MN0303", "MN0702", "MN0803", "MN0604"],
    zip: [],
  },
  {
    slug: "the-building-not-the-block",
    title: "It's mostly the building, not the block",
    line: "2% of the city's apartment buildings drew about 6 in 10 of its heat complaints in 2025, and the same buildings come back year after year. Why a building's record tells you more than a neighborhood's name.",
    nta: [],
    zip: [],
  },
  {
    slug: "greenpoint-flood",
    title: "When the water comes: Greenpoint",
    line: "A flood simulation over every building: drag the storm tide up or switch to rain, and see when the water reaches your block, with the odds of each storm.",
    nta: ["BK0101"],
    zip: ["11222"],
  },
  {
    slug: "red-hook-flood",
    title: "When the water comes: Red Hook and Gowanus",
    line: "A flood simulation over every building in Red Hook, Gowanus, Carroll Gardens and Cobble Hill, checked against Sandy: drag the storm tide up or switch to rain.",
    nta: ["BK0601"],
    zip: ["11231"],
  },
  {
    slug: "long-island-city-flood",
    title: "When the water comes: Long Island City",
    line: "A flood simulation over every building in Long Island City and Hunters Point, checked against Sandy: drag the storm tide up or switch to rain.",
    nta: ["QN0201"],
    zip: ["11101", "11109"],
  },
  {
    slug: "rockaways-flood",
    title: "When the water comes: the Rockaways",
    line: "A flood simulation over every building on the peninsula and in Broad Channel, checked against Sandy: drag the storm tide up or switch to rain.",
    nta: ["QN1401", "QN1402", "QN1403"],
    zip: ["11691", "11692", "11693", "11694", "11697"],
  },
];

/**
 * Approved studies taken off the site for now: kept at their links, but out of the findings list,
 * the sitemap, search and place pages, and not indexed.
 */
export const HIDDEN_STUDIES: ReadonlySet<string> = new Set(ALL_STUDY_CARDS.map((c) => c.slug));

/** The studies the site lists. */
export const STUDY_CARDS: StudyCard[] = ALL_STUDY_CARDS.filter((c) => !HIDDEN_STUDIES.has(c.slug));

export const studyHref = (slug: string) => `/s/${slug}`;

/** Studies about a place: its own neighborhood or ZIP, or the neighborhood a tract or building sits in. */
export const studiesFor = (p: { nta?: string | null; zip?: string | null }, cards: StudyCard[] = STUDY_CARDS): StudyCard[] =>
  cards.filter((c) => (p.nta != null && c.nta.includes(p.nta)) || (p.zip != null && c.zip.includes(p.zip)));
