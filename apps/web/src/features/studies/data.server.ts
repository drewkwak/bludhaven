// Studies: one-off analyses that hold up across many cuts, written up by hand from the hunt's
// numbers. Static data, no fetch. A study stays noindex and unlinked until it is approved
// (`approved: true`), so a draft can be reviewed on staging by its link alone.
import { SEASON_STUDIES, type SeasonStudy } from "./season.server";

export type Study = SeasonStudy;
export type { SeasonStudy };

export const STUDIES: Study[] = SEASON_STUDIES;

export const studyOf = (slug: string) => STUDIES.find((s) => s.slug === slug) ?? null;

export const studyPath = (slug: string) => `/s/${slug}`;
