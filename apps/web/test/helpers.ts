// Shared test fixtures and builders for apps/web/test/.
import type { Lot } from "@bludhaven/schema/building";
import type { PlaceName } from "../src/lib/namedPlaces";
import { getLocale, overwriteGetLocale, type Locale } from "../src/paraglide/runtime.js";

/** Canonical Lot builder with sensible defaults; override only the fields a test cares about. */
export const lot = (overrides: Partial<Lot> = {}): Lot =>
  ({
    a: "1 EXAMPLE PLACE",
    z: "10009",
    t: null,
    u: 100,
    ut: 100,
    y: 1945,
    f: 13,
    c: "D7",
    lu: "2",
    lon: null,
    lat: null,
    e: {},
    ...overrides,
  }) as Lot;

/** PlaceName builder for named-places / building-by-name tests. */
export const placeName = (
  n: string,
  b?: string,
  k = "landmark",
  extra: Partial<PlaceName> = {},
): PlaceName => ({
  n,
  k,
  x: 0,
  y: 0,
  ...(b ? { b } : {}),
  s: "test",
  ...extra,
});

// ---- Locale helpers -------------------------------------------------------------------------

const originalGetLocale = getLocale;
export const setTestLocale = (l: Locale) => overwriteGetLocale(() => l);
export const resetTestLocale = () => overwriteGetLocale(originalGetLocale);

// ---- Fetch stub helpers ---------------------------------------------------------------------

const realFetch = globalThis.fetch;

/** Stub globalThis.fetch with a custom handler; call resetFetch() in afterEach. */
export function serveFetch(fn: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  globalThis.fetch = ((u: string | URL | Request, init?: RequestInit) =>
    Promise.resolve(fn(typeof u === "string" ? u : u instanceof URL ? u.toString() : u.url, init))) as typeof fetch;
}

/** Stub /pub/<path> JSON responses from an in-memory map. */
export function servePub(files: Record<string, unknown>) {
  serveFetch((u) => {
    const m = /\/pub\/(.*)$/.exec(u);
    const body = m ? files[m[1]!] : undefined;
    return body !== undefined ? Response.json(body) : new Response("", { status: 404 });
  });
}

export const resetFetch = () => {
  globalThis.fetch = realFetch;
};

// ---- Minimal MVT encoder (merged from helpers/mvt-encode.ts) --------------------------------

export type MvtFeat = { props: Record<string, string>; parts: number[][]; type: 2 | 3 };
export type MvtLayer = { name: string; features: MvtFeat[] };

export const varint = (out: number[], n: number) => {
  while (n > 127) {
    out.push((n & 127) | 128);
    n = Math.floor(n / 128);
  }
  out.push(n);
};
const zz = (n: number) => (n << 1) ^ (n >> 31);
const utf8 = (s: string) => [...new TextEncoder().encode(s)];
const field = (out: number[], f: number, body: number[]) => {
  varint(out, (f << 3) | 2);
  varint(out, body.length);
  out.push(...body);
};

function geom(parts: number[][], close: boolean) {
  const g: number[] = [];
  let x = 0,
    y = 0;
  for (const p of parts) {
    varint(g, (1 & 7) | (1 << 3));
    varint(g, zz(p[0]! - x));
    varint(g, zz(p[1]! - y));
    x = p[0]!;
    y = p[1]!;
    const n = p.length / 2 - 1;
    varint(g, (2 & 7) | (n << 3));
    for (let i = 2; i < p.length; i += 2) {
      varint(g, zz(p[i]! - x));
      varint(g, zz(p[i + 1]! - y));
      x = p[i]!;
      y = p[i + 1]!;
    }
    if (close) varint(g, (7 & 7) | (1 << 3));
  }
  return g;
}

export function encodeTile(layers: MvtLayer[], extent = 4096) {
  const out: number[] = [];
  for (const l of layers) {
    const keys: string[] = [],
      vals: string[] = [],
      body: number[] = [];
    varint(body, (15 << 3) | 0);
    varint(body, 2);
    field(body, 1, utf8(l.name));
    for (const f of l.features) {
      const tags: number[] = [];
      for (const [k, v] of Object.entries(f.props)) {
        let ki = keys.indexOf(k);
        if (ki < 0) {
          keys.push(k);
          ki = keys.length - 1;
        }
        let vi = vals.indexOf(v);
        if (vi < 0) {
          vals.push(v);
          vi = vals.length - 1;
        }
        tags.push(ki, vi);
      }
      const fb: number[] = [];
      const tb: number[] = [];
      for (const t of tags) varint(tb, t);
      field(fb, 2, tb);
      varint(fb, (3 << 3) | 0);
      varint(fb, f.type);
      field(fb, 4, geom(f.parts, f.type === 3));
      field(body, 2, fb);
    }
    for (const k of keys) field(body, 3, utf8(k));
    for (const v of vals) {
      const vb: number[] = [];
      field(vb, 1, utf8(v));
      field(body, 4, vb);
    }
    varint(body, (5 << 3) | 0);
    varint(body, extent);
    field(out, 3, body);
  }
  return new Uint8Array(out);
}

/** A Manhattan-ish grid: avenues every 600 units, streets every 260, rowhouse footprints between. */
export function gridTile() {
  const buildings: MvtFeat[] = [],
    roads: MvtFeat[] = [];
  for (let ax = 0; ax <= 4096; ax += 600)
    roads.push({
      type: 2,
      props: { kind: ax % 1200 === 0 ? "major_road" : "minor_road", name: `Avenue ${ax / 600}` },
      parts: [[ax, -64, ax, 4160]],
    });
  for (let sy = 0; sy <= 4096; sy += 260)
    roads.push({
      type: 2,
      props: { kind: "minor_road", name: `Street ${sy / 260}` },
      parts: [[-64, sy, 4160, sy]],
    });
  for (let ax = 0; ax < 4096; ax += 600)
    for (let sy = 0; sy < 4096; sy += 260)
      for (let k = 0; k < 9; k++) {
        const x = ax + 40 + k * 58,
          y = sy + 30;
        buildings.push({ type: 3, props: { kind: "building" }, parts: [[x, y, x + 52, y, x + 52, y + 90, x, y + 90, x, y]] });
        buildings.push({ type: 3, props: { kind: "building" }, parts: [[x, y + 110, x + 52, y + 110, x + 52, y + 200, x, y + 200, x, y + 110]] });
      }
  return encodeTile([
    { name: "buildings", features: buildings },
    { name: "roads", features: roads },
    { name: "landuse", features: [{ type: 3, props: { kind: "park" }, parts: [[1840, 1600, 2380, 1600, 2380, 2060, 1840, 2060, 1840, 1600]] }] },
  ]);
}
