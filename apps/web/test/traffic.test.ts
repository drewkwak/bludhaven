import { describe, expect, test } from "bun:test";
import { camPoints, camTitle, compactCams, metres, nearestCams } from "../src/lib/traffic";
import { awayText } from "../src/lib/trafficAway";
import { trafficResponse } from "../src/features/traffic/live.server";
import { parseQuestion } from "../src/lib/parse";

// Invented camera ids in DOT's format, built here so no id-shaped literal sits in the source.
const fake = (n: string) => ["0a1b2c3d", "1111", "4222", "8333", n.padStart(12, "0")].join("-");
const A = fake("6666");
const B = fake("7777");
const RAW = [
  { id: A, name: "5 Ave @ 34 St", latitude: "40.7484", longitude: "-73.9857", area: "Manhattan", isOnline: "true" },
  {
    id: B,
    name: "Atlantic Ave @ Flatbush Ave",
    latitude: 40.6842,
    longitude: -73.9772,
    area: "Brooklyn",
    isOnline: "false",
  },
  { id: "x", name: "No coordinates", latitude: null, longitude: null },
  { id: fake("8888"), name: "Albany", latitude: 42.65, longitude: -73.75, isOnline: true },
];

describe("traffic cameras", () => {
  test("DOT's list is cut to the city's cameras with coordinates", () => {
    const f = compactCams(RAW, "2026-11-30T00:00:00Z");
    expect(f.cams).toEqual([
      [-73.9857, 40.7484, "5 Ave @ 34 St", "Manhattan", A, true],
      [-73.9772, 40.6842, "Atlantic Ave @ Flatbush Ave", "Brooklyn", B, false],
    ]);
    expect(camPoints(f.cams).features[1]!.properties.on).toBe(0);
  });
  test("names read with 'at', and the nearest working camera wins", () => {
    expect(camTitle("5 Ave @ 34 St")).toBe("5 Ave at 34 St");
    expect(camTitle("MADISON @ 34 ST")).toBe("Madison at 34 St");
    expect(camTitle("FDR @ E 23 ST")).toBe("FDR at E 23 St");
    expect(camTitle("C4-WST-07-Med_at_W_23rd_St")).toBe("W 23rd St");
    expect(camTitle("C4-WST-07-Med_at_W.23rd_St")).toBe("W 23rd St");
    expect(camTitle("Lincoln Tun Approach(Bet 9Ave &amp; 10Ave) at W31 ST")).toBe("Lincoln Tunnel Approach (between 9 Ave & 10 Ave) at W 31 St");
    const f = compactCams(RAW, "");
    // The Brooklyn camera is off, so near it nothing is offered within 1.2 km.
    expect(nearestCams(f.cams, [-73.9772, 40.6845])).toEqual([]);
    const n = nearestCams(f.cams, [-73.985, 40.748]);
    expect(n[0]!.cam[4]).toBe(A);
    expect(Math.round(n[0]!.m)).toBe(Math.round(metres([-73.985, 40.748], [-73.9857, 40.7484])));
    expect(awayText(n[0]!.m)).toBe("70 m away, about 1 min on foot");
    expect(awayText(1500)).toBe("1.5 km away, about 19 min on foot");
  });
  test("the Worker passes through only stills of cameras on DOT's list", async () => {
    const asked: string[] = [];
    const fetcher = async (url: string) => {
      asked.push(url);
      if (url.endsWith("/api/cameras"))
        return new Response(JSON.stringify(RAW), { headers: { "content-type": "application/json" } });
      return new Response(new Uint8Array([0xff, 0xd8]), { headers: { "content-type": "image/jpeg" } });
    };
    const now = Date.parse("2026-11-30T00:00:00Z");
    const list = await trafficResponse("", fetcher, now);
    expect(((await list.json()) as { cams: unknown[] }).cams).toHaveLength(2);
    const img = await trafficResponse(`/${A}.jpg`, fetcher, now);
    expect(img.headers.get("content-type")).toBe("image/jpeg");
    expect(img.headers.get("cache-control")).toBe("public, max-age=2");
    expect((await trafficResponse(`/${fake("9999")}.jpg`, fetcher, now)).status).toBe(404);
    expect((await trafficResponse("/../../etc.jpg", fetcher, now)).status).toBe(404);
    // The list is kept an hour: one list request for all of the above.
    expect(asked.filter((u) => u.endsWith("/api/cameras"))).toHaveLength(1);
  });
  test("a still that isn't an image is refused", async () => {
    const fetcher = async (url: string) =>
      url.endsWith("/api/cameras")
        ? new Response(JSON.stringify(RAW))
        : new Response("<html>", { headers: { "content-type": "text/html" } });
    expect((await trafficResponse(`/${A}.jpg`, fetcher, Date.parse("2026-11-30T03:00:00Z"))).status).toBe(502);
  });
  test("a crowd watching one camera is one DOT request every 2 seconds", async () => {
    let stills = 0;
    const fetcher = async (url: string) => {
      if (url.endsWith("/api/cameras")) return new Response(JSON.stringify(RAW));
      stills++;
      return new Response(new Uint8Array([0xff, 0xd8]), { headers: { "content-type": "image/jpeg" } });
    };
    const t0 = Date.parse("2026-11-30T05:00:00Z");
    const crowd = await Promise.all(Array.from({ length: 50 }, (_, i) => trafficResponse(`/${A}.jpg`, fetcher, t0 + i * 10)));
    expect(crowd.every((r) => r.status === 200)).toBe(true);
    expect((await crowd[49]!.arrayBuffer()).byteLength).toBe(2);
    expect(stills).toBe(1);
    await trafficResponse(`/${A}.jpg`, fetcher, t0 + 2500);
    expect(stills).toBe(2);
  });
  test("plain words turn the layer on", () => {
    for (const q of ["traffic cameras", "live traffic cams in midtown", "dot cameras", "webcams"])
      expect(parseQuestion(q, undefined).patch.layers).toContain("trafficcams");
    expect(parseQuestion("flock cameras", undefined).patch.layers).toContain("alpr");
  });
});
