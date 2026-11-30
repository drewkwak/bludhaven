// /s/{slug}: a study written up from the hunt. Static; noindex until the study is approved.
import { createFileRoute } from "@tanstack/react-router";
import { getStudy } from "../features/studies/fns";
import { StudyPage } from "../features/studies/StudyPage";
import { studyLd } from "../features/seo/study-ld";
import { seoHead, siteOf } from "../features/seo/head";
import { STUDY_CARDS } from "../features/studies/cards";

const path = (slug: string) => `/s/${encodeURIComponent(slug)}`;

export const Route = createFileRoute("/s/$slug")({
  loader: ({ params }) => getStudy({ data: { slug: params.slug } }),
  staleTime: 300_000,
  head: ({ loaderData, matches, params }) => {
    const st = loaderData?.st ?? null;
    const site = siteOf(matches);
    // The listed card's short title: a study's headline is a full sentence, too long for a search result.
    const short = st ? (STUDY_CARDS.find((c) => c.slug === st.slug)?.title ?? st.title) : "";
    const image = st ? `/og/s/${encodeURIComponent(st.slug)}.png` : "";
    return seoHead(
      site,
      st
        ? {
            title: short, description: st.lede, path: path(st.slug), image, imageAlt: st.title, type: "article", noindex: !st.approved,
            ld: studyLd(site, { name: short, headline: st.title, description: st.lede, path: path(st.slug), image, date: "date" in st ? st.date : undefined }),
          }
        : { title: "No such study", description: "This study does not exist.", path: path(params.slug), noindex: true },
    );
  },
  component: () => <StudyPage st={Route.useLoaderData().st} />,
});
