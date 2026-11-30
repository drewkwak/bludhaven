// Flood stories: a neighborhood's buildings under a rising storm tide and under heavy rain, simulated from
// public data. The grid and building list are built offline (scripts and notes in the project files,
// studies/greenpoint-flood) and ship as one static file per place under public/flood, which the page
// fetches; the words are written up by hand from it.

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
  /** The simulation file, served from the app's static assets. */
  src: string;
  /** FEMA's 100-year flood level for the place, feet: the area-weighted median of its AE zones. */
  bfe: number;
  /** Where the water comes in, for the map's caption: "the East River and Newtown Creek". */
  waters: string;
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

// The words every flood story shares: the odds behind the marks, and the method with the place filled in.
const ODDS = [
  "The 100-year storm tide has about a 1% chance in any year. That sounds small, but over a 30-year stretch it comes to about 1 in 4, and FEMA treats a 100-year zone as high risk for that reason.",
  "The higher marks are not more likely today; they are the same 1-in-100 storm on seas that are rising. As the sea comes up, an ordinary storm does what only a rare one does now. That, more than bigger storms, is how flood risk here grows.",
  "Rain floods far more often than the sea. A downpour of about 2 inches an hour, the city's moderate map, comes roughly once a decade, and Ida brought 3.15 inches in an hour in 2021. For a basement home, rain is the likelier flood.",
];

function method(p: { place: string; surveyed: string; cell: number; waters: string; bfe: number }): string[] {
  return [
    `Ground: the city's Building Elevation and Subgrade survey measured the lowest ground next to ${p.surveyed} buildings in ${p.place}, their first floor, and whether they have a below-ground space, in feet above sea level (NAVD88). Each ${p.cell}-metre cell takes its ground height from the six nearest buildings.`,
    `Water: it enters from ${p.waters} and spreads cell to cell, rising over any lower ground in its way (a priority flood), so a low spot behind higher ground stays dry until the water spills over.`,
    "A building is reached when the water passes its lowest ground; its first floor when the water passes that floor. Homes are PLUTO's residential units.",
    `Marks on the slider: an ordinary high tide (mean higher high water at the Battery, NOAA); FEMA's 100-year flood level for ${p.place}, ${p.bfe} feet, the area-weighted median of its 100-year zones; the same storm with 30 inches and 75 inches more sea, the high estimates of the New York City Panel on Climate Change for the 2050s and 2100.`,
    "Sandy: the city's map of where Sandy's water reached in 2012, checked building by building against the simulation at Sandy's peak height.",
    "Rain: the Department of Environmental Protection's stormwater flood maps (2024) for 2.13 inches an hour today and with 2050 seas, and 3.66 inches an hour with 2080 seas. The 1.77-inch map is stored in a format we cannot read, so it is left out.",
  ];
}

const DATASETS = [
  { name: "Building Elevation and Subgrade", id: "bsin-59hv" },
  { name: "Stormwater Flood Maps", id: "9i7c-xyvv" },
  { name: "Sandy Inundation Zone", id: "5xsi-dfpx" },
  { name: "Citywide Outfalls", id: "8rjn-kpsh" },
  { name: "State remediation sites", id: "c6ci-rzpg" },
  { name: "E-designations", id: "hxm3-23vy" },
  { name: "Subway entrances", id: "i9wp-a4ja" },
  { name: "PLUTO", id: "64uk-42ks" },
];

const BASEMENT_TODO =
  "Ask the landlord about past floods: since June 2023 a New York lease must say whether the home is in a flood zone and has flooded. Renters insurance does not cover flood; contents cover from the federal flood program costs little outside the 100-year zone. Sign up for Notify NYC flash-flood alerts and know a way out that does not go down.";

