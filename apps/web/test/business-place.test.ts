import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { Places } from "../src/lib/data";
import { nearPlace, splitPlace } from "../src/lib/businessPlace";

const places = JSON.parse(
  readFileSync(new URL("../evals/search/pub/geo/places.ef940b4c.json", import.meta.url), "utf8"),
) as Places;
const name = (q: string) => splitPlace(q, places)?.name;

describe("a business name with its neighborhood", () => {
  test("the place's words come off either end, nicknames and joining words too", () => {
    expect(name("elder hudson yards")).toBe("elder");
    expect(name("hudson yards elder")).toBe("elder");
    expect(name("elder, near hudson yards")).toBe("elder");
    expect(name("joe's pizza in billyburg")).toBe("joe's pizza");
    expect(name("joes pizza bed stuy")).toBe("joes pizza");
    expect(name("williamsburg joe's pizza")).toBe("joe's pizza");
  });
  test("a place alone, or no place, is no business search", () => {
    expect(splitPlace("hudson yards", places)).toBeUndefined();
    expect(splitPlace("in williamsburg", places)).toBeUndefined();
    expect(splitPlace("greenberg's bagels", places)).toBeUndefined();
  });
  test("inside the place, a few blocks past its edge, or not around it", () => {
    const hy = splitPlace("elder hudson yards", places)!.place;
    const near = nearPlace(hy, places);
    // 515 W 38th St is over the city's line into Hell's Kitchen, a few blocks from Hudson Yards.
    const elder = near(-73.9981, 40.75745);
    expect(elder).toBeDefined();
    expect(near(-74.0021, 40.7487)).toBe(0); // W 28th St and 10th Ave
    expect(near(-73.9584, 40.7173)).toBeUndefined(); // Williamsburg
  });
});
