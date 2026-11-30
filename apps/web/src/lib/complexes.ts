// Big residential complexes known by a name the city's name files don't carry: Lefrak City is filed as
// "1 Lefrak City Plaza", an office lot; Spring Creek Towers is the 2018 name of Starrett City, whose
// city name files point at its management office and power plant. Each name opens the complex's
// largest residential lot, checked on the building pages (home report audit, Nov 30).
export const COMPLEXES: readonly { names: readonly string[]; bbl: string }[] = [
  // 98-30 57th Avenue, Corona: one of Lefrak City's towers (237 homes, nearly all rent-stabilized).
  { names: ["Lefrak City", "LeFrak City", "Lefrak City Apartments"], bbl: "4019180070" },
  // 1310 Pennsylvania Avenue (1,168 homes), Spring Creek-Starrett City.
  { names: ["Spring Creek Towers", "Starrett City", "Starrett City Apartments"], bbl: "3044520001" },
  // 59-55 47th Avenue, Woodside.
  { names: ["Big Six Towers", "Big 6 Towers"], bbl: "4023140001" },
];
