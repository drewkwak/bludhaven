import { describe, expect, test } from "bun:test";
import type { Query } from "@bludhaven/schema";
import { addressAt } from "../src/lib/addresses";
import { atTheAddress, restaurantQuery } from "../src/lib/askLocal";

const none = { sel: [], focus: undefined };
const tractOf = async (a: string) => (/100 broadway/i.test(a) ? "36061009000" : undefined);

describe("a list asked at an address stays there (QA-192)", () => {
  test("failing restaurants near an address take its tract", async () => {
    const q = "any restaurants near 100 Broadway that failed their health inspection?";
    const out = await atTheAddress(q, restaurantQuery(q, none)!, tractOf);
    expect(out.entities).toEqual([{ kind: "tract", id: "36061009000" }]);
  });
  test("no address, an address not found, or a ranking stays as it was", async () => {
    const city = restaurantQuery("which restaurants failed inspection", none)!;
    expect((await atTheAddress("which restaurants failed inspection", city, tractOf)).entities).toEqual([
      { kind: "city", id: "nyc" },
    ]);
    const lost = "restaurants near 12 Nowhere St that failed";
    expect((await atTheAddress(lost, restaurantQuery(lost, none)!, tractOf)).entities[0]!.kind).toBe("city");
    const rank: Query = { ...city, op: "rank" };
    expect(await atTheAddress("rank near 100 Broadway", rank, tractOf)).toBe(rank);
  });
});

describe("the one address a question is asked at", () => {
  test("a full address, or a number and a street after near/at/by", () => {
    expect(addressAt("any restaurants near 100 Broadway that failed their health inspection?")).toBe("100 Broadway");
    expect(addressAt("failing restaurants near 350 5th Ave")).toBe("350 5th Ave");
    expect(addressAt("restaurants at 1 Wall that failed")).toBe("1 Wall");
  });
  test("counts, times and two addresses are not one address", () => {
    for (const q of [
      "restaurants within 5 blocks",
      "open at 9 pm near me",
      "failed in 2023 near me",
      "restaurants near 3 restaurants",
      "compare 350 5th Ave with 1 Stuyvesant Oval",
      "which restaurants failed",
    ])
      expect(addressAt(q)).toBeUndefined();
  });
});

describe("a question asked around an address (QA-198)", () => {
  test("the address and the question without it", async () => {
    const { nearAddress } = await import("../src/lib/addresses");
    expect(nearAddress("rat complaints near 350 5th Ave")).toEqual({ address: "350 5th Ave", rest: "rat complaints" });
    expect(nearAddress("is it noisy around 100 Broadway, Manhattan at night?")).toEqual({
      address: "100 Broadway",
      rest: "is it noisy at night?",
    });
    expect(nearAddress("crime near 100 Broadway")).toEqual({ address: "100 Broadway", rest: "crime" });
  });
  test("at an address, or an address alone, is not around it", async () => {
    const { nearAddress } = await import("../src/lib/addresses");
    for (const q of ["rats at 350 5th Ave", "350 5th Ave", "near 350 5th Ave", "rats near me"])
      expect(nearAddress(q)).toBeUndefined();
  });
});

describe("an address in two boroughs is asked about, not picked (QA-200)", () => {
  test("which borough, and a question back is left alone", async () => {
    const q = "failing restaurants near 100 Broadway";
    const which = await atTheAddress(q, restaurantQuery(q, { sel: [], focus: undefined })!, async () => ({
      which: true as const,
    }));
    expect(which.measures[0]).toMatchObject({ cat: "which" });
    expect(await atTheAddress(q, which, async () => "36061009000")).toBe(which);
  });
});
