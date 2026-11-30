// /park?at=-73.98,40.73&o=P-01665261: "Is my car OK here?" Alternate side parking for the curbs
// near a point (the asp set): the person picks the side they parked on and gets how long the car
// can stay, with today's and tomorrow's cleaning and holiday suspensions. The curbs come from the
// server; the time is read in the browser, so a page left open keeps counting down.
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { seoHead, siteOf } from "../features/seo/head";
import { aspNear, type AspNear } from "../features/park/data.server";
import { ParkRoute } from "../features/park/ParkPage";
import { parseAt, type ParkSearch } from "../features/park/at";

const getAspNear = createServerFn({ method: "GET" })
  .validator((d: { at: string }) => d)
  .handler(async ({ data }): Promise<AspNear | null> => {
    const at = parseAt(data.at);
    return at ? aspNear(at[0], at[1]) : null;
  });

export const Route = createFileRoute("/park")({
  validateSearch: (raw: Record<string, unknown>): ParkSearch => ({
    ...(parseAt(raw.at) ? { at: String(raw.at) } : {}),
    ...(typeof raw.o === "string" && /^[A-Z]-\d{1,10}$/.test(raw.o) ? { o: raw.o } : {}),
    ...(typeof raw.q === "string" && raw.q ? { q: raw.q.replace(/[^A-Za-z0-9 .,'#&-]/g, "").slice(0, 80) } : {}),
  }),
  loaderDeps: ({ search }) => ({ at: search.at }),
  loader: ({ deps }) => (deps.at ? getAspNear({ data: { at: deps.at } }) : null),
  staleTime: 300_000,
  head: ({ matches }) =>
    seoHead(siteOf(matches), {
      title: "Is my car OK here? Alternate side parking",
      description:
        "Which side of a New York City street has street cleaning, on which days and at what times, and whether alternate side parking is suspended today or tomorrow.",
      path: "/park",
    }),
  component: ParkRoute,
});
