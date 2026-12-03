// Head tags for the map workspace (/). A shared link names what it shows: the question someone
// asked, or the lens, year and geography. The canonical URL drops camera-only state (zoom, pitch,
// bearing, rail), so panning never makes a new page.
//
// No imports beyond ./head on purpose: route head() code ships in the entry chunk and runs on every
// search change, so this reads the few keys it needs itself (C7 names them) instead of pulling in
// the schema package. A test checks it agrees with parseSearch/serializeSearch.
import { homeDescription, homeTitle, type PageSeo } from "./head";
import { m } from "../../paraglide/messages.js";

const LEVEL_WORD: Record<string, string> = {
  tract: "census tract", nta: "neighborhood", zip: "ZIP code", borough: "borough", subboro: "community district", se: "neighborhood", bg: "block group",
};
const BOROUGH: Record<string, string> = { "36005": "the Bronx", "36047": "Brooklyn", "36061": "Manhattan", "36081": "Queens", "36085": "Staten Island" };
/** Keys that only move the camera or open a panel; they never change what a view shows. */
const CAMERA = new Set(["z", "pitch", "bearing", "rail"]);
/** C7 defaults: a key at its default is the same view as the key left out. */
const DEFAULTS: Record<string, string> = { level: "tract", dollars: "real", cpi: "all", lens: "change", classes: "7", view: "map", layers: "rent,boro" };
const KNOWN = new Set(["level", "year", "from", "dollars", "cpi", "lens", "classes", "view", "sel", "layers", "relief", "focus", "rank", "q", "cat", "steps", "net"]);

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : Array.isArray(v) ? v.join(",") : undefined);

/** The canonical path of a view: known keys only, defaults and camera dropped, keys sorted. */
export function viewPath(raw: Record<string, unknown>) {
  const keys = Object.keys(raw).filter((k) => KNOWN.has(k) && !CAMERA.has(k)).sort();
  const parts: string[] = [];
  for (const k of keys) {
    const v = str(raw[k]);
    if (v === undefined || v === "" || DEFAULTS[k] === v) continue;
    parts.push(`${k}=${encodeURIComponent(v).replace(/%2C/g, ",").replace(/%3A/g, ":")}`);
  }
  return parts.length ? `/?${parts.join("&")}` : "/";
}

function focusName(f: string | undefined) {
  const [kind, id] = (f ?? "").split(":");
  if (kind === "borough") return BOROUGH[id ?? ""] ?? null;
  if (kind === "zip" && /^\d{5}$/.test(id ?? "")) return `ZIP ${id}`;
  return null;
}

const year = (v: unknown) => {
  const n = Number(str(v));
  return Number.isInteger(n) && n >= 1990 && n <= 2100 ? n : undefined;
};

export function viewSeo(raw: Record<string, unknown>): PageSeo {
  const path = viewPath(raw);
  if (path === "/") return { title: homeTitle(), description: homeDescription(), path };
  // A map showing other layers (parking, 311, the subway) is not about rent: it gets the home's words.
  const layers = str(raw.layers);
  if (layers !== undefined && !layers.split(",").includes("rent") && !raw.q) return { title: m.seo_city_map_title(), description: homeDescription(), path };
  const level = LEVEL_WORD[str(raw.level) ?? "tract"] ?? "census tract";
  const where = focusName(str(raw.focus));
  const y = year(raw.year), from = year(raw.from);
  const q = str(raw.q)?.slice(0, 70);
  const change = (str(raw.lens) ?? "change") === "change";
  const base = `${change ? `Rent change since ${from ?? 2010}${y ? ` to ${y}` : ""}` : `Median rent${y ? ` in ${y}` : ""}`} by ${level}${where ? ` in ${where}` : ""}`;
  const description = `${q ? `${base}. ` : ""}${change ? "How rent moved, after inflation," : "What rent is"} in every ${level} of New York City${where ? `, focused on ${where}` : ""}, from Census estimates with every margin of error shown. Open the link to explore the map.`;
  // Free-text questions are shared, not indexed: anyone can type one.
  return { title: q ? `“${q}”` : base, description, path, noindex: !!q };
}
