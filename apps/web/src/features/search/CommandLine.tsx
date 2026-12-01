// The command line: ask in plain words, see how the question was understood as one editable line.
// The parse line is drawn from URL state, never from the question text, so changing the year,
// lens or layers rewrites it at once. ⌘K focuses the query from anywhere.
import { locateMe } from "../../lib/myLocation";
import { typedAs } from "../../lib/typed";
import { boroughOfZip, listingAddress } from "../../lib/listing";
import { placesTyped } from "../../lib/placeTyped";
import { addressInPlace, inSeveralBoroughs } from "../../lib/addressTail";
import { measuresAsked, placeOf, shownPlace, stackOnto } from "../../lib/stack";
import { measuresOf } from "../../lib/profileRef";
import { CENSUS_RE, ranksByRace } from "../../lib/people";
import { relateQuery } from "../../lib/measures";
import * as stylex from "@stylexjs/stylex";
import { Logo } from "../brand/Logo";
import type { Here } from "../../lib/handoff";
import { aboutPage } from "../../lib/aboutPage";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Link, TextButton } from "@bludhaven/ui";
import type { LayerId, ViewSearch } from "@bludhaven/schema";
import type { BusinessIndex } from "@bludhaven/schema/businesses";
import { LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { loadManifest, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { geocodeAll, looksLikeAddress, nextSteps, parseQuestion, trailingPlace, unknownPlace, zipOnly, zipTopic, type Parsed } from "../../lib/parse";
import { boroughList, boroughNamed, perBorough, sameAddress } from "../../lib/addressMatch";
import { addressesIn, asksAboutAddress, namedBuilding, nearAddress, ownerOfName } from "../../lib/addresses";
import { trackQuestion } from "../analytics/lazy";
import type { EventFrame } from "../../lib/eventFrame";
import { LensBar, StackChips } from "./LensBar";
import { EXAMPLES, EXAMPLES_ID } from "../../lib/examples";
// Shown only once the empty query has focus, so it loads then (the home view's G15 budget).
const Examples = lazy(() => import("./Examples").then((m) => ({ default: m.Examples })));
// Businesses by name (ADR 0024): the list, its keys and the search load once a name is typed.
const BusinessSuggest = lazy(() => import("./BusinessList").then((m) => ({ default: m.BusinessSuggest })));
import type { Resolved } from "../../lib/view";
import type { Nav } from "../shell/Workspace";
import { pageLoad } from "../../lib/pageLoad";
import { parkHref, parkingQuestion, CURB_MAP_HREF } from "../../lib/parkAsk";
import { restroomHref } from "../../lib/restroomAsk";
import { browserPosition, helpAlone, helpHref, helpKindsOf, nearMe } from "../../lib/helpAsk";
import { studyHref } from "../studies/cards";
import { studyAsked } from "../studies/asked";
import { addRecent, useRecent } from "../../lib/recent";
import { useMoney } from "../money/useMoney";
import { DONATE_TITLE } from "../money/config";

interface AddressHit { id: number; label: string; lon: number; lat: number; tract: string | null; nta: string | null; bin?: string | null;
  /** A geocoder candidate offered when an address is in several boroughs: opens as itself. */
  place?: NonNullable<Parsed["place"]>;
  /** A suggestion from the city's geocoder while typing, not a "which one" pick. */
  city?: true;
  /** A page to open instead (a subway station on the Subway map). */
  href?: string }

const BORO_LABEL: Record<number, string> = { 1: "Manhattan", 2: "Bronx", 3: "Brooklyn", 4: "Queens", 5: "Staten Island" };
const titled = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
/** The geocoder's candidates that are the typed address, one per borough, as suggestions: "341 8 Avenue, Manhattan". */
const cityHits = (typed: string, geo: Awaited<ReturnType<typeof geocodeAll>>): AddressHit[] => {
  const boro = boroughNamed(typed);
  return perBorough(geo.filter((c) => c.place.bbl && sameAddress(typed, c.house, c.street) && (!boro || c.borough === boro))).map((c, i) => {
    const label = `${titled(`${c.house} ${c.street}`)}${c.borough ? `, ${c.borough}` : ""}`;
    return { id: -1000 - i, label, lon: c.place.center[0], lat: c.place.center[1], tract: null, nta: null, city: true, place: { ...c.place, name: label } };
  });
};

const pop = stylex.keyframes({ from: { opacity: 0, transform: "scale(0.95)" }, to: { opacity: 1, transform: "none" } });


export function CommandLine({ boot, search, r, nav, places, simple, onPlace, onCompare, onAsk, asking, ev, here, run, onRan, drawn }: {
  boot: Boot; search: ViewSearch; r: Resolved; nav: Nav; places: Places | undefined;
  /** The answer on its own (ADR 0029): no question chips. */
  simple?: boolean;
  /** A place to land on. With `question`, it is a new question: the view starts over (lib/viewState). */
  onPlace: (p: NonNullable<Parsed["place"]>, question?: Partial<ViewSearch>) => void;
  /** Named neighborhoods to compare: the map frames them all. */
  onCompare: (centers: [number, number][]) => void;
  /** Send the question to Ask (the server): used when the local parser can't read it, or on ⌘↵. */
  onAsk: (q: string, deep?: boolean) => void; asking: boolean; ev?: EventFrame;
  /** The place a page handed over (lib/handoff): questions about "this" mean it. */
  here?: Here;
  /** A question typed on another page, run once when the places are read. */
  run?: string;
  /** Told when that question has done what it does here (opened a page, an answer, a note). */
  onRan?: () => void;
  /** What a panel answer drew on the map (lib/answerMap), which the Measure chip names. */
  drawn?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  // The last searches on this device first, then one example of each kind.
  const recent = useRecent();
  const rows = useMemo(
    () => [...recent.map((q, i) => ({ group: i ? "" : "Recent", q, opens: "" })), ...EXAMPLES.filter((x) => !x.needs || boot.root.datasets[x.needs])],
    [recent, boot.root.datasets],
  );
  const [q, setQ] = useState(search.q ?? "");
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // A follow-up shows as typed; the question it was read as stays in the address (lib/typed).
  useEffect(() => setQ(typedAs(search.q)?.typed ?? search.q ?? ""), [search.q]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
      // No single-key shortcut here: "/" used to focus the query from anywhere, which speech-input
      // users trigger by accident (WCAG 2.1.4). ⌘K does the same.
      const tag = (document.activeElement?.tagName ?? "").toLowerCase();
      if (e.key === "Escape" && tag !== "input" && !e.defaultPrevented) {
        if (search.sel.length) nav({ sel: [] }, { push: true });
        // Measures side by side step back to the first of them in the same place, which is where
        // the reader came from; a second Escape leaves the place (QA-120).
        else if (search.query?.op === "relate" && search.focus) {
          const first = search.query.measures.find((m) => "dataset" in m);
          nav(first && "dataset" in first ? { query: undefined, layers: [first.dataset as never, "boro"], cat: first.cat } : { query: undefined, focus: undefined }, { push: true });
        } else if (search.focus) nav({ focus: undefined }, { push: true });
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [nav, search.sel.length, search.focus, search.query?.op]);

  // Address typeahead from our own index (/api/v1/search), debounced 150 ms.
  const [hits, setHits] = useState<AddressHit[]>([]);
  const [active, setActive] = useState(0);
  const picked = useRef<string | null>(null);
  useEffect(() => {
    if (q === picked.current || !looksLikeAddress(q) || q.trim().length < 4 || addressesIn(q, 2).length > 1 || zipTopic(q, places?.zip, (t) => addressesIn(t).length > 0)) return setHits([]);
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/v1/search?v=3&q=${encodeURIComponent(listingAddress(q) ?? q)}`, { signal: ctl.signal })
        .then((r) => (r.ok ? (r.json() as Promise<{ data: AddressHit[] }>) : { data: [] as AddressHit[] }))
        // Not in our address points (a number inside a building's range, like "341 8th Ave", or "1000
        // Richmond Terrace" whose points are 1000A to 1000V): the city's geocoder, this very address only (QA-198).
        .then(async (j: { data: AddressHit[] }) => j.data?.length ? j.data : cityHits(q, await geocodeAll(q).catch(() => [])))
        // The same address in two boroughs: nothing highlighted, so Enter asks which instead of
        // opening the first (89 E 42nd St is Grand Central in Manhattan and a house in Brooklyn).
        .then((h) => { if (!ctl.signal.aborted) { setHits(h); setActive(inSeveralBoroughs(h.map((x) => x.label)) ? -1 : 0); } })
        .catch(() => {});
    }, 150);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);
  // The examples list: open while the empty query has focus, until Escape or typing.
  const [focused, setFocused] = useState(false);
  const [exClosed, setExClosed] = useState(false);
  const [ex, setEx] = useState(0);
  const showEx = focused && !exClosed && !q.trim() && !hits.length && !!input.current;
  // The place the text names on its own ("Bushwick", "10001"): Enter opens it, never a business with it in its name (QA-131).
  const placeTyped = useMemo(() => {
    const z = zipOnly(q);
    if (z) return `ZIP ${z}`;
    if (q.trim().length < 3 || !places) return undefined;
    const p = parseQuestion(q, places);
    return p.place && p.place.kind !== "address" && !p.compare ? p.place.name : undefined;
  }, [q, places]);
  // Places the text names or is on its way to naming ("bedford-stuy", "uws"): rows above businesses.
  const placeRows = useMemo(() => (q.trim().length < 2 || looksLikeAddress(q) ? [] : placesTyped(q, places)), [q, places]);
  const bizFiles = { manifest: () => loadManifest(boot.root, boot.datasets, "businesses"), read: pubJson };
  const openBiz = (id: string) => { picked.current = q; trackQuestion("parse", q); pageLoad(`/biz/${encodeURIComponent(id)}`); };
  const pages = [
    { href: "/compare", label: "Compare two homes" },
    ...(boot.root.datasets.findings ? [{ href: "/findings", label: "Findings" }] : []),
    ...(boot.root.datasets.asp ? [{ href: CURB_MAP_HREF, label: "Is my car OK here? (street cleaning)" }] : []),
    { href: "/places", label: "Every neighborhood and ZIP" },
    { href: "/catalog", label: `All ${Object.keys(boot.root.datasets).length} datasets` },
  ];
  const runExample = (text: string) => { setQ(text); setExClosed(true); void submit(text); };
  const pick = (h: AddressHit) => {
    picked.current = h.label;
    // The question log keeps an address search only as its tract (ADR 0017).
    trackQuestion("address", "[address]", h.tract ? `tract:${h.tract}` : undefined);
    setHits([]);
    setQ(h.label);
    setNote(null);
    if (h.href) return pageLoad(h.href);
    return onPlace(h.place ?? { kind: "address", id: h.tract ?? "", name: h.label, center: [h.lon, h.lat], ...(h.bin ? { bin: h.bin } : {}) }, { q: h.label });
  };

  // "Compare" on an address: the comparison opens on that home, its box waiting for the second.
  const compareHit = async (h: AddressHit) => {
    picked.current = h.label;
    setHits([]);
    const bbl = h.bin ? await import("../../routes/compare").then((m) => m.lotOfBin({ data: h.bin! })).catch(() => null) : null;
    pageLoad(bbl ? `/compare?e=${encodeURIComponent(`lot:${bbl}`)}` : "/compare");
  };

  const submit = async (typed: string, forceAsk = false) => {
    if (!typed.trim()) return;
    // Sent again unchanged, a follow-up shown as typed is the question it was read as.
    let text = search.q && typedAs(search.q)?.typed === typed.trim() ? search.q : typed;
    // A question sent closes the business suggestions under it until the next keystroke (QA-153).
    picked.current = text;
    addRecent(text);
    // "Is my car OK on 1st Ave & E 17th St?", "alternate side parking", "can I leave my car near
    // Stuyvesant Town tomorrow": the street cleaning map at that spot (ADR 0033), before any business
    // or address reading of the words (QA-240, QA-243). From a building page, at that building (QA-244).
    // "Food pantry near me", "soup kitchen in Bushwick", "bathroom near Union Square": the Help layer
    // filtered to what was asked, at the place named, at the reader for "near me", or where the map is.
    // "Help", "I need help": the Help layer with every kind on (an empty list is all of them).
    const helpKinds = helpKindsOf(text);
    const anyHelp = !helpKinds.length && helpAlone(text);
    const helpOn = !!boot.root.datasets.help;
    if ((helpKinds.length || anyHelp) && (helpOn || (boot.root.datasets.restrooms && helpKinds.every((k) => k === "restrooms")))) {
      trackQuestion("parse", text);
      setNote(nearMe(text) ? "Finding where you are…" : "Finding help nearby…");
      // A neighborhood, ZIP or borough the question names, at its middle.
      const areaAt = (t: string) => {
        const pl = places ? parseQuestion(t, places).place : undefined;
        if (!pl?.center || pl.loose || !["nta", "zip", "borough"].includes(pl.kind)) return undefined;
        return { lon: pl.center[0], lat: pl.center[1], zoom: pl.kind === "borough" ? 13 : 15, name: pl.name };
      };
      const hereLabel = here?.ref.startsWith("bbl:") ? here.label : undefined;
      if (!helpOn) return pageLoad(await restroomHref(boot, text, hereLabel, search.z, areaAt));
      return pageLoad(await helpHref(boot, text, helpKinds, { here: hereLabel, view: search.z, areaAt, whereAmI: browserPosition }));
    }
    if (boot.root.datasets.asp && parkingQuestion(text)) {
      trackQuestion("parse", text);
      setNote("Finding the spot…");
      return pageLoad(await parkHref(boot, text, here?.ref.startsWith("bbl:") ? here.label : undefined, search.z));
    }
    // A ranking of places by race gets Ask's built-in answer, never a ranked map (lib/people).
    if (ranksByRace(text)) { setNote(null); return onAsk(text.trim()); }
    // "Are there bedbugs at this address?" asked from a building page: about that building.
    if (aboutPage(text, here, places)) { setNote(null); return onAsk(text.trim()); }
    // "Is Greenpoint toxic?": a question a listed study answers opens the study (features/studies/cards).
    const study = looksLikeAddress(text) ? undefined : studyAsked(text);
    if (study) { trackQuestion("parse", text); setNote(null); return pageLoad(studyHref(study.slug)); }
    // A building typed by its name alone ("Empire State Building", "Stuy Town", "Barclays"): its home
    // report, before a business with the same words in its name (QA-233) or the neighborhood around it.
    if (!looksLikeAddress(text) && places && boot.root.datasets.placenames) {
      const named = await import("../../lib/buildingByName").then((m) => m.buildingTyped(text, boot, places), () => undefined);
      if (named) { trackQuestion("parse", text); setNote(null); return pageLoad(`/b/${named.bbl}#home-report`); }
    }
    // A subway station typed by its name ("Flushing Main St", "Atlantic Av", "103 St 6 train"): the
    // station on the Subway map with its next trains. One name at several stations asks which. A
    // neighborhood of the same name ("Forest Hills") stays the neighborhood; a measure stays a question.
    // Enter on a station picked from that list opens it.
    if (hits[active]?.href) return pick(hits[active]!);
    if (places && boot.root.datasets.subwayfacts && text.trim().split(/\s+/).length <= 7) {
      const st = await import("../../lib/stationTyped").then((m) => m.stationAsked(text, boot, places)).catch(() => undefined);
      if (st?.length === 1) { trackQuestion("parse", text); setNote(null); return pageLoad(st[0]!.href); }
      if (st && st.length > 1) {
        setHits(st.map((x, i) => ({ id: -1 - i, label: x.label, lon: x.at[0], lat: x.at[1], tract: null, nta: null, href: x.href })));
        setActive(0);
        return setNote(`${st.length} stations go by that name. Which one?`);
      }
    }
    // A place typed part way or in a spelling the parser doesn't know ("bedford-stuy"), sent before its
    // row was chosen: that place, the row the list puts first.
    if (places && !looksLikeAddress(text) && !parseQuestion(text, places).place) {
      const row = placesTyped(text, places)[0];
      if (row) text = row.go;
    }
    // A corner ("1st and 17th", "Atlantic and Flatbush"): the map around it, from the corner table.
    // Never two places ("Williamsburg and Bushwick") or a question with a measure in it.
    // Short on both sides and not a question, so "is it safe at night" never reads as a corner.
    const two = !looksLikeAddress(text) && places && !/[?]|^\s*(is|are|can|how|what|where|which|who|why|when|show|compare)\b/i.test(text)
      ? (await import("../../lib/corner")).cornerOf(text)?.filter((x) => x.trim().split(/\s+/).length <= 4) : undefined;
    if (two?.length === 2 && places && !two.every((x) => parseQuestion(x, places).place) && !parseQuestion(text, places).patch.layers) {
      const m = await import("../../lib/corner").catch(() => undefined);
      const c = m ? await m.cornerTyped(boot, text).catch(() => undefined) : undefined;
      const { nearestTract } = await import("../../lib/namedPlaces");
      // The corner as a pin on the map, in the tract around it (QA-260's partial: centered on the corner).
      const at = (label: string, lon: number, lat: number) => {
        const id = nearestTract([lon, lat], places);
        return { kind: "address" as const, id: id ?? "", name: label, center: [lon, lat] as [number, number] };
      };
      if (c && "which" in c) {
        // The same corner in two boroughs: pick one, as for an address in two boroughs (89 E 42nd St).
        setHits(c.which.map((w, i) => ({ id: -1 - i, label: `${c.label}, ${w.boro}`, lon: w.lon, lat: w.lat, tract: null, nta: null, place: at(`${c.label}, ${w.boro}`, w.lon, w.lat) })));
        setActive(-1);
        return setNote(`${c.label} is in ${boroughList(c.which.map((w) => w.boro))}. Which one?`);
      }
      if (c) {
        const p = at(`${c.spot.label}, ${BORO_LABEL[c.spot.boro] ?? ""}`.replace(/, $/, ""), c.spot.lon, c.spot.lat);
        trackQuestion("parse", text, p.id ? `tract:${p.id}` : undefined);
        setNote(null);
        return onPlace(p, { q: text });
      }
      // Shaped like two streets but not a corner the city lists: say so, never send it to Ask,
      // whose daily limit would greet a first search (QA round 68c).
      if (m?.streetShaped(two)) return setNote(`We couldn't find the corner of ${two[0]!.trim()} and ${two[1]!.trim()}. Check both street names, or add the borough.`);
    }
    // A measure around an address ("rat complaints near 350 5th Ave"): the measure, for the census
    // tract the address is in, selected the same as a picked address (QA-198). The text stays as typed.
    // A list or a shape the map can't show ("failing restaurants near …") goes on to Ask, which keeps
    // the address too (lib/askLocal), and so does an address in two boroughs, which Ask asks about.
    const around = places ? nearAddress(text) : undefined;
    const listed = around && places ? (await import("../../lib/questions")).asksFirst(around.rest, parseQuestion(around.rest, places), boot.root.datasets) : false;
    if (around && places && !listed) {
      const spot = await tractAt(around.address, text, places).catch(() => undefined);
      if (spot === "which") { setNote(null); return onAsk(text.trim()); }
      const p = spot ? parseQuestion(around.rest, places, spot) : undefined;
      if (spot && p?.understood && !p.compare && !measuresAsked(p)) {
        trackQuestion("parse", text, `tract:${spot.id}`);
        setNote(null);
        return onPlace(placeOf(p, spot) ?? spot, { ...p.patch, q: text });
      }
    }
    // A question about addresses ("compare 350 5th Ave with 1 Stuyvesant Oval", "who owns 1 Broadway")
    // goes to Ask, which finds the buildings (lib/askLocal): not the address search, not the map parse.
    // So does the owner of a building asked by its name ("who is the landlord of Stuyvesant Town", QA-210).
    // An address with its neighborhood after it ("8911 Merrick Blvd Jamaica") is just the address, in that borough.
    // A listing's address ("30 Rockefeller Plaza, Unit 5, New York NY 10020"): the street and its borough.
    const listing = listingAddress(text);
    if (listing) text = listing;
    const inPlace = places ? addressInPlace(text, places) : undefined;
    if (inPlace) text = inPlace;
    if ((forceAsk && !looksLikeAddress(text)) || asksAboutAddress(text) || namedBuilding(text) || ownerOfName(text)) { setNote(null); return onAsk(text.trim()); }
    // A ZIP code alone ("10001", "zip 10001") opens its page.
    const zip = zipOnly(text);
    if (zip) {
      // A ZIP for one building or for post office boxes (10118 is the Empire State Building's) has no area of its own.
      if (places?.zip && !places.zip[zip] && boroughOfZip(zip))
        return setNote(`${zip} is a single-building or PO box ZIP. Type the street address.`);
      if (places?.zip && !places.zip[zip]) return setNote(`${zip} isn't a New York City ZIP code.`);
      trackQuestion("parse", text, `zip:${zip}`);
      setNote(null);
      return pageLoad(`/z/${zip}`);
    }
    // A ZIP code with a topic ("11211 rent", "rent in 11211"): that ZIP, with that topic. Without this,
    // "11211 rent" read as a Queens house number (112-11) and opened a building there.
    const zt = zipTopic(text, places?.zip, (t) => addressesIn(t).length > 0);
    if (zt) {
      const p = parseQuestion(zt.rest, places);
      setNote(null);
      if (!p.understood || p.place || p.compare) return onAsk(text.trim());
      trackQuestion("parse", text, `zip:${zt.zip}`);
      nav({ ...p.patch, q: text, level: "zip", sel: [`zip:${zt.zip}`] }, { push: true, fresh: true });
      const c = places?.zip?.[zt.zip];
      return c ? onCompare([c as [number, number]]) : undefined;
    }
    if (looksLikeAddress(text)) {
      const shown = hits[active];
      // Enter on the highlighted suggestion opens it, as in any typeahead (QA-125): the list names each
      // one's borough, so it is never a silent guess. The borough question below is for an Enter that
      // came before the list did.
      if (shown) return pick(shown);
      setNote("Finding the address…");
      // Our own address index first (the suggestion on screen, or one fetched when Enter came first).
      const own = shown ?? await fetch(`/api/v1/search?v=3&q=${encodeURIComponent(text)}`)
        .then((r) => (r.ok ? (r.json() as Promise<{ data?: AddressHit[] }>) : { data: [] }))
        .then((j) => j.data?.[0], () => undefined);
      const boro = boroughNamed(text);
      const geo = own && boro ? [] : await geocodeAll(text).catch(() => []);
      const found = perBorough(geo.filter((c) => sameAddress(text, c.house, c.street) && (!boro || c.borough === boro)));
      // Our index holds one borough's "1 Main St"; the city's geocoder may know the same address in another.
      const elsewhere = own ? found.filter((c) => c.borough && !own.label.includes(c.borough)) : [];
      if (own && !elsewhere.length) return pick(own);
      // The city's geocoder always answers, with the nearest street it knows: keep only the typed
      // number on the typed street, in the typed borough if one is named.
      trackQuestion("address", "[address]");
      const typed = text.split(",")[0]!.trim();
      // "311 complaints" reads as house 311 on a street called Complaints. With no such address and a
      // measure the parse knows, it goes on as a question below instead of a dead end.
      const asked = !own && !found.length && parseQuestion(text, places, shownPlace(search, places)).understood;
      if (!own && !found.length && !asked) {
        // A slip in the street ("350 Fith Ave"): the closest addresses to pick from, never opened as if found.
        const near = await fetch(`/api/v1/search?v=3&fuzzy=1&q=${encodeURIComponent(text)}`)
          .then((r) => (r.ok ? (r.json() as Promise<{ data?: AddressHit[] }>) : { data: [] }))
          .then((j) => j.data ?? [], () => [] as AddressHit[]);
        if (near.length) { setHits(near); setActive(-1); return setNote(`We couldn't find ${typed} exactly. Did you mean one of these?`); }
        return setNote(`No match for ${typed}. Check the number and street, or add the borough.`);
      }
      if (asked) setNote(null);
      else if (own || found.length > 1) {
        // The same address in several boroughs: ask which, with each one to pick.
        // Manhattan's first: of two "89 E 42nd St", the one people mean is usually Grand Central (QA re-test 61).
        const first = (l: string) => (/\b(Manhattan|New York)\b/.test(l) ? 0 : 1);
        setHits([...(own ? [own] : []), ...(own ? elsewhere : found).map((c, i) => ({ id: -1 - i, label: `${c.place.name.replace(/, NY, USA$/, "").replace(/\b[A-Z]{2,}\b/g, (w) => w[0] + w.slice(1).toLowerCase())}${c.borough && !c.place.name.includes(c.borough) ? ` (${c.borough})` : ""}`,
          lon: c.place.center[0], lat: c.place.center[1], tract: null, nta: null, place: c.place }))].sort((a, b) => first(a.label) - first(b.label)));
        setActive(0);
        const ownBoro = own?.label.match(/, (Manhattan|Brooklyn|Queens|Bronx|Staten Island)\b/)?.[1];
        const boros = own ? [ownBoro ?? "one borough", ...elsewhere.map((c) => c.borough ?? "")] : found.map((c) => c.borough ?? "");
        return setNote(`There's a ${typed} in ${boroughList([...boros].sort((a, b) => first(a) - first(b)))}. Which one?`);
      } else {
        const a = found[0]!.place;
        setNote(null);
        return onPlace(a, { q: a.name });
      }
    }
    // The place on screen, for "here" and "my block" (QA-146) and a measure typed alone (QA-156).
    const shown = shownPlace(search, places);
    const p = parseQuestion(text, places, shown);
    // "Who lives here", "ethnic makeup": the place's People here block (census race and origin).
    if (CENSUS_RE.test(text) && !Object.keys(p.patch).length) {
      const named = p.place && p.place.kind !== "address" && p.place.kind !== "borough" ? `${p.place.kind}:${p.place.id}` : undefined;
      const open = named ?? (search.sel.length === 1 ? search.sel[0] : search.focus?.startsWith("nta:") && !search.focus.includes("+") && !measuresOf(search.query) ? search.focus : undefined);
      if (!named && !open && !measuresOf(search.query)) return setNote(`Which place? Pick one on the map, or type a neighborhood, like "who lives in Astoria".`);
      trackQuestion("parse", text);
      setNote(null);
      // A neighborhood of several NTAs ("Astoria") is a focus, not one selection (QA-159).
      if (named?.startsWith("nta:") && named.includes("+")) onPlace(p.place!, { q: text });
      else if (open && (named || !search.sel.length)) {
        const [kind] = open.split(":") as [string];
        nav({ sel: [open], level: kind === "nta" ? "nta" : kind === "zip" ? "zip" : "tract", q: text }, { push: true, fresh: true });
      }
      return showPeople();
    }
    // A kind of place in an area ("laundromats in Astoria", "libraries near Grand Central", "parks in
    // the Bronx"): the places themselves, as numbered dots with a card each (lib/kindPlaces), when the
    // words name no measure the map draws.
    if (!p.compare && !p.patch.layers?.some((l) => l !== "boro" && l !== "rent")) {
      const k = await import("../../lib/kindPlaces").then((m) => (m.kindWords(text) ? m.kindMatch(text, boot) : undefined)).catch(() => undefined);
      if (k) { setNote(null); return onAsk(text.trim()); }
    }
    // A kind of business ("smoke shops in Bed-Stuy", "laundromats"): its licensed businesses as dots,
    // listed with cards when an area is named,
    // from the businesses index with no model call, so it answers at Ask's daily limit too (QA-187).
    // "Who is the landlord of …" asks who, not for a kind of business ("Landlord or Real Estate
    // Agent" licenses), so it goes on to Ask's owner answer (QA-210).
    // A question a local answer claims ("worst landlords in the Bronx") is that answer, never a kind
    // of business whose name shares a word ("Landlord or Real Estate Agent" licenses).
    const first = (await import("../../lib/questions")).asksFirst(text, p, boot.root.datasets);
    if (!first && !p.understood && !p.compare && boot.root.datasets.businesses && !/^\s*(who|whose)\b/i.test(text)) {
      const kind = await (async () => {
        const f = (await bizFiles.manifest())?.files;
        if (!f?.index || !f.kinds) return undefined;
        const [{ kindAsked }, index, names] = await Promise.all([import("../../lib/kinds"), pubJson<BusinessIndex>(f.index), import("../../lib/namedPlaces")]);
        // A place's name beats a kind word inside it: "Queensbridge Houses" is never auction houses (QA-228).
        const nameIndex = await names.loadNames(boot).catch(() => undefined);
        return kindAsked(nameIndex ? names.withoutNames(text, nameIndex) : text, index.kinds);
      })().catch(() => undefined);
      // In an area ("laundromats in Astoria"): the places themselves as numbered dots with cards (lib/kindPlaces).
      if (kind && (p.place || /\b(near|around|close to)\b/i.test(text))) { setNote(null); return onAsk(text.trim()); }
      if (kind) {
        trackQuestion("parse", text);
        setNote(null);
        const patch = { layers: ["dcwp", "boro"] as LayerId[], cat: kind[0], q: text };
        if (p.place) return onPlace(p.place, patch);
        return nav(patch, { push: true, fresh: true });
      }
    }
    // A business named in full ("greenberg's bagels", "joe's pizza health grade") opens its page,
    // before restaurant questions go to Ask. A place name wins: "harlem" is the neighborhood.
    // A name the place-name index knows in full opens that place, with no written answer: "Empire State
    // Building" its building page, "Breukelen Houses" the map around it (QA-233, QA-237). Never a business
    // whose name starts with it ("Empire State Building And Home Repairs", a Bronx contractor).
    // A place only guessed from one shared word ("Washington" of Washington Heights) doesn't stop a whole name (QA-288).
    const whole = (!p.place || p.place.loose) && !p.compare && places ? await import("../../lib/namedPlaces").then((m) => m.wholeName(text, boot)).catch(() => undefined) : undefined;
    if (whole) {
      trackQuestion("parse", text);
      setNote(null);
      if (whole.b != null) return pageLoad(`/b/${whole.b}`);
      const found = await namedSpot(text, boot, places!).catch(() => undefined);
      if (found) return onPlace(found.spot, { q: text });
    }
    if (!p.place && !p.compare) {
      const biz = await import("./BusinessList").then((m) => m.nameMatch(text, bizFiles, p.understood), () => null);
      if (biz && "id" in biz) return openBiz(biz.id);
      // "Which of its locations?" only when the words aren't a question the map answers: "noise complaints"
      // is the 311 measure, not a pick among Noise NYC Inc.'s two shops.
      if (biz && !p.understood) return setNote(biz.which);
    }
    // Shapes the map can't show (a year to date, a trend in one place, named restaurants…) go to Ask (lib/questions).
    if (first) { setNote(null); return onAsk(text.trim()); }
    if (p.compare) {
      trackQuestion("compare", text);
      // "Astoria vs Long Island City": the neighborhoods side by side, the same as shift-clicking them.
      setNote(null);
      nav({ ...p.patch, q: text, level: "nta", sel: p.compare.map((x) => `nta:${x.id}`) }, { push: true, fresh: true });
      return onCompare(p.compare.map((x) => x.center));
    }
    // Another measure for the place on the map is added beside the one there (lib/stack).
    const stacked = stackOnto(search, p, (t) => places?.tract[t]?.[1]);
    if (stacked && "full" in stacked) return setNote(`Four searches is the most at once. Take one off with its ×, or Start over.`);
    if (stacked) {
      trackQuestion("parse", text);
      setNote(null);
      // The box empties for the next search; the chips under it now name each one.
      setQ("");
      input.current?.blur();
      nav({ query: relateQuery(stacked.refs), focus: stacked.focus, sel: [], q: text, rank: undefined }, { push: true });
      // Never dropped without a word: past the cap, say which ones aren't on.
      if (stacked.dropped) setNote(`Four at most: ${listOf(stacked.dropped.map(refName))} ${stacked.dropped.length === 1 ? "isn't" : "aren't"} on.`);
      return;
    }
    const steps = nextSteps(p, search.steps, /\b(rent|rents|price|prices|cost|change|rose)\b/i.test(text));
    if (steps) {
      trackQuestion("steps", text);
      setNote(null);
      // A step builds on the questions before it, so it keeps the steps and starts the rest over.
      return nav({ steps, q: text, ...(p.patch.lens ? { lens: p.patch.lens } : { lens: "amount" as const }),
        ...(p.patch.dollars ? { dollars: p.patch.dollars } : {}), level: "tract" }, { push: true, fresh: true });
    }
    if (!p.understood) {
      // Keyboard mashing ("asdfgh") is no question: say so, with what the box reads, and no written answer.
      const { isNonsense, NONSENSE_NOTE } = await import("../../lib/nonsense");
      if (!p.place && isNonsense(text)) return setNote(NONSENSE_NOTE);
      setNote(null);
      return onAsk(text.trim());
    }
    setNote(null);
    trackQuestion("parse", text, p.place && ["tract", "nta", "zip", "borough"].includes(p.place.kind) ? `${p.place.kind}:${p.place.id}` : undefined);
    // A new question replaces the view: nothing from an earlier question lingers (lib/viewState).
    // With a place, the question and the place are one step in history.
    // Several measures with no neighborhood to line them up in (a borough, the city): the first is on
    // the map, and the note says so and how to see them all, so none is dropped silently.
    // "Rats near Grand Central", "noise in Stuy Town": a place known by its name (lib/namedPlaces), as
    // the census tract it is in, named by the place asked around (QA-132). The text stays as typed.
    const named = places && (!p.place || p.place.loose) && !p.compare ? trailingPlace(text) : undefined;
    const found = named && places ? await namedSpot(named.name, boot, places).catch(() => undefined) : undefined;
    const spot = found?.spot;
    // Words after the name ("at night") are still the question's (QA-229).
    const there = found ? parseQuestion(`${named!.rest} ${found.extra}`.trim(), places, found.spot) : undefined;
    // Asked about the area around the name ("is it safe near the Empire State Building"), the question
    // Ask answers for a neighborhood goes to Ask, which reads it for the name's neighborhood (QA-220/222),
    // rather than a tract's profile under a map of complaints.
    const hood = spot && named!.by !== "in" ? places!.nta[places!.tract[spot.id]?.[1] ?? ""]?.[0] : undefined;
    if (hood) {
      const asked = `${named!.rest} ${found!.extra}`.replace(/[?.!\s]+$/, "").trim();
      const qs = await import("../../lib/questions");
      const inHood = `${asked} in ${hood}`;
      if (asked && qs.asksFirst(inHood, parseQuestion(inHood, places), boot.root.datasets)) { setNote(null); return onAsk(text.trim()); }
    }
    if (spot && there?.understood && !there.compare && !measuresAsked(there)) {
      trackQuestion("parse", text, `tract:${spot.id}`);
      setNote(null);
      return onPlace(placeOf(there, spot) ?? spot, { ...there.patch, q: text });
    }
    const several = measuresAsked(p);
    // A measure asked with no place named is about the place on screen (QA-156): "rats" with Astoria
    // selected is Astoria's rats, so the next measure stacks there instead of the city starting over.
    const at = placeOf(p, shown);
    if (at) onPlace(at, { ...p.patch, q: text });
    else nav({ ...p.patch, q: text }, { push: true, fresh: true });
    // "Rats in JFK" with no place found: the whole city, said plainly, never a silent fallback.
    const lost = at ? undefined : unknownPlace(text, p);
    if (lost && !several) setNote(`Unknown place "${lost}". Showing the whole city.`);
    if (several) setNote(`Showing ${refName(several[0]!)} only. For several, name one place: "${several.map(refName).join(", ")} in Astoria".`);
  };

  // A "try one" example elsewhere on the page (features/brief) runs here, as if typed.
  const stackOn = measuresOf(search.query);
  const submitRef = useRef(submit);
  const away = useRef<HTMLInputElement | null>(null);
  submitRef.current = submit;
  useEffect(() => {
    const run = (e: Event) => {
      const q = (e as CustomEvent<string>).detail;
      if (typeof q !== "string" || !q) return;
      // Typed in another box (the home guide): its choices and notes show under that box, where the eyes are (QA-141).
      const box = (document.activeElement as HTMLElement | null)?.closest("form")?.querySelector("input");
      away.current = box && box !== input.current ? box : null;
      // Typing there again clears the note and the choices shown under it.
      away.current?.addEventListener("input", () => { setNote(null); setHits([]); }, { once: true });
      setQ(q);
      void submitRef.current(q);
    };
    addEventListener("bh-run", run);
    // The guide's box typing (QA-149): the same address suggestions, shown under that box. Empty text
    // (the box lost focus or was cleared) closes them.
    const type = (e: Event) => {
      const q = (e as CustomEvent<string>).detail;
      if (typeof q !== "string") return;
      const el = document.activeElement;
      if (el instanceof HTMLInputElement && el !== input.current) away.current = el;
      if (!q) return setHits([]);
      setQ(q);
    };
    addEventListener("bh-type", type);
    return () => {
      removeEventListener("bh-run", run);
      removeEventListener("bh-type", type);
    };
  }, []);
  const ran = useRef(false);
  useEffect(() => {
    if (!run || !places || ran.current) return;
    ran.current = true;
    setQ(run);
    void submit(run).finally(() => onRan?.());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, places]);
  const refreshed = boot.datasets.rent?.refreshed_at;
  // Donations (ADR 0030): one short link in the header, visible on every view once ASK_SUPPORT_URL is set.
  const chipIn = useMoney().chipIn;
  const chip = chipIn ? <a href={chipIn} target="_blank" rel="noopener" title={DONATE_TITLE} aria-label={DONATE_TITLE} {...stylex.props(s.chip)}>Donate<span aria-hidden="true">&nbsp;↗</span></a> : null;
  return (
    <header {...stylex.props(s.cmd)}>
      <div {...stylex.props(s.brand)}>
        <h1 {...stylex.props(s.h1)}><a href="/" {...stylex.props(s.name)}><Logo /><span {...stylex.props(s.srOnly)}>: New York City public data</span></a></h1>
      </div>
      <div {...stylex.props(s.q)}>
        <form role="search" onSubmit={(e) => { e.preventDefault(); void submit(q); }} {...stylex.props(s.form)}>
          <span aria-hidden="true" {...stylex.props(s.prompt)}>⌘K</span>
          <input ref={input} onFocus={() => { away.current = null; setFocused(true); setExClosed(false); void import("../../lib/questions"); }} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" spellCheck={false}
            role="combobox" aria-expanded={hits.length > 0 || showEx} aria-controls={showEx ? EXAMPLES_ID : "bh-address-list"}
            aria-activedescendant={hits.length ? `bh-addr-${active}` : showEx ? `${EXAMPLES_ID}-${ex}` : undefined}
            onKeyDown={(e) => {
              if (showEx && !e.metaKey && !e.ctrlKey) {
                if (e.key === "ArrowDown") { e.preventDefault(); return setEx((i) => Math.min(rows.length - 1, i + 1)); }
                if (e.key === "ArrowUp") { e.preventDefault(); return setEx((i) => Math.max(0, i - 1)); }
                if (e.key === "Enter") { e.preventDefault(); return runExample(rows[ex]!.q); }
                if (e.key === "Escape") { e.preventDefault(); return setExClosed(true); }
              }
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && e.shiftKey) { e.preventDefault(); if (q.trim()) onAsk(q.trim(), true); return; }
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit(q, true); return; }
              if (!hits.length) return;
              if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(hits.length - 1, a + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
              if (e.key === "Escape") setHits([]);
            }}
            onBlur={() => { setFocused(false); setTimeout(() => setHits([]), 120); }}
            aria-label="Ask about any place or dataset" placeholder={here ? `Ask about ${here.label}, or type a place or a question` : "Type an address, a neighborhood or a ZIP, or ask: how much sunlight does my building get?"} {...stylex.props(s.input)} />
          {q.trim() && !hits.length ? (
            <>
              <button type="button" onClick={() => void submit(q, true)} disabled={asking} {...stylex.props(s.askBtn)} title="Ask (⌘↵)">{asking ? "Asking…" : "Ask ⌘↵"}</button>
              {simple ? null : <button type="button" onClick={() => onAsk(q.trim(), true)} disabled={asking} {...stylex.props(s.askBtn)} title="Deep analysis: several views as a report, 10 to 30 seconds (⌘⇧↵)">Deep</button>}
            </>
          ) : null}
        </form>
        {hits.length && input.current ? createPortal(
          <ul id="bh-address-list" role="listbox" aria-label={away.current && note ? note : undefined} {...stylex.props(s.list)}
            style={listAt(away.current?.isConnected ? away.current : input.current, !!away.current?.isConnected)}>
            {away.current?.isConnected && note ? <li role="presentation" {...stylex.props(s.listNote)}>{note}</li>
              : hits.some((h) => h.id < 0 && !h.city) ? <li role="presentation" {...stylex.props(s.optSub, s.which)}>Which one?</li> : null}
            {hits.map((h, i) => (
              <li key={h.id} id={`bh-addr-${i}`} role="option" aria-selected={i === active} {...stylex.props(s.opt, i === active && s.optOn)}
                onMouseDown={(e) => { e.preventDefault(); pick(h); }} onMouseEnter={() => setActive(i)}>
                <span {...stylex.props(s.optMain)}>{h.label}</span>
                <span {...stylex.props(s.optSub, !!h.bin && s.optSubCmp)}>{h.nta && places?.nta[h.nta] ? places.nta[h.nta]![0] : ""}</span>
                {h.bin ? <button type="button" tabIndex={-1} aria-label={`Compare ${h.label} with another home`}
                  onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); void compareHit(h); }} {...stylex.props(s.optCmp)}>Compare</button> : null}
              </li>
            ))}
          </ul>, document.body) : null}
        {focused && !hits.length && !showEx && q !== picked.current && !looksLikeAddress(q) && input.current
          ? <Suspense fallback={null}><BusinessSuggest q={q} input={input.current} files={bizFiles} onPick={openBiz} place={placeTyped}
            places={placeRows} onPlace={(go) => { setQ(go); void submit(go); }}
            named={(t) => (places && boot.root.datasets.placenames && !looksLikeAddress(t)
              ? import("../../lib/buildingByName").then((m) => m.namesBuilding(t, boot, places), () => false) : Promise.resolve(false))} /></Suspense> : null}
        {showEx ? <Suspense fallback={null}><Examples rows={rows} anchor={input.current!.getBoundingClientRect()} active={ex} onPick={runExample} onHover={setEx} pages={pages} /></Suspense> : null}
        {note && !hits.length && away.current?.isConnected ? createPortal(
          <p role="status" {...stylex.props(s.list, s.listNote)} style={listAt(away.current, true)}>{note}</p>, document.body) : null}
        {note ? <div {...stylex.props(s.parse)} aria-live="polite"><span {...stylex.props(s.note)}>{note}</span></div>
          : simple ? (stackOn ? <div role="group" aria-label="On the map" {...stylex.props(s.stack)}><StackChips refs={stackOn} nav={nav} /></div> : null) : <LensBar search={search} r={r} nav={nav} places={places} live={Object.keys(boot.root.datasets)} ev={ev} inputRef={input} here={here} drawn={drawn} />}
      </div>
      <div {...stylex.props(s.phoneBtns)}>
        <TextButton sx={s.loc} aria-label="Open the report for where I am" onClick={() => locate(places, onPlace, setNote, input)}>My area</TextButton>
        {chip}
      </div>
      <div {...stylex.props(s.meta)}>
        <span {...stylex.props(s.fresh)}>
          {refreshed ? <>Updated {new Date(refreshed).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" })}<br /><a href="/privacy" {...stylex.props(s.chg)}>Privacy</a></> : null}
        </span>
        <span {...stylex.props(s.acts)}>
          {chip}
          <Link onClick={() => {
            navigator.clipboard?.writeText(location.href).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
          }}>{copied ? "Link copied" : "Share view"}</Link>
        </span>
      </div>
    </header>
  );
}

/** "Use my location": the nearest tract centroid, computed in the browser. Coordinates never leave it. */
function locate(places: Places | undefined, onPlace: (p: NonNullable<Parsed["place"]>, question?: Partial<ViewSearch>) => void, setNote: (s: string | null) => void, input: React.RefObject<HTMLInputElement | null>) {
  const off = () => {
    setNote("Location is off. Type an address or neighborhood.");
    input.current?.focus();
  };
  if (!places) return off();
  // Through the shared store, so the map marks the reader with the same dot as its own Near me.
  void locateMe().then((at) => {
    if (!at) return off();
    const { lon: x, lat: y } = at;
    let best: [string, number] | undefined;
    for (const [id, t] of Object.entries(places.tract)) {
      const d = (t[3] - x) ** 2 * 0.58 + (t[4] - y) ** 2;
      if (!best || d < best[1]) best = [id, d];
    }
    if (!best || best[1] > 0.002) return setNote("You're outside New York City, so there is no tract to show.");
    const t = places.tract[best[0]]!;
    setNote(null);
    onPlace({ kind: "tract", id: best[0], name: t[0], center: [t[3], t[4]] }, {});
  });
}

const s = stylex.create({
  cmd: {
    gridArea: "cmd", display: "grid", position: "relative", zIndex: 6, overflow: { default: "hidden", [media.phone]: "visible" },
    gridTemplateColumns: { default: `${layout.rail} minmax(0,1fr) ${layout.dossier}`, [media.narrow]: `${layout.railNarrow} minmax(0,1fr) ${layout.dossierNarrow}`, [media.phone]: "minmax(0,1fr) auto" },
    gridTemplateRows: { default: "1fr", [media.phone]: "44px auto" },
    alignItems: "stretch", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, backgroundColor: color.panel,
    paddingTop: { default: 0, [media.phone]: "env(safe-area-inset-top, 0px)" },
  },
  brand: { display: "flex", alignItems: "center", gap: "10px", paddingInline: "16px", borderRightWidth: { default: "1px", [media.phone]: 0 }, borderRightStyle: "solid", borderRightColor: color.rule },
  h1: { margin: 0, fontSize: "inherit", fontWeight: "inherit", lineHeight: "inherit" },
  srOnly: { position: "absolute", width: "1px", height: "1px", margin: "-1px", padding: 0, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap", borderWidth: 0 },
  name: { display: "flex", alignItems: "center", fontWeight: t.w600, fontSize: "15px", letterSpacing: "-0.01em", color: color.fg, textDecoration: "none" },
  lyr: { marginLeft: "auto", display: { default: "inline-block", [media.phone]: "none" } },
  q: { display: "flex", flexDirection: "column", justifyContent: "center", paddingInline: { default: "18px", [media.phone]: "16px" }, paddingBottom: { default: 0, [media.phone]: "4px" },
    minWidth: 0, gridColumn: { default: "auto", [media.phone]: "1 / -1" } },
  form: { display: "flex", alignItems: "center", gap: "10px", minWidth: 0 },
  prompt: { fontWeight: t.w500, fontSize: t.sm, color: color.fg3, display: { default: "inline", [media.noHover]: "none" } },
  input: {
    flex: 1, minWidth: 0, borderWidth: 0, backgroundColor: "transparent", outline: "none", color: color.fg, padding: 0,
    // The caret alone is too faint a focus indicator: a 1 px ice underline while the query has focus.
    boxShadow: { default: null, ":focus-visible": `inset 0 -1px 0 ${color.ice}` },
    fontSize: { default: t.lg, [media.phone]: t.touchInput }, lineHeight: { default: "24px", [media.phone]: "44px" }, height: { default: "24px", [media.phone]: "44px" },
    "::placeholder": { color: color.fg3 },
  },
  // One line on wide screens (never spilling over the map); it wraps on phones, where the bar grows.
  parse: { display: { default: "flex", [media.phone]: "block" }, alignItems: "center", flexWrap: { default: "nowrap", [media.phone]: "wrap" }, overflow: { default: "hidden", [media.phone]: "visible" }, whiteSpace: { default: "nowrap", [media.phone]: "normal" }, fontSize: t.sm, lineHeight: "18px", minHeight: layout.hit, color: color.fg3, marginTop: "2px",
    paddingLeft: { default: "32px", [media.noHover]: 0 } },
  part: { display: { default: "inline-flex", [media.phone]: "inline" }, alignItems: "center" },
  sep: { marginInline: { default: "10px", [media.phone]: "6px" }, color: color.rule2 },
  k: { color: color.fg3, marginRight: "5px", display: { default: "inline", [media.phone]: "none" } },
  pv: {
    borderWidth: 0, backgroundColor: "transparent", paddingBlock: "3px 2px", paddingInline: 0, minHeight: { default: layout.hit, [media.phone]: 0 }, color: color.fg,
    borderBottomWidth: "1px", borderBottomStyle: "dotted", borderBottomColor: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.ice } },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, textAlign: "left",
  },
  note: { color: color.fg2 },
  askBtn: { flex: "none", borderWidth: 0, backgroundColor: "transparent", padding: 0, fontSize: t.sm, color: { default: color.fg3, ":hover": color.fg }, cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, display: { default: "inline", [media.noHover]: "none" } },
  stack: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px", marginTop: "4px", fontSize: t.sm },
  listNote: { paddingInline: "12px", paddingBlock: "6px", fontSize: t.sm, color: color.fg2 },
  list: { position: "fixed", zIndex: 50, margin: 0, padding: "4px 0", listStyle: "none", backgroundColor: color.panel, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2,
    transformOrigin: "top left", animationName: pop, animationDuration: motion.tooltip, animationTimingFunction: motion.easeOut },
  opt: { display: "flex", justifyContent: "space-between", gap: "16px", paddingInline: "12px", minHeight: "32px", alignItems: "center", fontSize: t.md, color: color.fg2, cursor: "pointer" },
  optOn: { backgroundColor: color.raise, color: color.fg },
  // One line each: a long address shortens instead of wrapping its ZIP onto a line of its own (QA-165a).
  optMain: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  optCmp: { appearance: "none", flexShrink: 0, font: "inherit", fontSize: t.sm, fontWeight: t.w500, color: color.fg, cursor: "pointer", minHeight: "28px", paddingInline: "10px",
    borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2, backgroundColor: { default: color.raise, ":hover": color.instrument } },
  // On a phone the address needs the room more than its neighborhood does, next to Compare.
  optSubCmp: { display: { default: null, [media.phone]: "none" } },
  optSub: { fontSize: t.sm, color: color.fg3, whiteSpace: "nowrap", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", flexShrink: 3 },
  which: { display: "block", paddingInline: "12px", paddingBlock: "6px" },
  steps: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", alignItems: "center", fontSize: t.sm, color: color.fg3,
    minHeight: layout.hit, marginTop: "2px", paddingLeft: { default: "32px", [media.noHover]: 0 } },
  step: { display: "inline-flex", alignItems: "center", gap: "6px" },
  stepN: { fontVariantNumeric: "tabular-nums", color: color.fg3 },
  stepT: { color: color.fg2 },
  stepOn: { color: color.fg },
  x: { borderWidth: 0, backgroundColor: "transparent", padding: 0, width: "20px", height: layout.hit, color: { default: color.fg3, ":hover": color.fg },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  parseHidden: { display: "none" },
  caption: { margin: 0, fontSize: t.sm, color: color.fg2, paddingLeft: { default: "32px", [media.noHover]: 0 }, lineHeight: 1.35, paddingBottom: "4px" },
  phoneBtns: { display: { default: "none", [media.phone]: "flex" }, gap: "16px", gridRow: "1", gridColumn: "2", alignSelf: "center", marginRight: "16px" },
  // No box: the top of a phone screen stays calm, and a box would read as a second search field.
  // Underlined text like "Chip in": the button's own bottom rule sat a finger's height below the word.
  loc: { display: "block", borderWidth: 0, borderBottomWidth: 0, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px",
    paddingInline: 0, minHeight: layout.touch, fontSize: t.md, color: color.fg },
  meta: { whiteSpace: "nowrap", display: { default: "flex", [media.phone]: "none" }, alignItems: "center", justifyContent: "space-between", gap: "12px", paddingInline: "16px",
    borderLeftWidth: "1px", borderLeftStyle: "solid", borderLeftColor: color.rule, fontSize: t.sm, color: color.fg3 },
  fresh: { lineHeight: 1.35, whiteSpace: "normal" },
  acts: { display: "flex", alignItems: "center", gap: "16px" },
  chip: { display: "inline-flex", alignItems: "center", minHeight: layout.touch, fontSize: { default: t.sm, [media.phone]: t.md }, color: { default: color.fg2, ":hover": color.fg },
    textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
  chg: { color: color.fg3, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", ":hover": { color: color.fg2 } },
});

/** Where the address list goes: under the box that asked, as wide as it on a phone. */
function listAt(el: HTMLElement, own: boolean): { left: number; top: number; width: number } {
  const r = el.getBoundingClientRect();
  const width = Math.min(innerWidth - 16, own ? Math.max(r.width, 280) : Math.max(360, r.width * 0.7));
  return { left: Math.max(8, Math.min(r.left - (own ? 0 : 8), innerWidth - width - 8)), top: r.bottom + 6, width };
}


/** Scrolls to the People here block once it is drawn (it reads the census file first). */
/** "rat inspections", "311 service requests (noise)": a measure in a few words, for notes. */
function refName(r: { dataset: string; cat?: string }) {
  const name = (LAYER_INFO[r.dataset as LayerId]?.name ?? r.dataset).toLowerCase();
  return r.cat ? `${name} (${r.cat.replace(/-/g, " ")})` : name;
}
const listOf = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

function showPeople() {
  let n = 0;
  const look = () => {
    const el = document.querySelector<HTMLElement>('[aria-label="People here"]');
    if (el) return el.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    if (++n < 30) setTimeout(look, 150);
  };
  setTimeout(look, 50);
}

/** The census tract a place known by its name is in, as a place the map selects, named by that place. */
async function namedSpot(name: string, boot: Boot, places: Places): Promise<{ spot: NonNullable<Parsed["place"]>; extra: string } | undefined> {
  const m = await import("../../lib/namedPlaces");
  const index = await m.loadNames(boot);
  const lead = index ? m.findLeading(name, index) : undefined;
  const p = lead?.place;
  const tract = p ? await m.tractOfName(p, boot, places) : undefined;
  const t = tract ? places.tract[tract] : undefined;
  return p && tract && t ? { spot: { kind: "tract", id: tract, name: `${t[0]}, ${t[2]} (around ${p.n})`, center: [t[3], t[4]] }, extra: lead!.extra } : undefined;
}

/**
 * The census tract an address is in, as a place the map selects, in the borough the text names.
 * "which" when no borough is named and the address is in two (QA-200): never a silent pick.
 */
async function tractAt(address: string, text: string, places: Places): Promise<NonNullable<Parsed["place"]> | "which" | undefined> {
  const boro = boroughNamed(text.slice(text.toLowerCase().indexOf(address.toLowerCase())));
  if (!boro && (await (await import("../../lib/building")).boroughsOfAddress(address).catch(() => [])).length > 1) return "which";
  const r = await fetch(`/api/v1/search?v=3&q=${encodeURIComponent(boro ? `${address}, ${boro}` : address)}`);
  if (!r.ok) return undefined;
  const hit = ((await r.json()) as { data?: { tract?: string | null; label?: string }[] }).data?.[0];
  const t = hit?.tract ? places.tract[hit.tract] : undefined;
  // Named by the address it was asked around, so the answer says which one it read (QA-200).
  return hit?.tract && t ? { kind: "tract", id: hit.tract, name: `${t[0]}, ${t[2]} (around ${hit.label ?? address})`, center: [t[3], t[4]] } : undefined;
}
