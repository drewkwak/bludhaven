import { describe, expect, mock, spyOn, test } from "bun:test";

// The tile reader takes its bucket from cloudflare:workers; these tests never reach it.
void mock.module("cloudflare:workers", () => ({ env: {} }));
import { decodeLayer } from "../src/features/poster/mvt";
import { drawStreetMap, lotRings, lotView, tilesFor, MAP_Z } from "../src/features/dossier/stage/streetmap";
import { footCellOf, footXY, type FootCell } from "@bludhaven/schema/footprints";
import { gridTile } from "./helpers/mvt-encode";

// Tile 15/9653/12323 (Bedford-Stuyvesant); the grid is synthetic.
const T = { x: 9653, y: 12323 };
const lonOf = (wx: number) => (wx / (512 * 2 ** MAP_Z)) * 360 - 180;
const latOf = (wy: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * wy) / (512 * 2 ** MAP_Z)))) * 180) / Math.PI;
/** A point inside the tile, in tile units. */
const at = (ux: number, uy: number) => [lonOf((T.x + ux / 4096) * 2048), latOf((T.y + uy / 4096) * 2048)] as const;

function tile() {
  const b = gridTile();
  const L = (n: string, p: string[] = []) => decodeLayer(b, n, "kind", p)!;
  return { ...T, extent: 4096, buildings: L("buildings").features, roads: L("roads", ["name"]).features, water: [], parks: L("landuse").features };
}

describe("street map", () => {
  test("decodes kinds and names, and fills the footprint under this lot", () => {
    const t = tile();
    expect(t.roads[0]!.props?.name).toBe("Avenue 0");
    const [lon, lat] = at(40 + 58 * 4 + 20, 30 + 40);
    const svg = drawStreetMap({ tiles: [t], center: [lon, lat], w: 800, h: 500, points: [{ id: "x", lon, lat, role: "this", label: "1 Stuyvesant Oval" }], scheme: "dark" });
    expect(svg).toContain("1 Stuyvesant Oval");
    expect(svg.match(/fill="#ffffff"/g)?.length).toBe(1);
    expect(svg).toContain("Avenue");
    expect(svg.length).toBeLessThan(120_000);
  });

  test("a lot with no footprint gets a ring; a view near a corner asks for its neighbors", () => {
    const [lon, lat] = at(590, 2000);
    const svg = drawStreetMap({ tiles: [tile()], center: [lon, lat], w: 800, h: 500, points: [{ id: "p", lon, lat, role: "link", href: "/b/1009720001" }] });
    expect(svg).toContain("<circle");
    expect(svg).toContain('href="/b/1009720001"');
    expect(tilesFor(at(10, 10), 1200, 800).length).toBe(4);
    expect(tilesFor(at(2048, 2048), 1200, 800).length).toBe(1);
  });

  test("a campus lot: every one of its buildings is filled, and the view steps out to fit them", () => {
    const [lon, lat] = at(2048, 2048);
    // Two buildings of the lot 600 m apart, east and west of its point, and one of another lot.
    const [x, y] = footXY(lon, lat);
    const c = footCellOf(x, y);
    const box = (dx: number) => {
      const ox = Math.round((x + dx - c[0] * 250) * 10), oy = Math.round((y - c[1] * 250) * 10);
      return [ox, oy, 300, 0, 0, 300, -300, 0];
    };
    const cell: FootCell = { v: 1, c, b: [["1009720001", 300, 0, [box(-300)]], ["1009720001", 300, 0, [box(300)]], ["1009720002", 300, 0, [box(0)]]] };
    const own = lotRings([cell], "1009720001");
    expect(own.length).toBe(2);
    const v = lotView([lon, lat], own, 960, 640);
    expect(v.z).toBeLessThan(MAP_Z);
    expect(v.z).toBeGreaterThanOrEqual(14.5);
    expect(Math.abs(v.center[0] - lon)).toBeLessThan(0.0005);
    // A small lot keeps the usual close view on its own point.
    expect(lotView([lon, lat], [own[0]!.map(([a, b]) => [lon + (a - own[0]![0]![0]) / 100, lat + (b - own[0]![0]![1]) / 100] as [number, number])], 960, 640).z).toBe(MAP_Z);
    const svg = drawStreetMap({ tiles: [tile()], center: v.center, w: 960, h: 640, z: v.z, points: [{ id: "1009720001", lon, lat, role: "this" }], own, scheme: "dark" });
    expect(svg.match(/fill="#ffffff"/g)?.length).toBeGreaterThanOrEqual(1);
    expect(svg).toMatch(/<path d="M[^"]*zM[^"]*z" fill="#ffffff"/);
  });

  test("a place: buildings left out further out, the area cut from a dimmed city", () => {
    const t = tile();
    const [lon, lat] = at(2048, 2048);
    const area = { id: "A", tiles: [{ ...T, z: 15, extent: 4096, features: [{ id: "A", rings: [Int32Array.from([1000, 1000, 3000, 1000, 3000, 3000, 1000, 3000, 1000, 1000])] }, { id: "B", rings: [] }] }] };
    const svg = drawStreetMap({ tiles: [t], center: [lon, lat], w: 800, h: 500, z: 14, points: [], area });
    expect(svg).toContain("<mask");
    expect(svg).not.toContain(`stroke-width=".8"`);
    expect(svg).not.toContain("Street 3");
  });
});

