// An answer asked from a Spanish page says everything in Spanish: the steps, the headline template,
// the notes, the follow-ups and the card's own labels. English answers stay word for word as before.
import { afterEach, describe, expect, test } from "bun:test";
import { DEFAULT_SEARCH, type ViewSearch } from "@bludhaven/schema";
import type { AskCatalog, AskDataset } from "../src/ask/catalog";
import { compile } from "../src/ask/compile";
import { decide, pickFit, type RunAI } from "../src/ask/decide";
import { modelLoop } from "../src/ask/loop";
import { askWords } from "../src/ask/words";
import { localAnswer, nextViews, rankHeadline } from "../src/lib/answer";
import type { EventFrame } from "../src/lib/eventFrame";
import { measureWords, unitWord } from "../src/lib/measureWords";
import { catName, isCatName } from "../src/lib/catNames";
import { overwriteGetLocale, type Locale } from "../src/paraglide/runtime.js";

const rats: AskDataset = {
  id: "rodents",
  name: "Rodent inspections",
  noun: "inspections",
  kind: "count",
  levels: ["tract", "nta"],
  years: [2010, 2024],
  categories: [
    { key: "passed", label: "Passed" },
    { key: "rats", label: "Failed for Rat Activity" },
  ],
  words: ["rats"],
};
const cat: AskCatalog = {
  version: "t",
  datasets: [rats],
  byId: new Map([[rats.id, rats]]),
  places: { tract: {}, nta: {}, borough: {} } as AskCatalog["places"],
};

const as = (l: Locale) => overwriteGetLocale(() => l);
afterEach(() => overwriteGetLocale(() => "en"));

/** A fake small model that answers with one form, then stops. */
const answering =
  (args: Record<string, unknown>): RunAI =>
  async () => ({
    choices: [
      {
        message: {
          role: "assistant",
          content: null,
          tool_calls: [{ id: "1", type: "function", function: { name: "answer", arguments: JSON.stringify(args) } }],
        },
      },
    ],
  });

describe("what a count counts", () => {
  test("English keeps its words; Spanish uses the category's own name, else the unit beside the published kind", () => {
    expect(measureWords({ unit: "requests.noise", catLabel: "Noise" }, "en")).toBe("noise requests");
    expect(measureWords({ unit: "inspections", catLabel: "Failed for Rat Activity" }, "es")).toBe(
      "inspecciones con actividad de ratas",
    );
    expect(measureWords({ unit: "inspections", catLabel: "Inspecciones aprobadas" }, "es")).toBe(
      "inspecciones aprobadas",
    );
    expect(measureWords({ unit: "inspections", catLabel: "Stoppage done" }, "es")).toBe("inspecciones (Stoppage done)");
    expect(unitWord("residential_evictions", "es")).toBe("desalojos residenciales");
    expect(unitWord("unknown_unit", "es")).toBe("unknown unit");
  });
});

test("published category names read in Spanish where the data uses a fixed set", () => {
  expect(catName("Night", "es")).toBe("Quejas de ruido de noche");
  expect(catName("Night", "en")).toBe("Night");
  expect(isCatName("Locales vacíos", "es")).toBe(true);
  expect(catName("Some publisher's own words", "es")).toBe("Some publisher's own words");
});

describe("compile", () => {
  test("English is unchanged", () => {
    const c = compile(cat, { dataset: "rodents", cat: "rats" }, "rats");
    expect(c.ok && c.headline).toBe("{value} failed for rat activity inspections in {place}, {period}.");
    expect(c.ok && c.assumptions).toEqual(["Counted per census tract, latest full year unless one is named"]);
    expect(c.ok && c.followups).toEqual(["Where in the city is it highest?"]);
  });
  test("Spanish writes its own template, notes and no follow-ups the views already offer", () => {
    const c = compile(
      cat,
      { dataset: "rodents", cat: "rats", headline: "Showing rats for the year you asked about" },
      "ratas",
      "es",
    );
    expect(c.ok && c.headline).toBe("{value} inspecciones con actividad de ratas en {place}, {period}.");
    expect(c.ok && c.assumptions).toEqual([
      "Contado por sector censal, en el último año completo, salvo que la pregunta indique otro",
    ]);
    expect(c.ok && c.followups).toEqual([]);
    const r = compile(cat, { dataset: "rodents", rank: "top" }, "ratas", "es");
    expect(r.ok && r.headline).toBe("Más inspecciones en {place}: {top}, con {topValue} ({period}).");
  });
});

