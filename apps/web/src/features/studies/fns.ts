// Server function for a study page; the study data stays out of the client bundle, and so does its
// search head (the short title and the JSON-LD), which route head() code would put in the entry chunk.
import { createServerFn } from "@tanstack/react-start";
import { studyOf } from "./data.server";
import { STUDY_CARDS } from "./cards";
import { currentSite } from "../seo/site.server";
import { studyLd } from "../seo/study-ld";

export const getStudy = createServerFn({ method: "GET" })
  .validator((d: { slug: string }) => d)
  .handler(async ({ data }) => {
    const st = studyOf(data.slug);
    if (!st) return { st, seo: null };
    // The listed card's short title: a study's headline is a full sentence, too long for a search result.
    const title = STUDY_CARDS.find((c) => c.slug === st.slug)?.title ?? st.title;
    const path = `/s/${encodeURIComponent(st.slug)}`;
    const image = `/og/s/${encodeURIComponent(st.slug)}.png`;
    const ld = studyLd(currentSite(), { name: title, headline: st.title, description: st.lede, path, image, date: "date" in st ? st.date : undefined });
    return { st, seo: { title, path, image, ld } };
  });
