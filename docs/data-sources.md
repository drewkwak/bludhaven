# Data sources and licences

The code is MIT; the data is not. Each source keeps its own terms, and the files published under
`pub/` carry them. Every dataset's source, link and licence are also recorded in its catalog entry
(`packages/catalog`) and shown on `/catalog`. Licences for code, fonts and the basemap are in
[licences.md](licences.md).

## Terms at a glance

| Terms | Sources | What they ask |
| --- | --- | --- |
| U.S. government works (public domain) | Census Bureau (ACS, decennial, PUMS, TIGER/Line, LODES), BLS CPI, CDC, FEMA flood maps, FCC broadband data | Nothing; sources are cited anyway |
| [NYC Open Data Terms of Use](https://opendata.cityofnewyork.us/overview/#termsofuse) | City agencies on data.cityofnewyork.us and City ArcGIS services | Free reuse, provided as is, no implied City endorsement |
| NY State Open Data Terms of Use | State agencies and the MTA on data.ny.gov and health.data.ny.gov | Free reuse, provided as is, no implied endorsement |
| MTA data feed terms | Subway GTFS | Free use; no MTA marks and no implied endorsement |
| Apache-2.0 | NYC Environment and Health Data Portal (EHDP) data | Keep the licence and credit with what is republished |
| [Citi Bike Data License Agreement](https://ride.citibikenyc.com/data-sharing-policy) | Citi Bike trip archives | Use in a product is allowed; no re-hosting or selling the trips as a stand-alone dataset, no linking trips to riders, no implied endorsement, no Citi Bike marks. Only counts by area are published |
| [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | OpenStreetMap (the basemap, and community-mapped license-plate readers) | Credit "© OpenStreetMap contributors"; published extracts stay ODbL |
| CC BY-SA 4.0 | taxbills.nyc rent-stabilized unit counts | Credit, and the counts in published building files are shared alike |

Sources whose terms don't cover republishing (NYU Furman Center CoreData, Zillow ZORI, StreetEasy)
may sit in the warehouse as cross-checks but never reach `pub/`.

## Catalog datasets by terms

From the catalog's hand-written entries (tier 1 and the expansion sets):

| Terms | Datasets |
| --- | --- |
| NYC Open Data | 311, HPD violations and complaints, evictions, affordable housing, DOB permits, filings, violations and complaints, ECB violations, certificates of occupancy, PLUTO, sales, NYPD complaints, arrests and shootings, collisions, restaurant inspections and grades, rodents, bedbugs, housing litigation, storefronts, street trees, DCWP licenses and inspections, child care, energy and water, FDNY, EMS, schools, environment, precincts and more (50 entries) |
| NY State Open Data | Cannabis licenses, liquor licenses, subway ridership |
| Public domain | Rent (ACS, Census 2000), ACS profiles, PUMS rent, boundaries (with DCP attribution) |
| MTA data feed terms | Transit and subway station facts |
| Apache-2.0 | EHDP health indicators |
| Citi Bike Data License Agreement | Citi Bike trips |
| ODbL 1.0 | License-plate readers (community-mapped) |

The roughly 400 tier 2 datasets all come from data.cityofnewyork.us, data.ny.gov or
health.data.ny.gov under those portals' terms; each one's link is in
`packages/catalog/src/tier2.details.gen.json`.

## Sources with particular terms or handling

| Source | Used for | Licence and attribution |
| --- | --- | --- |
| U.S. Census Bureau: ACS 5-year and 1-year (B25064), Census 2000 SF3 (H063) | Median gross rent | Public domain |
| U.S. Census Bureau: ACS place of birth for the foreign-born population (B05006), 5-year by tract and 1-year for the city, via the Data API | Where New Yorkers born abroad were born, by neighborhood (`birthplace` set) | Public domain |
| NYC Housing and Vacancy Survey (Census Bureau) | Median gross rent, sub-boroughs | Public domain |
| BLS CPI-U, New York-Newark-Jersey City | Inflation adjustment | Public domain |
| NYC Department of City Planning: 2020 census tracts, borough boundaries, NTAs (NYC Open Data) | Map shapes | Free to reuse; attribution requested |
| Census TIGER/Line ZCTA 2020 | ZIP shapes (clipped to DCP shoreline) | Public domain |
| HPD Housing Maintenance Code Violations (NYC Open Data, wvxf-dwi5) | Violation counts | Free to reuse; attribution requested |
| HPD Multiple Dwelling Registrations and Registration Contacts (NYC Open Data, tesw-yqqr, feu5-w2e2) | Owner networks (ADR 0013); people's names used only as hashed keys, never published | Free to reuse; attribution requested |
| Evictions executed by NYC marshals (NYC Open Data, 6z8x-wfk4) | Eviction counts | Free to reuse; attribution requested |
| NYC 311 Service Requests (NYC Open Data, erm2-nwe9) | Request counts | Free to reuse; attribution requested |
| HPD Bedbug Reporting (NYC Open Data, wz6d-d3jb) | Bedbug filings and infested units on building pages | Free to reuse; attribution requested |
| DOHMH Rodent Inspection (NYC Open Data, p937-wjvj) | Rat inspections on building pages | Free to reuse; attribution requested |
| DOF Citywide Rolling and Annualized Sales (NYC Open Data, usep-8jbt, w2pb-icbu) | Sale counts and recorded prices on building pages | Free to reuse; attribution requested |
| taxbills.nyc rent-stabilized unit counts, 2007 to 2017 (John Krauss, from DOF tax bills) | Rent-stabilized units on building pages (ADR 0017); owner names in the file are not read | CC BY-SA 4.0: the stabilized-unit counts in the published building files are shared alike |
| JustFix nyc-doffer rent-stabilized unit counts, 2018 on (from DOF statements of account) | Rent-stabilized units on building pages | No licence stated; counts are facts from public tax bills; credited on every page that shows them |
| NYU Furman Center CoreData | Comparison line (in the warehouse, not republished) | Own terms; not in bulk downloads until confirmed |
| Zillow ZORI, StreetEasy | Asking rents (in the warehouse, not republished) | Own terms; not in bulk downloads until confirmed |

## People in the data

Several sources name people: owners of record, registration contacts, litigation respondents.
bludhaven never names the owner of a one- or two-family home in a page, card, title or structured
data (ADR 0011), uses registration contacts' names only as hashed keys (ADR 0013), and publishes
evictions and complaints as counts.

## Adding a source

Record its licence in the catalog entry and here before it is published. If its terms don't allow
republishing, it may be used as a warehouse cross-check only.
