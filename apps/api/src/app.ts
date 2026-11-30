// C5 API on Hono: /api/v1/search (addresses) and /api/v1/locate (a point to its places).
// The database is D1 in production and the same SQLite file through node:sqlite in development.
import { Hono } from "hono";
import { MAX_QUERY_CHARS, type Envelope, type Problem } from "../../../packages/schema/src/api";
import { ftsQuery, fuzzyQuery, normalizeTokens, typedOrder } from "./normalize";

export interface Db {
  all<T>(sql: string, params: unknown[]): Promise<T[]>;
}

export interface Hit {
  id: number;
  label: string;
  house: string;
  street: string;
  boro: number;
  zip: string | null;
  bin: string | null;
  lon: number;
  lat: number;
  tract: string | null;
  nta: string | null;
}

const BORO = ["", "Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"];
const title = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(\d+)(St|Nd|Rd|Th)\b/g, (_, n, x) => n + x.toLowerCase());

const problem = (status: number, title: string, detail?: string): Response =>
  new Response(JSON.stringify({ type: "about:blank", title, status, ...(detail ? { detail } : {}) } satisfies Problem), {
    status, headers: { "content-type": "application/problem+json" },
  });

export function makeApp(getDb: (env: unknown) => Db, version = "dev") {
  const app = new Hono();
  app.get("/api/v1/search", async (c) => {
    const q = (c.req.query("q") ?? "").slice(0, MAX_QUERY_CHARS);
    const fts = ftsQuery(q);
    if (!fts) return c.json({ data: [], meta: { version } } satisfies Envelope<Hit[]>);
    const find = (match: string) => getDb(c.env).all<Omit<Hit, "label">>(
      `SELECT a.id, a.house, a.street, a.boro, a.zip, a.bin, a.lon, a.lat, a.tract, a.nta
         FROM addr_fts JOIN addr a ON a.id = addr_fts.rowid
        WHERE addr_fts MATCH ? ORDER BY rank LIMIT 20`,
      [match],
    ).catch(() => []);
    let rows = await find(fts);
    // fuzzy=1 (a "did you mean" list the person picks from): when nothing matches as typed, a
    // forgiving match. Every other caller keeps exact matches, so a guess never stands in for an address.
    const fz = !rows.length && c.req.query("fuzzy") === "1" ? fuzzyQuery(q) : null;
    if (fz) rows = await find(fz);
    // The address as typed first: the index matches words in any order (stable, so rank breaks ties).
    const typed = normalizeTokens(q);
    rows = rows.map((r, i) => [r, typedOrder(typed, r.house, r.street), i] as const)
      .sort((a, b) => b[1] - a[1] || a[2] - b[2]).slice(0, 8).map(([r]) => r);
    const data = rows.map((r) => ({ ...r, label: `${r.house} ${title(r.street)}, ${BORO[r.boro] ?? ""}${r.zip ? ` ${r.zip}` : ""}` }));
    return c.json({ data, meta: { version } } satisfies Envelope<Hit[]>, 200, { "cache-control": "public, max-age=86400" });
  });
  // The nearest address point (within about 150 m) stands in for point-in-polygon until boundary
  // boxes land in D1; coordinates are rounded to 5 decimals and never logged.
  app.get("/api/v1/locate", async (c) => {
    const lat = Number(c.req.query("lat")), lon = Number(c.req.query("lon"));
    if (!(lat > 40.4 && lat < 41) || !(lon > -74.3 && lon < -73.6)) return problem(400, "Outside New York City");
    const d = 0.0014;
    const rows = await getDb(c.env).all<{ tract: string; nta: string; dd: number }>(
      `SELECT tract, nta, (lat - ?) * (lat - ?) + (lon - ?) * (lon - ?) * 0.58 dd FROM addr
        WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? AND tract IS NOT NULL ORDER BY dd LIMIT 1`,
      [lat, lat, lon, lon, lat - d, lat + d, lon - d * 1.3, lon + d * 1.3],
    );
    if (!rows[0]) return problem(404, "No address within about 150 m");
    return c.json({ data: { tract: rows[0].tract, nta: rows[0].nta }, meta: { version } });
  });
  return app;
}
