// /s/{slug}: a study written up from the hunt. Static; noindex until the study is approved.
import { createFileRoute } from "@tanstack/react-router";
import { getStudy } from "../features/studies/fns";
import { StudyPage } from "../features/studies/StudyPage";
import { seoHead, siteOf } from "../features/seo/head";

const path = (slug: string) => `/s/${encodeURIComponent(slug)}`;

export const Route = createFileRoute("/s/$slug")({
  loader: ({ params }) => getStudy({ data: { slug: params.slug } }),
  staleTime: 300_000,
  head: ({ loaderData, matches, params }) => {
    const st = loaderData?.st ?? null;
    return seoHead(
      siteOf(matches),
      st
        ? { title: st.title, description: st.lede, path: path(st.slug), image: `/og/s/${encodeURIComponent(st.slug)}.png`, imageAlt: st.title, type: "article", noindex: !st.approved }
        : { title: "No such study", description: "This study does not exist.", path: path(params.slug), noindex: true },
    );
  },
  component: () => <StudyPage st={Route.useLoaderData().st} />,
});
