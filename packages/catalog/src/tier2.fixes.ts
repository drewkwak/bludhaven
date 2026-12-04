// Publishers' full names and agencies for generated (tier 2) datasets whose inventory rows were cut
// off (agency at 30 characters, title at 70). Checked against each dataset's Socrata metadata
// (/api/views/<id>.json: name and attribution). Applied over tier2.details.gen.json, so a regenerate keeps
// them. Only the lazy details chunk carries them: menus keep the short names, /catalog shows these.

/** id -> full dataset name. */
export const TIER2_NAMES: Record<string, string> = {
  "421-a-affordable-new-york": "421-a(16) Affordable New York Housing Program Completion Extension - Letters of Intent",
  "485-x-affordable-neighborhoods":
    "485-x Affordable Neighborhoods for New Yorkers: Registrations of Prospective Applicants for Tax Benefits",
  "active-appearance-enhancement": "Active Appearance Enhancement and Barber Business and Area Renter Licensees",
  "advanced-clean-trucks-one-time": "Advanced Clean Trucks (ACT) One-Time Fleet Reporting Vehicle Data: 2022-2024",
  "capital-projects-nys-thruway": "Capital Projects, NYS Thruway Authority Capital Programs: Beginning 2005",
  "chronic-disease-evidence-based":
    "Chronic Disease Evidence-Based Self-Management Programs (QTAC): Location, Delivery and Capacity Data",
  "city-of-new-york-municipal-solar":
    "City of New York Municipal Solar-Readiness Assessment (Local Law 24 of 2016) data",
  "deer-tick-surveillance-nymphs":
    "Deer Tick Surveillance: Nymphs (May to Sept) excluding Powassan virus: Beginning 2008",
  "department-for-the-aging-senior":
    "Department for the Aging (NYC Aging) - Senior Center Local Law 140 Provider Data - FY 2020",
  "department-of-motor-vehicles": "Department of Motor Vehicles Registration Transactions: Two Year Window",
  "dof-condominium-comparable-5": "DOF: Condominium Comparable Rental Income – Staten Island – FY 2011/2012",
  "energy-and-water-data-disclosure":
    "Energy and Water Data Disclosure for Local Law 84 2021 (Data for Calendar Year 2020)",
  "energy-and-water-data-disclosure-2":
    "Energy and Water Data Disclosure for Local Law 84 2011 (Data for Calendar Year 2010)",
  "energy-and-water-data-disclosure-3":
    "Energy and Water Data Disclosure for Local Law 84 2013 (Data for Calendar Year 2012)",
  "energy-and-water-data-disclosure-4":
    "Energy and Water Data Disclosure for Local Law 84 2022 (Data for Calendar Year 2021)",
  "green-jobs-green-new-york":
    "Green Jobs - Green New York (GJGNY) Residential Loan Portfolio: Beginning November 2010",
  "healthy-neighborhoods-program":
    "Healthy Neighborhoods Program, Housing Demographics and Conditions, Initial Visits and Revisits: Beginning 2006 - 2009 Funding Cycle",
  "industrial-and-commercial":
    "Industrial & Commercial Abatement Program (ICAP) Businesses that received EO50 certificate of approval from SBS",
  "local-law-8-of-2020-complaints":
    "Local Law 8 of 2020 – Complaints of Illegal Parking of Vehicles Operated on Behalf of the City",
  "low-income-housing-tax-credits": "Low Income Housing Tax Credits Awarded by HPD: Project-Level (9% Awards)",
  "low-income-housing-tax-credits-2": "Low Income Housing Tax Credits Awarded by HPD: Project-Level (4% Awards)",
  "mayor-s-office-to-end-domestic": "Mayor’s Office to End Domestic and Gender-Based Violence Resource Directory",
  "mta-bus-automated-camera": "MTA Bus Automated Camera Enforcement Violations: Beginning October 2019",
  "non-public-school-security-guard":
    "Non-Public School Security Guard Reimbursement Program - Qualified Provider List",
  "radiation-producing-equipment":
    "Radiation Producing Equipment and Radioactive Materials: Licenses, Registrations, and Certified Registrations",
  "registered-retail-dealers-of": "Registered Retail Dealers of Cigarettes and Tobacco Products and Vapor Products",
  "school-immunization-survey-from":
    "School Immunization Survey: From School Year 2012-2013 Through School Year 2018-2019",
  "small-business-services-equal":
    "Small Business Services (SBS) Equal Employment Opportunity (EO 50) Certified Businesses",
  "state-university-construction-2":
    "State University Construction Fund (SUCF) Request for Qualifications (RFQs) Responders: Beginning 2000",
  "state-university-of-new-york":
    "State University of New York (SUNY) Campus Locations with Websites, Enrollment and Select Program Offerings",
  "suitability-of-city-owned-and":
    "Suitability of City-Owned and Leased Property for Urban Agriculture (LL 48 of 2011)",
  "verified-locations-for-nyc-city": "Verified Locations for NYC City-Funded Social Service Contracts - Sites",
  "verified-locations-for-nyc-city-2": "Verified Locations for NYC City-Funded Social Service Contracts - Providers",
};

