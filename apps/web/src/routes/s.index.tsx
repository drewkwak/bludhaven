// /s: the stories live under /s/{slug}; their list is /stories.
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/s/")({
  loader: () => {
    throw redirect({ to: "/stories", statusCode: 301 });
  },
});
