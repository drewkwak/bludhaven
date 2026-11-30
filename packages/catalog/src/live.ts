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