/** id -> full publishing agency. */
export const TIER2_SOURCES: Record<string, string> = {
  "1995-street-tree-census": "Department of Parks and Recreation",
  "511-ny-events-beginning-2010": "New York State Department of Transportation",
  "adding-chemicals-to-water-supply": "Department of Health and Mental Hygiene",
  "advanced-clean-trucks-one-time": "New York State Department of Environmental Conservation",
  "asbestos-control-program": "Department of Environmental Protection",
  "bank-owned-atm-locations-in-new": "Department of Financial Services",
  "blood-pressure-checks-on-nyc": "Department of Health and Mental Hygiene",
  "bridge-conditions-nys-department": "New York State Department of Transportation",
  "bulk-storage-facilities-in-new": "New York State Department of Environmental Conservation",
  "capital-projects-nys-thruway": "New York State Thruway Authority",
  "certified-plant-dealers": "New York State Department of Agriculture and Markets",
  "child-care-regulated-programs": "NYS Office of Children and Family Services",
  "contractor-registry-certificate": "New York State Department of Labor",
  "current-sla-inactive-licenses": "New York State Liquor Authority",
  "current-sla-pending-licenses": "New York State Liquor Authority",
  "currently-licensed-real-estate": "New York State Department of State",
  "department-of-motor-vehicle": "NYS Department of Motor Vehicles",
  "department-of-motor-vehicles": "New York State Department of Motor Vehicles",
  "directory-of-family-justice": "Mayor’s Office to End Domestic and Gender-Based Violence",
  "dmv-office-locations-hours-and": "NYS Department of Motor Vehicles",
  "dohmh-health-map-hepatitis": "Department of Health and Mental Hygiene",
  "dohmh-hiv-service-directory": "Department of Health and Mental Hygiene",
  "dohmh-indoor-environmental": "Department of Health and Mental Hygiene",
  "dohmh-school-cafeteria": "Department of Health and Mental Hygiene",
  "dohmh-school-cafeteria-2": "Department of Health and Mental Hygiene",
  "environmental-remediation-sites": "New York State Department of Environmental Conservation",
  "equitable-health-systems-health": "Department of Health and Mental Hygiene",
  "farmers-markets-in-new-york": "New York State Department of Agriculture and Markets",
  "food-safety-inspections-current": "Department of Agriculture and Markets",
  "green-jobs-green-new-york": "New York State Energy Research and Development Authority",
  "guides-currently-licensed-in-new": "New York State Department of Environmental Conservation",
  "large-scale-renewable-projects": "New York State Energy Research and Development Authority",
  "local-mental-health-programs": "New York State Office of Mental Health",
  "mayor-s-office-to-end-domestic": "Mayor’s Office to End Domestic and Gender-Based Violence",
  "mbpo-broadway-storefront-vacancy": "Manhattan Borough President's Office",
  "mined-land-permits-beginning": "New York State Department of Environmental Conservation",
  "mta-bus-automated-camera": "Metropolitan Transportation Authority",
  "mta-bus-route-segment-speeds": "Metropolitan Transportation Authority",
  "mta-subway-elevator-and": "Metropolitan Transportation Authority",
  "mta-subway-entrances-and-exits": "Metropolitan Transportation Authority",
  "mta-subway-station-monthly": "Metropolitan Transportation Authority",
  "national-register-of-historic": "NYS State Historic Preservation Office",
  "new-york-state-child-support": "NYS Department of Taxation and Finance",
  "new-york-state-registered-tax": "New York State Department of Taxation and Finance",
  "new-york-state-tax-warrants": "New York State Department of Taxation and Finance",
  "nursery-growers-and-greenhouse": "New York State Department of Agriculture and Markets",
  "nyc-condom-availability-program": "Department of Health and Mental Hygiene",
  "nyc-cooling-tower-registrations": "Department of Health and Mental Hygiene",
  "nyc-cooling-tower-system": "Department of Health and Mental Hygiene",
  "nysdot-highway-record-plans": "New York State Department of Transportation",
  "ocm-medical-cannabis-healthcare": "NYS Office of Cannabis Management",
  "oil-and-gas-annual-production":
    "New York State Department of Environmental Conservation Division of Mineral Resources",
  "oil-and-gas-summary-production": "New York State Department of Environmental Conservation",
  "oil-gas-and-other-regulated":
    "New York State Department of Environmental Conservation, Division of Mineral Resources",
  "permitted-nonpotable-wells": "Department of Health and Mental Hygiene",
  "radiation-producing-equipment": "Department of Health and Mental Hygiene (DOHMH)",
  "recognized-shop-healthy-stores": "Department of Health and Mental Hygiene",
  "register-of-community-board": "New York City Office of Management and Budget",
  "registered-retail-dealers-of": "NYS Department of Taxation and Finance",
  "retail-food-stores": "New York State Department of Agriculture and Markets",
  "solar-electric-programs-reported": "New York State Energy Research and Development Authority",
  "solid-waste-management": "Department of Environmental Conservation",
  "spdes-multi-sector-general": "New York State Department of Environmental Conservation",
  "spill-incidents": "New York State Department of Environmental Conservation",
  "state-university-construction": "State University Construction Fund - IS Department",
  "state-university-construction-2": "State University Construction Fund",
  "tourism-grants-2": "Office of the Brooklyn Borough President",
  "verified-locations-for-nyc-city":
    "Department of Social Services, the Department of Probation, Small Business Services, Mayor's Office of Criminal Justice, Department of Youth and Community Development, Department of Aging, Department of Health and Mental Hygiene",
  "verified-locations-for-nyc-city-2":
    "Department of Social Services, the Department of Probation, Small Business Services, Mayor's Office of Criminal Justice",
  "workplace-safety-and-loss": "New York State Department of Labor",
};
