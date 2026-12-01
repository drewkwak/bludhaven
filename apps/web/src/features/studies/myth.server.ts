// Myth checks: what people say about a place, held up against the public records one claim at a time,
// then what it means for someone renting there, block by block. Written up by hand from the analysis in
// the project files (studies/greenpoint-toxic); only derived figures live here.

export type Verdict = "myth" | "mostly myth" | "partly true" | "true";

export type MythStudy = {
  kind: "myth";
  slug: string;
  approved: boolean;
  /** A scrolling, interactive map story placed under the headline (HeatStory for "heat"). */
  explore?: "heat";
  /** The page's crumb; "Myth check" when left out. */
  crumb?: string;
  kicker: string;
  /** The display figure and what it counts. */
  figure: string;
  figureNote: string;
  title: string;
  lede: string;
  claims: {
    claim: string;
    verdict: Verdict;
    answer: string;
    evidence: string;
    see?: { href: string; label: string };
  }[];
  /** The place against every other neighborhood: its value, the typical one, and its rank (1 = most). */
  measures: {
    title: string;
    body: string;
    /** Head of the first column; "Measure" when left out. */
    rowHead?: string;
    /** Column heads for the three figures; "Here", "Typical" and "Rank" when left out. */
    cols?: [string, string, string];
    /** extra, when given, fills the third column in place of the rank. */
    rows: { label: string; place: number; typical: number; unit: string; rank?: number; of?: number; extra?: string; note: string }[];
  };
  /** A link under the lede and in Next, such as the address lookup. */
  lookup?: { href: string; label: string };
  /** What it means where you live: who it applies to, what it means, and what to do. */
  blocks: { title: string; body: string; rows: { where: string; share: string; means: string; todo: string; see?: { href: string; label: string } }[] };
  history?: { title: string; rows: { when: string; what: string }[] };
  sure: string;
  notShown: string;
  method: string[];
  sources: { name: string; note: string }[];
  date: string;
};

