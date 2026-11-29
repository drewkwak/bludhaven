// Seasonal studies: how a monthly measure swings over the calendar year once the long-run trend is taken
// out. Written up by hand from the analysis in the project files (studies/rent-seasons); only derived
// figures live here, never the source series, which belong to their publishers.

export type Month = "Jan" | "Feb" | "Mar" | "Apr" | "May" | "Jun" | "Jul" | "Aug" | "Sep" | "Oct" | "Nov" | "Dec";
export type SeasonPlace = {
  name: string;
  boro: string;
  /** The cheapest month on average. */
  lo: Month;
  /** January and February against July and August, % (negative: winter is cheaper). */
  gap: number;
  /** Years in which January and February came in under July and August, of `years`. */
  won: number;
  years: number;
};
export type SeasonStudy = {
  kind: "season";
  slug: string;
  approved: boolean;
  kicker: string;
  /** The headline gap, % between the cheapest and the priciest month. */
  figure: number;
  title: string;
  lede: string;
  /** Rent against its own trend by calendar month, Jan..Dec, %. */
  rent: { long: number[]; recent: number[]; longLabel: string; recentLabel: string };
  /** Listings against their trend by calendar month, Jan..Dec, %. */
  listings: number[];
  /** Share of listings with a price cut by calendar month, Jan..Dec, %. */
  cuts: number[];
  caption: string;
  /** Short facts in the cut row. */
  facts: { label: string; range: string; note: string }[];
  /** Splits shown as bars: the gap between cheapest and priciest month, %. */
  splits: { title: string; body: string; rows: { label: string; gap: number; note: string }[] }[];
  tradeoff: { title: string; body: string };
  places: { title: string; body: string; rows: SeasonPlace[] };
  sure: string;
  notShown: string;
  method: string[];
  sources: { name: string; note: string }[];
  date: string;
};

