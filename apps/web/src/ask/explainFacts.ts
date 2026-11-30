// The facts a why-question is answered from (ask/explain), and the checks around the model's reply.
// Pure, so tests read them without the server's data.
import type { PlaceKind, PlaceView } from "../features/dossier/types";
import { isResidentialNta } from "../lib/view";
import type { AskCatalog } from "./catalog";
import { resolvePlace } from "./compile";

/** "Why is…", "how come…", "what makes … so …", "what explains…". */
export const WHY_Q = /^\s*(why|how come)\b|\bwhat (makes|explains)\b|\bwhy (is|are|does|do|did|has|have)\b/i;

/** The place a why-question is about: named in it, else the one on screen (the view's focus or selection). */
export function whyPlace(
  cat: AskCatalog,
  q: string,
  context?: Record<string, unknown>,
): { kind: PlaceKind; id: string } | undefined {
  if (!WHY_Q.test(q)) return undefined;
  const p = resolvePlace(cat, q);
  // A neighborhood in parts ("Harlem" is MN1001+MN1002) is explained from its first part, the one
  // its name is drawn on, rather than not at all.
  if (p && (p.kind === "nta" || p.kind === "tract")) return { kind: p.kind, id: p.id.split("+")[0]! };
  const on = [context?.sel, context?.focus]
    .map((v) => (typeof v === "string" ? v.split(",")[0] : undefined))
    .find(Boolean);
  const m = on && /^(tract|nta|zip):([A-Za-z0-9]{1,16})$/.exec(on);
  return m ? { kind: m[1] as PlaceKind, id: m[2]! } : undefined;
}

const usd = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;
const n0 = (v: number) => Math.round(v).toLocaleString("en-US");

/** Census numbers for the place: residents and homes, each with its 90% margin. */
type Est = { e: number | null; m: number | null };
export interface Census {
  pop: Est;
  homes: Est;
  renters: Est;
  income: Est;
}

/** The facts, one plain line each, from our data only. Pure, so tests read it. */
export function factsOf(v: PlaceView, census: Census | null): string[] {
  const out: string[] = [];
  const word = v.kind === "nta" ? "neighborhood" : v.kind === "tract" ? "census tract" : "ZIP code";
  if (v.kind === "nta" && !isResidentialNta(v.id))
    out.push(
      `City Planning codes ${v.name} as a non-residential area (a park, cemetery, airport, rail yard, jail or similar), not a neighborhood where most people live.`,
    );
  const last = v.rent?.points.filter((p) => p.v != null).at(-1);
  if (last?.v != null) {
    const cv = last.m != null ? last.m / 1.645 / last.v : null;
    out.push(
      `Median gross rent in ${v.name}: ${usd(last.v)} a month in ${last.period}${last.top ? " (top-coded: at least this much)" : ""}${last.m != null ? `, with a 90% margin of error of ±${usd(last.m)}` : ""}${cv != null && cv > 0.3 ? `. That margin is ${Math.round((last.m! / last.v) * 100)}% of the estimate, so the Census Bureau would call it unreliable` : ""}.`,
    );
    const typ = v.rent?.compare?.find((c) => c.key === "typical")?.values.at(-1);
    if (typ != null) out.push(`The typical ${word} in the city: ${usd(typ)} a month in the same period.`);
    const st = v.rent?.stand?.amount;
    if (st)
      out.push(
        `That rent is above ${Math.round(st.pct)}% of the city's ${st.of} ${word}s with a rent; within its margin, anywhere from ${Math.round(st.pctLo)}% to ${Math.round(st.pctHi)}%.`,
      );
  } else out.push(`No median rent is published for ${v.name}.`);
  if (census?.pop.e != null)
    out.push(`Residents (ACS): ${n0(census.pop.e)}${census.pop.m != null ? ` ±${n0(census.pop.m)}` : ""}.`);
  if (census?.homes.e != null)
    out.push(
      `Homes (ACS housing units): ${n0(census.homes.e)}${census.homes.m != null ? ` ±${n0(census.homes.m)}` : ""}.`,
    );
  if (census?.renters.e != null)
    out.push(
      `Renter households (ACS): ${n0(census.renters.e)}${census.renters.m != null ? ` ±${n0(census.renters.m)}` : ""}; a median rent rests on these.`,
    );
  if (census?.income.e != null) out.push(`Median household income (ACS): ${usd(census.income.e)}.`);
  if (v.lots)
    out.push(
      `Tax lots with homes in the city's land-use file: ${n0(v.lots.lots)}, with ${n0(v.lots.units)} homes in all.`,
    );
  const kids = v.children.filter((c) => c.rent?.v != null);
  if (kids.length)
    out.push(
      `Its census tracts' median rents: ${kids
        .slice(0, 6)
        .map(
          (c) =>
            `${c.name.replace("Census tract", "tract")} ${usd(c.rent!.v!)}${c.rent!.m != null ? ` ±${usd(c.rent!.m)}` : ""}`,
        )
        .join("; ")}.`,
    );
  else if (v.kind === "nta" && v.children.length)
    out.push(`None of its ${v.children.length} census tracts has a published median rent of its own.`);
  for (const w of v.worth?.items.slice(0, 4) ?? []) out.push(`Stands out: ${w.text}${w.facts ? ` (${w.facts})` : ""}.`);
  return out;
}

/** Strip what a model reply should never carry to the page: links, markup, and anything too long. */
export const plain = (s: string, max = 900) =>
  s
    .replace(/https?:\/\/\S+/g, "")
    .replace(/<[^>]*>|[*_`#>]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
