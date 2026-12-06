// /s/{slug}: a study written up from the hunt. Static; noindex until the study is approved.
import { createFileRoute, redirect } from "@tanstack/react-router";
import { getStudy } from "../features/studies/fns";
import { StudyPage } from "../features/studies/StudyPage";
import { seoHead, siteOf } from "../features/seo/head";
import { m } from "../paraglide/messages.js";

const path = (slug: string) => `/s/${encodeURIComponent(slug)}`;

/** Studies taken down: their links go to the findings. */
const REMOVED = new Set(["is-greenpoint-toxic", "greenpoint-flood", "red-hook-flood", "long-island-city-flood", "rockaways-flood", "you-might-be-rent-stabilized", "the-building-not-the-block", "building-sales-and-construction"]);

export const Route = createFileRoute("/s/$slug")({
  loader: ({ params }) => {
    if (REMOVED.has(params.slug)) throw redirect({ to: "/findings", statusCode: 301 });
    return getStudy({ data: { slug: params.slug } });
  },
  staleTime: 300_000,
  head: ({ loaderData, matches, params }) => {
    const st = loaderData?.st ?? null;
    const seo = loaderData?.seo ?? null;
    return seoHead(
      siteOf(matches),
      st && seo
        ? { title: seo.title, description: st.lede, path: seo.path, image: seo.image, imageAlt: st.title, type: "article", noindex: !st.approved, ld: seo.ld }
        : { title: m.app_seo_no_study(), description: m.app_seo_no_study_desc(), path: path(params.slug), noindex: true },
    );
  },
  component: () => <StudyPage st={Route.useLoaderData().st} />,
});
