// /s/{slug}: a study written up from the hunt. Static; noindex until the study is approved.
import { createFileRoute } from "@tanstack/react-router";
import { studyOf, studyPath } from "../features/studies/data";
import { StudyPage } from "../features/studies/StudyPage";
import { seoHead, siteOf } from "../features/seo/head";

export const Route = createFileRoute("/s/$slug")({
  loader: ({ params }) => ({ st: studyOf(params.slug) }),
  head: ({ loaderData, matches, params }) => {
    const st = loaderData?.st ?? null;
    return seoHead(
      siteOf(matches),
      st
        ? { title: st.title, description: st.lede, path: studyPath(st.slug), type: "article", noindex: !st.approved }
        : {
            title: "No such study",
            description: "This study does not exist.",
            path: studyPath(params.slug),
            noindex: true,
          },
    );
  },
  component: () => <StudyPage st={Route.useLoaderData().st} />,
});
