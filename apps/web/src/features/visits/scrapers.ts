// Scrapers that ran the page's scripts and were counted as visits before they were turned away
// (lib/internal.server, features/seo/crawlers.server). The stored events don't say which browser
// sent them, so each scraper is known here by when it ran and what it opened, worked out by matching
// the events to the zone's log second by second. The visitors report leaves these events out; they
// stay in the dataset. A few people who opened the same kinds of pages on a computer in those hours
// are left out with them. Scrapers too few or too like people to tell apart are still counted.

export interface Scraper {
  /** When it ran, ISO, from and until. */
  from: string;
  until: string;
  /** The kinds of page it opened (routeShape), always on a desktop browser. */
  routes: readonly string[];
  /** The page languages, when it is only told apart from people in these. */
  langs?: readonly string[];
}

export const SCRAPERS: readonly Scraper[] = [
  // Chrome driven by a script on Windows and Mac: about 165 visits, up to three in four of a day's.
  {
    from: "2026-12-24T05:00:00Z",
    until: "2026-12-28T05:00:00Z",
    routes: ["/b/:id", "/n/:id", "/t/:id", "/z/:id"],
  },
  // The same on Windows, Mac and Linux. Its English pages can't be told from people's.
  {
    from: "2026-12-31T05:00:00Z",
    until: "2027-01-01T11:00:00Z",
    routes: ["/", "/b/:id", "/n/:id", "/t/:id", "/z/:id"],
    langs: ["es", "zh-hans"],
  },
  // The one posing as Chrome on Linux, until that browser was no longer counted. It was away from
  // about 14:13 to 14:44, when its first networks were turned away.
  {
    from: "2027-01-02T06:00:00Z",
    until: "2027-01-02T20:15:00Z",
    routes: ["/", "/b/:id", "/biz", "/o/:id", "/t/:id"],
  },
];

const time = (iso: string) => `toDateTime('${iso.slice(0, 19).replace("T", " ")}')`;
const list = (xs: readonly string[]) => xs.map((x) => `'${x}'`).join(", ");

/** SQL for "not one of the scrapers' events": blob2 the route, blob3 the device, blob7 the language. */
export const PEOPLE = SCRAPERS.map(
  (s) =>
    `NOT (timestamp >= ${time(s.from)} AND timestamp < ${time(s.until)} AND blob3 = 'desktop' AND blob2 IN (${list(s.routes)})${s.langs ? ` AND blob7 IN (${list(s.langs)})` : ""})`,
).join(" AND ");
