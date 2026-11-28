// What the three place routes share outside the lazy page chunk: the head tags.
import { placeDescription, placeTitle } from "./meta";
import type { PlaceResult } from "./routes";

export type { PlaceResult };

export function placeHead(res: PlaceResult | undefined, fallback: string) {
  const v = res?.ok && !("missing" in res.v) ? res.v : undefined;
  return {
    meta: v ? [{ title: `${placeTitle(v)} · bludhaven` }, { name: "description", content: placeDescription(v) }] : [{ title: `${fallback} · bludhaven` }],
  };
}
