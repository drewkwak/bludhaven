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
