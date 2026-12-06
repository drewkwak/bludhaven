import { expect, test } from "bun:test";
import { encodeRing, footCellOf, footXY, type FootCell } from "@bludhaven/schema/footprints";
import { buildScene, cellsAround, litFloors, restOpen } from "../src/features/dossier/stage/hologram/scene";
import { draw, fit, pitchFor, type Palette } from "../src/features/dossier/stage/hologram/draw";
import { storyOf } from "../src/features/dossier/openviol";

const LON = -73.943348,
  LAT = 40.681207;
const box = (x: number, y: number, w: number, d: number): [number, number][] => [
  [x, y],
  [x + w, y],
  [x + w, y + d],
  [x, y + d],
];
function cellWith(rows: { bbl: string | null; h: number; g?: number; ring: [number, number][] }[]): FootCell {
  const [x, y] = footXY(LON, LAT);
  const c = footCellOf(x, y);
  return {
    v: 1,
    c,
    b: rows.map((r) => [
      r.bbl,
      r.h * 10,
      (r.g ?? 0) * 10,
      [
        encodeRing(
          r.ring.map(([dx, dy]) => [x + dx, y + dy]),
          c,
        ),
      ],
    ]),
  };
}

test("the lot's building is found by BBL, centred, and its neighbors kept around it", () => {
  const cell = cellWith([
    { bbl: "1009720001", h: 13.1, ring: box(-3, -6, 6, 12) },
    { bbl: "1009720003", h: 12, g: 1, ring: box(3, -6, 6, 12) },
    { bbl: "3099999999", h: 30, ring: box(5000, 5000, 10, 10) },
  ]);
  const s = buildScene([cell], {
    bbl: "1009720001",
    lon: LON,
    lat: LAT,
    floors: 3,
    open: [
      { cls: "C", story: 1 },
      { cls: "A", story: null },
    ],
  })!;
  expect(s.prisms.filter((p) => p.target)).toHaveLength(1);
  expect(s.prisms).toHaveLength(2);
  expect(s.top).toBeCloseTo(13.1, 5);
  expect(s.floorM).toBeCloseTo(13.1 / 3, 5);
  expect(s.prisms.find((p) => !p.target)!.z0).toBeCloseTo(1, 5);
  expect(s.lit).toEqual([{ floor: 1, worst: "C", n: 1 }]);
});

test("without a BBL match, the outline holding the lot's point is the building; with neither, there is no scene", () => {
  const near = cellWith([{ bbl: null, h: 10, ring: box(-4, -4, 8, 8) }]);
  expect(buildScene([near], { bbl: "1009720001", lon: LON, lat: LAT, floors: null, open: [] })!.floors).toBe(3);
  const far = cellWith([{ bbl: null, h: 10, ring: box(40, 40, 8, 8) }]);
  expect(buildScene([far], { bbl: "1009720001", lon: LON, lat: LAT, floors: null, open: [] })).toBeNull();
});

test("only floors HPD recorded, inside the building, are lit; the worst class wins", () => {
  expect(
    litFloors(
      [
        { cls: "A", story: 2 },
        { cls: "C", story: 2 },
        { cls: "B", story: 9 },
        { cls: "B", story: 0 },
      ],
      5,
    ),
  ).toEqual([{ floor: 2, worst: "C", n: 2 }]);
  expect([storyOf("3"), storyOf("0"), storyOf(" 12 "), storyOf("BSMT"), storyOf(null)]).toEqual([
    3,
    null,
    12,
    null,
    null,
  ]);
});

test("the 3 × 3 cells around a point", () => {
  const c = cellsAround(LON, LAT);
  expect(c).toHaveLength(9);
  expect(c[4]).toEqual(footCellOf(...footXY(LON, LAT)));
});

test("the camera fits a tower in the stage's height and a rowhouse's block in its width", () => {
  const tower = { prisms: [], top: 227, floors: 57, floorM: 4, view: 250, lit: [], origin: { x: 0, y: 0, ground: 0 } };
  const cam = { yaw: 0, pitch: pitchFor(227), w: 760, h: 450 };
  const f = fit(tower, cam);
  expect(227 * Math.cos(cam.pitch) * f.scale).toBeLessThan(450 * 0.7);
  expect(pitchFor(13)).toBeGreaterThan(pitchFor(227));
});

