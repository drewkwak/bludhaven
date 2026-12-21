// "Air quality in Mott Haven", "how bad is the air in 10001", "air quality": the air survey's answer
// at the place named, or for the city. Rankings ("where is air quality worst") are lib/askLocal's.
import type { EntityRef } from "@bludhaven/schema";
import type { Places } from "./data";
import type { EnvSet, AirRow } from "./environment";
import { nearestTract } from "./namedPlaces";
import { parseQuestion } from "./parse";

const AIR =
  /\b(air (quality|pollution)|pollution (levels?|in|near|around)|smog|pm ?2\.?5|fine particles)\b|\bair\b.{0,12}\b(bad|clean|dirty|polluted|safe|good)\b|\b(bad|clean|dirty|polluted|safe|good)\b.{0,12}\bair\b/i;
/** Air inside a home, complaints about it, and air set against something else are other questions. */
const OTHER =
  /\b(indoors?|complaints?|condition\w*|bnb|asthma|vs|versus|compared?|correlat\w*|related|and|trends?|over time|since|chang\w*|improv\w*|better|this|my|our|rents?|crime|schools?|today|now|forecast)\b/i;

/** The search asks how the outdoor air is, somewhere or citywide. */
export const airAsked = (q: string): boolean => AIR.test(q) && !OTHER.test(q);

/** The neighborhoods or borough a question names; a ZIP or address by the neighborhood at its middle. */
export function airPlace(q: string, places: Places): EntityRef[] {
  const zip = /\b1[01]\d{3}\b/.exec(q)?.[0];
  const p = parseQuestion(q, places).place;
  if (p?.kind === "borough") return [{ kind: "borough", id: p.id }];
  if (p?.kind === "nta") return p.id.split("+").map((id) => ({ kind: "nta", id }));
  const center = p?.center ?? (zip === undefined ? undefined : places.zip?.[zip]);
  const tract = center ? nearestTract(center, places) : undefined;
  const nta = tract === undefined ? undefined : places.tract[tract]?.[1];
  return nta === undefined ? [] : [{ kind: "nta", id: nta }];
}

const BORO_CD: Record<string, string> = { "36061": "1", "36005": "2", "36047": "3", "36081": "4", "36085": "5" };

/** The ranked districts that hold these places, with each one's rank (1 is the worst air). */
export function airAt(set: EnvSet, rows: readonly AirRow[], at: readonly EntityRef[]): (AirRow & { rank: number })[] {
  const cds = new Set(at.flatMap((e) => (e.kind === "nta" ? [set.nta_cd[e.id]] : [])));
  const boros = new Set(at.flatMap((e) => (e.kind === "borough" ? [BORO_CD[e.id]] : [])));
  return rows.map((r, i) => ({ ...r, rank: i + 1 })).filter((r) => cds.has(r.cd) || boros.has(r.cd.slice(0, 1)));
}
