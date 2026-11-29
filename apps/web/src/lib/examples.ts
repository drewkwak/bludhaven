// The examples under the command line (features/search/Examples): one working example per kind of input.
export interface Example {
  group: string;
  q: string;
  opens: string;
}

/** Every example must land somewhere useful on a server with only the core datasets (test/firstRun). */
export const EXAMPLES: Example[] = [
  { group: "Addresses", q: "475 Tompkins Ave, Brooklyn", opens: "The building: owner, violations, permits, sales" },
  { group: "", q: "is 475 Tompkins Ave a good building to rent in?", opens: "The building, read against its block" },
  { group: "Sunlight", q: "how much sun does 475 Tompkins Ave get?", opens: "Hours of direct sun on each floor, winter and summer" },
  { group: "", q: "is anything being built near 475 Tompkins Ave?", opens: "New buildings approved nearby, and the sun they'd take" },
  { group: "Places", q: "Astoria", opens: "The neighborhood: rent, change, every dataset" },
  { group: "", q: "11216", opens: "The ZIP code page" },
  { group: "Questions", q: "rats in Bushwick", opens: "Mapped by tract, ranked, with the records behind it" },
  { group: "", q: "evictions in the Bronx", opens: "Where they are, and how 2025 compares" },
  { group: "Compare", q: "Williamsburg vs Bushwick", opens: "Side by side on every dataset we rank" },
];

export const EXAMPLES_ID = "bh-examples";
