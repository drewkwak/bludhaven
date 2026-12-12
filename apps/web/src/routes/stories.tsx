// /stories: every published story, newest first (features/stories).
import { createFileRoute } from "@tanstack/react-router";
import { StoriesPage } from "../features/stories/StoriesPage";
import { seoHead, siteOf } from "../features/seo/head";
import { m } from "../paraglide/messages.js";

export const Route = createFileRoute("/stories")({
  head: ({ matches }) =>
    seoHead(siteOf(matches), {
      title: m.app_seo_stories(),
      description: m.app_seo_stories_desc(),
      path: "/stories",
    }),
  component: () => <StoriesPage />,
});
