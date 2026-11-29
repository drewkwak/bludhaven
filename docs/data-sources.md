# Data sources and licences

The code is MIT. The data is not: each source keeps its own terms, and the published files under
`pub/` carry them. This page lists every source the pipeline publishes from, what we publish, and
the terms that apply. Every dataset's source, link and licence also appear in the app's catalog
(`packages/catalog`) and on `/catalog`.

Last reviewed: 2026-11-28.

## Summary

| Terms | Sources | What it asks of us |
| --- | --- | --- |
| U.S. government work, public domain | Census Bureau (ACS, Census 2000, TIGER/Line, HVS), BLS CPI | Nothing; we cite the source anyway |
| [NYC Open Data Terms of Use](https://opendata.cityofnewyork.us/overview/#termsofuse) | City agencies via data.cityofnewyork.us | Free to use and republish; provided as is; don't imply the City endorses us |
| NY State Open Data Terms of Use (linked from every data.ny.gov page) | State agencies and the MTA via data.ny.gov and health.data.ny.gov | Same: free reuse, as is, no implied endorsement |
| [Citi Bike Data License Agreement](https://ride.citibikenyc.com/data-sharing-policy) | Citi Bike trip archives | Use in a product is allowed; no reselling or re-hosting the trips as a stand-alone dataset; no correlating with riders; no implied endorsement; no Citi Bike marks |
| [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | OpenStreetMap, via the Protomaps basemap build | Credit "© OpenStreetMap contributors"; the basemap extract stays ODbL |

## Rent

| Source | Used for | Terms |
| --- | --- | --- |
| U.S. Census Bureau: ACS 5-year and 1-year (B25064), Census 2000 SF3 (H063) | Median gross rent by tract, neighborhood, ZIP, borough and city | Public domain |
| NYC Housing and Vacancy Survey (Census Bureau) | Sub-borough rent (warehouse cross-check) | Public domain |
| BLS CPI-U, New York-Newark-Jersey City | Inflation adjustment | Public domain |
| NYU Furman Center CoreData | Warehouse cross-check only; **not published** | Own terms, which don't cover republishing |
| Zillow ZORI, StreetEasy | Warehouse cross-check only; **not published** | Own terms, which don't cover republishing |

The rent history is imported from the rent-map research workspace's export. Only Census-derived
series reach `pub/`.

## Places and maps

| Source | Used for | Terms |
| --- | --- | --- |
| NYC Department of City Planning: 2020 census tracts, boroughs, NTAs ([63ge-mke6](https://data.cityofnewyork.us/d/63ge-mke6)) | Map shapes and place names | NYC Open Data |
| Census TIGER/Line ZCTA 2020 | ZIP shapes, clipped to the DCP shoreline | Public domain |
| NYC Address Points ([uf93-f8nk](https://data.cityofnewyork.us/d/uf93-f8nk)) | The address search index (D1) | NYC Open Data |
| OpenStreetMap, through the [Protomaps](https://protomaps.com) daily build | The basemap (streets, water, labels) | ODbL 1.0; credited on the map |
| NYC GeoSearch (Department of City Planning) | Address fallback, called from the browser | Public City API; nothing is stored |

## Datasets on the map

All are counted by census tract, neighborhood and ZIP, and on building pages by tax lot.

| Dataset | Publisher | Source | Terms |
| --- | --- | --- | --- |
| 311 service requests | NYC 311 | [data.cityofnewyork.us/d/erm2-nwe9](https://data.cityofnewyork.us/d/erm2-nwe9) | NYC Open Data |
| HPD housing code violations | NYC Department of Housing Preservation and Development | [data.cityofnewyork.us/d/wvxf-dwi5](https://data.cityofnewyork.us/d/wvxf-dwi5) | NYC Open Data |
| Evictions | NYC Department of Investigation, city marshals | [data.cityofnewyork.us/d/6z8x-wfk4](https://data.cityofnewyork.us/d/6z8x-wfk4) | NYC Open Data |
| Affordable housing production | NYC Department of Housing Preservation and Development (Housing New York) | [data.cityofnewyork.us/d/hg8x-zxpr](https://data.cityofnewyork.us/d/hg8x-zxpr) | NYC Open Data |
| DOB NOW building permits | NYC Department of Buildings | [data.cityofnewyork.us/d/rbx6-tga4](https://data.cityofnewyork.us/d/rbx6-tga4) | NYC Open Data |
| Business licenses | NYC Department of Consumer and Worker Protection (Issued Licenses) | [data.cityofnewyork.us/d/w7w3-xahh](https://data.cityofnewyork.us/d/w7w3-xahh) | NYC Open Data |
| Cannabis licenses | NYS Office of Cannabis Management (Current OCM Licenses) | [data.ny.gov/d/jskf-tt3q](https://data.ny.gov/d/jskf-tt3q) | NY State Open Data |
| NYPD complaints | New York City Police Department (Complaint Data Historic and Year to Date) | [data.cityofnewyork.us/d/qgea-i56i](https://data.cityofnewyork.us/d/qgea-i56i) | NYC Open Data |
| 311 service requests by type | NYC 311 (Service Requests from 2020 to Present) | [data.cityofnewyork.us/d/erm2-nwe9](https://data.cityofnewyork.us/d/erm2-nwe9) | NYC Open Data |
| Motor vehicle collisions | New York City Police Department (Motor Vehicle Collisions - Crashes) | [data.cityofnewyork.us/d/h9gi-nx95](https://data.cityofnewyork.us/d/h9gi-nx95) | NYC Open Data |
| Restaurant inspection violations | NYC Department of Health and Mental Hygiene | [data.cityofnewyork.us/d/43nn-pn8j](https://data.cityofnewyork.us/d/43nn-pn8j) | NYC Open Data |
| DOB violations | NYC Department of Buildings | [data.cityofnewyork.us/d/3h2n-5cm9](https://data.cityofnewyork.us/d/3h2n-5cm9) | NYC Open Data |
| DOB complaints | NYC Department of Buildings (Complaints Received) | [data.cityofnewyork.us/d/eabe-havv](https://data.cityofnewyork.us/d/eabe-havv) | NYC Open Data |
| Tax lots (PLUTO) | NYC Department of City Planning | [data.cityofnewyork.us/d/64uk-42ks](https://data.cityofnewyork.us/d/64uk-42ks) | NYC Open Data |
| Property sales | NYC Department of Finance (Annualized and Rolling Sales) | [data.cityofnewyork.us/d/w2pb-icbu](https://data.cityofnewyork.us/d/w2pb-icbu) | NYC Open Data |
| Subway ridership | Metropolitan Transportation Authority (Subway Hourly Ridership) | [data.ny.gov/d/5wq4-mkjj](https://data.ny.gov/d/5wq4-mkjj) | NY State Open Data |
| Rodent inspections | NYC Department of Health and Mental Hygiene | [data.cityofnewyork.us/d/p937-wjvj](https://data.cityofnewyork.us/d/p937-wjvj) | NYC Open Data |
| Bedbug reports | NYC Department of Housing Preservation and Development (Bedbug Reporting) | [data.cityofnewyork.us/d/wz6d-d3jb](https://data.cityofnewyork.us/d/wz6d-d3jb) | NYC Open Data |
| Housing litigations | NYC Department of Housing Preservation and Development | [data.cityofnewyork.us/d/59kj-x8nc](https://data.cityofnewyork.us/d/59kj-x8nc) | NYC Open Data |
| HPD housing complaints | NYC Department of Housing Preservation and Development (Complaints and Problems) | [data.cityofnewyork.us/d/ygpa-z7cr](https://data.cityofnewyork.us/d/ygpa-z7cr) | NYC Open Data |
| Shooting incidents | New York City Police Department | [data.cityofnewyork.us/d/5ucz-vwe8](https://data.cityofnewyork.us/d/5ucz-vwe8) | NYC Open Data |
| NYPD arrests | New York City Police Department (Arrests Historic and Year to Date) | [data.cityofnewyork.us/d/8h9b-rp9u](https://data.cityofnewyork.us/d/8h9b-rp9u) | NYC Open Data |
| Liquor licenses | NYS Liquor Authority (Current Active Licenses) | [data.ny.gov/d/9s3h-dpkz](https://data.ny.gov/d/9s3h-dpkz) | NY State Open Data |
| DOB ECB violations | NYC Department of Buildings (ECB violations) | [data.cityofnewyork.us/d/6bgk-3dad](https://data.cityofnewyork.us/d/6bgk-3dad) | NYC Open Data |
| Certificates of occupancy | NYC Department of Buildings | [data.cityofnewyork.us/d/bs8b-p36w](https://data.cityofnewyork.us/d/bs8b-p36w) | NYC Open Data |
| Storefront registry | NYC Department of Finance (Storefronts Reported Vacant or Not) | [data.cityofnewyork.us/d/92iy-9c3n](https://data.cityofnewyork.us/d/92iy-9c3n) | NYC Open Data |
| Street trees | NYC Parks (2015 Street Tree Census) | [data.cityofnewyork.us/d/uvpi-gqnh](https://data.cityofnewyork.us/d/uvpi-gqnh) | NYC Open Data |
| DCWP inspections | NYC Department of Consumer and Worker Protection | [data.cityofnewyork.us/d/jzhd-m6uv](https://data.cityofnewyork.us/d/jzhd-m6uv) | NYC Open Data |
| Child care programs | NYC Department of Health and Mental Hygiene | [data.cityofnewyork.us/d/gy3q-4tzp](https://data.cityofnewyork.us/d/gy3q-4tzp) | NYC Open Data |
| DOB NOW job filings | NYC Department of Buildings | [data.cityofnewyork.us/d/w9ak-ipjd](https://data.cityofnewyork.us/d/w9ak-ipjd) | NYC Open Data |
| DOB permits (BIS) | NYC Department of Buildings (Permit Issuance) | [data.cityofnewyork.us/d/ipu4-2q9a](https://data.cityofnewyork.us/d/ipu4-2q9a) | NYC Open Data |
| DOB job filings (BIS) | NYC Department of Buildings (Job Application Filings) | [data.cityofnewyork.us/d/ic3t-wcy2](https://data.cityofnewyork.us/d/ic3t-wcy2) | NYC Open Data |
| Building energy and water | NYC Mayor's Office of Climate and Environmental Justice (Local Law 84) | [data.cityofnewyork.us/d/5zyy-y8am](https://data.cityofnewyork.us/d/5zyy-y8am) | NYC Open Data |
| Citi Bike trips | Lyft / Citi Bike (System Data) | [citibikenyc.com/system-data](https://citibikenyc.com/system-data) | Citi Bike Data License Agreement; only counts by start area are published |

## Tier 2

About 400 more datasets from the city's and state's inventories are pulled and counted by area.
All come from data.cityofnewyork.us (311 of them), data.ny.gov or health.data.ny.gov (85) under
those portals' terms; each one's link is in `packages/catalog/src/tier2.details.gen.json`.

## People in the data

Several sources name people: owners of record in PLUTO and sales records, respondents in housing
litigation and eviction records. bludhaven never names the owner of a one- or two-family home, in
a page, card, title or structured data (ADR 0011), and publishes evictions and complaints as counts.

## Adding a source

Before a source is published, record its licence in the catalog entry and here. A source whose
terms don't allow republishing may sit in the warehouse as a cross-check, but must not reach
`pub/`.
