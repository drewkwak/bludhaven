import { expect, test } from "bun:test";
import { encodeRing, footCellOf, type FootCell } from "@bludhaven/schema/footprints";
import { blockers, sunDay, wallCells, withPlanned } from "../src/features/dossier/stage/hologram/sun";
import { buildScene, PLAN_FRAME_M } from "../src/features/dossier/stage/hologram/scene";
import { sunWork } from "../src/features/dossier/stage/hologram/sunwork";

// A three-story building on an open street, and a 17-story building planned 40 m to its south.
const LON = -73.9517,
  LAT = 40.6504;
const M = { x: 84_421, y: 111_035 };
const at = (dx: number, dy: number): [number, number] => {
  const x = (LON + 74.3) * M.x + dx,
    y = (LAT - 40.45) * M.y + dy;
  return [x, y];
};
const box = (dx: number, dy: number, w: number, d: number) => [
  at(dx, dy),
  at(dx + w, dy),
  at(dx + w, dy + d),
  at(dx, dy + d),
];
const [x0, y0] = at(-6, -8);
const c = footCellOf(x0, y0);
const cells: FootCell[] = [{ v: 1, c, b: [["3051050014", 110, 0, [encodeRing(box(-6, -8, 12, 16), c)]]] }];
const lotRing = box(-15, -75, 30, 30);
const pc = footCellOf(lotRing[0]![0], lotRing[0]![1]);
const planned = [{ heightM: 54.6, stories: 17, cell: pc, rings: [encodeRing(lotRing, pc)] }];
const lot = { bbl: "3051050014", lon: LON, lat: LAT, floors: 3, open: [] };

test("a planned building becomes a box at its permitted height, and the camera frames it", () => {
  const plain = buildScene(cells, lot)!;
  const s = buildScene(cells, { ...lot, planned })!;
  expect(s.plans).toHaveLength(1);
  expect(s.plans![0]!.z1).toBeCloseTo(54.6, 5);
  expect(s.plans![0]!.d).toBeLessThan(PLAN_FRAME_M);
  expect(s.frameTop).toBeCloseTo(54.6, 5);
  expect(s.view).toBeGreaterThan(plain.view);
  // The street as it stands is the same with or without plans.
  expect(s.prisms).toHaveLength(plain.prisms.length);
});

test("with the planned building standing, the south wall loses winter sun and never gains any", () => {
  const s = buildScene(cells, { ...lot, planned })!;
  const B = blockers(s.prisms);
  const walls = wallCells(s, B);
  const d = sunDay("2026-12-21", LAT, LON, walls, s.floors, B);
  const w = withPlanned(d, walls, s.floors, blockers(s.plans!));
  const sum = (rows: readonly Uint8Array[]) => rows.reduce((a, r) => a + r.reduce((x, v) => x + v, 0), 0);
  expect(sum(w.lit)).toBeLessThan(sum(d.lit));
  w.lit.forEach((row, i) => row.forEach((v, k) => v && expect(d.lit[i]![k]).toBe(1)));
  // June's high sun clears it.
  const j = sunDay("2026-06-21", LAT, LON, walls, s.floors, B);
  expect(sum(withPlanned(j, walls, s.floors, blockers(s.plans!)).floors)).toBe(sum(j.floors));
});

test("the sun work reports kept sun only with plans on, and marks lost cells in the layer", () => {
  const s = buildScene(cells, { ...lot, planned })!;
  const work = sunWork(s, cells, { lat: LAT, lon: LON });
  work.more([]);
  const off = work.day("2026-12-21")!;
  expect(off.kept).toBeNull();
  expect(work.layer(12 * 60)!.plans).toBeNull();
  const on = work.day("2026-12-21", true)!;
  expect(on.kept).toHaveLength(on.floors.length);
  const lost = on.floors.some((f, i) => f.some((v, k) => v && !on.kept![i]![k]));
  expect(lost).toBe(true);
  const layers = on.minutes.map((m) => work.layer(m)!);
  expect(layers.some((l) => l.lit.includes(2))).toBe(true);
  expect(layers[0]!.plans).toHaveLength(1);
  // The page's brief: hours per floor, bottom first, and fewer with the planned building standing;
  // working it out leaves the view's own layer as it was.
  const before = work.layer(12 * 60)!.lit.join();
  const b = work.brief("2026-12-21")!;
  expect(b.hours).toHaveLength(on.floors.length);
  expect(b.kept!.every((h, i) => h <= b.hours[i]!)).toBe(true);
  expect(b.kept!.some((h, i) => h < b.hours[i]!)).toBe(true);
  expect(work.layer(12 * 60)!.lit.join()).toBe(before);
});

