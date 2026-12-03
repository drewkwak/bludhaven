// Text built from published English (standout measure labels, catalog licences and dates) reads in
// the page's language, and English stays as it was.
import { afterEach, expect, test } from "bun:test";
import { freshText, licenceText } from "../src/lib/freshness";
import { measureWords } from "../src/lib/standouts";
import { getLocale, overwriteGetLocale, type Locale } from "../src/paraglide/runtime.js";

const urlLocale = getLocale;
const as = (l: Locale) => overwriteGetLocale(() => l);
afterEach(() => overwriteGetLocale(urlLocale));
const NOW = Date.parse("2026-11-30T18:00:00Z");

test("a standout's measure names its dataset and category in Spanish", () => {
  as("en");
  expect(measureWords("NYPD arrests: felony", "arrests.felony")).toBe("NYPD arrests (felony)");
  as("es");
  expect(measureWords("NYPD arrests: felony", "arrests.felony")).toBe("arrestos del NYPD (delitos graves)");
  expect(measureWords("Rodent inspections", "rodents")).toBe("inspecciones de ratas");
});

test("catalog licence and freshness lines follow the page's language", () => {
  as("en");
  expect(licenceText("NYC Open Data, attribution requested")).toBe("NYC Open Data, attribution requested");
  expect(freshText("2026-11-30T12:00:00Z", "2019-04-30T12:00:00Z", NOW).text).toBe(
    "not updated by the city since Apr 2019 · refreshed Nov 30",
  );
  as("es");
  expect(licenceText("NY Open Data, attribution requested")).toBe("NY Open Data, se pide citar la fuente");
  expect(licenceText("MTA data feed terms")).toBe("MTA data feed terms");
  expect(freshText("2026-11-30T12:00:00Z", "2026-11-22T15:00:00Z", NOW).text).toMatch(
    /^última actualización de la ciudad: 22 nov.* · actualizado aquí el 30 nov/,
  );
});

test("business pages and street overlays read in Spanish", async () => {
  const { scoreBand } = await import("../src/features/business/words");
  const { streetAlone } = await import("../src/lib/overlays");
  as("en");
  expect(scoreBand(30)).toBe("a C score");
  expect(streetAlone(["asp", "boro"])).toBe("street cleaning");
  as("es");
  expect(scoreBand(9)).toBe("nivel A");
  expect(streetAlone(["asp", "restrooms", "boro"])).toBe("limpieza de calles + baños públicos");
});

test("free help, camera distances and inspection types read in Spanish", async () => {
  const { helpKind, helpNote, helpWord } = await import("../src/lib/helpWords");
  const { awayShort, awayText } = await import("../src/lib/trafficAway");
  const { inspectionWords } = await import("../src/features/business/words");
  as("en");
  expect(helpKind("food")).toBe("Food");
  expect(awayText(260)).toBe("260 m away, about 3 min on foot");
  expect(inspectionWords("Cycle Inspection / Initial Inspection")).toBe("Cycle inspection, initial inspection");
  as("es");
  expect(helpKind("legal")).toBe("Ayuda legal");
  expect(helpWord("SNAP center")).toBe("Centro de SNAP");
  expect(helpNote("Pets welcome. Something the city wrote")).toBe("Se admiten mascotas. Something the city wrote");
  expect(awayText(260)).toBe("a 260 m, unos 3 min a pie");
  expect(awayShort(1200)).toBe("a 1.2 km");
  expect(inspectionWords("Cycle Inspection / Re-inspection")).toBe("Inspección de ciclo, reinspección");
  expect(inspectionWords("Something New / Re-inspection")).toBe("Something new, re-inspection");
});
