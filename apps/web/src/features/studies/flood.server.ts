// Flood stories: a neighborhood's buildings under a rising storm tide and under heavy rain, simulated from
// public data. The grid and building list are built offline (scripts and notes in the project files,
// studies/greenpoint-flood) and ship as one compact file; the words are written up by hand from it.
import type { FloodPayload } from "./floodSim";
import greenpoint from "./flood/greenpoint.json";

export type FloodStudy = {
  kind: "flood";
  slug: string;
  approved: boolean;
  kicker: string;
  place: string;
  /** Homes in buildings a 100-year storm tide reaches today, rounded for display. */
  figure: string;
  figureNote: string;
  title: string;
  lede: string;
  data: FloodPayload;
  /** Map labels, in grid metres from the south-west corner. */
  labels: { x: number; y: number; text: string; water?: boolean }[];
  /** How likely each storm is, in plain words. */
  likely: { title: string; body: string[] };
  sewer: { title: string; body: string };
  blocks: { title: string; body: string; rows: { where: string; means: string; todo: string }[] };
  sure: string;
  notShown: string;
  method: string[];
  datasets: { name: string; id: string }[];
  date: string;
};

export const FLOOD_STUDIES: FloodStudy[] = [
  {
    kind: "flood",
    slug: "greenpoint-flood",
    approved: false,
    kicker: "Simulation · Greenpoint, Brooklyn",
    place: "Greenpoint",
    figure: "3,800",
    figureNote: "homes in buildings a 100-year storm tide reaches today, of 25,900",
    title:
      "A 100-year storm tide would reach the buildings of 3,800 Greenpoint homes today. With the seas expected by the 2050s, 9,700.",
    lede: "We raised the water around Greenpoint a foot at a time over the ground height the city measured at every building, letting it in only where it can flow from the East River and Newtown Creek. Drag the water up, or switch to rain, and click any building to see when the water reaches it.",
    data: greenpoint as FloodPayload,
    labels: [
      { x: 200, y: 1560, text: "East River", water: true },
      { x: 1780, y: 2390, text: "Newtown Creek", water: true },
      { x: 1914, y: 943, text: "McGolrick Park" },
      { x: 1222, y: 499, text: "McCarren Park" },
      { x: 1813, y: 2120, text: "Wastewater plant" },
      { x: 2783, y: 222, text: "East Williamsburg" },
      { x: 1349, y: 2663, text: "Long Island City" },
    ],
    likely: {
      title: "How likely is it",
      body: [
        "A storm tide is a storm's surge on top of the normal tide, and New York has had them: Sandy pushed the water to about 11.3 feet at the Battery in 2012, past the 100-year mark on the slider. Donna in 1960 and the December 1992 nor'easter came within a few feet.",
        "The 100-year storm tide has about a 1% chance in any year. That sounds small, but over a 30-year stretch it comes to about 1 in 4, and FEMA treats a 100-year zone as high risk for that reason.",
        "The higher marks are not more likely today; they are the same 1-in-100 storm on seas that are rising. As the sea comes up, an ordinary storm does what only a rare one does now. That, more than bigger storms, is how flood risk here grows.",
        "Rain floods far more often than the sea. A downpour of about 2 inches an hour, the city's moderate map, comes roughly once a decade, and Ida brought 3.15 inches in an hour in 2021. For a basement home, rain is the likelier flood.",
      ],
    },
    sewer: {
      title: "Where the water comes from",
      body: "Greenpoint drains to the Newtown Creek treatment plant through combined sewers, which carry rain and sewage in the same pipe. When rain outpaces them, the overflow pipes marked on the map release the mix into the East River and the creek. Newtown Creek has been a Superfund site since 2010, so in a storm tide the water that comes ashore by the creek is creek water.",
    },
    blocks: {
      title: "What it means on your block",
      body: "The water finds the same places first in every storm. Where you live decides which kind of flood to plan for.",
      rows: [
        {
          where: "A basement or garden apartment",
          means:
            "Below-ground rooms take water first, and fast: rain pooling in the street or a storm tide pours in through doors, windows and stairs below the sidewalk. Most of the people Ida killed in the city in 2021 died in basement homes. About half of Greenpoint's surveyed buildings have a door or window below ground.",
          todo: "Ask the landlord about past floods: since June 2023 a New York lease must say whether the home is in a flood zone and has flooded. Renters insurance does not cover flood; contents cover from the federal flood program costs little outside the 100-year zone. Sign up for Notify NYC flash-flood alerts and know a way out that does not go down.",
        },
        {
          where: "The low streets by the creek and the old industrial edge",
          means:
            "The lowest ground is along Newtown Creek and the north and east waterfront, where most state cleanup sites are too. A 100-year storm tide reaches buildings here today, and the 2050s storm spreads several blocks inland.",
          todo: "Check when the water reaches your building on the map. Keep anything you cannot lose off the floor and out of storage cages below ground. If water comes in, stay out of it: by the creek it can carry sewage and whatever was on the ground.",
        },
        {
          where: "A new tower on the waterfront",
          means:
            "Buildings from after the 2005 rezoning were built under flood rules, with homes raised above the design flood. Their lobbies, garages and mechanical rooms sit lower and can still take water, which can cut power, heat and elevators for days.",
          todo: "Ask where the boilers and electrical rooms are and whether the building has flood barriers. Keep a few days of water, medicine and a charged battery if you live high up.",
        },
        {
          where: "Higher ground, inland",
          means:
            "Most of Greenpoint stands 15 to 40 feet above the sea, and no storm tide in this simulation reaches it even in 2100. The risk there is rain: in a heavy downpour the city's map shows water pooling in a few low streets.",
          todo: "Switch the map to rain to see the pooling streets. Clear the drain outside your door before a storm, and report a blocked catch basin to 311.",
        },
      ],
    },
    sure: "The simulation agrees with FEMA's flood map: at FEMA's 100-year flood level for Greenpoint, 10 feet, it reaches buildings with about 3,800 homes; FEMA's 100-year zone holds about 4,800. Sandy peaked at 11.3 feet at the Battery in 2012, but the mapped Sandy flooding in Greenpoint stayed at the water's edge, because bulkheads and raised waterfront held most of it back. This model has no walls, so read the higher levels as an upper bound.",
    notShown:
      "No sea walls, bulkheads, pumps or drains, no waves and no storm length. Ground heights are taken at the lowest point next to each building, which can be a stairwell, so a building can read lower than its street. A below-ground space is not the same as a basement apartment: the survey saw a door or window below the sidewalk, not who lives there. 264 lots with about 5,500 homes, most of them towers built after the survey, have their ground height estimated from their neighbors and no first floor.",
    method: [
      "Ground: the city's Building Elevation and Subgrade survey measured the lowest ground next to 4,878 Greenpoint buildings, their first floor, and whether they have a below-ground space, in feet above sea level (NAVD88). Each 20-metre cell takes its ground height from the six nearest buildings.",
      "Water: it enters from the East River and Newtown Creek and spreads cell to cell, rising over any lower ground in its way (a priority flood), so a low spot behind higher ground stays dry until the water spills over.",
      "A building is reached when the water passes its lowest ground; its first floor when the water passes that floor. Homes are PLUTO's residential units.",
      "Marks on the slider: an ordinary high tide (mean higher high water at the Battery, NOAA); FEMA's 100-year flood level for Greenpoint, 10 feet; the same storm with 30 inches and 75 inches more sea, the high estimates of the New York City Panel on Climate Change for the 2050s and 2100.",
      "Rain: the Department of Environmental Protection's stormwater flood maps (2024) for 2.13 inches an hour today and with 2050 seas, and 3.66 inches an hour with 2080 seas. The 1.77-inch map is stored in a format we cannot read, so it is left out.",
    ],
    datasets: [
      { name: "Building Elevation and Subgrade", id: "bsin-59hv" },
      { name: "Stormwater Flood Maps", id: "9i7c-xyvv" },
      { name: "Sandy Inundation Zone", id: "5xsi-dfpx" },
      { name: "Citywide Outfalls", id: "8rjn-kpsh" },
      { name: "State remediation sites", id: "c6ci-rzpg" },
      { name: "E-designations", id: "hxm3-23vy" },
      { name: "Subway entrances", id: "i9wp-a4ja" },
      { name: "PLUTO", id: "64uk-42ks" },
    ],
    date: "2026-11-30",
  },
];
