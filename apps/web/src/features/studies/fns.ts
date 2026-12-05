// Server function for a study page; the study data stays out of the client bundle, and so does its
// search head (the short title and the JSON-LD), which route head() code would put in the entry chunk.
import { createServerFn } from "@tanstack/react-start";
import { studyOf } from "./data.server";
import { ALL_STUDY_CARDS, HIDDEN_STUDIES } from "./cards";
import { cardTitle } from "./cardWords";
import { currentSite } from "../seo/site.server";
import { studyLd } from "../seo/study-ld";
import { getLocale, locales, type Locale } from "../../lib/i18n";

const studyIn = createServerFn({ method: "GET" })
  .validator((d: { slug: string; lang: Locale }) => ({ slug: d.slug, lang: locales.includes(d.lang) ? d.lang : ("en" as const) }))
  .handler(async ({ data }) => {
    const st = studyOf(data.slug, data.lang);
    if (!st) return { st, seo: null };
    // The listed card's short title: a study's headline is a full sentence, too long for a search result.
    const card = ALL_STUDY_CARDS.find((c) => c.slug === st.slug);
    const title = card ? cardTitle(card, data.lang) : st.title;
    const path = `/s/${encodeURIComponent(st.slug)}`;
    const image = `/og/s/${encodeURIComponent(st.slug)}.png`;
    const ld = studyLd(currentSite(), { name: title, headline: st.title, description: st.lede, path, image, date: "date" in st ? st.date : undefined });
    return { st, seo: { title, path, image, ld, hidden: HIDDEN_STUDIES.has(st.slug) } };
  });

/** The study in the page's language. The language is part of the request, so a cached response never crosses languages. */
export const getStudy = ({ data }: { data: { slug: string } }) => studyIn({ data: { slug: data.slug, lang: getLocale() } });
