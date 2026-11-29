import { describe, expect, test } from "bun:test";
import { worthHref } from "../src/features/dossier/links";

describe("worth knowing on dossier pages", () => {
  test("each standout opens the map of its measure with the place selected", () => {
    expect(worthHref("tract", "36047026900", "hpd")).toBe(
      "/?layers=hpd,boro&level=tract&sel=tract:36047026900",
    );
    expect(worthHref("nta", "BK0261", "311x.Noise - Residential")).toBe(
      "/?layers=311x,boro&level=nta&sel=nta:BK0261&cat=Noise%20-%20Residential",
    );
  });
});