export const FLOOD_STUDIES: FloodStudy[] = [
  {
    kind: "flood",
    slug: "greenpoint-flood",
    approved: true,
    kicker: "Simulation · Greenpoint, Brooklyn",
    place: "Greenpoint",
    figure: "3,800",
    figureNote: "homes in buildings a 100-year storm tide reaches today, of 25,900",
    title:
      "A 100-year storm tide would reach the buildings of 3,800 Greenpoint homes today. With the seas expected by the 2050s, 9,700.",
    lede: "We raised the water around Greenpoint a foot at a time over the ground height the city measured at every building, letting it in only where it can flow from the East River and Newtown Creek. Drag the water up, or switch to rain, and click any building to see when the water reaches it.",
    src: "/flood/greenpoint-flood.json?v=2026-11-30",
    bfe: 10,
    waters: "the East River and Newtown Creek",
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
        ...ODDS,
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
          todo: BASEMENT_TODO,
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
    sure: "Two checks. At FEMA's 100-year flood level for Greenpoint, 10 feet, the simulation reaches buildings with about 3,800 homes; FEMA's 100-year zone holds about 4,800. And Sandy: the city mapped water at about 930 of the surveyed Greenpoint buildings in 2012, along the creek and the north waterfront, and the simulation at Sandy's 11.3 feet reaches 70% of those same buildings. Where it misses, the ground by the building reads higher than the water that came. The model has no walls or drains, so read the higher levels as an upper bound.",
    notShown:
      "No sea walls, bulkheads, pumps or drains, no waves and no storm length. Ground heights are taken at the lowest point next to each building, which can be a stairwell, so a building can read lower than its street. A below-ground space is not the same as a basement apartment: the survey saw a door or window below the sidewalk, not who lives there. 264 lots with about 5,500 homes, most of them towers built after the survey, have their ground height estimated from their neighbors and no first floor.",
    method: method({
      place: "Greenpoint",
      surveyed: "4,878",
      cell: 20,
      waters: "the East River and Newtown Creek",
      bfe: 10,
    }),
    datasets: DATASETS,
    date: "2026-11-30",
  },
  {
    kind: "flood",
    slug: "red-hook-flood",
    approved: true,
    kicker: "Simulation · Red Hook, Gowanus and Carroll Gardens, Brooklyn",
    place: "Red Hook and Gowanus",
    figure: "4,600",
    figureNote: "homes in buildings a 100-year storm tide reaches today, of 36,800",
    title:
      "A 100-year storm tide would reach the buildings of 4,600 homes in Red Hook and Gowanus today. With the seas expected by the 2050s, 13,400.",
    lede: "We raised the water around Red Hook, Gowanus, Carroll Gardens and Cobble Hill a foot at a time over the ground height the city measured at every building, letting it in only where it can flow from the bay, the Erie Basin and the Gowanus Canal. Drag the water up, or switch to rain, and click any building to see when the water reaches it.",
    src: "/flood/red-hook-flood.json?v=2026-11-30",
    bfe: 10,
    waters: "the Upper Bay, the Erie Basin and the Gowanus Canal",
    labels: [
      { x: 560, y: 2108, text: "Upper Bay", water: true },
      { x: 1055, y: 2940, text: "Buttermilk Channel", water: true },
      { x: 1013, y: 1109, text: "Erie Basin", water: true },
      { x: 2744, y: 1498, text: "Gowanus Canal", water: true },
      { x: 1646, y: 1720, text: "Red Hook Houses" },
      { x: 2153, y: 2053, text: "Carroll Gardens" },
      { x: 2364, y: 2829, text: "Cobble Hill" },
      { x: 3461, y: 1220, text: "Park Slope" },
    ],
    likely: {
      title: "How likely is it",
      body: [
        "It has happened here. Sandy pushed the water to about 11.3 feet at the Battery in 2012, past the 100-year mark on the slider, and the city's map of that night shows water at buildings with about 10,900 homes in this area: most of Red Hook and the blocks along the canal. The Red Hook Houses lost power, heat and running water for weeks.",
        ...ODDS,
      ],
    },
    sewer: {
      title: "Where the water comes from",
      body: "Most of the area drains through combined sewers, which carry rain and sewage in the same pipe. When rain outpaces them, the overflow pipes marked on the map release the mix into the Gowanus Canal and the bay. The canal has been a Superfund site since 2010, and the city is building two large tanks beside it to hold back some of the overflow. In a storm tide, the water that comes ashore along the canal is canal water.",
    },
    blocks: {
      title: "What it means on your block",
      body: "The water finds the same places first in every storm. Where you live decides which kind of flood to plan for.",
      rows: [
        {
          where: "A basement or garden apartment",
          means:
            "Below-ground rooms take water first, and fast: rain pooling in the street or a storm tide pours in through doors, windows and stairs below the sidewalk. Most of the people Ida killed in the city in 2021 died in basement homes. More than half of the surveyed buildings here have a door or window below ground.",
          todo: BASEMENT_TODO,
        },
        {
          where: "Red Hook, below Van Brunt and around the Erie Basin",
          means:
            "Red Hook is low and almost surrounded by water: the 100-year storm tide reaches many of its blocks today, and with 2050s seas most of the peninsula. This is where Sandy did the most damage. The city is building a flood barrier along part of the waterfront; the model does not include it.",
          todo: "Check when the water reaches your building on the map. Keep anything you cannot lose off the floor. In public housing, ask the management office where the boilers and generators are and what the storm plan is. If an evacuation is ordered, go: in Sandy the water rose after dark.",
        },
        {
          where: "Along the Gowanus Canal",
          means:
            "The low blocks on both sides of the canal flood from the canal itself, and the 2021 rezoning is adding thousands of new homes on them. New buildings here must raise their homes above the design flood, but lobbies, garages and boiler rooms sit lower.",
          todo: "In a new building, ask where the mechanical rooms are and whether it has flood barriers for the doors. Stay out of floodwater by the canal: it carries sewage and whatever was on the ground.",
        },
        {
          where: "Higher ground: Carroll Gardens and Cobble Hill",
          means:
            "Most of Carroll Gardens and Cobble Hill stand well above the 2100 storm tide. The risk there is rain: in a heavy downpour the city's map shows water pooling in a few low streets and at basement doors.",
          todo: "Switch the map to rain to see the pooling streets. Clear the drain outside your door before a storm, and report a blocked catch basin to 311.",
        },
      ],
    },
    sure: "Two checks, and both hold. Sandy: the city mapped water at buildings with about 10,900 homes here in 2012, and the simulation at Sandy's 11.3 feet reaches 97% of those same homes, plus a few hundred more buildings just past the mapped edge. FEMA: its 100-year zone holds about 7,700 homes; the simulation at FEMA's 10 feet reaches about 4,600, because FEMA also counts waves and the land just behind the water. The model has no walls or drains, so read the higher levels as an upper bound.",
    notShown:
      "No sea walls, bulkheads, the new waterfront barrier, pumps or drains, no waves and no storm length. Ground heights are taken at the lowest point next to each building, which can be a stairwell. A below-ground space is not the same as a basement apartment: the survey saw a door or window below the sidewalk, not who lives there. 856 lots with about 4,500 homes were not surveyed; their ground height is estimated from their neighbors and they have no first floor.",
    method: method({
      place: "Red Hook, Gowanus, Carroll Gardens and Cobble Hill",
      surveyed: "6,481",
      cell: 20,
      waters: "the Upper Bay, the Erie Basin and the Gowanus Canal",
      bfe: 10,
    }),
    datasets: DATASETS,
    date: "2026-11-30",
  },
  {
    kind: "flood",
    slug: "long-island-city-flood",
    approved: true,
    kicker: "Simulation · Long Island City and Hunters Point, Queens",
    place: "Long Island City",
    figure: "8,400",
    figureNote: "homes in buildings a 100-year storm tide reaches today, of 30,300",
    title:
      "A 100-year storm tide would reach the buildings of 8,400 homes in Long Island City today, most of them in waterfront towers. With 2050s seas, 15,400.",
    lede: "We raised the water around Long Island City and Hunters Point a foot at a time over the ground height the city measured at every building, letting it in only where it can flow from the East River, Newtown Creek and Dutch Kills. Drag the water up, or switch to rain, and click any building to see when the water reaches it.",
    src: "/flood/long-island-city-flood.json?v=2026-11-30",
    bfe: 10,
    waters: "the East River, Newtown Creek and Dutch Kills",
    labels: [
      { x: 380, y: 1165, text: "East River", water: true },
      { x: 1687, y: 277, text: "Newtown Creek", water: true },
      { x: 2572, y: 610, text: "Dutch Kills", water: true },
      { x: 1012, y: 999, text: "Hunters Point" },
      { x: 2530, y: 1276, text: "Sunnyside Yard" },
      { x: 2235, y: 1831, text: "Queensboro Plaza" },
      { x: 1855, y: 2385, text: "Queensbridge Houses" },
    ],
    likely: {
      title: "How likely is it",
      body: [
        "It has happened here. Sandy pushed the water to about 11.3 feet at the Battery in 2012, past the 100-year mark on the slider, and the city's map of that night shows water at buildings with about 11,400 homes in Long Island City, along the river and the creek. The Queens-Midtown Tunnel, at the neighborhood's edge, filled with water.",
        ...ODDS,
      ],
    },
    sewer: {
      title: "Where the water comes from",
      body: "Long Island City drains through combined sewers, which carry rain and sewage in the same pipe. When rain outpaces them, the overflow pipes marked on the map release the mix into Newtown Creek, Dutch Kills and the East River. Newtown Creek has been a Superfund site since 2010, so in a storm tide the water that comes ashore by the creek is creek water.",
    },
    blocks: {
      title: "What it means on your block",
      body: "The water finds the same places first in every storm. Where you live decides which kind of flood to plan for.",
      rows: [
        {
          where: "A waterfront tower in Hunters Point",
          means:
            "Most of the homes the water reaches here are in the towers along the river, on ground that was rail yards and factories. Their homes sit high, but the lobby, garage, boilers and electrical rooms are at or below the street, and a flooded basement can cut power, heat and elevators for days.",
          todo: "Ask the building where the mechanical rooms are and whether it has flood barriers. Keep a few days of water, medicine and a charged battery if you live high up, and plan for the stairs.",
        },
        {
          where: "A basement or garden apartment",
          means:
            "Below-ground rooms take water first, and fast: rain pooling in the street or a storm tide pours in through doors, windows and stairs below the sidewalk. Most of the people Ida killed in the city in 2021 died in basement homes.",
          todo: BASEMENT_TODO,
        },
        {
          where: "The low blocks by Newtown Creek and Dutch Kills",
          means:
            "The industrial land along the creek and its Dutch Kills arm is some of the lowest ground, and several state cleanup sites sit on it. The 100-year storm tide reaches it today, and with 2050s seas it spreads toward Sunnyside Yard.",
          todo: "Check when the water reaches your building on the map. If water comes in, stay out of it: by the creek it can carry sewage and whatever was on the ground.",
        },
        {
          where: "Inland: Court Square and Queensbridge",
          means:
            "Long Island City is low almost everywhere, and the ground rises only gently away from the water. Today's 100-year storm tide stops short of Court Square and Queensbridge, but with 2100 seas the simulation reaches most of their blocks too. Today the more frequent risk there is rain pooling in low streets and at basement doors.",
          todo: "Switch the map to rain to see the pooling streets, then drag the water up to see when your block goes under. Clear the drain outside your door before a storm, and report a blocked catch basin to 311.",
        },
      ],
    },
    sure: "Two checks, and both hold. Sandy: the city mapped water at buildings with about 11,400 homes here in 2012, and the simulation at Sandy's 11.3 feet reaches 85% of those same homes. FEMA: its 100-year zone holds about 8,000 homes, and the simulation at FEMA's 10 feet reaches about 8,400. One caution: a third of the homes here are in towers the survey did not measure, so their ground is estimated from their neighbors. The model has no walls or drains, so read the higher levels as an upper bound.",
    notShown:
      "No sea walls, bulkheads, pumps or drains, no waves and no storm length. Ground heights are taken at the lowest point next to each building, which can be a stairwell or garage ramp. A below-ground space is not the same as a basement apartment: the survey saw a door or window below the sidewalk, not who lives there. 216 lots with about 10,100 homes, many of them new towers, were not surveyed; their ground height is estimated from their neighbors and they have no first floor.",
    method: method({
      place: "Long Island City",
      surveyed: "1,062",
      cell: 20,
      waters: "the East River, Newtown Creek and Dutch Kills",
      bfe: 10,
    }),
    datasets: DATASETS,
    date: "2026-11-30",
  },
  {
    kind: "flood",
    slug: "rockaways-flood",
    approved: true,
    kicker: "Simulation · The Rockaways, Queens",
    place: "the Rockaways",
    figure: "32,500",
    figureNote: "homes in buildings a 100-year storm tide reaches today, of 50,500",
    title:
      "A 100-year storm tide would reach the buildings of 32,500 Rockaway homes today, almost two in three. Sandy reached 37,100.",
    lede: "We raised the water around the Rockaway peninsula and Broad Channel a foot at a time over the ground height the city measured at every building, letting it in from the ocean and Jamaica Bay wherever it can flow. Drag the water up, or switch to rain, and click any building to see when the water reaches it.",
    src: "/flood/rockaways-flood.json?v=2026-11-30",
    bfe: 9,
    waters: "the Atlantic Ocean, Rockaway Inlet and Jamaica Bay",
    labels: [
      { x: 8961, y: 777, text: "Atlantic Ocean", water: true },
      { x: 5600, y: 5600, text: "Jamaica Bay", water: true },
      { x: 1700, y: 1300, text: "Breezy Point" },
      { x: 6679, y: 2774, text: "Belle Harbor" },
      { x: 8116, y: 3550, text: "Rockaway Park" },
      { x: 11920, y: 4771, text: "Arverne" },
      { x: 15302, y: 5991, text: "Far Rockaway" },
      { x: 9807, y: 6990, text: "Broad Channel" },
    ],
    likely: {
      title: "How likely is it",
      body: [
        "It has happened here, worse than anywhere else in the city. In Sandy in 2012 the ocean and the bay met across the peninsula, and the city's map of that night shows water at buildings with about 37,100 Rockaway homes. In Breezy Point a fire spread through the flooded streets and burned more than a hundred houses.",
        ...ODDS,
        "On the bay side the sea is already arriving without a storm: the city's map for 2050 seas shows high tides alone flooding streets in Broad Channel and along Jamaica Bay.",
      ],
    },
    sewer: {
      title: "Where the water comes from",
      body: "The Rockaways sit between the open ocean and Jamaica Bay, so a storm tide can come from both sides at once. Most of the peninsula drains to the Rockaway treatment plant, and only a few combined sewer overflows open onto its shores. On the bay side, high tides push water back up through the storm drains, which is why the city has raised streets in Broad Channel.",
    },
    blocks: {
      title: "What it means on your block",
      body: "Here the question is less whether the water comes than how deep. Where you live decides how to plan for it.",
      rows: [
        {
          where: "A bungalow or house near the bay",
          means:
            "The bay side is the lowest ground. The 100-year storm tide reaches most of it today, and a high tide already floods some streets. Older one- and two-storey houses here have their first floor close to the ground.",
          todo: "Check when the water reaches your house and its first floor on the map. Flood insurance matters here: renters can buy contents cover from the federal flood program, and renters insurance does not cover flood. Keep a bag ready and know your evacuation zone.",
        },
        {
          where: "A basement or garden apartment",
          means:
            "Below-ground rooms take water first, and fast. Most of the people Ida killed in the city in 2021 died in basement homes. About half of the surveyed buildings here have a door or window below ground.",
          todo: BASEMENT_TODO,
        },
        {
          where: "A tower or apartment block near the boardwalk",
          means:
            "Large buildings, public housing among them, have homes high above the water, but their boilers, electrical rooms and elevators sit low. After Sandy, many went weeks without power or heat.",
          todo: "Ask management where the boilers and generators are and what the storm plan is. Keep a few days of water, medicine and a charged battery, and plan for the stairs.",
        },
        {
          where: "The ocean side",
          means:
            "The beach and dunes break the waves before they reach the first blocks, and the Army Corps has rebuilt them since Sandy. This model has no waves and no dunes, so on the ocean edge it shows still water only; waves add to it in a real storm.",
          todo: "Follow evacuation orders for Zone 1, which covers most of the peninsula. Move a car to higher ground before the storm, not during it.",
        },
      ],
    },
    sure: "Sandy is the check, and it holds: the city mapped water at buildings with about 37,100 homes here in 2012, and the simulation at Sandy's 11.3 feet reaches 95% of those same homes. FEMA's 100-year zone holds about 17,400 homes, half of what the simulation reaches at FEMA's 9 feet; the city's FEMA map dates from 2007, and Sandy went well past it. The model has no walls, dunes or drains, so read the higher levels as an upper bound.",
    notShown:
      "No sea walls, dunes, bulkheads, pumps or drains, no waves and no storm length, and one water level for ocean and bay alike, when in a real storm they differ. Ground heights are taken at the lowest point next to each building. A below-ground space is not the same as a basement apartment. 2,186 lots with about 6,000 homes were not surveyed; their ground height is estimated from their neighbors and they have no first floor. The grid here is 30 metres, coarser than in the other stories, because the peninsula is long.",
    method: method({
      place: "the Rockaways",
      surveyed: "12,677",
      cell: 30,
      waters: "the Atlantic Ocean, Rockaway Inlet and Jamaica Bay",
      bfe: 9,
    }),
    datasets: DATASETS,
    date: "2026-11-30",
  },
];
