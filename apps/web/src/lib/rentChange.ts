import { pct } from "@bludhaven/schema";
/** How a rent change compares with the city's: a fall beside a rise says so, rather than "slower". */
export function versusCity(g: number, city: number) {
  const c = `the city's typical tract (${pct(city)})`;
  if (Math.abs(g - city) <= 2) return `about the same as ${c}`;
  if (g < 0 !== city < 0)
    return `while ${c.replace(/ \(.*\)$/, "")} ${city >= 0 ? "rose" : "fell"} ${pct(city).replace(/^[+−]/, "")}`;
  return `${Math.abs(g) > Math.abs(city) ? "more" : "less"} than ${c}`;
}
