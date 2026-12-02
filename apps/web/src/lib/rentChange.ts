import { pct } from "@bludhaven/schema";
import { m } from "../paraglide/messages.js";
/** How a rent change compares with the city's: a fall beside a rise says so, rather than "slower". */
export function versusCity(g: number, city: number): string {
  const v = { pct: pct(city), abs: pct(city).replace(/^[+−]/, "") };
  if (Math.abs(g - city) <= 2) return m.tpl_rent_vs_city({ ...v, k: "same" });
  if (g < 0 !== city < 0) return m.tpl_rent_vs_city({ ...v, k: city >= 0 ? "rose" : "fell" });
  return m.tpl_rent_vs_city({ ...v, k: Math.abs(g) > Math.abs(city) ? "more" : "less" });
}
