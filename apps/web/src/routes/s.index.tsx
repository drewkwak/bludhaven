// /s: there is no separate studies index; the list lives on /findings, so send people there (QA-162).
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/s/")({
  loader: () => {
    throw redirect({ to: "/findings", hash: "studies", statusCode: 301 });
  },
});