test("draw paints every prism and hangs the callouts on the building", () => {
  const cell = cellWith([
    { bbl: "1009720001", h: 13.1, ring: box(-3, -6, 6, 12) },
    { bbl: null, h: 12, ring: box(3, -6, 6, 12) },
  ]);
  const s = buildScene([cell], { bbl: "1009720001", lon: LON, lat: LAT, floors: 3, open: [{ cls: "C", story: 1 }] })!;
  const calls: string[] = [];
  const ctx = new Proxy(
    {},
    {
      get: (_, k) =>
        k === "globalAlpha" || String(k).endsWith("Style") || k === "lineWidth" || k === "lineJoin"
          ? undefined
          : (..._a: unknown[]) => calls.push(String(k)),
      set: () => true,
    },
  ) as unknown as CanvasRenderingContext2D;
  const pal = {} as Palette;
  const a = draw(ctx, s, { yaw: -0.5, pitch: 0.6, w: 760, h: 450 }, pal, 1);
  expect(calls.filter((c) => c === "fill").length).toBeGreaterThan(4);
  expect(a.floors).toHaveLength(1);
  expect(a.roof[1]).toBeLessThan(a.base[1]);
});

test("the floor callouts and the rest add up to the open total (QA-52)", () => {
  const lit = [{ n: 6 }, { n: 2 }, { n: 2 }];
  expect(restOpen(293, lit.slice(0, 2), lit)).toEqual({ unplaced: 285, sub: "2 on other floors, 283 with no floor recorded" });
  expect(restOpen(10, lit.slice(0, 2), lit.slice(0, 2))).toEqual({ unplaced: 2, sub: "no floor recorded on these" });
  expect(restOpen(10, lit.slice(0, 2), lit)).toEqual({ unplaced: 2, sub: "on other floors" });
});

test("a lot pointed at in the page's lists is drawn solid, like the building", () => {
  const cell = cellWith([
    { bbl: "1009720001", h: 13.1, ring: box(-3, -6, 6, 12) },
    { bbl: "1009720005", h: 12, ring: box(3, -6, 6, 12) },
  ]);
  const s = buildScene([cell], { bbl: "1009720001", lon: LON, lat: LAT, floors: 3, open: [] })!;
  const fills = (mark?: string) => {
    const seen: string[] = [];
    let style = "";
    const ctx = new Proxy(
      {},
      {
        get: (_, k) => (k === "fill" ? () => seen.push(style) : String(k).endsWith("Style") || k === "globalAlpha" || k === "lineWidth" ? undefined : () => {}),
        set: (_, k, v) => ((k === "fillStyle" ? (style = String(v)) : 0), true),
      },
    ) as unknown as CanvasRenderingContext2D;
    const pal = { face: "face", roof: "roof", ghostFace: "ghost", ghostRoof: "ghostRoof", edge: "e", ghostEdge: "ge", floor: "f" } as Palette;
    const a = draw(ctx, s, { yaw: -0.5, pitch: 0.6, w: 760, h: 450 }, pal, 1, null, null, mark);
    return Object.assign(seen, { a });
  };
  const solid = (f: string[]) => f.filter((x) => x === "face" || x === "roof").length;
  expect(solid(fills())).toBeLessThan(solid(fills("1009720005")));
  expect(fills("1009720005")).not.toContain("ghostRoof");
  // Its name tag hangs from its roof (QA r60); nothing to hang it from without a mark, or for an unknown lot.
  expect(fills().a.mark).toBeNull();
  expect(fills("1000000000").a.mark).toBeNull();
  const m = fills("1009720005").a.mark!;
  expect(m[0]).toBeGreaterThan(0);
  expect(m[1]).toBeGreaterThan(0);
});

