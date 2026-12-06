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
  expect(compareLead(["Astoria", "Harlem"], [2450, 1980], [], () => "")).toBe(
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

test("open hours, help guidance and the cheapest month read in Spanish", async () => {
  const { stateText } = await import("../src/lib/restrooms");
  const { helpText } = await import("../src/lib/help");
  const { WAYS } = await import("../src/lib/helpWays");
  const { seasonHeadline } = await import("../src/lib/rentSeasons");
  const { span } = await import("../src/lib/asp");
  const at = { dow: 2, min: 600, month: 6, date: 9, dim: 30 };
  as("es");
  expect(stateText({ s: "closed", opens: { dow: 4, min: 510 } } as never, at as never)).toBe("Cerrado ahora · abre el jue a las 8:30 AM");
  expect(helpText({ s: "always" } as never, at as never)).toBe("Abierto 24 horas");
  expect(span(480, 720)).toBe("8 AM–12 PM");
  expect(WAYS.legal!.title).toBe("Abogados gratis");
  expect(seasonHeadline({ where: "Astoria", lo: "Feb", gap: -5, from: "place" })).toBe(
    "Febrero es el mes más barato para rentar en Astoria: las rentas anunciadas en enero y febrero son cerca de un 5% más bajas que en julio y agosto.",
  );
  as("en");
  expect(span(480, 720)).toBe("8 AM–noon");
  expect(stateText({ s: "closed", opens: { dow: 4, min: 510 } } as never, at as never)).toBe("Closed now · opens Thu 8:30 AM");
});

test("measure comparisons and standouts read in Spanish", async () => {
  const { vsCity, moved } = await import("../src/lib/measures");
  const { standoutSentence } = await import("../src/lib/standouts");
  const s = { label: "Rodent inspections: failed", dir: 1, rank: 2, of: 197, ratio: 3.4, pct: 97, borough: "Bronx" };
  as("es");
  expect(vsCity(2.34, 1)).toBe("2.3× la ciudad");
  expect(moved([100, 150])).toBe("subió alrededor de un 50%");
  expect(standoutSentence(s as never, "nta")).toBe("La segunda tasa más alta de rodent inspections (failed) entre los 197 barrios del Bronx, 3.4 veces la del condado.");
  as("en");
  expect(standoutSentence(s as never, "nta")).toBe("The second highest rate of rodent inspections (failed) of the Bronx's 197 neighborhoods, 3.4 times the borough's.");
});

test("correlation words, renter facts and Ask card text read in Spanish", async () => {
  const { corrWords } = await import("../src/lib/join");
  const { RENTER_FACTS } = await import("../src/lib/placeFacts");
  const { m } = await import("../src/paraglide/messages.js");
  as("es");
  expect(corrWords(0.42)).toBe("positiva moderada, 0.42");
  expect(corrWords(-0.05)).toBe("sin relación clara, −0.05");
  expect(RENTER_FACTS.map((f) => f.words)).toContain("infracciones del código de vivienda");
  expect(m.tpl_ask_earlier({ count: 1, n: "1" })).toBe("1 pregunta anterior");
  expect(m.tpl_ask_pool_left({ count: 3, n: "3" })).toBe("Quedan 3 preguntas");
  expect(m.tpl_blk_area_many({ level: "nta" })).toBe("barrios");
  as("en");
  expect(corrWords(-0.72)).toBe("very strong negative, −0.72");
  expect(RENTER_FACTS[0]!.words).toBe("serious crimes reported");
  expect(m.tpl_ask_earlier({ count: 1, n: "1" })).toBe("1 earlier question");
  expect(m.tpl_ask_earlier({ count: 4, n: "4" })).toBe("4 earlier questions");
  expect(m.tpl_blk_split({ a: "near nycha", b: "away", diff: "$120", dir: "lower" })).toBe("The typical tract near nycha is $120 lower than away.");
});

test("map labels, follow-up notes, profile standings and holidays read in Spanish", async () => {
  const { whereLabel } = await import("../src/lib/sets");
  const { suspendedOn } = await import("../src/lib/asp");
  const { standingWords, typicalWords } = await import("../src/lib/profile");
  const { jobKind } = await import("../src/lib/projects");
  const { GROUPS } = await import("../src/lib/people");
  const where = (cmp: string, dataset = "rent") => whereLabel({ kind: "where", dataset, cmp } as never, "Evictions");
  as("es");
  expect(where("top")).toBe("donde la renta subió más");
  expect(where("none", "evictions")).toBe("sin evictions");
  expect(suspendedOn("2026-12-25")).toBe("Navidad");
  expect(suspendedOn("2026-03-20")).toBe("Eid al-Fitr");
  expect(standingWords({ pct: 80.4, byRate: true } as never, "nta")).toBe("Más que el 80% de los barrios, por vivienda");
  expect(typicalWords({ typical: 4.56, byRate: true } as never, "tract")).toBe("Sector censal típico: 4.6 por cada 1,000 viviendas");
  expect(jobKind("NB").label).toBe("Edificio nuevo");
  expect(GROUPS[0]!.label).toBe("Hispano o latino");
  as("en");
  expect(where("top")).toBe("where rent rose the most");
  expect(suspendedOn("2026-12-25")).toBe("Christmas Day");
  expect(standingWords({ pct: 99.7, byRate: false } as never, "zip")).toBe("More than any other ZIP");
});

test("published category names read in the page's language", async () => {
  const { catName } = await import("../src/lib/catNames");
  const { lowerName } = await import("../src/lib/lowerName");
  as("es");
  expect(lowerName(catName("Noise"))).toBe("quejas por ruido");
  expect(catName("Failed for Rat Activity")).toBe("Inspecciones con actividad de ratas");
  expect(catName("Some new type")).toBe("Some new type");
  as("en");
  expect(catName("Noise")).toBe("Noise");
});

test("a rent change against the city's reads in one language", async () => {
  const { versusCity } = await import("../src/lib/rentChange");
  as("es");
  expect(versusCity(27.4, 19.8)).toBe("más que la del sector censal típico de la ciudad (+19.8%)");
  as("en");
  expect(versusCity(27.4, 19.8)).toBe("more than the city's typical tract (+19.8%)");
  expect(versusCity(-3, 5)).toBe("while the city's typical tract rose 5.0%");
});
