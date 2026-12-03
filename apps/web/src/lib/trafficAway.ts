// How far a traffic camera is, in words. Kept out of lib/traffic.ts so the dev server's config
// (which loads the camera list code) never imports the compiled messages: every message file it
// loads becomes a config dependency, and a change to any of them would restart the server.
import { m as msg } from "../paraglide/messages.js";

/** "120 m" or "1.1 km", and the walk at about 80 m a minute. */
export function awayText(m: number) {
  return msg.app_cam_away_walk({ d: distance(m), min: Math.max(1, Math.round(m / 80)) });
}

/** "120 m away", without the walk. */
export const awayShort = (m: number) => msg.app_cam_away({ d: distance(m) });

const distance = (m: number) =>
  m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`;
