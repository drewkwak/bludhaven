// A dataset or category name lowered to sit inside a sentence ("differ most on DOB ECB violations"),
// without lowering what must stay capitalized: agency acronyms, codes like 311 or PM2.5, and the
// proper names of places. A name written all in capitals keeps only the acronyms it knows.
const ACRONYMS = new Set(
  "NYC NYS NYPD NYCHA HPD DOB ECB DOT DEP DSNY DOHMH FDNY OATH MTA SBS DCA DCWP TLC LPC DPR DOE DOF ACS HRA DHS DCP CUNY SUNY US USPS ADA LLC ZIP BBL BIN AQI EMS HIV AIDS COVID SNAP WIC ID UHF NTA PLUTO ACRIS LIRR PATH SCA EPA FEMA HUD".split(
    " ",
  ),
);
const PROPER = new Set(
  "Manhattan Brooklyn Queens Bronx Staten Island New York Harlem Medicaid Medicare Citi English Spanish Chinese Russian Korean Haitian Creole Bengali Arabic Italian French Polish American African Asian Hispanic Latino Black Caribbean Mexican Indian Jewish".split(
    " ",
  ),
);

const lowerWord = (w: string, allCaps: boolean): string => {
  const bare = w.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, "");
  if (!bare) return w;
  if (ACRONYMS.has(bare.toUpperCase()) && (allCaps || bare === bare.toUpperCase()))
    return w.replace(bare, bare.toUpperCase());
  if (!allCaps && /\d/.test(bare) && /[A-Z]/.test(bare)) return w; // PM2.5, 3K, NO2
  if (!allCaps && bare.length > 1 && bare === bare.toUpperCase() && /\p{Lu}/u.test(bare)) return w; // an acronym we don't list
  if (!allCaps && /\p{Ll}\p{Lu}/u.test(bare)) return w; // MapPLUTO, eBike
  const title = bare.charAt(0).toUpperCase() + bare.slice(1).toLowerCase();
  if (PROPER.has(title)) return w.replace(bare, title);
  return w.toLowerCase();
};

export function lowerName(name: string): string {
  const allCaps = /\p{L}/u.test(name) && name === name.toUpperCase() && /\p{L}{4,}/u.test(name);
  return name
    .split(/(\s+|\/|-)/)
    .map((w) => (/^(\s+|\/|-)$/.test(w) ? w : lowerWord(w, allCaps)))
    .join("")
    .replace(/\bciti bike\b/gi, "Citi Bike")
    .replace(/\bsection 8\b/gi, "Section 8");
}
