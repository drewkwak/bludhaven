// A board's name in the reader's language: "Brooklyn Community Board 3", or the parks and airports
// that sit outside every board.
import { m } from "../../paraglide/messages.js";
import { partsOf } from "./names";

export function boardLabel(key: string): string {
  const p = partsOf(key);
  if (!p) return key;
  return p.n === null ? m.ps_parks({ boro: p.boro }) : m.ps_cb({ boro: p.boro, n: String(p.n) });
}
