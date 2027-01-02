// The visitors report's Analytics Engine SQL, apart from the Worker so scripts/ops/visits-sql.ts can
// run the same queries from CI to check them against the live dataset.

import { PEOPLE } from "./scrapers";

/** "2026-12-07 05:00:00": the SQL API's own time format, in UTC. */
export const sqlTime = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");

/** Every query the report runs, for the events dataset `ds` and a range starting at `start` (ms), without the scrapers' visits. */
export function queries(ds: string, start: number) {
  const kinds = "blob1 IN ('view', 'from')";
  return {
    hours: `SELECT toStartOfHour(timestamp) AS t, blob1 AS k, blob3 AS d, SUM(_sample_interval) AS n FROM ${ds}
      WHERE ${PEOPLE} AND ${kinds} AND timestamp > NOW() - INTERVAL '31' DAY GROUP BY t, k, d`,
    pages: `SELECT blob4 AS x, '' AS d, SUM(_sample_interval) AS n FROM ${ds}
      WHERE ${PEOPLE} AND blob1 = 'view' AND timestamp >= toDateTime('${sqlTime(start)}') GROUP BY x`,
    sources: `SELECT blob4 AS x, blob3 AS d, SUM(_sample_interval) AS n FROM ${ds}
      WHERE ${PEOPLE} AND blob1 = 'from' AND timestamp >= toDateTime('${sqlTime(start)}') GROUP BY x, d`,
    minutes: `SELECT toStartOfInterval(timestamp, INTERVAL '1' MINUTE) AS t, blob1 AS k, SUM(_sample_interval) AS n FROM ${ds}
      WHERE ${PEOPLE} AND ${kinds} AND timestamp > NOW() - INTERVAL '31' MINUTE GROUP BY t, k`,
    // The last day's events that carry a visit id, newest first: enough rows for the latest visits.
    recent: `SELECT blob5 AS v, timestamp AS t, blob1 AS k, blob4 AS x, blob3 AS d, double2 AS i, blob7 AS l FROM ${ds}
      WHERE ${PEOPLE} AND ${kinds} AND blob5 != '' AND timestamp > NOW() - INTERVAL '1' DAY ORDER BY t DESC LIMIT 3000`,
    // Visits by the language of the page they started on (blob7, empty before it was kept).
    langs: `SELECT blob7 AS x, '' AS d, SUM(_sample_interval) AS n FROM ${ds}
      WHERE ${PEOPLE} AND blob1 = 'from' AND timestamp >= toDateTime('${sqlTime(start)}') GROUP BY x`,
    // The language offer: shown, switched (yes) and closed (no), by the language offered.
    offers: `SELECT blob4 AS x, '' AS d, SUM(_sample_interval) AS n FROM ${ds}
      WHERE ${PEOPLE} AND blob1 = 'langoffer' AND timestamp >= toDateTime('${sqlTime(start)}') GROUP BY x`,
    // How stories were read: one row per path, seconds and depth (features/visits/reads.ts).
    reads: `SELECT blob4 AS x, '' AS d, SUM(_sample_interval) AS n FROM ${ds}
      WHERE ${PEOPLE} AND blob1 = 'read' AND timestamp >= toDateTime('${sqlTime(start)}') GROUP BY x`,
    first: `SELECT MIN(timestamp) AS t FROM ${ds} WHERE ${PEOPLE} AND blob1 = 'from' AND blob4 = 'direct' AND timestamp > NOW() - INTERVAL '31' DAY`,
  };
}

/** Visits (C12 "from" events) since `start` (ms): the owner alert's daily count (features/alerts). */
export const todayVisits = (ds: string, start: number) =>
  `SELECT SUM(_sample_interval) AS n FROM ${ds} WHERE ${PEOPLE} AND blob1 = 'from' AND timestamp >= toDateTime('${sqlTime(start)}')`;
