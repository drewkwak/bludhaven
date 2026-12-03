import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { areaKey, type AreaFile } from "@bludhaven/schema/areas";
import { metresBetween, nearestRestrooms, type RestroomRow } from "@bludhaven/schema/restrooms";
import { PUB } from "../src/publish/publish";
import { LocalStore } from "../src/publish/store";
import { restroomAreas, schoolAreas, subwayAreas } from "../src/sets/areas.split";

const dirs: string[] = [];
afterAll(() => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))));
async function store() {
  const d = await mkdtemp(join(tmpdir(), "areas-"));
  dirs.push(d);
  return new LocalStore(d);
}
let s = 11;
const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
const point = () => [-74.25 + rnd() * 0.55, 40.5 + rnd() * 0.41] as const;
async function area<T>(st: LocalStore, dir: string, p: readonly [number, number]) {
  const b = await st.get(`${PUB}${dir}${areaKey(p[0], p[1])}.json`);
  return b ? (JSON.parse(new TextDecoder().decode(b)) as AreaFile<T>).rows : [];
}

test("an address's restroom area file finds the same nearest restroom as the whole list", async () => {
  const st = await store();
  const rows: RestroomRow[] = Array.from({ length: 1100 }, (_, i) => {
    const [lon, lat] = point();
    return [lon, lat, `R${i}`, 0, null, rnd() < 0.1 ? 1 : 0, 0, null, null, 0, 0, 0, null];
  });
  const { areas } = await restroomAreas(st, rows);
  for (let n = 0; n < 300; n++) {
    const p = point();
    const whole = nearestRestrooms(rows, p, 1, 2000)[0];
    const part = await area<RestroomRow>(st, areas!, p);
    const near = nearestRestrooms(part, p, 1, 2000)[0];
    expect(near ? part[near.i]![2] : null).toBe(whole ? rows[whole.i]![2] : null);
  }
});

test("subway core drops the track cells and the area files hold every cell within 150 m", async () => {
  const st = await store();
  const cells = Array.from(
    { length: 4000 },
    () => [...point(), 100, 5, "A"] as [number, number, number, number, string],
  );
  const files = await subwayAreas(st, { v: 1, complexes: { x: 1 }, track: { cell_m: 30, cells } } as never);
  const core = JSON.parse(new TextDecoder().decode((await st.get(PUB + files.core))!));
  expect(core.track).toEqual({ cell_m: 30, cells: [] });
  expect(core.complexes).toEqual({ x: 1 });
  for (let n = 0; n < 300; n++) {
    const p = point();
    const want = cells.filter((c) => metresBetween([c[0], c[1]], p) <= 150);
    const got = await area<(typeof cells)[number]>(st, files.track!, p);
    for (const c of want) expect(got).toContainEqual(c);
  }
});

test("schools are also written by district", async () => {
  const st = await store();
  const schools = { "20K102": ["A", "EMS", 2024, -74.02, 40.63, {}], "20K413": ["B", "EMS", 2024, null, null, {}], "02M001": ["C", "EMS", 2024, -73.99, 40.75, {}] };
  const files = await schoolAreas(st, schools);
  const d20 = JSON.parse(new TextDecoder().decode((await st.get(`${PUB}${files.districts}20.json`))!));
  expect(Object.keys(d20.schools).sort()).toEqual(["20K102", "20K413"]);
  expect(await st.get(`${PUB}${files.districts}02.json`)).toBeDefined();
});
