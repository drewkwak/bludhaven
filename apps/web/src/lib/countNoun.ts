// The words after a count. A dataset named for its source's number ("311 service requests") would
// put two numbers side by side ("1,593 311 service requests"), so the number moves to the end:
// "1,593 service requests to 311". "By type" names the breakdown, not the thing counted, so it goes.
import { lowerName } from "./lowerName";

/** "service requests to 311", "noise complaints to 311, day and night", "building permits". */
export function countNoun(name: string, catLabel?: string): string {
  const plain = lowerName(name.replace(/\s+by type$/i, ""));
  const m = /^(\d[\d,.]*)\s+([^,]+)(,.*)?$/.exec(plain);
  const noun = m ? `${m[2]} to ${m[1]}${m[3] ?? ""}` : plain;
  return catLabel ? `${noun} about ${lowerName(catLabel)}` : noun;
}
