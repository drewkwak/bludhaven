import { describe, expect, test } from "bun:test";
import { addEM, closure, countryKey, linesOf, parseApi, pathOf, rollUp, type Read } from "../src/sets/birthplace.table";

// A cut of B05006's labels as the Data API spells them since 2019 ("Total:" with colons), and the
// older spelling without, for one region each.
const LABELS: Record<string, { label: string }> = {
  B05006_001E: { label: "Estimate!!Total:" },
  B05006_002E: { label: "Estimate!!Total:!!Europe:" },
  B05006_003E: { label: "Estimate!!Total:!!Europe:!!Northern Europe:" },
  B05006_004E: { label: "Estimate!!Total:!!Europe:!!Northern Europe:!!United Kingdom (inc. Crown Dependencies):" },
  B05006_005E: {
    label: "Estimate!!Total:!!Europe:!!Northern Europe:!!United Kingdom (inc. Crown Dependencies):!!England",
  },
  B05006_006E: { label: "Estimate!!Total:!!Europe:!!Northern Europe:!!Other Northern Europe" },
  B05006_007E: { label: "Estimate!!Total:!!Asia:" },
  B05006_008E: { label: "Estimate!!Total:!!Asia:!!Eastern Asia:" },
  B05006_009E: { label: "Estimate!!Total:!!Asia:!!Eastern Asia:!!China:" },
  B05006_010E: { label: "Estimate!!Total:!!Asia:!!Eastern Asia:!!China:!!Hong Kong" },
  B05006_010aE: { label: "not a line" },
  B05006_020E: { label: "Estimate!!Total:!!Asia:!!Eastern Asia:!!China:!!China, excluding Hong Kong and Taiwan" },
  B05006_021E: { label: "Estimate!!Total:!!Asia:!!Eastern Asia:!!China:!!Taiwan" },
  B05006_011E: { label: "Estimate!!Total:!!Asia:!!South Central Asia:" },
  B05006_012E: { label: "Estimate!!Total:!!Asia:!!South Central Asia:!!Bangladesh" },
  B05006_013E: { label: "Estimate!!Total:!!Americas:" },
  B05006_014E: { label: "Estimate!!Total:!!Americas:!!Latin America:" },
  B05006_015E: { label: "Estimate!!Total:!!Americas:!!Latin America:!!Caribbean:" },
  B05006_016E: { label: "Estimate!!Total:!!Americas:!!Latin America:!!Caribbean:!!Dominican Republic" },
  B05006_017E: { label: "Estimate!!Total:!!Americas:!!Northern America:" },
  B05006_018E: { label: "Estimate!!Total:!!Americas:!!Northern America:!!Canada" },
  B05006_018M: { label: "Margin of Error!!Total:!!Americas:!!Northern America:!!Canada" },
  B05006_019E: { label: "Estimate!!Total:!!Africa:!!Southern Africa:!!South Africa" },
};

describe("B05006 lines", () => {
  test("labels to paths", () => {
    expect(pathOf("Estimate!!Total:")).toEqual([]);
    expect(pathOf("Estimate!!Total!!Asia!!Eastern Asia!!China")).toEqual(["Asia", "Eastern Asia", "China"]);
    expect(pathOf("Margin of Error!!Nothing")).toBeNull();
  });

  test("countries, not regions or parts of countries", () => {
    const lines = linesOf(LABELS);
    expect(lines.map((l) => [l.kind, l.key])).toEqual([
      ["total", "total"],
      ["country", "united-kingdom"],
      ["other", "other-northern-europe"],
      ["country", "hong-kong"],
      ["country", "bangladesh"],
      ["country", "dominican-republic"],
      ["country", "canada"],
      ["country", "south-africa"],
      ["country", "china"],
      ["country", "taiwan"],
    ]);
    // An older table with China whole and no parts reads China.
    const old = linesOf({
      B05006_001E: { label: "Estimate!!Total" },
      B05006_002E: { label: "Estimate!!Total!!Asia!!Eastern Asia!!China" },
    });
    expect(old.map((l) => l.key)).toEqual(["total", "china"]);
    expect(lines.find((l) => l.key === "united-kingdom")?.name).toBe("United Kingdom");
    expect(lines.find((l) => l.key === "dominican-republic")?.region).toBe("Latin America");
    expect(lines.find((l) => l.key === "canada")?.region).toBe("Northern America");
    expect(lines.find((l) => l.key === "china")).toMatchObject({ region: "Asia", name: "China" });
  });

  test("keys", () => {
    expect(countryKey("Bosnia and Herzegovina")).toBe("bosnia-and-herzegovina");
    expect(countryKey("Côte d'Ivoire")).toBe("cote-d-ivoire");
    expect(countryKey("Korea")).toBe("korea");
  });
});