export const SEASON_STUDIES: SeasonStudy[] = [
  {
    kind: "season",
    slug: "cheapest-month-to-rent",
    approved: false,
    kicker: "Study · Citywide · 2010 to 2025",
    figure: 5,
    title: "Sign a New York lease in winter and you'd pay about 5% less than in August.",
    lede: "Asking rents dip every winter and peak every summer. On today's typical $4,100 apartment that's about $200 a month, or $2,400 over a year's lease. Since 2022 the swing has nearly doubled, to about 9%.",
    rent: {
      long: [-2.02, -2.35, -2.3, -0.27, 1.45, 1.84, 2.38, 2.8, 2.26, 0.42, -2.26, -1.95],
      recent: [-3.45, -3.06, -2.92, 0.77, 2.45, 3.84, 5.01, 4.09, 1.91, -0.73, -3.74, -4.16],
      longLabel: "2010 to 2025",
      recentLabel: "2022 to 2025",
    },
    listings: [-8, -11, -4, -1, 6, 12, 16, 15, 1, -2, -10, -15],
    cuts: [15.2, 14.3, 14.5, 13.0, 13.2, 14.2, 14.9, 16.7, 18.4, 19.9, 18.7, 15.3],
    caption:
      "Median asking rent for apartments listed on StreetEasy across New York City, each month against its own 12-month trend, so a year of rising rents doesn't count as a season. Solid: the typical month from 2010 to 2025, leaving out the pandemic years 2020 and 2021. Dashed: 2022 to 2025 alone.",
    facts: [
      { label: "Winter cheaper than summer", range: "14 of 15 years", note: "Every year since 2013" },
      { label: "Cheapest months", range: "Nov to Mar", note: "All within half a point" },
      { label: "Priciest month", range: "August", note: "July since 2022" },
      { label: "Same apartments only", range: "3.2%", note: "Zillow's repeat-rent index" },
    ],
    splits: [
      {
        title: "By borough",
        body: "Brooklyn and Queens swing the most. Manhattan swings less and peaks later. In Staten Island there are too few listings to see a season.",
        rows: [
          { label: "Brooklyn", gap: 6.4, note: "Feb low, Aug high" },
          { label: "Queens", gap: 6.4, note: "Feb low, Aug high" },
          { label: "Bronx", gap: 4.6, note: "Jan low, Jun high" },
          { label: "Manhattan", gap: 3.4, note: "Jan low, Sep high" },
        ],
      },
      {
        title: "By size",
        body: "The bigger the apartment, the bigger the swing. Families move in summer, between school years, and pay for it.",
        rows: [
          { label: "Studio", gap: 2.3, note: "Jan low, Jun high" },
          { label: "One bedroom", gap: 3.7, note: "Nov low, Aug high" },
          { label: "Two bedrooms", gap: 5.0, note: "Feb low, Sep high" },
          { label: "Three or more", gap: 9.8, note: "Feb low, Sep high" },
        ],
      },
    ],
    tradeoff: {
      title: "The catch: fewer apartments",
      body: "Winter is cheaper because fewer people move, and fewer apartments come up. In July and August about a third more apartments are listed than in December to February. Landlords cut asking rents most in autumn: about one listing in five has a cut in October, against one in eight in April. If you can, start looking in October or November, when rents are already falling and there is still a fair choice.",
    },
    places: {
      title: "Neighborhood by neighborhood",
      body: "January and February against July and August, in the 44 neighborhoods with at least 150 rentals listed in a typical month. The count is the years winter came in cheaper.",
      rows: [
        { name: "Battery Park City", boro: "Manhattan", lo: "Mar", gap: -9.6, won: 13, years: 13 },
        { name: "East Village", boro: "Manhattan", lo: "Dec", gap: -7.0, won: 13, years: 13 },
        { name: "Greenpoint", boro: "Brooklyn", lo: "Feb", gap: -7.0, won: 13, years: 13 },
        { name: "Central Harlem", boro: "Manhattan", lo: "Jan", gap: -6.7, won: 11, years: 13 },
        { name: "Bushwick", boro: "Brooklyn", lo: "Jan", gap: -6.1, won: 13, years: 13 },
        { name: "Crown Heights", boro: "Brooklyn", lo: "Dec", gap: -6.0, won: 12, years: 13 },
        { name: "Fort Greene", boro: "Brooklyn", lo: "Jan", gap: -5.7, won: 12, years: 13 },
        { name: "Tribeca", boro: "Manhattan", lo: "Mar", gap: -5.6, won: 10, years: 13 },
        { name: "Bedford-Stuyvesant", boro: "Brooklyn", lo: "Mar", gap: -5.2, won: 12, years: 13 },
        { name: "Astoria", boro: "Queens", lo: "Feb", gap: -5.1, won: 12, years: 13 },
        { name: "Prospect Heights", boro: "Brooklyn", lo: "Jan", gap: -5.1, won: 12, years: 13 },
        { name: "Prospect Lefferts Gardens", boro: "Brooklyn", lo: "Nov", gap: -5.0, won: 10, years: 13 },
        { name: "Long Island City", boro: "Queens", lo: "Jan", gap: -4.9, won: 11, years: 13 },
        { name: "Williamsburg", boro: "Brooklyn", lo: "Dec", gap: -4.8, won: 11, years: 13 },
        { name: "Ridgewood", boro: "Queens", lo: "Jan", gap: -4.7, won: 11, years: 13 },
        { name: "Flatbush", boro: "Brooklyn", lo: "Dec", gap: -4.4, won: 11, years: 13 },
        { name: "Midwood", boro: "Brooklyn", lo: "Jan", gap: -4.2, won: 10, years: 13 },
        { name: "Hamilton Heights", boro: "Manhattan", lo: "Apr", gap: -4.1, won: 11, years: 13 },
        { name: "East Harlem", boro: "Manhattan", lo: "Dec", gap: -4.1, won: 11, years: 13 },
        { name: "Lower East Side", boro: "Manhattan", lo: "Dec", gap: -4.0, won: 11, years: 13 },
        { name: "Park Slope", boro: "Brooklyn", lo: "Mar", gap: -3.6, won: 12, years: 13 },
        { name: "Forest Hills", boro: "Queens", lo: "Mar", gap: -3.4, won: 13, years: 13 },
        { name: "East Flatbush", boro: "Brooklyn", lo: "Nov", gap: -3.2, won: 9, years: 13 },
        { name: "Downtown Brooklyn", boro: "Brooklyn", lo: "Jan", gap: -3.2, won: 11, years: 13 },
        { name: "Midtown South", boro: "Manhattan", lo: "Mar", gap: -3.2, won: 11, years: 13 },
        { name: "Bay Ridge", boro: "Brooklyn", lo: "Mar", gap: -3.1, won: 10, years: 13 },
        { name: "Flatiron", boro: "Manhattan", lo: "Dec", gap: -3.1, won: 10, years: 13 },
        { name: "Midtown East", boro: "Manhattan", lo: "Jan", gap: -3.0, won: 12, years: 13 },
        { name: "Flushing", boro: "Queens", lo: "Feb", gap: -2.9, won: 10, years: 13 },
        { name: "Brooklyn Heights", boro: "Brooklyn", lo: "May", gap: -2.8, won: 7, years: 13 },
        { name: "Washington Heights", boro: "Manhattan", lo: "Nov", gap: -2.6, won: 11, years: 13 },
        { name: "Midtown West", boro: "Manhattan", lo: "Dec", gap: -2.5, won: 11, years: 13 },
        { name: "Financial District", boro: "Manhattan", lo: "Jan", gap: -2.1, won: 11, years: 13 },
        { name: "Clinton Hill", boro: "Brooklyn", lo: "Jan", gap: -1.9, won: 10, years: 13 },
        { name: "Chelsea", boro: "Manhattan", lo: "Dec", gap: -1.8, won: 12, years: 13 },
        { name: "Upper West Side", boro: "Manhattan", lo: "Apr", gap: -1.8, won: 12, years: 13 },
        { name: "West Village", boro: "Manhattan", lo: "Mar", gap: -0.5, won: 9, years: 13 },
        { name: "Jamaica", boro: "Queens", lo: "Apr", gap: -0.3, won: 7, years: 12 },
        { name: "Midtown", boro: "Manhattan", lo: "Dec", gap: 0.1, won: 7, years: 13 },
        { name: "Upper East Side", boro: "Manhattan", lo: "Apr", gap: 0.2, won: 4, years: 13 },
        { name: "Gramercy Park", boro: "Manhattan", lo: "Apr", gap: 0.5, won: 3, years: 13 },
        { name: "Mott Haven", boro: "Bronx", lo: "Aug", gap: 1.1, won: 7, years: 13 },
        { name: "Greenwich Village", boro: "Manhattan", lo: "Jul", gap: 2.3, won: 3, years: 13 },
        { name: "Soho", boro: "Manhattan", lo: "Jul", gap: 9.2, won: 2, years: 13 },
      ],
    },
    sure: "Winter came in cheaper than the summer of the same year in 14 of the 15 full years since 2011; the one miss was 2012. Two independent measures agree on the shape: StreetEasy's median asking rent and Zillow's rent index both bottom out in January or February and top out in August. 38 of the 44 busiest rental neighborhoods show it.",
    notShown:
      "These are asking rents, not signed leases: a landlord who gives a free month in winter shows up here only as a listing without a cut. Part of the gap is which apartments are listed: bigger, pricier ones come up in summer. Comparing the same apartments only (Zillow), the gap is about 3%, not 5%. Zillow's index is smoothed, which flattens and delays its swing a little. Rent-stabilized renewals, set once a year by the Rent Guidelines Board, aren't in this data at all.",
    method: [
      "Each month's citywide median asking rent is divided by a centered 12-month average around it, so rents rising or falling over the year don't count as a season. The typical month is the median of those ratios across years.",
      "The headline uses 2010 to 2025 and leaves out 2020 and 2021, when the pandemic emptied the city in the summer and filled it again in the winter. Keeping them changes the gap by less than a tenth of a point.",
      "As a check, Zillow publishes its rent index both as observed and with the season taken out; the ratio of the two is Zillow's own seasonal pattern. It runs from January (1.6% under trend) to August (1.6% over) for New York City.",
      "Neighborhoods are shown only where at least 150 rentals are listed in a typical month since 2022, so one or two listings can't swing a median. Smaller neighborhoods vary far more from year to year and are left out.",
      "Listings are StreetEasy's monthly count of rentals on the market, against their own trend. Price cuts are the share of listings whose asking rent was reduced, averaged by month.",
    ],
    sources: [
      {
        name: "StreetEasy Data Dashboard",
        note: "Median asking rent, rental inventory and share of rent cuts, monthly by borough and neighborhood, January 2010 to October 2026. Source: StreetEasy.",
      },
      {
        name: "Zillow Observed Rent Index (ZORI)",
        note: "All homes plus multifamily, smoothed, with and without seasonal adjustment, New York City and boroughs, January 2015 to October 2026. Source: Zillow.",
      },
    ],
    date: "2026-11-29",
  },
];