describe("map requests", () => {
  test("refuse paths outside the published tiles", async () => {
    const { streetMapResponse, placeMapResponse } = await import("../src/features/dossier/stage/streetmap.server");
    const none = async () => undefined;
    expect((await streetMapResponse(new Request("http://x/streetmap.svg?b=1009720001&t=../secret&l=buildings/a/lots/"), none)).status).toBe(400);
    expect((await streetMapResponse(new Request("http://x/streetmap.svg?b=1009720001&t=tiles/basemap.ab&l=buildings/a/lots/&f=../secret/"), none)).status).toBe(400);
    expect((await placeMapResponse(new Request("http://x/placemap.svg?k=constructor&id=1&c=1,1&t=tiles/basemap.ab&a=tiles/tract-2020.ab&az=14"))).status).toBe(400);
  });

  // Tile reads go to PUB_ORIGIN through fetch here; each test uses its own archive names, since
  // finished tile reads stay in the isolate's caches.
  const withFetch = async (fake: () => Promise<Response>, run: () => Promise<void>) => {
    const f = spyOn(globalThis, "fetch").mockImplementation(Object.assign(fake, { preconnect: fetch.preconnect }));
    const quiet = spyOn(console, "error").mockImplementation(() => undefined);
    try { await run(); } finally { f.mockRestore(); quiet.mockRestore(); }
  };
  const place = (h: string) => new Request(`http://x/placemap.svg?k=nta&id=BK0302&c=-73.93145,40.68878&t=tiles/basemap.${h}&a=tiles/nta-2020.${h}&az=13`);

  test("a place map whose shared reads drop draws once more instead of failing", async () => {
    const { placeMapResponse } = await import("../src/features/dossier/stage/streetmap.server");
    let n = 0;
    await withFetch(async () => {
      if (n++ === 0) throw new TypeError("Network connection lost.");
      return new Response(null, { status: 404 });
    }, async () => {
      // The second drawing reads fresh and finds no tiles: a 404, not the first drawing's 502.
      expect((await placeMapResponse(place("c1"))).status).toBe(404);
      expect(n).toBeGreaterThan(1);
    });
  });

  test("a place map never waits on another request's unfinished tile read", async () => {
    const { placeMapResponse } = await import("../src/features/dossier/stage/streetmap.server");
    // The first request's reads never finish, as reads whose request was cancelled never do for anyone else.
    let hold = true;
    await withFetch(async () => (hold ? new Promise<Response>(() => undefined) : new Response(null, { status: 404 })), async () => {
      void placeMapResponse(place("c3"));
      await Bun.sleep(10);
      hold = false;
      expect((await placeMapResponse(new Request(`${place("c3").url}&th=dark`))).status).toBe(404);
    });
  });

  test("a place map that fails twice answers 502", async () => {
    const { placeMapResponse } = await import("../src/features/dossier/stage/streetmap.server");
    await withFetch(async () => { throw new TypeError("Network connection lost."); }, async () => {
      const r = await placeMapResponse(place("c2"));
      expect(r.status).toBe(502);
      expect(await r.text()).toContain("Network connection lost");
    });
  });
});