test("the slow turn stops after an eighth of a turn, and then nothing is drawn until something moves", async () => {
  const { start } = await import("../src/features/dossier/stage/hologram/loop");
  const cell = cellWith([{ bbl: "1009720001", h: 13.1, ring: box(-3, -6, 6, 12) }]);
  const s = buildScene([cell], { bbl: "1009720001", lon: LON, lat: LAT, floors: 3, open: [] })!;
  const ctx = new Proxy(
    {},
    {
      get: (_, k) =>
        k === "globalAlpha" || String(k).endsWith("Style") || k === "lineWidth" || k === "lineJoin" ? undefined : () => {},
      set: () => true,
    },
  ) as unknown as CanvasRenderingContext2D;
  const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
  let queue: ((t: number) => void)[] = [];
  let draws = 0;
  const send = start({
    canvas,
    scene: s,
    pal: {} as Palette,
    w: 390,
    h: 300,
    dpr: 1,
    still: false,
    riseMs: 100,
    turnMs: 8000,
    raf: (f) => queue.push(f),
    onAnchors: () => draws++,
  })!;
  // 60 frames a second for 3 seconds: past the rise and past the eighth of a turn (1 s at this speed).
  let now = 0;
  for (let i = 0; i < 180 && queue.length; i++) {
    const q = queue;
    queue = [];
    now += 1000 / 60;
    q.forEach((f) => f(now));
  }
  expect(queue).toHaveLength(0);
  // Every other frame while turning: well under one draw a frame.
  expect(draws).toBeLessThan(60);
  const before = draws;
  send({ t: "turn", by: 0.1 });
  queue.splice(0).forEach((f) => f(now + 16));
  expect(draws).toBe(before + 1);
  expect(queue).toHaveLength(0);
});

test("the camera fits a wide complex to the stage, not a fixed area three times its size", () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({ bbl: "1009720001", h: 40, ring: box(-250 + (i % 5) * 110, -150 + Math.floor(i / 5) * 90, 40, 20) }));
  const s = buildScene([cellWith(rows)], { bbl: "1009720001", lon: LON, lat: LAT, floors: 13, open: [] })!;
  const pitch = pitchFor(s.top, s.frame);
  expect(pitch).toBeGreaterThan(0.7);
  const { scale } = fit(s, { yaw: -0.5, pitch, w: 480, h: 450 });
  // The complex spans about 540 m; on a 480 px stage it should take most of the width.
  expect(540 * scale).toBeGreaterThan(0.6 * 480);
  expect(540 * scale).toBeLessThan(480);
});

test("zoom scales the model about the stage, within limits, and Reset view brings it back", async () => {
  const { start } = await import("../src/features/dossier/stage/hologram/loop");
  const cell = cellWith([{ bbl: "1009720001", h: 13.1, ring: box(-3, -6, 6, 12) }]);
  const s = buildScene([cell], { bbl: "1009720001", lon: LON, lat: LAT, floors: 3, open: [] })!;
  const ctx = new Proxy({}, { get: (_, k) => (k === "globalAlpha" || String(k).endsWith("Style") || k === "lineWidth" || k === "lineJoin" ? undefined : () => {}), set: () => true }) as unknown as CanvasRenderingContext2D;
  const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
  let queue: ((t: number) => void)[] = [];
  let a: { roof: [number, number]; base: [number, number] } | null = null;
  const send = start({ canvas, scene: s, pal: {} as Palette, w: 390, h: 300, dpr: 1, still: true, riseMs: 1, turnMs: 1, raf: (f) => queue.push(f), onAnchors: (x) => (a = x as never) })!;
  const run = () => queue.splice(0).forEach((f) => f(1));
  const tall = () => Math.abs(a!.base[1] - a!.roof[1]);
  run();
  const h1 = tall();
  send({ t: "zoom", by: 2 });
  run();
  expect(tall() / h1).toBeCloseTo(2, 1);
  send({ t: "zoom", by: 100 });
  run();
  expect(tall() / h1).toBeCloseTo(8, 1);
  send({ t: "reset" });
  run();
  expect(tall() / h1).toBeCloseTo(1, 5);
});
