// Live sources: read at request time by the web Worker, never copied into the bucket.

/**
 * NYC DOT's traffic cameras (the Traffic Management Center's public webcams). Its viewer's own
 * list and still-image endpoints: live pictures only, which DOT doesn't record.
 */
export const TRAFFIC_CAMS = {
  source: "NYC Department of Transportation",
  viewer: "https://webcams.nyctmc.org/",
  list: "https://webcams.nyctmc.org/api/cameras",
  image: (id: string) => `https://webcams.nyctmc.org/api/cameras/${id}/image`,
} as const;

/**
 * The MTA's subway arrival feeds (GTFS-realtime, protocol buffers), one per group of lines. Open
 * without a key since 2023. Stop ids are the schedule's (GTFS static) with N or S for the direction.
 */
export const SUBWAY_RT = {
  source: "Metropolitan Transportation Authority",
  docs: "https://api.mta.info/",
  feed: (name: string) => `https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2F${name}`,
  /** Service alerts (delays, skipped stops, planned work), as JSON. */
  alerts: "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/camsys%2Fsubway-alerts.json",
  /** Feed name -> the routes (GTFS route_id) it carries. */
  feeds: {
    "gtfs-ace": ["A", "C", "E", "H", "FS"],
    "gtfs-bdfm": ["B", "D", "F", "FX", "M"],
    "gtfs-g": ["G"],
    "gtfs-jz": ["J", "Z"],
    "gtfs-nqrw": ["N", "Q", "R", "W"],
    "gtfs-l": ["L"],
    gtfs: ["1", "2", "3", "4", "5", "6", "6X", "7", "7X", "GS"],
    "gtfs-si": ["SI"],
  } as Record<string, string[]>,
} as const;

/**
 * The city's aerial photographs, as map tiles (Web Mercator, {z}/{y}/{x}) on the city's own ArcGIS
 * Online organization (NYC Office of Technology and Innovation). Public items under the NYC.gov terms
 * of use. 1924 and 1951 are scans of old flights, georeferenced by hand, so a building can sit a few
 * meters off. Passed through the web Worker and cached at the edge for a month: the pictures never
 * change, and a visitor's browser never tells a third party which building it is looking at.
 */
export const AERIALS = {
  source: "NYC Office of Technology and Innovation",
  docs: "https://github.com/CityOfNewYork/nyc-geo-metadata/blob/main/Metadata/Metadata_AerialImagery.md",
  tile: (service: string, z: number, y: number, x: number) =>
    `https://tiles.arcgis.com/tiles/yG5s3afENB5iO9fj/arcgis/rest/services/${service}/MapServer/tile/${z}/${y}/${x}`,
  /** Year shown -> the city's tile service. The last is "now". */
  years: { 1924: "Ortho_1924_Mosaic", 1951: "NYC_Orthos_1951", 1996: "Ortho_1996_Mosaic", 2024: "NYC_Orthos_2024" } as Record<number, string>,
} as const;

/**
 * The Municipal Archives' tax photographs (NYC Department of Records and Information Services): every
 * lot in 1939–41 and again in 1983–88, filed by borough, block and lot. Republishing a photo needs the
 * archives' permission, so pages link to the lot's record instead of showing it.
 */
export const TAX_PHOTOS = {
  source: "NYC Municipal Archives",
  /** Search by the photo's identifier: borough digit, block (5 digits), lot (4 digits). */
  search: (id: string) => `https://nycrecords.access.preservica.com/?s=${encodeURIComponent(id)}`,
  /** 1940s identifiers end in a letter per frame (a, b), so the search ends in *. */
  id1940: (b: string, block: string, lot: string) => `nynyma_rec0040_${b}_${block}_${lot}*`,
  id1980: (b: string, block: string, lot: string) => `REC0041_${b}_${block}_${lot}`,
} as const;