test("sunlight and new-building questions about a building open its Sunlight section", async () => {
  const { sunQuestion, plannedQuestion, sunHref } = await import("../src/lib/askLocal");
  for (const q of [
    "how much sun does 350 5th Ave get",
    "is this apartment sunny",
    "does 1 Stuyvesant Oval get natural light",
    "is 1 stuyvesant oval dark",
    "how much light does 350 5th Ave get",
    "does Stuy Town get enough light",
  ])
    expect([q, sunQuestion(q)]).toEqual([q, true]);
  for (const q of ["who owns 350 5th Ave", "rats in Sunset Park", "is 1 Stuyvesant Oval a good building", "light pollution near 350 5th Ave", "is there a street light out on my block"])
    expect([q, sunQuestion(q)]).toEqual([q, false]);
  for (const q of [
    "is anything being built near 350 5th Ave?",
    "is a tower going up next to me",
    "new buildings near 350 5th Ave",
  ])
    expect([q, plannedQuestion(q)]).toEqual([q, true]);
  // The block's DOB filings answer these, as before; and a rising count is not a building.
  for (const q of [
    "is there construction planned next door",
    "is crime going up near 350 5th Ave",
    "is rent going up on this block",
  ])
    expect([q, plannedQuestion(q)]).toEqual([q, false]);
  expect(sunHref("1009720001", "350 5th Ave")).toBe("/b/1009720001?a=350+5th+Ave#sunlight");
});

test("the sun view opens on the moment that shows the point", async () => {
  const { telling } = await import("../src/features/dossier/stage/hologram/days");
  const minutes = [600, 610, 620, 630, 640, 650];
  // Floor 1 is in sun 600-640, floor 2 all day; the planned building takes floor 1's sun at 620-630 and floor 2's at 630.
  const floors = [[1, 1, 1, 1, 1, 0], [1, 1, 1, 1, 1, 1]];
  const kept = [[1, 1, 0, 0, 1, 0], [1, 1, 1, 0, 1, 1]];
  expect(telling({ minutes, floors, kept }, "loss")).toBe(630);
  // Most floors in sun from 600 to 640: the middle of that stretch.
  expect(telling({ minutes, floors, kept: null }, "sun")).toBe(620);
  // A planned building that takes nothing falls back to the sunniest moment.
  expect(telling({ minutes, floors, kept: floors }, "loss")).toBe(620);
});

test("a plain call on the winter sun", async () => {
  const { sunVerdict } = await import("../src/features/dossier/stage/hologram/days");
  expect(sunVerdict(8.5, 5, 9.25)).toBe("Sunny, even in winter.");
  expect(sunVerdict(5.5, 3, 9.25)).toBe("Fair winter sun.");
  expect(sunVerdict(1.5, 0, 9.25)).toBe("Little direct sun in winter.");
  // QA-183: sunny at the top, dark below says so, as the report's headline does.
  expect(sunVerdict(9, 1, 9.25)).toBe("Sunny upstairs in winter, darker lower down.");
  expect(sunVerdict(0.2, 0, 9.25)).toBe("Almost no direct sun in winter.");
});

test("the Sunlight box and the 3D label share one answer for what a planned building takes (QA-115)", async () => {
  const { floorWords, lossWords, planLoss } = await import("../src/features/dossier/stage/hologram/days");
  expect(planLoss([2, 3, 4], [2, 3, 4])).toBeNull();
  // 20 minutes off floor 3 only: named, in minutes, not rounded away to nothing
  const small = planLoss([2, 3, 4], [2, 3, 4 - 1 / 3])!;
  expect(small).toMatchObject({ floor: 3, every: false });
  expect(lossWords(small.lost)).toBe("about 20 minutes");
  // within ten minutes of the most, the lower floor is named
  expect(planLoss([4, 4, 4], [2.5, 2.4, 3])!).toMatchObject({ floor: 1, every: true });
  expect(lossWords(1.5)).toBe("about 1½ hours");
  expect(lossWords(1)).toBe("about 1 hour");
  expect(floorWords(1)).toBe("the ground floor");
  expect(floorWords(4)).toBe("floor 4");
});

