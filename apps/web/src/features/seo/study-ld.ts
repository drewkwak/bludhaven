// schema.org for a study page: an Article published by the site, with its share card as the image.
import { clip, graph, OG_VERSION, SITE_NAME, type Site } from "./head";

export interface StudyLdInput {
  name: string;
  /** The study's full headline; search engines show at most about 110 characters of it. */
  headline: string;
  description: string;
  path: string;
  image: string;
  /** YYYY-MM-DD, when the study carries one. */
  date?: string;
}

export function studyLd(site: Site | undefined, s: StudyLdInput) {
  const o = site?.origin ?? "";
  const url = `${o}${s.path}`;
  const org = { "@type": "Organization", "@id": `${o}/#org`, name: SITE_NAME, url: `${o}/` };
  return graph([
    {
      "@type": "Article",
      "@id": `${url}#article`,
      mainEntityOfPage: url,
      url,
      name: s.name,
      headline: clip(s.headline, 110),
      description: clip(s.description),
      image: `${o}${s.image}?v=${OG_VERSION}`,
      inLanguage: "en-US",
      isAccessibleForFree: true,
      ...(s.date ? { datePublished: s.date } : {}),
      author: org,
      publisher: org,
    },
  ]);
}
