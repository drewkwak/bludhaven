import type { Polarity } from "./relevance";

// What Worth knowing may say, unasked, about a place. A short list on purpose: scanning every
// published category put boiler-inspection paperwork states, locker reservations and trade-licence
// counts in front of people deciding where to live. Each measure here is something a resident would
// want to know and can act on, and is a record of what happened rather than of how an agency files it.
//
// To add one: `<dataset>` or `<dataset>.<category>`, as its cube is keyed.
// The value says how more of it reads: a problem, good news (so having few is what stands out), or a
// plain fact.
export const WORTH_KNOWING: ReadonlyMap<string, Polarity> = new Map<string, Polarity>([
  // Homes and landlords
  ["hpd", "worse"],
  ["hpdcomplaints.heat-hot-water", "worse"],
  ["hpdcomplaints.water-leak", "worse"],
  ["hpdcomplaints.unsanitary-condition", "worse"],
  ["hpdcomplaints.electric", "worse"],
  ["litigations", "worse"],
  ["litigations.tenant-action-harrassment", "worse"],
  ["evictions", "worse"],
  ["bedbugs.infested_units", "worse"],
  ["rodents.failed-for-rat-activity", "worse"],
  ["dohmh-indoor-environmental", "worse"],
  // Safety
  ["crimetypes.felony-assault", "worse"],
  ["crimetypes.robbery", "worse"],
  ["crimetypes.burglary", "worse"],
  ["crimetypes.car-theft", "worse"],
  ["crimetypes.petit-larceny-theft", "worse"],
  ["shootings", "worse"],
  ["collisions.pedestrians_injured", "worse"],
  ["collisions.cyclists_injured", "worse"],
  // Streets and noise
  ["noise311.night", "worse"],
  ["311x.illegal-parking", "worse"],
  ["311x.blocked-driveway", "worse"],
  ["311x.abandoned-vehicle", "worse"],
  ["311x.street-condition", "worse"],
  ["311x.street-light-condition", "worse"],
  ["311x.water-system", "worse"],
  // What is being built, and unsafe work
  ["dobbisjobs.demolition", "neutral"],
  ["affordable", "better"],
  ["dobcomplaints.illegal-conversion", "worse"],
  ["dobcomplaints.after-hours-work-illegal", "worse"],
  ["dobcomplaints.elevator-defective-inoperative", "worse"],
  // Shops and cleanups
  ["storefronts.vacant", "worse"],
  ["environmental-remediation-sites", "worse"],
]);
