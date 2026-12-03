// A business name with a neighborhood typed before or after it: "elder hudson yards", "joe's pizza in
// williamsburg", "bed stuy joes pizza". The place is read as the search box reads any place (nicknames
// included), its words are taken off, and the rest is the name, looked for in and around that place.
import type { Places } from "./data";
import { parseQuestion, type Parsed } from "./parse";
import type { Near } from "./businessSearch";

/** Words that join a name to its place: "joe's pizza in williamsburg", "elder near hudson yards". */
const JOIN = new Set(["in", "near", "at", "around", "by", "on", "off", "the"]);

const words = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9'’ ]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
const bare = (w: string) => w.replace(/['’]/g, "");

type Place = NonNullable<Parsed["place"]>;
const ntaIds = (p: Place | undefined) => (p?.kind === "nta" ? p.id.split("+") : []);

/**
 * The name and the neighborhood of a search that names both; undefined when the search names no
 * neighborhood, or nothing is left for a name. Only a neighborhood known by its name, not one
 * guessed from a word it shares with others.
 */
export function splitPlace(text: string, places: Places): { name: string; place: Place } | undefined {
  const place = parseQuestion(text, places).place;
  if (!place || place.kind !== "nta" || place.loose) return undefined;
  const ids = new Set(ntaIds(place));
  // The span names the place by its whole name too: "yards" alone is only a word Hudson Yards shares.
  const same = (span: string[]) => {
    const got = parseQuestion(span.join(" "), places).place;
    return !!got && !got.loose && ntaIds(got).some((id) => ids.has(id));
  };
  const named = new Set(ids.size ? [...ids].flatMap((id) => words(places.nta[id]?.[0] ?? "")).map(bare) : []);
  const ws = words(text);
  const isName = (w: string) => /[a-z]/.test(w) && !JOIN.has(bare(w));
  // The fewest words at the end (or the start) that name the place, then any more words of its name
  // and joining words next to them: "elder | hudson yards", not "elder hudson | yards".
  for (const end of [true, false]) {
    for (let k = 1; k < ws.length; k++) {
      const span = end ? ws.slice(ws.length - k) : ws.slice(0, k);
      if (!same(span)) continue;
      let rest = end ? ws.slice(0, ws.length - k) : ws.slice(k);
      const edge = () => (end ? rest[rest.length - 1] : rest[0]);
      const drop = () => (rest = end ? rest.slice(0, -1) : rest.slice(1));
      while (rest.length > 1 && named.has(bare(edge()!))) drop();
      while (rest.length && JOIN.has(bare(edge()!))) drop();
      if (!rest.some(isName)) break;
      return { name: rest.join(" "), place };
    }
  }
  return undefined;
}

/** Past the place's edge, how far a business still counts as around it: a few blocks. */
const AROUND_M = 800;
const M_LON = 111320 * Math.cos((40.7 * Math.PI) / 180);
const M_LAT = 110540;

/**
 * How far a point is from the place: 0 when the closest census tract to it is one of the place's,
 * else the distance to the place's closest tract center, up to a few blocks. Neighborhood edges people
 * use are looser than the city's lines ("Hudson Yards" reaches past 34th Street), so a business just
 * over the line still counts.
 */
export function nearPlace(place: Place, places: Places): Near {
  const ids = new Set(ntaIds(place));
  const all = Object.values(places.tract).map(([, nta, , x, y]) => ({ inside: ids.has(nta), x, y }));
  const own = all.filter((t) => t.inside);
  const centers = own.length
    ? own
    : [...ids].flatMap((id) =>
        places.nta[id] ? [{ inside: true, x: places.nta[id]![2], y: places.nta[id]![3] }] : [],
      );
  const dist = (lon: number, lat: number, t: { x: number; y: number }) =>
    Math.hypot((lon - t.x) * M_LON, (lat - t.y) * M_LAT);
  return (lon, lat) => {
    let best = Infinity;
    let inside = false;
    for (const t of all) {
      const d = dist(lon, lat, t);
      if (d < best) {
        best = d;
        inside = t.inside;
      }
    }
    if (inside) return 0;
    const d = Math.min(...centers.map((t) => dist(lon, lat, t)));
    return d <= AROUND_M ? Math.round(d) : undefined;
  };
}
