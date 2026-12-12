// Head tags for the map workspace (/). A shared link names what it shows: the question someone
// asked, or the lens, year and geography. The canonical URL drops camera-only state (zoom, pitch,
// bearing, rail), so panning never makes a new page.
//
// No imports beyond ./head on purpose: route head() code ships in the entry chunk and runs on every
// search change, so this reads the few keys it needs itself (C7 names them) instead of pulling in
// the schema package. A test checks it agrees with parseSearch/serializeSearch.
import { homeDescription, homeTitle, type PageSeo } from "./head";
import { m } from "../../paraglide/messages.js";
import { getLocale } from "../../paraglide/runtime.js";

const LEVEL_WORD: Record<string, () => string> = {
  tract: m.seo_v_level_tract, nta: m.seo_v_level_nta, zip: m.seo_v_level_zip, borough: m.seo_v_level_borough,
  subboro: m.seo_v_level_subboro, se: m.seo_v_level_nta, bg: m.seo_v_level_bg,
};
/** Borough names as a sentence uses them ("in the Bronx"), per language; other boroughs keep their name. */
const BOROUGH: Record<string, string> = { "36047": "Brooklyn", "36061": "Manhattan", "36081": "Queens", "36085": "Staten Island" };
const BRONX: Record<ReturnType<typeof getLocale>, string> = { en: "the Bronx", es: "el Bronx", "zh-hans": "布朗士", "zh-hant": "布朗士" };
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
  if (kind === "borough") return id === "36005" ? BRONX[getLocale()] : BOROUGH[id ?? ""] ?? null;
  if (kind === "zip" && /^\d{5}$/.test(id ?? "")) return m.seo_v_zip({ id: id! });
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
  const level = (LEVEL_WORD[str(raw.level) ?? "tract"] ?? m.seo_v_level_tract)();
  const where = focusName(str(raw.focus));
  const y = year(raw.year), from = year(raw.from);
  const q = str(raw.q)?.slice(0, 70);
  const change = (str(raw.lens) ?? "change") === "change";
  const what = change
    ? y ? m.seo_v_change_to({ from: from ?? 2010, year: y, level }) : m.seo_v_change({ from: from ?? 2010, level })
    : y ? m.seo_v_amount_in({ year: y, level }) : m.seo_v_amount({ level });
  const base = where ? m.seo_v_where({ what, where }) : what;
  const rest = change
    ? where ? m.seo_v_desc_change_where({ level, where }) : m.seo_v_desc_change({ level })
    : where ? m.seo_v_desc_amount_where({ level, where }) : m.seo_v_desc_amount({ level });
  const description = q ? m.seo_v_with_q({ base, rest }) : rest;
  // Free-text questions are shared, not indexed: anyone can type one.
  return { title: q ? `“${q}”` : base, description, path, noindex: !!q };
}