export const MYTH_STUDIES: MythStudy[] = [
  {
    kind: "myth",
    slug: "is-greenpoint-toxic",
    approved: true,
    kicker: "Study · Greenpoint, Brooklyn · Records to 2025",
    figure: "31%",
    figureNote: "of Greenpoint homes stand on lots the city flagged for past pollution, the most in New York",
    title:
      "Greenpoint's ground is polluted in places. Its tap water isn't, and most of its newer buildings were cleaned up before anyone moved in.",
    lede: "The landfill story is mostly a myth, and the tap water is the same as everyone else's. The oil spill, the solvent plume and the creek are real, and they matter most to people in ground-floor and basement apartments on a few blocks near Kingsland Avenue and the creek. The water risk most renters should plan for is flooding: one Greenpoint home in five is in the flood zone, five times the city's share.",
    claims: [
      {
        claim: "It was built on a landfill.",
        verdict: "mostly myth",
        answer:
          "Greenpoint was never a garbage dump. Its edges were made land: from the 1850s builders leveled a sandy bluff and filled the salt marsh and the shoreline west of West Street, as they did along most of the city's waterfront. What makes the ground dirty is what came after, about 150 years of industry: by 1875 some fifty oil refineries lined Newtown Creek and the East River, with foundries, chemical works, glass and paint factories behind them.",
        evidence: "City planning's 2005 environmental review of the rezoning (history and geology chapter).",
      },
      {
        claim: "The tap water is toxic.",
        verdict: "myth",
        answer:
          "Greenpoint drinks the same upstate reservoir water as the rest of the city. The polluted groundwater under parts of the neighborhood isn't anyone's drinking water. 311 calls about drinking water in Greenpoint run at 0.14 a year per 1,000 homes, nearly twice the city's typical 0.08 and 34th of 197 neighborhoods, but that is 11 calls in three years. In an old building, the pipes inside are the thing to check, as anywhere.",
        evidence: "311 Drinking Water requests, 2023 to 2025, per home.",
      },
      {
        claim: "The ground underneath is contaminated.",
        verdict: "true",
        answer:
          "In places, yes. Under the east side lies one of the country's largest oil spills, estimated at 17 to 30 million gallons from the old refineries; more than 13 million gallons have been pumped out since the cleanup began and it is still running. A second plume of dry-cleaning and metal-working solvents (PCE and TCE) spreads from around Meeker Avenue, and the EPA made it a Superfund site in 2022. ZIP code 11222 has 63 state cleanup sites, second only to Long Island City's 11101, and 6 of the 49 sites in the city the state ranks a significant threat to health.",
        evidence: "NYS DEC remediation sites; ExxonMobil's 2026 progress report to DEC; EPA.",
      },
      {
        claim: "The creek is toxic.",
        verdict: "true",
        answer:
          "Newtown Creek has been a federal Superfund site since 2010, for PCBs, metals, pesticides and oil in its bottom mud, and ten sewer overflow pipes empty into it when it rains. After rain, 83% of the city's summer samples at its worst station are over the safe-swimming limit for bacteria; on dry days, a quarter. At the bottom, oxygen falls below what fish need in 41% of summer samples, the worst of the 55 harbor stations that measure it. Don't swim in it or eat what you catch there. Living near it is a different question: the mud stays in the creek.",
        evidence: "DEP Harbor Water Quality, May to October 2021 to 2025; DEP outfalls; EPA.",
      },
      {
        claim: "The air is bad.",
        verdict: "partly true",
        answer:
          "Somewhat worse than typical, from traffic more than factories. Fine particles in Greenpoint and Williamsburg average 7.2 micrograms per cubic meter, against a city median of 6.5 (8th of 59 districts, under the federal limit of 9). Soot from diesel trucks is 3rd highest in the city. Greenpoint files about three times the typical number of 311 air complaints, mostly odors. But adult asthma emergency visits are below the city median: 119th of 188 neighborhoods.",
        evidence: "NYC Community Air Survey 2025; 311 Air Quality requests; Environment and Health Data Portal.",
      },
      {
        claim: "The water level makes it dangerous.",
        verdict: "partly true",
        answer:
          "Not the groundwater, which nobody drinks: the floods. 19% of Greenpoint's homes are inside FEMA's 100-year flood zone, against 4% of the city's. Along the creek, flood water can carry overflow sewage. If you rent a basement or ground floor near the water, this is the risk to plan for.",
        evidence: "FEMA flood hazard map, homes from PLUTO.",
        see: { href: "/s/greenpoint-flood", label: "Watch the water rise, building by building" },
      },
    ],
    measures: {
      title: "Greenpoint against 197 neighborhoods",
      body: "Each row is Greenpoint's figure, the typical (median) neighborhood's, and where Greenpoint ranks, 1 being the most. Complaints are a year's average from 2023 to 2025 per 1,000 homes, in neighborhoods with at least 2,000 homes.",
      rows: [
        {
          label: "Homes on lots flagged for hazardous materials",
          place: 30.8,
          typical: 0.6,
          unit: "%",
          rank: 1,
          of: 197,
          note: "95% of them in buildings built after 2005",
        },
        {
          label: "Homes in the 100-year flood zone",
          place: 18.6,
          typical: 3.7,
          unit: "%",
          note: "Typical here is the citywide share",
        },
        {
          label: "311 hazardous materials complaints",
          place: 1.88,
          typical: 0.45,
          unit: "",
          rank: 3,
          of: 197,
          note: "Spills, fumes, drums",
        },
        {
          label: "311 industrial waste complaints",
          place: 0.71,
          typical: 0.2,
          unit: "",
          rank: 5,
          of: 197,
          note: "",
        },
        {
          label: "311 air quality complaints",
          place: 5.29,
          typical: 1.59,
          unit: "",
          rank: 6,
          of: 197,
          note: "Mostly odors",
        },
        {
          label: "311 harbor and pond water complaints",
          place: 0.77,
          typical: 0.3,
          unit: "",
          rank: 6,
          of: 197,
          note: "Sheens and smells on the creek",
        },
        {
          label: "311 drinking water complaints",
          place: 0.14,
          typical: 0.08,
          unit: "",
          rank: 34,
          of: 197,
          note: "In the top fifth, but only 11 calls in three years",
        },
        {
          label: "311 indoor air complaints",
          place: 2.32,
          typical: 1.88,
          unit: "",
          rank: 71,
          of: 197,
          note: "About typical",
        },
      ],
    },
    blocks: {
      title: "What it means on your block",
      body: "The pollution isn't spread evenly. Where you live, and which floor, decides how much of it is your business. Shares are of Greenpoint's 26,000 homes.",
      rows: [
        {
          where: "A newer building on a former factory or waterfront lot",
          share: "About 3 in 10 homes",
          means:
            "The lot carries an (E) designation for hazardous materials, so the city's Office of Environmental Remediation had to approve a cleanup plan before the building could get permits, and a finished cleanup before people moved in. This is the cleanest ground in Greenpoint precisely because it was checked.",
          todo: "Ask the landlord for OER's Notice of Satisfaction for the lot; it is a public record.",
        },
        {
          where: "Near Meeker Avenue, east of McGuinness and along Kingsland Avenue",
          share: "The solvent plume area",
          means:
            "Solvent vapors from the groundwater can seep through cracks into basements and ground floors. The EPA has sampled about three dozen buildings and plans fans under slabs (sub-slab depressurization) for up to 100. Upper floors are much less exposed.",
          todo: "Ask whether the building has been sampled by the EPA or the state, or has a vapor system. The sampling costs the owner nothing.",
        },
        {
          where: "Within two blocks of an open state cleanup site",
          share: "About 1 in 4 homes",
          means:
            "Most of the risk at these sites is to people digging, not living, nearby. Many are former dry cleaners, foundries and plating shops on the east side, plus the oil spill around Kingsland Avenue and the creek.",
          todo: "Look up the site on the state's DECinfo Locator map to see what was found and what's being done.",
        },
        {
          where: "A basement or ground floor near the creek or the East River",
          share: "About 1 in 5 homes in the flood zone",
          means:
            "This is the risk most likely to reach you: water in the apartment, and near the creek, sewage in the water.",
          todo: "New York law requires landlords to tell you in the lease whether the apartment is in a flood zone and has flooded before. Renters' insurance doesn't cover floods; contents flood insurance is separate.",
        },
        {
          where: "An old row house or walk-up",
          share: "Most of the west side",
          means:
            "The more common exposure is lead paint, not industry. Greenpoint had the 11th highest rate of young children with elevated blood lead of 188 neighborhoods (2011 to 2015), and files the 4th most lead complaints per home.",
          todo: "If a child under 6 lives with you, the landlord must inspect for lead paint every year. Call 311 if they don't.",
        },
      ],
    },
    history: {
      title: "How it got this way",
      rows: [
        {
          when: "1855 to 1868",
          what: "The shoreline west of West Street is filled in; the salt marsh to the northeast follows.",
        },
        { when: "1875", what: "About fifty oil refineries operate along Newtown Creek and the East River." },
        {
          when: "1978",
          what: "A Coast Guard patrol spots oil seeping into the creek, the first sign of the spill underground.",
        },
        {
          when: "2005",
          what: "The waterfront is rezoned for housing; hundreds of lots get (E) designations requiring cleanup before building.",
        },
        { when: "2010", what: "Newtown Creek becomes a federal Superfund site." },
        { when: "2022", what: "The Meeker Avenue solvent plume is added to the Superfund list." },
        {
          when: "2024",
          what: "The EPA settles on vapor systems for buildings over the plume; the oil cleanup is still pumping.",
        },
      ],
    },
    sure: "Each claim is checked against a record kept for another purpose, so none of them is built to make Greenpoint look bad or good. The flagged-lot figure comes from the city's own list of (E) designations matched to every tax lot.",
    notShown:
      "None of this measures what anyone breathed or drank. 311 counts what people noticed and called about, and a few active callers can raise a neighborhood's rate. The (E) list says a lot needed checking, not that it is dirty today. The plume and spill outlines are approximate; the agencies' own maps are the authority. Child blood lead figures are from 2011 to 2015, the latest by neighborhood.",
    method: [
      "Homes are residential units from the city's tax-lot file (PLUTO), placed in 2020 neighborhoods (NTAs) by each lot's location. Neighborhoods with fewer than 2,000 homes are left out of the rankings.",
      "311 requests from 2023 to 2025 are counted by type and neighborhood and divided by homes. The air complaint type includes odors; harbor water is the Water Quality type.",
      "(E) designations come from City Planning's list, matched to tax lots. A lot counts as flagged for hazardous materials when its designation includes the hazardous materials requirement. 95% of the homes on these lots are in buildings built in 2006 or later, after the 2005 rezoning, when the cleanup had to be signed off before people moved in.",
      "State cleanup sites are every site in the state's remediation database by ZIP code, across all programs (State Superfund, Brownfield Cleanup, Voluntary Cleanup, Environmental Restoration and spill sites). Open sites are those listed as active, potential, or class 2 or 4. Two blocks is 660 feet from the site's point.",
      "Harbor water is DEP's summer sampling (May to October, 2021 to 2025). The bacteria limit is 130 enterococci per 100 ml, the federal beach standard for a single sample; low oxygen is under 3 milligrams per liter at the bottom.",
      "Air is the NYC Community Air Survey's 2025 annual average by community district. Flood zone is FEMA's 1% annual chance area.",
    ],
    sources: [
      {
        name: "NYC Open Data",
        note: "311 Service Requests (erm2-nwe9), E-Designations (hxm3-23vy), PLUTO (64uk-42ks), Harbor Water Quality (5uug-f49n), Citywide Outfalls (8rjn-kpsh).",
      },
      { name: "New York State Open Data", note: "Environmental Remediation Sites (c6ci-rzpg)." },
      {
        name: "NYC Environment and Health Data Portal",
        note: "Fine particles, black carbon and nitrogen dioxide by community district; asthma emergency visits and child blood lead by neighborhood.",
      },
      { name: "FEMA National Flood Hazard Layer", note: "1% annual chance flood zone, New York City." },
      {
        name: "US EPA and NYS DEC",
        note: "Newtown Creek (listed 2010) and Meeker Avenue Plume (listed 2022) site records; ExxonMobil's 2026 Greenpoint remediation progress report.",
      },
    ],
    date: "2026-11-30",
  },
];