describe("reads", () => {
  const lines = linesOf(LABELS);
  const head = [
    "NAME",
    ...lines.flatMap((l) => [`B05006_${l.line}E`, `B05006_${l.line}M`]),
    "state",
    "county",
    "tract",
  ];
  const row = (tract: string, vals: number[]) => [
    "x",
    ...vals.flatMap((v) => [String(v), String(Math.round(v / 2))]),
    "36",
    "005",
    tract,
  ];

  test("API rows to tracts, a negative sentinel to null", () => {
    const got = parseApi(
      [
        head,
        row("000100", [100, 10, 5, 2, 30, 25, 6, 4, 15, 3]),
        row("000200", [-666666666, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
      ],
      lines,
    );
    expect(got.get("36005000100")?.get("total")).toEqual([100, 50]);
    expect(got.get("36005000100")?.get("dominican-republic")).toEqual([25, 13]);
    expect(got.get("36005000200")?.get("total")).toEqual([null, null]);
  });

  test("countries and remainders close on the total", () => {
    const r: Read = new Map([
      ["total", [100, 50]],
      ["united-kingdom", [10, 1]],
      ["other-northern-europe", [5, 1]],
      ["hong-kong", [2, 1]],
      ["china", [15, 1]],
      ["taiwan", [3, 1]],
      ["bangladesh", [30, 1]],
      ["dominican-republic", [25, 1]],
      ["canada", [6, 1]],
      ["south-africa", [4, 1]],
    ]);
    expect(closure(r, lines)).toBe(0);
    r.set("bangladesh", [10, 1]);
    expect(closure(r, lines)).toBe(0.2);
  });

  test("sums: margins in quadrature, shares weighted", () => {
    expect(
      addEM([
        [30, 3],
        [40, 4],
      ]),
    ).toEqual([70, 5]);
    expect(
      addEM([
        [30, null],
        [40, 4],
      ]),
    ).toEqual([70, null]);
    const rows = new Map<string, Read>([
      ["a", new Map([["total", [100, 30]]])],
      ["b", new Map([["total", [50, 40]]])],
    ]);
    const up = rollUp(rows, (id) =>
      id === "a"
        ? [["n1", 1]]
        : [
            ["n1", 0.5],
            ["n2", 0.5],
          ],
    );
    expect(up.get("n1")?.get("total")).toEqual([125, 36]);
    expect(up.get("n2")?.get("total")).toEqual([25, 20]);
  });
});

test("the city read as a place", () => {
  const lines = linesOf({
    B05006_001E: { label: "Estimate!!Total:" },
    B05006_002E: { label: "Estimate!!Total:!!Americas:!!Latin America:!!Caribbean:!!Haiti" },
  });
  const got = parseApi(
    [
      ["B05006_001E", "B05006_001M", "B05006_002E", "B05006_002M", "state", "place"],
      ["3108115", "37484", "80000", "5000", "36", "51000"],
    ],
    lines,
  );
  expect(got.get("3651000")?.get("total")).toEqual([3108115, 37484]);
});
