// Renter studies built from the neighborhood marketing research (project files: findings/neighborhoods):
// citywide facts checked against the source, written for someone choosing or living in an apartment.
// They use the myth-check frame (claims, a table, what it means, how sure). Only derived figures live
// here: counts are from DOF tax bills, HPD complaints and PLUTO, matched to tax lots and 2020
// neighborhoods. No private homes are named; the one building named is a 554-home rental complex.

import type { MythStudy } from "./myth.server";

export const RENTER_STUDIES: MythStudy[] = [
  {
    kind: "myth",
    slug: "you-might-be-rent-stabilized",
    approved: true,
    crumb: "Study",
    kicker: "Study · Citywide · Tax bills 2007 to 2024",
    figure: "51%",
    figureNote:
      "of the apartments in rental buildings built in New York since 2005 are rent-stabilized, on the city's 2024 tax bills",
    title: "Rent-stabilized doesn't mean old. Half the apartments in the city's newer rental buildings are stabilized.",
    lede: "Since 2007, buildings put up after 2005 added about 180,000 rent-stabilized apartments, many of them new towers in Long Island City, Williamsburg, Mott Haven and Downtown Brooklyn that took the 421-a tax break. Over the same years, older buildings lost about 64,000, with the biggest losses on the Upper East and West Sides. If you rent in a building built since 2005, there's a good chance your apartment is stabilized, which limits how much your rent can rise at renewal. Here is how to check.",
    claims: [
      {
        claim: "Rent-stabilized apartments are in old buildings.",
        verdict: "partly true",
        answer:
          "Most still are: 4 in 5 of the city's 994,000 stabilized apartments on the 2024 tax bills are in buildings built before 2005. But 1 in 5 (201,000) are now in buildings built since 2005, up from 1 in 40 on the 2007 bills (22,000).",
        evidence: "DOF property tax bills, rent-stabilized unit counts, 2007 and 2024, matched to PLUTO's year built.",
      },
      {
        claim: "A luxury building can't be stabilized.",
        verdict: "myth",
        answer:
          "Of the 5,465 rental buildings with 6 or more homes built since 2005, 3,360 (61%) list stabilized apartments on their 2024 tax bill, and those apartments are half of all the homes in them. In big new complexes it is often every apartment: 2 North 6th Street on the Williamsburg waterfront lists all 554 of its homes as stabilized.",
        evidence: "DOF tax bills 2024; PLUTO building class, homes and year built. Condo buildings are left out.",
        see: { href: "/b/3023240030", label: "See 2 North 6th Street's tax bill count" },
      },
      {
        claim: "Rent stabilization is disappearing.",
        verdict: "partly true",
        answer:
          "Citywide, the count rose 13% from the 2007 to the 2024 tax bills, from 879,000 to 994,000, because of new buildings. In older buildings it fell about 7%, and in parts of Manhattan far more: the Upper East Side lost 39% (30,723 to 18,887). Yorkville lost 6,279, the most of any neighborhood, and the Upper West Side (Central) 5,522, the second most.",
        evidence: "DOF tax bills 2007 and 2024 by 2020 neighborhood.",
      },
      {
        claim: "Once an apartment is stabilized, it stays stabilized.",
        verdict: "partly true",
        answer:
          "Since the 2019 rent law, the old ways out (a high rent on vacancy, a high income) are closed, so for most apartments this is now close to true. But many newer apartments are stabilized only because the building took a tax break, and they can leave when the break ends. Of 373 buildings built from 1974 to 2004 that listed 20 or more stabilized apartments in 2007, 54 (6,467 apartments) listed none by 2024.",
        evidence: "DOF tax bills 2007 and 2024; the Housing Stability and Tenant Protection Act of 2019.",
      },
    ],
    measures: {
      title: "Where stabilized apartments came and went",
      body: "Share of homes that are rent-stabilized on the 2024 tax bills, the typical (median) neighborhood's share, and the rank among 197 neighborhoods with at least 2,000 homes (1 is the highest share). The note gives the 2007 and 2024 counts.",
      cols: ["Stabilized", "Typical", "Rank"],
      rows: [
        {
          label: "Long Island City-Hunters Point",
          place: 43.0,
          typical: 21.5,
          unit: "%",
          rank: 35,
          of: 197,
          note: "927 in 2007, 13,124 in 2024; 87% in buildings built since 2005",
        },
        {
          label: "Mott Haven-Port Morris",
          place: 42.2,
          typical: 21.5,
          unit: "%",
          rank: 36,
          of: 197,
          note: "4,300 to 11,489; 52% in buildings built since 2005",
        },
        {
          label: "Williamsburg",
          place: 39.9,
          typical: 21.5,
          unit: "%",
          rank: 39,
          of: 197,
          note: "5,450 to 13,780; 62% in buildings built since 2005",
        },
        { label: "Bushwick (West)", place: 37.8, typical: 21.5, unit: "%", rank: 41, of: 197, note: "7,058 to 9,056" },
        {
          label: "Chelsea-Hudson Yards",
          place: 33.4,
          typical: 21.5,
          unit: "%",
          rank: 53,
          of: 197,
          note: "10,587 to 16,007",
        },
        {
          label: "Downtown Brooklyn-DUMBO-Boerum Hill",
          place: 31.1,
          typical: 21.5,
          unit: "%",
          rank: 62,
          of: 197,
          note: "2,090 to 9,074; 78% in buildings built since 2005",
        },
        { label: "East Village", place: 23.0, typical: 21.5, unit: "%", rank: 89, of: 197, note: "12,786 to 9,274" },
        {
          label: "Upper West Side (Central)",
          place: 21.3,
          typical: 21.5,
          unit: "%",
          rank: 102,
          of: 197,
          note: "18,296 to 12,774, the second-largest loss",
        },
        {
          label: "Upper East Side-Yorkville",
          place: 14.3,
          typical: 21.5,
          unit: "%",
          rank: 132,
          of: 197,
          note: "13,561 to 7,282, the largest loss in the city",
        },
        {
          label: "East Midtown-Turtle Bay",
          place: 10.1,
          typical: 21.5,
          unit: "%",
          rank: 146,
          of: 197,
          note: "5,716 to 3,443",
        },
      ],
    },
    blocks: {
      title: "What it means for you",
      body: "Stabilization caps what your landlord can raise the rent by at each renewal, at the rate the city's Rent Guidelines Board sets each year, and gives you the right to renew. Where you stand depends on your building.",
      rows: [
        {
          where: "You rent in a building built since 2005",
          share: "About half these apartments",
          means:
            "Most new rental buildings that took the 421-a tax break had to register some or all of their apartments as stabilized. The asking rent can look like any other new building's, so many tenants don't think to check.",
          todo: "Look up your building here: its page shows how many homes the latest tax bill lists as stabilized. Then ask the state's Homes and Community Renewal for your apartment's rent history; it is free.",
        },
        {
          where: "Your lease gives a lower 'preferential' rent",
          share: "Common in tax-break buildings",
          means:
            "Since June 2019 a landlord can't take a preferential rent away at renewal while you live there. Increases are figured on the rent you actually pay.",
          todo: "Keep every lease and renewal. If a renewal jumps to the higher legal rent, contact Homes and Community Renewal or a tenant lawyer.",
        },
        {
          where: "Your building's tax break is ending",
          share: "Buildings from the 1970s to the 2000s",
          means:
            "Apartments stabilized only because of a 421-a or J-51 tax break can leave stabilization when the benefit ends. Owners are supposed to say in the lease that the stabilization is tied to the tax break.",
          todo: "Read your lease rider. If it never said so, ask a tenant lawyer whether your apartment can leave while you live there.",
        },
        {
          where: "You rent in an older building that lost stabilized apartments",
          share: "About 64,000 fewer since 2007",
          means:
            "Before 2019, apartments could leave when the rent passed a threshold on vacancy, or after renovations. Some removals were legal and some were not; the tax bills only show that the count fell.",
          todo: "Ask for the rent history. A large jump between two tenants is the thing to ask a tenant lawyer or Homes and Community Renewal about.",
        },
      ],
    },
    history: {
      title: "How it got this way",
      rows: [
        { when: "1969", what: "New York City passes the Rent Stabilization Law." },
        {
          when: "1971",
          what: "The 421-a tax break for new apartment buildings begins. Rental apartments in buildings that take it are stabilized while the benefit lasts.",
        },
        { when: "1993", what: "Apartments over a rent threshold can leave stabilization when they fall vacant." },
        { when: "2005", what: "The Williamsburg and Greenpoint waterfront is rezoned for towers." },
        { when: "2017", what: "421-a is renewed as Affordable New York." },
        {
          when: "2019",
          what: "The Housing Stability and Tenant Protection Act ends vacancy and high-income deregulation.",
        },
        { when: "2022", what: "421-a closes to new projects; 485-x replaces it in 2024." },
      ],
    },
    sure: "The counts are the number of stabilized apartments landlords report on the city's tax bills, read for every tax lot in the city in each year, so nothing here is a sample. The citywide total, 994,000 in 2024, is in line with the city's Housing and Vacancy Survey, which counts close to a million.",
    notShown:
      "The tax bills show a building's count, not which apartments, and not a legal ruling: a landlord can report wrongly either way. Some condo buildings are billed on one lot, so a few counts sit on the wrong lot. Neighborhoods here are 2020 neighborhoods (NTAs), not the names listings use.",
    method: [
      "Rent-stabilized unit counts come from the Department of Finance's property tax bills: 2007 to 2017 as scraped by taxbills.nyc, and 2018 to 2024 as read by JustFix's nyc-doffer. Each count is matched to a tax lot in PLUTO and placed in a 2020 neighborhood by its census tract.",
      "A building counts as built since 2005 when PLUTO's year built is 2005 or later. Rental buildings are those with 6 or more homes whose building class is not a condominium. A building's stabilized count is capped at its homes when computing shares.",
      "Shares are stabilized apartments over all homes in the neighborhood, including condos and co-ops. Ranks are among the 197 neighborhoods with at least 2,000 homes, and the typical neighborhood is their median.",
    ],
    sources: [
      {
        name: "Department of Finance tax bills",
        note: "Rent-stabilized unit counts via taxbills.nyc (John Krauss, CC BY-SA 4.0) and JustFix nyc-doffer.",
      },
      {
        name: "NYC Open Data",
        note: "PLUTO (64uk-42ks) for homes, year built and building class; 2020 census tracts and neighborhoods (63ge-mke6).",
      },
      {
        name: "New York State",
        note: "Housing Stability and Tenant Protection Act of 2019; Homes and Community Renewal rent history requests.",
      },
    ],
    date: "2026-11-30",
  },
  {
    kind: "myth",
    slug: "the-building-not-the-block",
    approved: true,
    crumb: "Study",
    kicker: "Study · Citywide · HPD complaints 2023 to 2025",
    figure: "2%",
    figureNote: "of the city's rental buildings drew about 6 in 10 of its heat and hot-water complaints in 2025",
    title: "A cold apartment is about the building, not the neighborhood.",
    lede: "In 2025, a small group of buildings drew most of the city's heat complaints, and more than half of New York's apartments were in buildings with none all year. The same buildings come back winter after winter: a building with heat complaints in each of the two winters before had 18 times as many per home in 2025 as one with none. A neighborhood's reputation tells you little. The building's record tells you a lot.",
    claims: [
      {
        claim: "Some neighborhoods just have bad heat.",
        verdict: "partly true",
        answer:
          "Neighborhoods do differ: heat complaints ran from 4.5 to 387 per 1,000 homes in 2025, against a typical 75. But inside every one, a few buildings carry it. Even in the 20 neighborhoods with the most complaints per home, half of the rental buildings (52%) had none all year.",
        evidence: "HPD heat and hot water complaints, 2025, by building; homes in buildings with 3 or more from PLUTO.",
      },
      {
        claim: "Last winter was a one-off.",
        verdict: "myth",
        answer:
          "Of the 3,449 buildings in the top 2% for heat complaints in 2024, 94% were in the top tenth again in 2025, and 57% were back in the top 2%. Only 2% of them had none. Of the 137,000 buildings with no heat complaints in 2023 or 2024, 94% had none in 2025 too.",
        evidence: "HPD heat and hot water complaints, 2023, 2024 and 2025, by building.",
      },
      {
        claim: "A nice neighborhood means a warm building.",
        verdict: "myth",
        answer:
          "In the 20 neighborhoods with the fewest heat complaints per home, 1 in 10 apartments was in a building with 10 or more heat complaints in 2025: 178 buildings.",
        evidence: "HPD heat and hot water complaints, 2025; PLUTO.",
      },
      {
        claim: "Old buildings are cold.",
        verdict: "partly true",
        answer:
          "Buildings from before 1940 draw about 4 times the heat complaints per home of buildings built since 1974 (157 against 39 per 1,000). But 4 in 5 of them (82%) had none in 2025. A prewar walk-up with a good record is a good bet.",
        evidence: "HPD complaints 2025; PLUTO year built.",
      },
    ],
    measures: {
      title: "The same pattern in every neighborhood",
      body: "For each place, the share of 2025 heat complaints that came from its top 2% of rental buildings, the share of its apartments those buildings hold, and (None) the share of its apartments in buildings with no heat complaint all year. The note gives complaints per 1,000 homes.",
      cols: ["Top 2% drew", "Their homes", "None"],
      rows: [
        {
          label: "New York City",
          place: 64.2,
          typical: 12.2,
          unit: "%",
          extra: "54%",
          note: "172,543 rental buildings; 102 complaints per 1,000 homes",
        },
        { label: "Upper West Side", place: 59.6, typical: 5.5, unit: "%", extra: "65%", note: "46 per 1,000 homes" },
        { label: "Williamsburg", place: 57.8, typical: 5.2, unit: "%", extra: "66%", note: "49 per 1,000 homes" },
        {
          label: "Midtown East",
          place: 57.8,
          typical: 4.0,
          unit: "%",
          extra: "64%",
          note: "Murray Hill, Kips Bay, Turtle Bay; 22 per 1,000 homes",
        },
        { label: "Bushwick", place: 56.4, typical: 5.9, unit: "%", extra: "71%", note: "78 per 1,000 homes" },
        { label: "Upper East Side", place: 50.7, typical: 8.6, unit: "%", extra: "67%", note: "21 per 1,000 homes" },
      ],
    },
    blocks: {
      title: "What it means for you",
      body: "The best predictor of next winter is the building's last two. Every building page here shows its HPD complaints by month.",
      rows: [
        {
          where: "Before you sign anywhere",
          share: "Every building",
          means:
            "A building with heat complaints in both of the last two winters drew 255 per 1,000 homes in 2025; one with none drew 14. That gap, 18 times, is far bigger than the gap between most neighborhoods.",
          todo: "Look up the address here and open its HPD complaints. If heat shows up winter after winter, ask the landlord what was fixed, and ask a current tenant.",
        },
        {
          where: "Your building is one of the few",
          share: "About 3,450 buildings citywide",
          means:
            "From October 1 to May 31, it must be at least 68°F inside from 6 a.m. to 10 p.m. when it is below 55°F outside, and at least 62°F overnight. Hot water must be at least 120°F all year.",
          todo: "Call 311 each time it happens, so HPD can inspect. HPD can make emergency repairs and bill the owner, and tenants can bring a repair case (an HP action) in Housing Court.",
        },
        {
          where: "A prewar walk-up",
          share: "1.3 million homes in buildings from before 1940",
          means: "More likely to have heat trouble than a newer building, but most had none in 2025.",
          todo: "Judge the building, not its age: check its record and ask whether the boiler has been replaced.",
        },
        {
          where: "A neighborhood with a bad name",
          share: "The 20 with the most complaints",
          means: "Half of their rental buildings had no heat complaint all year.",
          todo: "Don't rule out a block by its reputation. Look up the buildings you're considering one by one.",
        },
      ],
    },
    sure: "Every heat complaint the city received is counted, so nothing here is a sample. Checked against NYC Open Data directly: the top 2% of buildings by complaints (3,451) drew 61% of all 315,142 heat complaints received in 2025, close to the 64% here, which leaves out complaints that name no building.",
    notShown:
      "A complaint is a tenant's report, not proof the heat was off, and some tenants call more readily than others. Big buildings draw more complaints just by size, which is why the table shows how many homes the top 2% hold. Co-op and condo owners may call HPD less than renters.",
    method: [
      "Heat and hot water complaints come from HPD's complaints and problems records, counted once per complaint by tax lot and calendar year. Buildings are tax lots with 3 or more homes in PLUTO, placed in 2020 neighborhoods by census tract.",
      "The top 2% is the 2% of rental buildings with the most complaints in the year, in the city or in each neighborhood. Year-to-year comparisons use the same buildings' 2023, 2024 and 2025 counts.",
      "Neighborhood rates are complaints per 1,000 homes in buildings with 3 or more, among neighborhoods with at least 2,000 such homes. Midtown East is Murray Hill-Kips Bay with East Midtown-Turtle Bay; the Upper East and West Sides are three neighborhoods each.",
    ],
    sources: [
      {
        name: "NYC Open Data",
        note: "HPD Housing Maintenance Code Complaints and Problems (ygpa-z7cr); PLUTO (64uk-42ks); 2020 census tracts and neighborhoods (63ge-mke6).",
      },
      { name: "NYC Housing Maintenance Code", note: "Heat season temperatures and hot water rules (HPD)." },
    ],
    date: "2026-11-30",
  },
];
