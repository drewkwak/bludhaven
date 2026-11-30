// The examples under the command line (features/search/Examples): one working example per kind of input.
export interface Example {
  group: string;
  q: string;
  opens: string;
  /** Shown only once this dataset is published. */
  needs?: string;
}

/** Every example must land somewhere useful on a server with only the core datasets (test/firstRun). */
export const EXAMPLES: Example[] = [
  { group: "Addresses", q: "350 5th Ave, Manhattan", opens: "The building: owner, violations, permits, sales" },
  { group: "", q: "is 1 Stuyvesant Oval a good building to rent in?", opens: "The building, read against its block" },
  { group: "Sunlight", q: "how much sun does 1 Stuyvesant Oval get?", opens: "Hours of direct sun on each floor, winter and summer" },
  { group: "", q: "is anything being built near 350 5th Ave?", opens: "New buildings approved nearby, and the sun they'd take" },
  { group: "Places", q: "Astoria", opens: "The neighborhood: rent, change, every dataset" },
  { group: "", q: "10001", opens: "The ZIP code page" },
  { group: "Questions", q: "rats in Bushwick", opens: "Mapped by tract, ranked, with the records behind it" },
  { group: "", q: "evictions in the Bronx", opens: "Where they are, and how 2025 compares" },
  { group: "Compare", q: "Williamsburg vs Bushwick", opens: "Side by side on every dataset we rank" },
  { group: "Free help", q: "free food near Grand Central", opens: "Food pantries and soup kitchens, open now or next", needs: "help" },
];

export const EXAMPLES_ID = "bh-examples";
