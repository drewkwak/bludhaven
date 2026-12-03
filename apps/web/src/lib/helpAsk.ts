// Questions for free help in the search box: "food pantry near me", "soup kitchen in Bushwick",
// "free food near Grand Central", "homeless shelter in the Bronx", "free wifi", "bathroom near Union
// Square". Each names one or more Help kinds; the map opens with the Help layer on, filtered to those
// kinds, at the place the question names, at the reader's own location for "near me", or where the
// map is. Small, so the search box can test every question; the layer and its data load only once
// one is asked.
import type { HelpKind } from "@bludhaven/schema/help";
import type { Boot } from "./boot";

/**
 * A kind's set phrases (re), or one of its things (thing) anywhere in a question that also says it
 * should cost nothing: "where can I see a doctor for free", "a lawyer I don't have to pay for".
 */
type Words = { kind: HelpKind; re: RegExp; thing?: RegExp; not?: RegExp };

/** The question asks for it at no or little cost, wherever the words fall. */
const NO_COST =
  /\b(free|for free|free of charge|no[- ]cost|at no cost|low[- ]cost|sliding[- ]scale|without (health )?insurance|no (health )?insurance|uninsured|(can'?t|cannot|can not) afford|(don'?t|do not) have to pay)\b/i;

/** "Mental health help", "legal services": one of a kind's things, asked as help. */
export const HELP_WORD = /\b(help|services|support|assistance)\b/i;

/** A home's own rooms and fittings: "2 bath", "walk-in pantry", "kitchen with a pantry". */
const HOME =
  /\b(\d+\s*(bed|bath|br|ba)\b|how many bath\w*|(bathrooms?|pantry|kitchen) (in|for) (the|my|this|an?) (apartment|unit|home|house)|walk[- ]in pantry|pantry (space|closet|cabinet|shelves)|apartment|renovat|mold|leak)/i;

/**
 * The words for each kind. Pets come before food, so "pet food pantry" is about pets; an animal
 * shelter is pets, a bus shelter is nothing.
 */