test("a click on the stage lands on the planned building, a neighbor (with its lot) or the building itself", async () => {
  const { pick } = await import("../src/features/dossier/stage/hologram/draw");
  const { dobJobUrl } = await import("../src/features/dossier/stage/hologram/days");
  const withNext: FootCell[] = [{ ...cells[0]!, b: [...cells[0]!.b, ["3051050020", 90, 0, [encodeRing(box(20, -8, 12, 16), c)]]] }];
  const s = buildScene(withNext, { ...lot, planned })!;
  const cam = { yaw: -0.5, pitch: 0.5, w: 800, h: 500 };
  const seen = new Set<string>();
  for (let x = 0; x < cam.w; x += 4)
    for (let y = 0; y < cam.h; y += 4) {
      const h = pick(s, cam, 1, null, x, y);
      seen.add(!h ? "none" : h.k === "plan" ? `plan ${h.i}` : h.target ? "self" : `lot ${h.bbl}`);
    }
  expect([...seen].sort()).toEqual(["lot 3051050020", "none", "plan 0", "self"]);
  // The sun view with planned buildings switched off: they cannot be clicked.
  const layer = { sun: { alt: 0.3, az: 3 }, cells: [], lit: new Uint8Array(), casters: [], plans: null };
  for (let x = 0; x < cam.w; x += 8) for (let y = 0; y < cam.h; y += 8) expect(pick(s, cam, 1, layer as never, x, y)?.k).not.toBe("plan");
  expect(dobJobUrl("321234567")).toContain("passjobnumber=321234567");
  expect(dobJobUrl("B01249710")).toContain("dobnow");
  expect(dobJobUrl("x")).toBeNull();
});

test("a home with middling winter sun still gets one plain sun line, ranked low", async () => {
  const { sunHeadline } = await import("../src/features/dossier/headlineSun");
  const h = sunHeadline("1009720001", { top: 6, ground: 1.5, up: 9.5 })!;
  expect(h).toMatchObject({ tone: "typical", tag: "sun", href: "#sunlight" });
  expect(h.title).toBe("About 6 hours of direct sun in winter on the top floor, 1½ on the ground floor.");
  expect(h.score).toBeLessThan(sunHeadline("1009720001", { top: 9, ground: 8, up: 9.5 })!.score);
});

test("the sun headline and the Sunlight box grade a home the same way, and a many-building lot says what it measured", async () => {
  const { sunHeadline } = await import("../src/features/dossier/headlineSun");
  const { sunLevel, sunVerdict } = await import("../src/features/dossier/stage/hologram/days");
  const tone = { sunny: "better", upper: "better", fair: "typical", little: "worse", none: "worse" } as const;
  for (const [top, ground] of [[9, 1], [9, 8], [6, 1.5], [2, 0], [1.5, 0], [0.2, 0]] as const) {
    const h = sunHeadline("1009720001", { top, ground, up: 9.25 })!;
    expect(h.tone).toBe(tone[sunLevel(top, ground, 9.25)]);
    // QA-183: "the upper floors get sun" goes with "Sunny upstairs", never with "Fair winter sun".
    if (h.title.startsWith("The upper floors")) expect(sunVerdict(top, ground, 9.25)).toStartWith("Sunny upstairs");
  }
  expect(sunHeadline("1009720001", { top: 9, ground: 8, up: 9.25, buildings: 110 })!.body).toEndWith(
    "Measured at the sunniest wall of the lot's 110 buildings.",
  );
  expect(sunHeadline("1008350041", { top: 9, ground: 8, up: 9.25, buildings: 1 })!.body).not.toContain("Measured");
});

test("the sun line, worked out late, goes last and never reorders the report (QA-190)", async () => {
  const { pickHeadlines, sunHeadline, withSun } = await import("../src/features/dossier/headlineSun");
  const row = (key: string, score: number) => ({ key, tone: "worse" as const, tag: key, title: key, body: "", score, href: "", go: "" });
  const before = pickHeadlines([row("rats", 90), row("hazards", 80), row("vacate", 70)]);
  const sunny = sunHeadline("1009720001", { top: 9, ground: 8, up: 9.25 })!;
  expect(withSun(before, sunny).map((h) => h.key)).toEqual(["rats", "hazards", "vacate", "sun"]);
  const full = pickHeadlines(["a", "b", "c", "d", "e", "f"].map((k, i) => ({ ...row(k, 90 - i), tone: "typical" as const })));
  expect(withSun(full, sunHeadline("1009720001", { top: 6, ground: 1.5, up: 9.5 }))).toEqual(full);
  expect(withSun(full, null)).toEqual(full);
});
