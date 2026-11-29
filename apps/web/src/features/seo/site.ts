// The site config every head() reads. The root loader fetches it once on the server; it is
// hydrated with the page and never refetched, so client navigations make no extra request.
import { createServerFn } from "@tanstack/react-start";
import { currentSite } from "./site.server";

export const getSite = createServerFn({ method: "GET" }).handler(async () =>
  currentSite(),
);
