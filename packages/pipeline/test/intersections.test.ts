import { expect, test } from "bun:test";
test("every geocoded street pair is a corner the search box can find, keyed like street cleaning's (messy round 2)", async () => {
  const { cornersOfPairs } = await import("../src/sets/intersections");
  const { cornerKey, cornerShard } = await import("@bludhaven/schema/asp");
  const x = (boro: string, a: string, b: string, ngeo = 2) => ({
    boro,
    a,
    b,
    years: new Map(),
    slon: -147.96 * (ngeo / 2),
    slat: 81.5 * (ngeo / 2),
    ngeo,
  });
  const shards = cornersOfPairs([
    x("MANHATTAN", "5 AVE", "E 34 ST"),
    x("BROOKLYN", "5 AVE", "E 34 ST"),
    x("?", "1 AVE", "E 1 ST"),
    x("QUEENS", "A ST", "B ST", 0),
  ]);
  const k = cornerKey("5th Avenue", "East 34th Street");
  expect(shards[cornerShard(k)]![k]).toEqual([
    [1, -73.98, 40.75],
    [3, -73.98, 40.75],
  ]);
  // No borough or no point: not a corner anyone can be sent to.
  expect(shards.flatMap((s) => Object.keys(s))).toHaveLength(1);
});
