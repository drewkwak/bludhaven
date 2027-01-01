#!/usr/bin/env bun
// bun pipeline <command>. Each step reads the previous step's output under DATA_DIR.
import { log } from "./log";

const [cmd, ...args] = process.argv.slice(2);
const commands: Record<string, () => Promise<unknown>> = {
  "rent:import": async () => (await import("./sources/rent/import")).importRent(),
  "geo:fetch": async () => (await import("./geo/fetch")).fetchBoundaries(),
  "geo:build": async () => (await import("./tiles/build")).buildGeo(),
  "rent:cubes": async () => (await import("./cubes/rent/build")).buildRent(),
  "events:pull": async () => (await import("./sources/socrata/pull")).pullAll(args),
  "events:cubes": async () => (await import("./cubes/events/build")).buildEvents(args),
  "points:refs": async () => (await import("./sources/points/refs")).pullRefs(),
  "points:pull": async () => (await import("./sources/points/pull")).pullPoints(args.filter((a) => !a.startsWith("--")), { force: args.includes("--force"), resume: args.includes("--resume") }),
  "citibike:pull": async () => (await import("./sources/citibike/pull")).pullCitibike(args[0] ? Number(args[0]) : undefined),
  "points:tier2:refine": async () => (await import("./sources/points/tier2")).refineTier2(args[0] ?? "../bludhaven/.data/raw/inventory-socrata.csv"),
  "points:tier2": async () => (await import("./sources/points/tier2")).generateTier2(args[0] ?? "../bludhaven/.data/raw/inventory-socrata.csv"),
  "points:cubes": async () => (await import("./cubes/points/build")).buildPoints(args),
  "sets:nycha": async () => (await import("./sets/nycha")).buildNycha(),
  "sets:acs": async () => (await import("./sets/acs")).buildAcs(),
  "sets:birthplace": async () => (await import("./sets/birthplace")).buildBirthplace(),
  "sets:restaurants": async () => (await import("./sets/restaurants")).buildRestaurants(),
  "sets:lotfacts": async () => (await import("./sets/lotfacts")).buildLotFacts({ accept: args.includes("--accept") }),
  "sets:areas": async () => (await import("./sets/areas.split")).buildAreas(),
  "sets:schools": async () => (await import("./sets/schools")).buildSchools(),
  "sets:environment": async () => (await import("./sets/environment")).buildEnvironment(),
  "sets:precincts": async () => (await import("./sets/precincts")).buildPrecincts(),
  "sets:bikelanes": async () => (await import("./sets/bikelanes")).buildBikeLanes(),
  "sets:intersections": async () => (await import("./sets/intersections")).buildIntersections(),
  "sets:pumsrent": async () => (await import("./sets/pumsrent")).buildPumsRent(),
  "sets:ehdp": async () => (await import("./sets/ehdp")).buildEhdp(),
  "sets:monthly": async () => (await import("./sets/monthly")).buildMonthly(),
  "sets:area": async () => (await import("./sets/area")).buildArea(),
  "sets:projects": async () => (await import("./sets/projects")).buildProjects(),
  "sets:transit": async () => (await import("./sets/transit")).buildTransit(),
  "sets:subway": async () => (await import("./sets/subway")).buildSubway(),
  "sets:subwaycrime": async () => (await import("./sets/subwaycrime")).buildSubwayCrime({ accept: args.includes("--accept") }),
  "sets:hpdopen": async () => (await import("./sets/hpdopen")).buildHpdOpen(),
  "sets:alpr": async () => (await import("./sets/alpr")).buildAlpr(),
  "sets:lotstatus": async () => (await import("./sets/lotstatus")).buildLotStatus({ full: args.includes("--full"), accept: args.includes("--accept") }),
  archive: async () => (await import("./archive/archive")).runArchive(args.filter((a) => !a.startsWith("--"))),
  "sets:violence": async () => (await import("./sets/violence")).buildViolence({ accept: args.includes("--accept") }),
  "sets:placenames": async () => (await import("./sets/placenames")).buildPlaceNames({ accept: args.includes("--accept") }),
  "sets:lotdeeds": async () => (await import("./sets/lotdeeds")).buildLotDeeds({ full: args.includes("--full"), accept: args.includes("--accept"), force: args.includes("--force") }),
  "sets:lotrecords": async () => (await import("./sets/lotrecords")).buildLotRecords({ full: args.includes("--full") }),
  "sets:businesses": async () => (await import("./sets/businesses")).buildBusinesses(),
  "sets:footprints": async () => (await import("./sets/footprints")).buildFootprints(),
  "sets:broadband": async () => (await import("./sets/broadband")).buildBroadband({ accept: args.includes("--accept"), ...(args.includes("--from") ? { from: args[args.indexOf("--from") + 1] } : {}) }),
  "sets:planned": async () => (await import("./sets/planned")).buildPlanned(),
  "sets:help": async () => (await import("./sets/help")).buildHelp({ foodJson: args.includes("--food-json") ? args[args.indexOf("--food-json") + 1] : undefined }),
  "sets:facilityplaces": async () => (await import("./sets/facilities")).buildFacilities(),
  "sets:restrooms": async () => (await import("./sets/restrooms")).buildRestrooms({ json: args.includes("--json") ? args[args.indexOf("--json") + 1] : undefined, asOf: args.includes("--as-of") ? args[args.indexOf("--as-of") + 1] : undefined }),
  "sets:floodmap": async () => (await import("./sets/floodmap")).buildFloodMap({ accept: args.includes("--accept") }),
  "sets:panel": async () => { await (await import("./sets/panel")).buildPanel(); },
  "sets:askfacts": async () => (await import("./sets/askfacts")).buildAskFacts(),
  "sets:asp": async () => (await import("./sets/asp")).buildAsp({ accept: args.includes("--accept"), csv: args.includes("--csv") ? args[args.indexOf("--csv") + 1] : undefined }),
  "sets:lotsun": async () => // Exits once published, so nothing left over can hold the process open.
    (await import("./sets/lotsun")).buildLotSun({ force: args.includes("--force"), limit: Number(args.find((a) => a.startsWith("--limit="))?.slice(8)) || undefined }).then(() => process.exit(0)),
  "sync:r2": async () => (await import("./publish/sync")).syncR2(args[0], args[1]),
  "buildings:pull": async () => (await import("./buildings/pull")).pullLots(args.filter((a) => !a.startsWith("--")), { force: args.includes("--force") }),
  "buildings:build": async () => (await import("./buildings/build")).buildBuildings(),
  "owners:pull": async () => (await import("./owners/pull")).pullOwners({ force: args.includes("--force") }),
  "owners:acris": async () => (await import("./owners/acris")).pullAcris({ force: args.includes("--force") }),
  "owners:build": async () => (await import("./owners/build")).buildOwners(),
  "index:addresses": async () => (await import("./indexes/addresses")).buildAddresses(),
  "index:around": async () => (await import("./indexes/around")).buildAround(),
  "index:landlords": async () => { await (await import("./indexes/landlords")).buildLandlords(); },
  "index:binbbl": async () => (await import("./indexes/binbbl")).buildBinBbl(),
  // "yes" when a set rebuilt every <days> days is due, else "no": bun pipeline due subway 7
  due: async () => {
    const { isDue } = await import("./publish/recent");
    if (!args[0] || !Number(args[1])) throw new Error("usage: bun pipeline due <dataset> <days>");
    console.log((await isDue((await import("./publish/publish")).openStore(), args[0], Number(args[1]))) ? "yes" : "no");
  },
  freshness: async () => (await import("./quality/freshness")).runFreshness(),
  quality: async () => { await (await import("./quality/run")).runQuality(args); },
  standouts: async () => (await import("./standouts/run")).buildStandouts(),
  placeviews: async () => (await import("./placeviews/run")).buildPlaceViews(),
  releases: async () => (await import("./publish/releases")).publishReleases(),
  root: async () => {
    const p = await import("./publish/publish");
    return p.rebuildRoot(p.openStore(), { full: args[0] === "full" });
  },
  rollback: async () => {
    const p = await import("./publish/publish");
    const [dataset, version] = args;
    if (!dataset || !version) throw new Error("usage: bun pipeline rollback <dataset> <version>");
    await p.rollback(p.openStore(), dataset, version);
  },
  all: async () => {
    for (const c of ["rent:import", "geo:fetch", "geo:build", "sets:area", "rent:cubes", "events:pull", "events:cubes", "sets:nycha", "sets:acs", "sets:restaurants", "points:refs", "sets:lotfacts", "sets:schools", "sets:environment", "sets:precincts", "sets:bikelanes", "sets:intersections", "sets:pumsrent", "sets:ehdp", "sets:projects", "sets:transit", "sets:subway", "sets:hpdopen", "sets:footprints", "sets:businesses", "sets:planned", "points:pull", "points:cubes", "sets:monthly", "quality", "index:around", "index:binbbl", "buildings:pull", "buildings:build", "owners:pull", "owners:acris", "owners:build", "index:landlords", "standouts", "placeviews", "sets:panel", "sets:askfacts", "releases"]) {
      log(`— ${c}`);
      await commands[c]!();
    }
  },
};

const run = cmd ? commands[cmd] : undefined;
if (!run) {
  console.log(`usage: bun pipeline <${Object.keys(commands).join("|")}>`);
  process.exit(cmd ? 1 : 0);
}
await run();
// A read that was given up on still holds its socket, which would keep the process alive.
process.exit();
