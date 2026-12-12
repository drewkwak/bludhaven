// Server function for /s/{slug}: keeps study data and JSON-LD out of the client bundle.
import { createServerFn } from "@tanstack/react-start";
import { studyOf } from "./data.server";
import { currentSite } from "../seo/site.server";
import { studyLd } from "../seo/study-ld";
import { getLocale, locales, type Locale } from "../../lib/i18n";

const studyIn = createServerFn({ method: "GET" })
  .validator((d: { slug: string; lang: Locale }) => ({ slug: d.slug, lang: locales.includes(d.lang) ? d.lang : ("en" as const) }))
  .handler(async ({ data }) => {
    const st = studyOf(data.slug);
    if (!st) return { st, seo: null };
    const slug = encodeURIComponent(st.slug);
    const path = `/s/${slug}`;
    const image = `/og/s/${slug}.png`;
    const ld = studyLd(currentSite(), { name: st.title, headline: st.title, description: st.lede, path, image, date: st.date });
    return { st, seo: { title: st.title, path, image, ld } };
  });

export const getStudy = ({ data }: { data: { slug: string } }) => studyIn({ data: { slug: data.slug, lang: getLocale() } });
