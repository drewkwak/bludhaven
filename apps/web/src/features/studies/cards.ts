// Listed studies as the rest of the app sees them: a title, one line, the places they are about and
// the words that ask for them. Kept apart from the study data (*.server.ts) so place pages, the map's
// panel and the command line can link to a study without shipping it. Only approved studies go here;
// the test holds the two lists together.

export type StudyCard = {
  slug: string;
  title: string;
  line: string;
  /** 2020 neighborhoods (NTA codes) and ZIP codes the study is about. */
  nta: string[];
  zip: string[];
  /** A question asks for the study when it names the place and the topic. */
  place: RegExp;
  topic: RegExp;
};

export const STUDY_CARDS: StudyCard[] = [
  {
    slug: "is-greenpoint-toxic",
    title: "Is Greenpoint toxic?",
    line: "The landfill story is mostly a myth and the tap water is fine. The oil spill, the solvent plume and the creek are real, and flooding is the water risk to plan for. What it means on your block.",
    nta: ["BK0101"],
    zip: ["11222"],
    place: /\b(greenpoint|11222|newtown creek|meeker (ave|avenue)? ?plume)\b/i,
    topic:
      /\b(toxic\w*|pollut\w*|contaminat\w*|superfund|landfill|oil spill|spill|brownfields?|chemicals?|hazard\w*|poison\w*|safe to live|groundwater|tap water|drinking water|water (quality|level)s?|air quality|cancer|vapou?rs?|plume|environment\w*|is it (safe|healthy))\b/i,
  },
];

export const studyHref = (slug: string) => `/s/${slug}`;

/** Studies about a place: its own neighborhood or ZIP, or the neighborhood a tract or building sits in. */
export const studiesFor = (p: { nta?: string | null; zip?: string | null }): StudyCard[] =>
  STUDY_CARDS.filter((c) => (p.nta != null && c.nta.includes(p.nta)) || (p.zip != null && c.zip.includes(p.zip)));

/** "Is Greenpoint toxic?", "pollution in greenpoint": the study the question asks for. */
export const studyAsked = (q: string): StudyCard | undefined =>
  q.trim().length < 6
    ? undefined
    : STUDY_CARDS.find((c) => c.place.test(q) && (c.topic.test(q) || /\bnewtown creek\b/i.test(q)));