export const HELP_WORDS: readonly Words[] = [
  {
    kind: "pets",
    re: /\b(pet food( pantr(y|ies)| banks?)?|animal shelters?|(low[- ]cost|free) (vets?|veterinar\w*|spay|neuter)|spay|neuter|pet adoptions?|adopt a (dog|cat|pet))\b/i,
  },
  {
    kind: "food",
    re: /\b(food (pantr(y|ies)|banks?|help|assistance|distributions?)|pantr(y|ies)|soup kitchens?|community (kitchens?|fridges?)|free (food|meals?|groceries|lunch(es)?|dinners?|breakfasts?)|hot meals?|meals? programs?|(i'?m|i am|we'?re) hungry|need (some )?food|(get|find) (some )?food)\b/i,
    not: /\b(pet food( pantr(y|ies)| banks?)?|restaurants?|grocery stores?|supermarkets?|inspections?|grades?)\b/gi,
  },
  {
    kind: "shelter",
    re: /\b((homeless|family|youth|women'?s|men'?s) shelters?|shelters?|drop[- ]in cent(er|re)s?|warming cent(er|re)s?|cooling cent(er|re)s?|place to sleep|somewhere to sleep|(need|find) a bed( tonight)?|safe haven)\b/i,
    not: /\b(bus|tax|animal|pet|bomb|fallout) shelters?\b/gi,
  },
  {
    kind: "health",
    re: /\b(free (clinics?|doctors?|dentists?|dental|health ?care|vaccines?|flu shots?|std testing|hiv testing|testing)|(low[- ]cost|sliding[- ]scale) (clinics?|doctors?|dental|dentists?|health ?care)|community health cent(er|re)s?|health clinics?|urgent care)\b/i,
    thing: /\b(doctors?|clinics?|dentists?|dental|health ?care|medical (care|help)|check-?ups?|physicals?|nurses?|vaccines?|vaccinations?|shots?|std|sti|hiv|testing|tests?|prescriptions?|medicines?|mental health|therap(y|ists?)|counseling)\b/i,
  },
  {
    kind: "benefits",
    re: /\b(snap( offices?| cent(er|re)s?)?|food stamps|ebt|wic|medicaid offices?|hra( offices?)?|benefits? (offices?|cent(er|re)s?|help)|apply for (snap|food stamps|cash assistance|medicaid)|cash assistance)\b/i,
  },
  {
    kind: "wifi",
    re: /\b(free wi-?fi|wi-?fi( hotspots?)?|(?:free|public|nearest|internet|mobile|a|any) hotspots?|(?<![a-z]{3,} )hotspots?|linknyc|free internet|internet access|(charge|charging) (my )?(phone|station))\b/i,
  },
  {
    kind: "legal",
    re: /\b((free )?legal (aid|help|services|advice)|(free |tenant'?s? |housing |eviction )lawyers?|right to counsel|eviction (help|defense)|housing court help|immigration (lawyers?|legal help))\b/i,
    thing: /\b(lawyers?|attorneys?|legal)\b/i,
  },
  {
    kind: "restrooms",
    re: /\b(rest ?rooms?|bath ?rooms?|toilets?|washrooms?|lavatory|lavatories|loo|comfort stations?|where (can|do|could) i (pee|go to the bathroom)|need to pee)\b/i,
  },
];

/** The kinds the search box knows words for (every Help kind; test/helpAsk checks). */
export const ASKABLE: readonly HelpKind[] = HELP_WORDS.map((w) => w.kind);

/** The Help kinds a question asks for, in the layer's order of words; empty when it asks for none. */
export function helpKindsOf(q: string): HelpKind[] {
  if (HOME.test(q)) return [];
  // "free help near Union Square": every kind, as the Help button shows them.
  if (/\bfree help\b/i.test(q)) return [...ASKABLE];
  const out: HelpKind[] = [];
  for (const w of HELP_WORDS) {
    const asks = (t: string) => w.re.test(t) || (!!w.thing && w.thing.test(t) && (NO_COST.test(t) || HELP_WORD.test(t)));
    if (!asks(q)) continue;
    // Words that look like this kind but aren't ("pet food pantry", "bus shelter") are taken out first.
    if (w.not && !asks(q.replace(w.not, " "))) continue;
    out.push(w.kind);
  }
  return out;
}

/** "Help", "I need help", "free help near me": help of any kind, asked with no kind named. */
export const helpAlone = (q: string) =>
  /^\s*(?:(?:i|we) (?:need|want) |where (?:can i|to) (?:get|find) |get |find )?(?:some )?(?:free )?(?:help|assistance|services|resources)(?: near (?:me|here)| nearby| around here)?\s*[?.!]*\s*$/i.test(q);

/** "near me", "nearby", "around here", "close to me". */
export const nearMe = (q: string) =>
  /\b(near (me|here|us)|nearby|around (me|here|us)|close (to me|by)|closest|nearest)\b/i.test(q);

/** Your own position rounded to about 100 m, so a shared link carries no exact spot. */
export const roughly = (v: number) => Math.round(v * 1000) / 1000;

/** The map with the Help layer on for these kinds, at a spot or over the view the map opens on. */
export const helpMapHref = (
  kinds: readonly HelpKind[],
  at?: { lon: number; lat: number; zoom?: number; name?: string },
) => {
  const hash = [
    kinds.length && kinds.length < ASKABLE.length ? `hk=${kinds.join(",")}` : "",
    // The place the question named, so the list can say "Nearest to Flushing".
    at?.name ? `hn=${encodeURIComponent(at.name)}` : "",
  ].filter(Boolean);
  return `/?explore=1&layers=boro,help${at ? `&z=${(at.zoom ?? 15.5).toFixed(2)}/${at.lat.toFixed(4)}/${at.lon.toFixed(4)}` : ""}${hash.length ? `#${hash.join("&")}` : ""}`;
};

/**
 * Where a Help question goes: the layer at the place it names, else at the reader for "near me",
 * else the view. A place known by its name ("near Grand Central") comes from the place-name index, a
 * neighborhood or ZIP from the question's own place, and only a written address or corner goes to the
 * address search, which answers a bare name with some unrelated street.
 */
export async function helpHref(
  boot: Boot,
  q: string,
  kinds: readonly HelpKind[],
  opts: {
    here?: string;
    view?: { zoom: number; lat: number; lon: number };
    areaAt?: (q: string) => { lon: number; lat: number; zoom: number; name?: string; holds?: (lon: number, lat: number) => boolean } | undefined;
    /** The reader's position, asked only for "near me". */
    whereAmI?: () => Promise<{ lon: number; lat: number } | undefined>;
  } = {},
): Promise<string> {
  // A neighborhood, ZIP or borough first: "in Flushing" is the neighborhood, not a building on
  // Flushing Avenue from the place-name index.
  // But a landmark the neighborhood is named after in part, and holds, is the point asked "near"
  // ("near Union Square" is the park, not the middle of Midtown South-Flatiron-Union Square).
  const area = opts.areaAt?.(q);
  const named = boot.root.datasets.placenames
    ? await import("./namedPlaces").then(async (names) => {
        const index = await names.loadNames(boot).catch(() => undefined);
        return index ? names.namedPlaceOf(q, index) : undefined;
      })
    : undefined;
  const landmark = !!named && !!area?.name?.includes("-") && /\b(near|by|around|close to|next to|at)\b/i.test(q) && !!area.holds?.(named.place.x, named.place.y);
  if (area && !landmark) return helpMapHref(kinds, area);
  if (named) return helpMapHref(kinds, { lon: named.place.x, lat: named.place.y, zoom: 15.5, name: named.name });
  const [{ parkPlace, cornerOf }, { addressAt }] = await Promise.all([import("./parkPlace"), import("./addresses")]);
  const typed = parkPlace(q) ?? addressAt(q);
  const written = typed && (/^\s*\d/.test(typed) || cornerOf(typed)) ? typed : undefined;
  if (!written && nearMe(q) && opts.whereAmI) {
    const me = await opts.whereAmI().catch(() => undefined);
    if (me) return helpMapHref(kinds, { lon: roughly(me.lon), lat: roughly(me.lat), zoom: 15 });
  }
  const place = written ?? opts.here;
  const { findSpot } = await import("../features/park/load");
  const f = place ? await findSpot(boot, place).catch(() => undefined) : undefined;
  if (f && "spot" in f) return helpMapHref(kinds, f.spot);
  const view = opts.view;
  return helpMapHref(kinds, view && view.zoom >= 13 ? view : undefined);
}

/** The browser's position, inside the city, or nothing (location off, slow, or elsewhere). */
export function browserPosition(): Promise<{ lon: number; lat: number } | undefined> {
  return new Promise((done) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return done(undefined);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const { longitude: lon, latitude: lat } = p.coords;
        done(lon > -74.3 && lon < -73.65 && lat > 40.47 && lat < 40.93 ? { lon, lat } : undefined);
      },
      () => done(undefined),
      { maximumAge: 600_000, timeout: 8000 },
    );
  });
}
