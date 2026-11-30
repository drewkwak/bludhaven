// Approved studies about a place, for its neighborhood, tract and ZIP pages. Kept apart from the study
// data so the place pages carry only these few lines, not the studies themselves.
export interface StudyLink {
  slug: string;
  label: string;
  sub: string;
  /** 2020 neighborhoods (NTA codes) the study is about. */
  ntas: string[];
}

export const STUDY_LINKS: StudyLink[] = [
  {
    slug: "greenpoint-flood",
    label: "When the water comes: a flood simulation",
    sub: "Storm tides and rain over every building",
    ntas: ["BK0101"],
  },
];

/** Studies about a place, given its own NTA code and those of the places it sits inside. */
export const studiesFor = (ntas: string[]) => STUDY_LINKS.filter((l) => l.ntas.some((n) => ntas.includes(n)));
