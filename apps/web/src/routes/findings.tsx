// /findings: the old list of the nightly scan's findings, removed. Its links go to the stories.
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/findings")({
  loader: () => {
    throw redirect({ to: "/stories", statusCode: 301 });
  },
});
