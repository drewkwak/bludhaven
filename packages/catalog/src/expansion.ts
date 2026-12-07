// Hand-configured datasets added after tier 1 (packages/pipeline/src/sources/points/expansion.ts).
import type { DatasetInfo } from "./tier1";

const NYC = (id: string) => `https://data.cityofnewyork.us/d/${id}`;
const OPEN = "NYC Open Data, attribution requested";

export const EXPANSION_DATASETS: Record<string, DatasetInfo> = {
  places: {
    id: "places", name: "Adult health by tract (CDC PLACES)", source: "Centers for Disease Control and Prevention, PLACES",
    sourceUrl: "https://data.cdc.gov/d/yjkw-uj5s", geography: "Census tracts, NTAs, ZIPs", cadence: "Yearly", licence: "Public domain", domain: "health",
    notes: "Model-based estimates of the share of adults with each condition or risk (obesity, diabetes, asthma, depression, no health insurance, food and housing insecurity and more), from the 2023 BRFSS survey and the census, on 2020 tracts. Estimates, not counts: small tracts carry wide intervals. NTA and ZIP values are the median of their tracts.",
  },
  fdny: {
    id: "fdny", name: "FDNY fire and emergency dispatch", source: "Fire Department of the City of New York",
    sourceUrl: NYC("8m42-w767"), geography: "ZIPs", cadence: "Yearly", licence: OPEN, domain: "safety",
    notes: "Every incident FDNY fire units were dispatched to since 2005, by kind: structural and non-structural fires, medical and non-medical emergencies, and false alarms. Placed by the incident's ZIP only.",
  },
  grades: {
    id: "grades", name: "Restaurant letter grades", source: "NYC Department of Health and Mental Hygiene",
    sourceUrl: NYC("43nn-pn8j"), geography: "Census tracts, NTAs, ZIPs", cadence: "Daily", licence: OPEN, domain: "health",
    notes: "Letter grades posted after restaurant inspections (A, B, C, or a pending placard), counted as graded inspections by grade month, since 2024. The share graded A is the food safety rating of an area. The source keeps only about the last three years of each restaurant's inspections.",
  },
  ems: {
    id: "ems", name: "EMS dispatch", source: "Fire Department of the City of New York (EMS)",
    sourceUrl: NYC("76xm-jjuj"), geography: "ZIPs", cadence: "Yearly", licence: OPEN, domain: "health",
    notes: "Every ambulance incident since 2005 by its final call type (sick, injury, difficulty breathing, cardiac and more). Placed by the incident's ZIP only; counted by year.",
  },
  acs: {
    id: "acs", name: "Population and housing units (ACS)", source: "U.S. Census Bureau, American Community Survey 5-year estimates",
    sourceUrl: "https://www.census.gov/programs-surveys/acs/data/summary-file.html", geography: "Census tracts, NTAs, ZIPs, boroughs", cadence: "Yearly, each December", licence: "Public domain", domain: "social",
    notes: "Residents, housing units, occupied and vacant units, and owner and renter households from the 2020–2024 survey, each with its 90% margin of error. The denominators for rates: complaints per 1,000 residents, permits per 1,000 homes. NTAs sum their tracts; a sum's margin is the root of the summed squares. Small tracts carry wide margins.",
  },
  restaurantlists: {
    id: "restaurantlists", name: "Restaurant inspections by restaurant", source: "NYC Department of Health and Mental Hygiene",
    sourceUrl: NYC("43nn-pn8j"), geography: "Restaurants, by tract, NTA and ZIP", cadence: "Daily", licence: OPEN, domain: "health",
    notes: "Every restaurant's latest inspection: score, letter grade, critical violations and closures. A restaurant fails when the health department closed it, its latest grade is C, or its latest score is 28 or more (the C range). Initial inspections scoring 28+ have no grade until re-inspection, so they count as failing.",
  },
  lotfacts: {
    id: "lotfacts", name: "School zones, transit, parks and flood risk by lot", source: "NYC Department of Education, MTA, NYC Parks, FEMA, NYC DEP",
    sourceUrl: NYC("cmjf-yawu"), geography: "Tax lots", cadence: "Yearly", licence: OPEN, domain: "education",
    notes: "For every tax lot: its zoned elementary, middle and high school for 2024–25 (DOE school zones; some zones are shared or have no zoned school), the nearest subway entrance that admits riders, with its station's daytime routes, and the nearest park and nearest park of 10 acres or more; FEMA's flood zone (1% and 0.2% annual chance) and the city's Stormwater Flood Maps category in four rainfall scenarios; and whether Hurricane Sandy's 2012 surge reached it. Straight-line distances and flood zones at the lot's PLUTO point.",
  },
  schools: {
    id: "schools", name: "Public schools and their quality reports", source: "NYC Department of Education, School Quality Reports",
    sourceUrl: NYC("dnpx-dfnc"), geography: "Schools", cadence: "Yearly", licence: OPEN, domain: "education",
    notes: "Every public school with a School Quality Report, by DBN, with its latest year's headline measures beside DOE's comparison group average: average student proficiency in ELA and math (DOE's 1–4.5 scale, 3 is proficient) and attendance for elementary and middle schools; 4- and 6-year graduation, college enrollment within 18 months and attendance for high schools. Locations from DOE's 2019–20 school points; schools opened since have none.",
  },
  environment: {
    id: "environment", name: "Air quality and heat vulnerability", source: "NYC Department of Health and Mental Hygiene (NYC Community Air Survey, Heat Vulnerability Index)",
    sourceUrl: NYC("c3uy-2p5r"), geography: "Community districts, NTAs, ZIPs", cadence: "Yearly", licence: OPEN, domain: "health",
    notes: "Yearly fine particles (PM2.5) and nitrogen dioxide annual means and summer ozone from the NYC Community Air Survey, by community district since 2009; NTAs and tracts take their district's value. The Heat Vulnerability Index ranks ZIPs from 1 (least) to 5 (most vulnerable to heat-related illness and death).",
  },
  precincts: {
    id: "precincts", name: "NYPD by precinct", source: "New York City Police Department",
    sourceUrl: NYC("y76i-bdw7"), geography: "Police precincts", cadence: "Quarterly", licence: OPEN, domain: "safety",
    notes: "Complaints and arrests by year and law category (felony, misdemeanor, violation), and shooting incidents by year, counted by the precinct NYPD recorded, since 2006. Hate crimes NYPD's Hate Crime Task Force confirmed, by year and bias motive, since 2019 (NYPD Hate Crimes, bqiq-cu78): counts only, with no victim, suspect or address. Each census tract is assigned the precinct that holds it, so tract populations can be summed to precincts for rates.",
  },
  bikelanes: {
    id: "bikelanes", name: "Bike lanes by install year", source: "NYC Department of Transportation",
    sourceUrl: NYC("mzxg-pwib"), geography: "Census tracts, NTAs, ZIPs", cadence: "Yearly", licence: OPEN, domain: "transit",
    notes: "Kilometres of current bike route by DOT facility class (protected lanes and paths, painted lanes, shared lanes and signed routes) and by the year each segment was installed. Segments are placed by their midpoint; retired routes are left out.",
  },
  intersections: {
    id: "intersections", name: "Collisions by intersection", source: "New York City Police Department",
    sourceUrl: NYC("h9gi-nx95"), geography: "Intersections, NTAs", cadence: "Daily", licence: OPEN, domain: "transit",
    notes: "Crashes, injuries and deaths by year since 2013 for every street pair on NYPD crash reports, with street spellings merged.",
  },
  pumsrent: {
    id: "pumsrent", name: "Rent without the cap", source: "U.S. Census Bureau, ACS 1-year microdata (PUMS)",
    sourceUrl: "https://www.census.gov/programs-surveys/acs/microdata.html", geography: "Community districts (PUMAs), boroughs", cadence: "Yearly, each October", licence: "Public domain",
    domain: "housing",
    notes: "Median gross rent from household microdata, not capped at $3,500: all renters, recent movers, by bedrooms, since 2012.",
  },
  ehdp: {
    id: "ehdp", name: "Environment and Health Data Portal", source: "NYC Department of Health and Mental Hygiene",
    sourceUrl: "https://a816-dohbesp.nyc.gov/IndicatorPublic/", geography: "Community districts, UHF42, NTAs, boroughs", cadence: "As published", licence: "Apache-2.0",
    domain: "health",
    notes: "Every portal indicator: asthma, heat, housing conditions, births and more.",
  },
  projects: {
    id: "projects", name: "Construction jobs and housing projects", source: "NYC DOB job filings; City Planning Housing Database; HPD",
    sourceUrl: "https://data.cityofnewyork.us/d/w9ak-ipjd", geography: "Tax blocks, NTAs", cadence: "Daily (DOB), twice a year (Housing Database)", licence: "NYC Open Data, attribution requested",
    domain: "buildings",
    notes: "Each DOB job filed in three years, by block, and the largest housing projects per neighborhood over five.",
  },
  hpdopen: {
    id: "hpdopen", name: "Open HPD violations, named", source: "NYC Department of Housing Preservation and Development",
    sourceUrl: "https://data.cityofnewyork.us/d/wvxf-dwi5", geography: "Buildings (BBL)", cadence: "Daily", licence: "NYC Open Data, attribution requested",
    domain: "housing",
    notes: "Each building's worst open violations, class C first, in HPD's words.",
  },
  alpr: {
    id: "alpr", name: "License-plate readers (community-mapped)", source: "OpenStreetMap contributors (much of it by DeFlock)",
    sourceUrl: "https://wiki.openstreetmap.org/wiki/Tag:surveillance:type%3DALPR", geography: "Points; boroughs, tracts, NTAs, ZIPs", cadence: "Daily", licence: "ODbL 1.0, © OpenStreetMap contributors",
    domain: "safety",
    notes: "Automated license-plate readers (Flock Safety, Ekin, Genetec, Motorola and others) as volunteers have mapped them on OpenStreetMap, with who runs each (NYC DOT, NYPD, MTA, Port Authority, private) and the way it faces. The city publishes no list of its readers, so this is incomplete: a place with none may have readers nobody has mapped yet.",
  },
  lotrecords: {
    id: "lotrecords", name: "Building records, named", source: "NYC HPD, DOB, ECB/OATH, DOF, DOHMH and the Department of Investigation (marshals)",
    sourceUrl: "https://data.cityofnewyork.us/d/wvxf-dwi5", geography: "Buildings (BBL)", cadence: "Daily", licence: "NYC Open Data, attribution requested",
    domain: "housing",
    notes: "The records behind each building's counts over the last three years: HPD violations and complaints, housing court cases, evictions, bedbugs, rodent inspections, DOB and ECB violations, and sales. Names of people are never included.",
  },
  lotstatus: {
    id: "lotstatus", name: "Building status: energy grade, landmark, vacate orders, sheds, facade, boilers, elevators, lead lines", source: "NYC DOB, HPD, LPC, DOHMH, DEP and the Mayor's Office of Climate and Environmental Justice",
    sourceUrl: "https://data.cityofnewyork.us/d/xubg-57si", geography: "Buildings (BBL)", cadence: "Weekly", licence: "NYC Open Data, attribution requested",
    domain: "housing",
    notes: "For each tax lot, what the city's records say about the building now: its Local Law 84 ENERGY STAR score and the Local Law 33 letter it implies, LPC landmark or historic district status with its construction date, style and original use, HPD vacate orders, sidewalk sheds still permitted, the latest facade (FISP) filing, boiler and elevator inspections, registered cooling towers, HPD's Alternative Enforcement, Underlying Conditions and Heat Sensor programs, the Speculation Watch List and Certification of No Harassment list, the latest certificate of occupancy with its legal homes, DEP's water service line material, J-51 and 421-a tax breaks on DOF's latest roll (both require rent stabilization for rentals while they run; condo units fold into their building's billing lot), and the 2015 street tree census's trees for the lot. A shed is up while DOB shows a shed permit issued and not yet expired. Names of people are never included.",
  },
  placenames: {
    id: "placenames", name: "Place names for search", source: "NYC Office of Technology and Innovation (CommonPlace) and the Landmarks Preservation Commission",
    sourceUrl: "https://data.cityofnewyork.us/d/t95h-5fsr", geography: "Places (point and BBL)", cadence: "Daily", licence: "NYC Open Data, attribution requested",
    domain: "housing",
    notes: "The names people call places by: CommonPlace's points of interest (airports, parks, schools, housing developments, landmarks), LPC's individual landmarks by their designated name, and a short list of everyday short names (JFK, Stuy Town, Grand Central) tied to the official names. A complex carries its member buildings' tax lots. Places only, no people.",
  },
  violence: {
    id: "violence", name: "Murders and shootings, as points", source: "New York City Police Department (Complaint Data and Shooting Incident Data)",
    sourceUrl: "https://data.cityofnewyork.us/d/5ucz-vwe8", geography: "Points (NYPD's generalized location)", cadence: "Quarterly", licence: "NYC Open Data, attribution requested",
    domain: "safety",
    notes: "Each murder complaint and each shooting incident since 2016 at the point NYPD publishes, which NYPD already moves to the nearest intersection or mid-block. Kept to four decimals and to the month. Each carries its precinct, 2020 tract and NTA, inside or outside, and a plain kind of place (street, home, public housing, business). A shooting carries whether someone died and how many people were shot. A fatal shooting is usually also a murder complaint. No victim or suspect details are kept.",
  },
  lotdeeds: {
    id: "lotdeeds", name: "Sales and mortgages since 2003", source: "NYC Department of Finance, ACRIS",
    sourceUrl: "https://data.cityofnewyork.us/d/bnx9-e6tj", geography: "Buildings (BBL)", cadence: "Weekly", licence: "NYC Open Data, attribution requested",
    domain: "housing",
    notes: "For each tax lot, the deeds (with price) and the mortgages and mortgage agreements (with amount) recorded in ACRIS since 2003, newest first. A deed that covers several lots has one price for all of them, and each lot says how many shared it. A deed of $1,000 or less is a transfer without a real price. Condo unit deeds fold into their building's billing lot as a count and a two-year median price. Only ACRIS's master and lot tables are read: no party is named.",
  },
  businesses: {
    id: "businesses", name: "Businesses by name", source: "NYC DOHMH and DCWP",
    sourceUrl: "https://data.cityofnewyork.us/d/43nn-pn8j", geography: "Businesses (address and BBL)", cadence: "Daily", licence: "NYC Open Data, attribution requested",
    domain: "business",
    notes: "Restaurant grades and violations, and DCWP licenses, inspections and complaints, by business name. No individuals.",
  },
  transit: {
    id: "transit", name: "Subway travel times", source: "MTA subway schedule (GTFS)",
    sourceUrl: "https://new.mta.info/developers", geography: "Subway stations", cadence: "As the schedule changes", licence: "MTA data feed terms",
    domain: "transit",
    notes: "Scheduled weekday morning minutes between every pair of stations, waits and transfers included.",
  },
  subwayfacts: {
    id: "subwayfacts", name: "Subway stations: elevators, delays, crowds, late nights, trains above ground", source: "MTA (stations, elevator availability, Customer Journey metrics, hourly ridership, GTFS schedule)",
    sourceUrl: "https://data.ny.gov/browse?q=MTA%20subway", geography: "Subway station complexes", cadence: "Weekly", licence: "NY Open Data and MTA data feed terms",
    domain: "transit",
    notes: "For each station complex: whether it is step-free and how often each elevator worked over the last year, rush-hour delays on its lines (the MTA's extra platform and train time, peak, weighted by riders), weekday entries by hour from the latest eight weeks, and trains that stop 1 to 5 am. Above-ground track is kept as 30 m cells with weekday trains and those between 11 pm and 6 am.",
  },
  subwaycrime: {
    id: "subwaycrime", name: "Crime in the subway, by station and line", source: "NYPD Complaint Data (historic and year to date); MTA hourly ridership",
    sourceUrl: "https://data.cityofnewyork.us/d/qgea-i56i", geography: "Subway station complexes", cadence: "Yearly", licence: "NYC Open Data terms of use",
    domain: "safety",
    notes: "NYPD complaints whose place is the subway, for the last full year: the seven major felonies (and the violent four), each matched to the station complex NYPD names, with rides a year from recent average weekday and weekend entries. Lines add up their stations.",
  },
};
