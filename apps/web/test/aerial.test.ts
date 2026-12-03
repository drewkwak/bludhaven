import { describe, expect, test } from "bun:test";
import {
  AERIAL_NOW,
  AERIAL_YEARS,
  aerialUpstream,
  aerialUrl,
  taxPhotoLinks,
  tilesAround,
  worldPx,
} from "../src/lib/aerial";
import { aerialResponse } from "../src/features/dossier/aerial.server";
import { lotSection } from "../src/lib/lotSection";

// The Empire State Building's lot center.
const ESB = { lon: -73.98566, lat: 40.74844 };

describe("aerial tiles", () => {
  test("years run oldest first and end on the newest flight", () => {
    expect(AERIAL_YEARS[0]).toBe(1924);
    expect(AERIAL_NOW).toBe(AERIAL_YEARS[AERIAL_YEARS.length - 1]!);
  });

  test("the tiles around a point cover the box and center on it", () => {
    const tiles = tilesAround(ESB.lon, ESB.lat, 18, 600, 400);
    const [cx, cy] = worldPx(ESB.lon, ESB.lat, 18);
    const hit = tiles.find((t) => t.x === Math.floor(cx / 256) && t.y === Math.floor(cy / 256))!;
    expect(hit).toBeDefined();
    // The point sits at the box's center.
    expect(Math.abs(hit.left + (cx - hit.x * 256) - 300)).toBeLessThanOrEqual(1);
    expect(Math.abs(hit.top + (cy - hit.y * 256) - 200)).toBeLessThanOrEqual(1);
    expect(Math.min(...tiles.map((t) => t.left))).toBeLessThanOrEqual(0);
    expect(Math.max(...tiles.map((t) => t.left + 256))).toBeGreaterThanOrEqual(600);
  });

  test("only the shown years, zooms and the city's box reach the city's server", () => {
    const [cx, cy] = worldPx(ESB.lon, ESB.lat, 18).map((v) => Math.floor(v / 256)) as [number, number];
    const path = aerialUrl(1924, 18, cx, cy).slice("/aerial".length);
    expect(aerialUpstream(path)).toContain(`Ortho_1924_Mosaic/MapServer/tile/18/${cy}/${cx}`);
    expect(aerialUpstream(`/1925/18/${cx}/${cy}`)).toBeUndefined();
    expect(aerialUpstream(`/1924/12/${cx}/${cy}`)).toBeUndefined();
    expect(aerialUpstream(`/1924/18/0/0`)).toBeUndefined();
    expect(aerialUpstream(`/1924/18/${cx}/${cy}/../x`)).toBeUndefined();
  });

  test("the Worker passes a tile through, typed by its bytes, and refuses the rest", async () => {
    const [cx, cy] = worldPx(ESB.lon, ESB.lat, 18).map((v) => Math.floor(v / 256)) as [number, number];
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    let asked = "";
    const ok = await aerialResponse(`/1924/18/${cx}/${cy}`, async (u) => {
      asked = u;
      return new Response(png, { headers: { "content-type": "application/octet-stream" } });
    });
    expect(asked).toContain("Ortho_1924_Mosaic");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/png");
    expect(ok.headers.get("cache-control")).toContain("immutable");
    const nope = await aerialResponse("/1924/18/0/0", async () => {
      throw new Error("no network");
    });
    expect(nope.status).toBe(404);
    const down = await aerialResponse(`/1924/18/${cx}/${cy}`, async () => new Response("x", { status: 500 }));
    expect(down.status).toBe(502);
  });
});

describe("tax photos", () => {
  test("link the lot's 1940s and 1980s photos by borough, block and lot", () => {
    const l = taxPhotoLinks("1008350041")!;
    expect(decodeURIComponent(l.y1940)).toContain("nynyma_rec0040_1_00835_0041*");
    expect(decodeURIComponent(l.y1980)).toContain("REC0041_1_00835_0041");
  });
  test("none for a condominium's billing lot or a bad number", () => {
    expect(taxPhotoLinks("1008357501")).toBeNull();
    expect(taxPhotoLinks("abc")).toBeNull();
  });
});

describe("questions about the past open the Then view", () => {
  test.each([
    "what did it look like in 1924",
    "old photos of this building",
    "what was here before",
    "this block from the air in 1951",
    "tax photo",
    "what did it look like back in the 1940s",
  ])("%s", (q) => expect(lotSection(q)).toBe("then"));
  test.each(["who owns it", "rent in 2019", "heat complaints in 2024", "is it noisy"])("not %s", (q) =>
    expect(lotSection(q)).not.toBe("then"),
  );
});
