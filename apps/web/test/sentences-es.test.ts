// The answer sentences (lib verdicts, comparisons and answer cards) in Spanish: each comes from one
// message in the page's language, lists join with Spanish rules, and English stays as it was.
import { afterEach, expect, test } from "bun:test";
import { andList } from "../src/lib/andList";
import { gapWords, nextViews, shiftWords, type TrendData } from "../src/lib/answer";
import { reasons, versusWords, peerGroup, type LaneRead, type Verdict } from "../src/lib/buildingVerdict";
import { compareLead } from "../src/lib/compareLead";
import { nightCall } from "../src/lib/nightNoise";
import { PLACE_TOPICS, countStanding, standing, versusCity, type MeasureRead } from "../src/lib/placeVerdict";
import { getLocale, overwriteGetLocale, type Locale } from "../src/paraglide/runtime.js";

const urlLocale = getLocale;
const as = (l: Locale) => overwriteGetLocale(() => l);
afterEach(() => overwriteGetLocale(urlLocale));

const read = (o: Partial<MeasureRead>): MeasureRead =>
  ({
    key: "k",
    words: PLACE_TOPICS.safety!.measures[1]!.words,
    n: 30,
    den: 10000,
    rate: 3,
    city: 1,
    ratio: 2.6,
    pct: 90,
    below: 88,
    above: 10,
    ties: 0,
    among: 196,
    side: "worse",
    ...o,
  }) as MeasureRead;

test("lists join with each language's rules", () => {
  expect(andList(["a", "b", "c"])).toBe("a, b and c");
  expect(andList(["a"])).toBe("a");
  expect(andList([])).toBe("");
  as("es");
  expect(andList(["ratas", "infracciones"])).toBe("ratas e infracciones");
  expect(andList(["a", "b", "c"])).toBe("a, b y c");
});

test("a neighborhood's verdict reads in Spanish, and the question it runs stays English", () => {
  as("es");
  const t = PLACE_TOPICS.safety!;
  expect(t.label).toBe("¿Es seguro?");
  expect(t.ask("Bushwick")).toBe("¿Es seguro Bushwick?");
  expect(t.calls.no).toBe("Menos seguro que la mayor parte de la ciudad");
  expect(t.more("Bushwick")[0]).toEqual(["¿Está subiendo el crimen en Bushwick?", "is crime going up in Bushwick"]);
  expect(versusCity(read({}))).toBe("unas 2.6 veces la tasa de tiroteos del barrio típico");
  expect(standing(read({}))).toBe("una tasa más alta que el 88% de los otros 196 barrios");
  expect(countStanding({ key: "k", words: "w", n: 1, typical: 1, pct: 100 })).toBe("más que cualquier otro barrio");
  as("en");
  expect(t.ask("Bushwick")).toBe("Is Bushwick safe?");
  expect(versusCity(read({}))).toBe("about 2.6 times the typical neighborhood's rate of shootings");
});

test("a building's verdict reads in Spanish against its block or buildings its size", () => {
  const lane = (o: Partial<LaneRead>) =>
    ({ lane: "hpdviol", n: 12, side: "worse", vs: "block", per100: 30, block100: 10, cmpHomes: 40, ...o }) as LaneRead;
  const v = (peers?: string): Verdict => ({
    call: "no",
    address: null,
    units: 24,
    years: [2022, 2023, 2024],
    blockHomes: 100,
    blockLots: 8,
    lanes: [lane({}), lane({ lane: "evict", n: 0, side: "better" })],
    ...(peers ? { peers } : {}),
  });
  as("es");
  expect(versusWords(lane({}))).toBe("unas 3 veces más que su cuadra, por vivienda");
  expect(reasons(v())).toBe(
    "más infracciones del código de vivienda por vivienda que el resto de su cuadra entre 2022 y 2024, aunque con cero desalojos.",
  );
  const peers = peerGroup({ v: 1, years: [], bands: [1, 6, 20, 50], rows: {} }, "2000010001", 24)!.words;
  expect(peers).toBe("edificios del Bronx de 20 a 49 viviendas");
  expect(reasons(v(peers))).toContain("que los edificios del Bronx de 20 a 49 viviendas entre 2022 y 2024");
  as("en");
  expect(reasons(v())).toBe(
    "more housing-code violations per home than the rest of its block in 2022–2024, though no evictions.",
  );
});

test("comparisons, trends and follow-ups read in Spanish", () => {
  as("es");
  expect(nightCall(2, 1, 90)).toBe("De noche, más ruidoso que la mayor parte de la ciudad");
  expect(compareLead(["Astoria", "Harlem"], [2450, 1980], [])).toBe(
    "La renta mediana es $2,450 en Astoria y $1,980 en Harlem.",
  );
  const trend = {
    kind: "trend",
    label: "l",
    name: "n",
    years: [2018, 2019, 2020, 2021, 2022, 2023],
    place: [1, 1, 1, 1, 1, 1],
    from: { year: 2018, value: 1 },
    to: { year: 2023, value: 1 },
    change: { pct: 0, clear: false },
    shift: { year: 2021, before: 100, after: 240, ratio: 2.4, cityRatio: 1 },
  } as TrendData;
  expect(shiftWords(trend)).toBe(
    "Desde 2021, un promedio de 240 al año, 2.4 veces el promedio anterior de 100. La ciudad en esos mismos años: 1.0 veces.",
  );
  expect(
    gapWords({
      kind: "compare",
      unit: "count",
      rows: [],
      gap: { hi: "A", lo: "B", by: 40, clear: null },
      areaWord: "",
    }),
  ).toBe("A tiene 40 más que B. Son totales, no tasas: un lugar más grande tiene más de casi todo.");
  const views = nextViews({ layers: ["rent", "boro"], lens: "amount", steps: [], sel: [] } as never, {
    placeName: "Mott Haven",
    focus: { kind: "nta", borough: "Bronx", boroughId: "2" },
  });
  expect(views.map((x) => x.label)).toEqual([
    "Dónde es mayor en Mott Haven",
    "Cómo cambió la renta en Mott Haven desde 2010",
    "Todo el Bronx",
  ]);
});
