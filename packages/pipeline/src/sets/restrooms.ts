// Public restrooms: the city's Public Restrooms list (NYC Open Data i7jb-7jku), which gathers the
// restrooms in parks (NYC Parks and its concessions), public libraries (NYPL, BPL, QPL), plazas,
// privately owned public spaces and some transit hubs, with hours, accessibility and changing
// tables. Hours are read into a weekly schedule where the posted text allows it
// (@bludhaven/schema/restrooms); the text is kept for the rest. Restrooms the list marks "Future"
// aren't built yet and are left out; ones marked closed stay, marked, so the map can say so.
import { log } from "../log";
import { restroomAreas } from "./areas.split";
import { openStore, publishDataset, putHashed } from "../publish/publish";
import {
  parseHours,
  RESTROOM_ACCESS,
  RESTROOM_CHANGING,
  RESTROOM_KINDS,
  type RestroomRow,
  type RestroomSet,
} from "@bludhaven/schema/restrooms";
import { pull, str, type Want } from "./projects";

export const PUBLIC_RESTROOMS = "i7jb-7jku";

const WANT: Want = {
  name: ["facility_name"],
  kind: ["location_type"],
  operator: ["operator"],
  status: ["status"],
  open: ["open"],
  hours: ["hours_of_operation"],
  access: ["accessibility"],
  changing: ["changing_stations"],
  note: ["additional_notes"],
  lat: ["latitude"],
  lon: ["longitude"],
};

const text = (v: unknown, max: number) => {
  const s = str(v).replace(/\s+/g, " ").trim();
  return s && s !== "undefined" ? s.slice(0, max) : null;
};

export function kindOf(v: unknown): number {
  const k = str(v).toLowerCase();
  if (k === "park") return 0;
  if (k === "library") return 1;
  if (k === "public plaza") return 2;
  if (k.startsWith("privately owned")) return 3;
  if (k === "transit") return 4;
  return RESTROOM_KINDS.length - 1;
}

export function accessOf(v: unknown): number {
  const a = str(v).toLowerCase();
  if (a.startsWith("fully")) return 0;
  if (a.startsWith("partially") || a.startsWith("limited")) return 1;
  if (a.startsWith("not")) return 2;
  return RESTROOM_ACCESS.length - 1;
}

export function changingOf(v: unknown): number {
  const c = str(v).toLowerCase().replace(/"/g, "");
  if (c === "yes") return 0;
  if (c.startsWith("yes")) return 1;
  if (c === "no") return 2;
  return RESTROOM_CHANGING.length - 1;
}

/** One list row as a RestroomRow, or null for one without a place or not built yet. */
export function restroomRow(r: Record<string, unknown>): RestroomRow | null {
  const lon = Number(r.lon);
  const lat = Number(r.lat);
  const name = text(r.name, 120);
  if (
    !name ||
    !Number.isFinite(lon) ||
    !Number.isFinite(lat) ||
    lon > -73.6 ||
    lon < -74.3 ||
    lat < 40.45 ||
    lat > 40.95
  )
    return null;
  if (str(r.open).toLowerCase() === "future") return null;
  const status = str(r.status).toLowerCase();
  const rawHours = str(r.hours).trim();
  const h = parseHours(rawHours);
  return [
    Math.round(lon * 1e6) / 1e6,
    Math.round(lat * 1e6) / 1e6,
    name,
    kindOf(r.kind),
    text(r.operator, 80),
    status && status !== "operational" ? 1 : 0,
    accessOf(r.access),
    h?.week ?? null,
    text(rawHours, 300),
    str(r.open).toLowerCase() === "seasonal" ? 1 : 0,
    h?.later ? 1 : 0,
    changingOf(r.changing),
    text(r.note, 200),
  ];
}

export async function buildRestrooms(opts: { json?: string; asOf?: string } = {}) {
  // A build from a saved API answer (`--json <file>`) for machines that can't reach the portal.
  const src = opts.json
    ? {
        rows: (await Bun.file(opts.json).json()) as Record<string, unknown>[],
        stamp: opts.asOf ?? new Date().toISOString().slice(0, 10),
      }
    : await pull(PUBLIC_RESTROOMS, WANT, () => "1=1");
  const rows = src.rows
    .map((r) => restroomRow(opts.json ? Object.fromEntries(Object.entries(WANT).map(([k, c]) => [k, r[c[0]!]])) : r))
    .filter((r) => r !== null)
    .sort((a, b) => a[2].localeCompare(b[2]) || a[0] - b[0]);
  if (!opts.json && rows.length < 500) throw new Error(`restrooms: only ${rows.length} rows, expected about 1,000`);
  const set: RestroomSet = { v: 1, as_of: src.stamp, rows };
  const open = rows.filter((r) => !r[5]).length;
  const read = rows.filter((r) => r[7]).length;
  const store = openStore();
  const rel = await putHashed(store, "sets", "restrooms", "json", JSON.stringify(set));
  const v = await publishDataset(store, {
    dataset: "restrooms",
    refreshed_at: new Date().toISOString(),
    source_updated_at: { restrooms: src.stamp },
    watermark: null,
    inputs: { restrooms: PUBLIC_RESTROOMS },
    years: {},
    breaks: {},
    cubes: {},
    files: { set: rel, ...(await restroomAreas(store, rows)) },
    headline: { restrooms: rows.length, operational: open, hours_read: read },
    changes: {
      kind: "publish",
      summary: `${rows.length.toLocaleString("en-US")} public restrooms, ${open.toLocaleString("en-US")} listed open`,
    },
  });
  log(`restrooms: ${rows.length} (${open} listed open, hours read for ${read}); ${v}`);
}
