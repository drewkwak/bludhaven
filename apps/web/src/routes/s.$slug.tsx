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
    const seo = loaderData?.seo ?? null;
    return seoHead(
      siteOf(matches),
      st && seo
        ? { title: seo.title, description: st.lede, path: seo.path, image: seo.image, imageAlt: st.title, type: "article", noindex: !st.approved, ld: seo.ld }
        : { title: "No such study", description: "This study does not exist.", path: path(params.slug), noindex: true },
    );
  },
  component: () => <StudyPage st={Route.useLoaderData().st} />,
});
