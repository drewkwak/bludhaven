// /f/{id}: one finding's page, removed with the findings list. Shared links go to the stories.
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/f/$id")({
  loader: () => {
    throw redirect({ to: "/stories", statusCode: 301 });
  },
});