test("Spanish joins two measures with e before an i sound", () => {
  const cw = askWords("es").compile;
  expect(cw.vs("quejas", "infracciones", "tract")).toStartWith("Quejas e infracciones por sector censal");
  expect(cw.followups.lineUp("desalojos", "renta mediana")).toBe(
    "¿Cómo se relacionan desalojos y renta mediana por sector censal?",
  );
});

describe("steps", () => {
  test("the decision trace and the built-in answer check follow the page", async () => {
    expect((await decide(async () => ({}), cat, "y en 2019", "layers=rodents", false, "es")).trace).toEqual([
      askWords("es").trace.followUp,
    ]);
    expect((await decide(async () => ({}), cat, "and in 2019", "layers=rodents")).trace).toEqual([
      "A follow-up, so Ask edits the current view",
    ]);
    const none: RunAI = async () => ({ answers: { fits: { choice: "none", probabilities: { none: 0.9, a0: 0.1 } } } });
    expect((await pickFit(none, "q", ["x"], "es")).trace).toEqual([
      "Ninguna respuesta incorporada sirve, así que Ask la resuelve",
    ]);
  });
  test("the model's English words are left out of a Spanish answer, and its steps are Spanish", async () => {
    const run = answering({
      dataset: "rodents",
      year: 2019,
      headline: "{value} inspections in {place} in {period}",
      message: "Showing rat inspections",
      followups: ["Only passed in Bushwick"],
    });
    const es = await modelLoop(run, cat, "y en 2019", "layers=rodents", undefined, undefined, "es");
    expect(es.compiled?.headline).toBe("{value} inspecciones en {place}, {period}.");
    expect(es.compiled?.followups).toEqual([]);
    expect(es.message).toBeUndefined();
    expect(es.trace?.at(-1)).toBe(
      "Llenó el formulario de respuesta con Inspecciones de ratas, y nuestras verificaciones lo aceptaron",
    );
    const en = await modelLoop(run, cat, "and in 2019", "layers=rodents");
    expect(en.compiled?.headline).toBe("{value} inspections in {place} in {period}");
    expect(en.message).toBe("Showing rat inspections");
  });
});

describe("the card in the browser", () => {
  const s = (p: Partial<ViewSearch> = {}): ViewSearch => ({ ...DEFAULT_SEARCH, lens: "amount", ...p });
  const ev = {
    fullYears: [2019, 2020],
    categories: [
      { key: "passed", label: "Passed", total: 9 },
      { key: "rats", label: "Failed for Rat Activity", total: 3 },
    ],
  } as unknown as EventFrame;
  test("follow-up views name a category in the page's language", () => {
    as("es");
    expect(
      nextViews(s({ layers: ["rodents", "boro"], from: 2019 }), { ev, placeName: "Bushwick" }).map((v) => v.label),
    ).toContain("Solo inspecciones aprobadas en Bushwick");
    as("en");
    expect(
      nextViews(s({ layers: ["rodents", "boro"], from: 2019 }), { ev, placeName: "Bushwick" }).map((v) => v.label),
    ).toContain("Only passed in Bushwick");
  });
  test("headline templates made in the browser follow the page", () => {
    expect(rankHeadline("{place}", "top")).toBe("Highest {measure} in {place}: {top}, at {topValue} ({period}).");
    as("es");
    expect(rankHeadline("{place}", "bottom")).toBe(
      "Valor más bajo de {measure} en {place}: {bottom}, con {bottomValue} ({period}).",
    );
    const prev = {
      search: {},
      headline: "",
      assumptions: [],
      followups: [],
      how: { route: "decision" as const, models: [], cost: 0, ms: 0 },
    };
    expect(localAnswer(prev, "x", s({ layers: ["rodents", "boro"] })).headline).toBe(
      "{value} {measure} en {place}, {period}.",
    );
  });
});
