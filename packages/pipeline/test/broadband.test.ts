import { describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asOfFromName, blockGeoid, offersFrom } from "../src/sets/broadband";

describe("broadband", () => {
  test("PLUTO's bctcb2020 becomes a 2020 block GEOID in the right county", () => {
    expect(blockGeoid("10076001000")).toBe("360610076001000");
    expect(blockGeoid("30123002001")).toBe("360470123002001");
    expect(blockGeoid(40001001000)).toBe("360810001001000");
    expect(blockGeoid("10076001000.0")).toBe("360610076001000");
    expect(blockGeoid("")).toBeNull();
    expect(blockGeoid("6007600100")).toBeNull();
  });

  test("the as-of date from an FCC file name", () => {
    expect(asOfFromName("bdc_36_FibertothePremises_fixed_broadband_J25_10nov2025.csv")).toBe("2025-06-30");
    expect(asOfFromName("bdc_36_Cable_fixed_broadband_D24_01may2025.csv")).toBe("2024-12-31");
    expect(asOfFromName("whatever.csv")).toBeNull();
  });

  test("offers per block: residential only, satellite left out but counted in the block's locations", async () => {
    const dir = await mkdtemp(join(tmpdir(), "bb-"));
    try {
      const head =
        "frn,provider_id,brand_name,location_id,technology,max_advertised_download_speed,max_advertised_upload_speed,low_latency,business_residential_code,state_usps,block_geoid,h3_res8_id";
      const cb = "360610076001000";
      const row = (brand: string, loc: number, tech: number, down: number, up: number, br = "X", geo = cb) =>
        `1,1,${brand},${loc},${tech},${down},${up},1,${br},NY,${geo},x`;
      // Four locations on the block (satellite reaches all four); fiber at two, cable at all four.
      const sat = [1, 2, 3, 4].map((l) => row("Sky", l, 60, 100, 10));
      const fiber = [row("Fios", 1, 50, 2300, 2300, "R"), row("Fios", 2, 50, 1000, 1000), row("Zero", 3, 71, 0, 0)];
      const cable = [1, 2, 3, 4].map((l) => row("Spec", l, 40, 1000, 35));
      // A business-only location and a block upstate are left out.
      const other = [row("Biz", 5, 50, 10000, 10000, "B"), row("Up", 9, 50, 500, 500, "X", "360010001001000")];
      await writeFile(join(dir, "a.csv"), [head, ...sat, ...fiber].join("\n"));
      await writeFile(join(dir, "b.csv"), [head, ...cable, ...other].join("\n"));
      const { byBlock, byGroup, byTract, brands } = await offersFrom([join(dir, "a.csv"), join(dir, "b.csv")]);
      expect([...byBlock.keys()]).toEqual([cb]);
      expect(byBlock.get(cb)).toEqual([
        ["Fios", 50, 2300, 2300, 50],
        ["Spec", 40, 1000, 35, 100],
      ]);
      expect(brands).toBe(2);
      // The block group (first 12 digits) gets the same offers, for lots whose block has none.
      expect(byGroup.get(cb.slice(0, 12))).toEqual(byBlock.get(cb));
      // And the tract (first 11), for a lot whose whole block group has none.
      expect(byTract.get(cb.slice(0, 11))).toEqual(byBlock.get(cb));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
