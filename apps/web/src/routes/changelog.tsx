// /changelog: the page is retired; old links land on the start page instead of a 404.
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/changelog")({
  loader: () => {
    throw redirect({ to: "/", statusCode: 301 });
  },
});
