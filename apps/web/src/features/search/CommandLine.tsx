// The command line: ask in plain words, see how the question was understood as one editable line.
// The parse line is drawn from URL state, never from the question text, so changing the year,
// lens or layers rewrites it at once. ⌘K focuses the query from anywhere.
import { latestRefresh, refreshDay } from "../../lib/freshness";
import { locateMe, whyNoSpot } from "../../lib/myLocation";
import { keepTyped, typedAs } from "../../lib/typed";
import { phrasebookFor, readerWords } from "../../lib/lang";
import { withAsked } from "../../lib/viewState";
import { listingAddress } from "../../lib/listing";
import { placesTyped } from "../../lib/placeTyped";
import { useArrived } from "../../lib/useArrived";
import { inSeveralBoroughs, manhattanFirst } from "../../lib/addressTail";
import { measuresOf } from "../../lib/profileRef";
import * as stylex from "@stylexjs/stylex";
import { Logo } from "../brand/Logo";
import { SuggestLink } from "../shell/SuggestLink";
import { MoreMenu } from "../shell/MoreMenu";
import { useFitPlaceholder } from "../../lib/fitPlaceholder";
import { useShareLink } from "../share/Share";
import type { Here } from "../../lib/handoff";
import { lazy, startTransition, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { part, TextButton } from "@bludhaven/ui";
import type { Chain, ViewSearch } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { geocodeAll, looksLikeAddress, parseQuestion, zipOnly, zipTopic, type Parsed } from "../../lib/parse";
import { boroughNamed, perBorough, sameAddress } from "../../lib/addressMatch";
import { addressesIn } from "../../lib/addresses";
import { addressChoice } from "../../lib/addressWords";
import { trackQuestion } from "../analytics/lazy";
import type { EventFrame } from "../../lib/eventFrame";
import { LensBar, StackChips } from "./LensBar";
import { EXAMPLES_ID, exampleRows, type ExampleRow } from "../../lib/examples";
// Shown only once the empty query has focus, so it loads then (the home view's G15 budget).
const Examples = lazy(() => import("./Examples").then((m) => ({ default: m.Examples })));
// Businesses by name (ADR 0024): the list, its keys and the search load once a name is typed.
const BusinessSuggest = lazy(() => import("./BusinessList").then((m) => ({ default: m.BusinessSuggest })));
import type { Resolved } from "../../lib/view";
import type { Nav } from "../shell/Workspace";
import { openPage, preloadPage } from "../../lib/instantLinks";
import { bblForBin } from "../../lib/building";
import { routeSearch, type AddressHit, type Decision } from "./route";
import { ReadAsRow, ReadTag } from "./SearchAs";
import { setReading, useSearchAs, type Reading } from "../../lib/searchAs";
import type { LandlordRow } from "../../lib/landlordName";
import type { Pending } from "../../lib/pending";
import { warmSearch } from "../../lib/warmSearch";
import { Working } from "../shell/Searching";
import { questionShaped } from "../../lib/askFit";
import type { BuiltIn } from "../../lib/askFits";
import { CURB_MAP_HREF } from "../../lib/parkAsk";
import { browserPosition } from "../../lib/helpAsk";
import { addRecent, clearRecent, removeRecent, useRecent } from "../../lib/recent";
import { useMoney } from "../money/useMoney";
import { useAskFlags } from "../ask/useAskFlags";
import { DONATE_PATH, donateTitle } from "../money/config";
import { m } from "../../paraglide/messages.js";

import { FILL_EVENT, NOTE_EVENT, NOTE_INLINE } from "../../lib/searchNote";
import { NoteText } from "./NoteText";
import { drop, dropAt, useDropTrack } from "./drop";
import { KindIcon } from "./KindIcon";
import { getLocale, localHref } from "../../lib/i18n";
import { useEarlyTyping } from "../../lib/earlyTyping";


const titled = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
/** The geocoder's candidates that are the typed address, one per borough, as suggestions: "341 8 Avenue, Manhattan". */
const cityHits = (typed: string, geo: Awaited<ReturnType<typeof geocodeAll>>): AddressHit[] => {
  const boro = boroughNamed(typed);
  return perBorough(geo.filter((c) => c.place.bbl && sameAddress(typed, c.house, c.street) && (!boro || c.borough === boro))).map((c, i) => {
    const label = `${titled(`${c.house} ${c.street}`)}${c.borough ? `, ${c.borough}` : ""}`;
    return { id: -1000 - i, label, lon: c.place.center[0], lat: c.place.center[1], tract: null, nta: null, city: true, place: { ...c.place, name: label } };
  });
};



/** No place rows while the parse catches up with the text (a stable empty list). */
const NO_ROWS: ReturnType<typeof placesTyped> = [];
/** How long a search sent as the page loads waits for the places (ms). */
const PLACES_WAIT = 8000;


/** A partial stack's note goes with it to its panel (lib/chainNote). */
const keepNote = (chain: Chain, note: string) => void import("../../lib/chainNote").then((x) => x.keepChainNote(chain, note));

export function CommandLine({ boot, search, r, nav, places, simple, onPlace, onCompare, onAsk, asking, ev, here, run, onRan, drawn, pending, guide, follow }: {
  boot: Boot; search: ViewSearch; r: Resolved; nav: Nav; places: Places | undefined;
  /** The start panel is open beside it: its lede is the page's h1. */
  guide?: boolean;
  /** The answer on its own (ADR 0029): no question chips. */
  simple?: boolean;
  /** A place to land on. With `question`, it is a new question: the view starts over (lib/viewState). */
  onPlace: (p: NonNullable<Parsed["place"]>, question?: Partial<ViewSearch>, at?: string) => void;
  /** Named neighborhoods to compare: the map frames them all. */
  onCompare: (centers: [number, number][]) => void;
  /**
   * Send the question to Ask (the server): used when the local parser can't read it, or on ⌘↵.
   * `box` is the answer the search itself found, which Ask may pick (lib/askFits). `about`: the
   * question is about the page it was typed on (search route's about-page).
   */
  onAsk: (q: string, deep?: boolean, box?: BuiltIn, about?: boolean) => void; asking: boolean; ev?: EventFrame;
  /** A reply to the answer on screen ("what about Harlem?"): true when it was taken as a follow-up and asked. */
  follow?: (text: string) => Promise<boolean>;
  /** A search on its way (lib/pending): told on Enter, before the search has read a word. */
  pending?: Pick<Pending, "busy" | "start" | "step" | "settle" | "hold">;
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
  const placesArrived = useArrived(places, PLACES_WAIT);
  // The last searches on this device first, then one example of each kind.
  const recent = useRecent();
  const askFlags = useAskFlags();
  // The page's place (a building or neighborhood page, or the place in focus on the map) leads the examples.
  const focusNta = search.focus?.startsWith("nta:") ? places?.nta[search.focus.slice(4)]?.[0] : undefined;
  const at = here ? { name: here.label, building: here.ref.startsWith("bbl:") } : focusNta ? { name: focusNta, building: false } : undefined;
  // Searches forgotten in this visit: an example that matches one stays away too, instead of reappearing in its place.
  const [forgot, setForgot] = useState<string[]>([]);
  const forget = (q: string) => { removeRecent(q); setForgot((f) => [...f, q]); };
  const rows = useMemo(() => exampleRows(recent, boot.root.datasets, at, forgot), [recent, boot.root.datasets, at?.name, at?.building, forgot]);
  const [q, setQ] = useState(search.q ?? "");
  // What the next search is for, picked in the box's menu; Auto lets the search decide.
  const [as, setAs] = useSearchAs();
  useEarlyTyping(input, setQ);
  // One box: a question goes to Ask, anything else to the search (ADR 0040). ⌘↵ sends any text to Ask.
  const setText = setQ;
  const modeOf = (text: string) => (questionShaped(text) ? "ask" : "search");
  const picked = useRef<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // On a wide screen the note floats under the box rather than growing it: the bar stays one row.
  // Typing, Escape or a press anywhere else puts it away; the next note shows again.
  const [noteShut, setNoteShut] = useState(false);
  const noteEl = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => setNoteShut(false), [note]);
  useEffect(() => { pending?.step(note); }, [note]);
  const share = useShareLink();
  // A follow-up shows as typed; the question it was read as stays in the address (lib/typed).
  // A page in another language loads its phrasebook after the first view, so a search opened from a
  // link offers its "Try" searches in that language too.
  useEffect(() => {
    void phrasebookFor(getLocale());
  }, []);
  // Text the answer put in the box (a typo read as the word meant, a follow-up as typed) was not
  // typed here: no suggestions open over the answer until the next keystroke.
  // Back and Forward put the address's question back too, even when it is the one already in the
  // address: Back while another page is still opening (a picked address on its way to its building)
  // returns to this view as it was, and the box would keep the words picked for the page left behind.
  const [popped, setPopped] = useState(0);
  useEffect(() => {
    const onPop = () => setPopped((n) => n + 1);
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    const shown = typedAs(search.q)?.typed ?? search.q ?? "";
    picked.current = shown;
    setText(shown);
  }, [search.q, popped]);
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
          nav(first && "dataset" in first ? { query: undefined, layers: [first.dataset, "boro"], cat: first.cat } : { query: undefined, focus: undefined }, { push: true });
        } else if (search.focus) nav({ focus: undefined }, { push: true });
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [nav, search.sel.length, search.focus, search.query?.op]);

  // Address typeahead from our own index (/api/v1/search), debounced 150 ms.
  const [hits, setHits] = useState<AddressHit[]>([]);
  const [active, setActive] = useState(0);
  // The text the suggestions on screen were found for: Enter picks one only while the box still
  // says that, never a list left from earlier typing ("350 5th" still showing the Avenue when
  // "350 5th St" is sent).
  const hitsFor = useRef("");
  // Each search sent, numbered: a slow one that decides after a newer one was sent is dropped.
  const sends = useRef(0);
  // A search sent shuts every list under the box (addresses, places and businesses, examples) until
  // the next keystroke, or until the search itself asks which one: a list found for the words, or
  // still on its way when Enter was pressed, never shows over "Searching…" or the answer.
  const [shut, setShutState] = useState(false);
  useDropTrack(hits.length > 0 && !shut);
  // Read by the address lookup when it lands: one started as the search was sent stays unshown.
  const shutNow = useRef(false);
  const setShut = (v: boolean) => { shutNow.current = v; setShutState(v); };
  const hitsAsk = useRef<AbortController | null>(null);
  const shutLists = () => {
    setShut(true);
    hitsAsk.current?.abort();
    setHits([]);
  };
  useEffect(() => {
    if (q === picked.current || !looksLikeAddress(q) || q.trim().length < 4 || addressesIn(q, 2).length > 1 || zipTopic(q, places?.zip, (t) => addressesIn(t).length > 0)) return setHits([]);
    const ctl = new AbortController();
    hitsAsk.current = ctl;
    const t = setTimeout(() => {
      fetch(`/api/v1/search?v=3&q=${encodeURIComponent(listingAddress(q) ?? q)}`, { signal: ctl.signal })
        .then((r) => (r.ok ? (r.json() as Promise<{ data: AddressHit[] }>) : { data: [] as AddressHit[] }))
        // Not in our address points (a number inside a building's range, like "341 8th Ave", or "1000
        // Richmond Terrace" whose points are 1000A to 1000V): the city's geocoder, this very address only (QA-198).
        .then(async (j: { data: AddressHit[] }) => j.data?.length ? j.data : cityHits(q, await geocodeAll(q).catch(() => [])))
        // The same address in several boroughs: Manhattan's first and lit, as the borough question
        // lists them (89 E 42nd St is Grand Central there and a house in Brooklyn), so Enter opens
        // the one people usually mean, with every row naming its borough. Nothing lit made Enter
        // look dead on the box's own example, "350 5th Ave".
        .then((h) => h.map((x) => ({ ...x, label: addressChoice(x.label) })))
        .then((h) => (inSeveralBoroughs(h.map((x) => x.label)) ? [...h].sort((a, b) => manhattanFirst(a.label) - manhattanFirst(b.label)) : h))
        .then((h) => { if (!ctl.signal.aborted && !shutNow.current) { hitsFor.current = q.trim(); setHits(h); setActive(0); } })
        .catch(() => {});
    }, 150);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);
  // The suggestion Enter would open: its building page (code and data) is fetched while the list is
  // read, so picking it opens a page already there instead of waiting on the lot lookup and the server.
  useEffect(() => {
    const h = hits[active];
    if (!h || h.href || !boot.root.datasets.buildings) return;
    const name = h.place?.name ?? h.label;
    let gone = false;
    const t = setTimeout(() => {
      const lot = h.place?.bbl ? Promise.resolve(h.place.bbl) : h.bin ? bblForBin(boot, h.bin) : Promise.resolve(undefined);
      lot.then((bbl) => { if (bbl && !gone) preloadPage(`/b/${bbl}?a=${encodeURIComponent(name)}#home-report`); }, () => {});
    }, 250);
    return () => { gone = true; clearTimeout(t); };
  }, [hits, active]);
  // The examples list: open while the empty query has focus, until Escape or typing.
  const [focused, setFocused] = useState(false);
  // The home guide's box while it is typed in (QA-149): it drives this box's suggestions, which show under it.
  const [guideBox, setGuideBox] = useState<HTMLInputElement | null>(null);
  const driving = focused || !!guideBox;
  const [exClosed, setExClosed] = useState(false);
  const [ex, setEx] = useState(-1);
  // The list's chunk loads on first focus: the box names a row only once the rows are on the page.
  const [exShown, setExShown] = useState(false);
  // Whether the arrow keys (not the pointer) chose the row: Delete forgets only a row chosen that way.
  const exByKey = useRef(false);
  // A note (My area with location off, a search it couldn't read) is what the reader needs to see: the
  // list would cover it, and "My area" then looked like it only opened the search box.
  const showEx = focused && !shut && !exClosed && !note && !q.trim() && !hits.length && !!input.current && rows.length > 0;
  // The place the text names on its own ("Bushwick", "10001"): Enter opens it, never a business with it in its name (QA-131).
  // Read from the deferred text, and only while this box or the home guide's is typed in (they feed the
  // suggestions), so a keystroke paints before the words are parsed.
  const typed = useDeferredValue(q);
  // What the words read as on Auto, for the tag in the box (features/search/SearchAs): an address
  // when the box suggests addresses, the chosen row's kind when a list of places, businesses or
  // landlords is open, a question when the words are one; else nothing more than "anything".
  const [listKind, setListKind] = useState<Reading>(null);
  const readAs = (): Reading => {
    if (!q.trim()) return null;
    if (hits.length || looksLikeAddress(q)) return "address";
    return listKind ?? (questionShaped(q) ? "question" : null);
  };
  const reading = readAs();
  useEffect(() => setReading(reading), [reading]);
  // A kind picked is for the words it was picked for: an emptied box goes back to Anything.
  const emptied = !q.trim();
  useEffect(() => {
    if (emptied) setAs("auto");
  }, [emptied, setAs]);
  // With a stack open, words that edit it ("citywide", "only in Queens") are no place to open: the
  // place lists stay shut so Enter edits the stack (QA-408). The reader loads once a stack is open.
  const [chainRead, setChainRead] = useState<typeof import("../../lib/chainRead")>();
  useEffect(() => {
    if (search.chain && !chainRead) void import("../../lib/chainRead").then(setChainRead, () => {});
  }, [search.chain, chainRead]);
  const editing = !!search.chain && !!chainRead && chainRead.editChain(typed, search.chain) !== null;
  const placeTyped = useMemo(() => {
    if (!driving || editing) return undefined;
    const z = zipOnly(typed);
    if (z) return `ZIP ${z}`;
    if (typed.trim().length < 3 || !places) return undefined;
    const p = parseQuestion(typed, places);
    // A place with a measure ("rats in Bushwick") is a question: Enter asks it, never opens the place.
    return p.place && p.place.kind !== "address" && !p.compare && !p.measures?.length ? p.place.name : undefined;
  }, [typed, places, driving, editing]);
  // Places the text names or is on its way to naming ("bedford-stuy", "uws"): rows above businesses.
  const placeRows = useMemo(() => (!driving || editing || typed.trim().length < 2 || looksLikeAddress(typed) ? [] : placesTyped(typed, places)), [typed, places, driving, editing]);
  const bizFiles = { manifest: () => loadManifest(boot.root, boot.datasets, "businesses"), read: pubJson };
  const openBiz = (id: string) => { picked.current = q; trackQuestion("parse", q); setAs("auto"); go(`/biz/${encodeURIComponent(id)}`); };
  // Landlords by name, from the landlords index's names files, for the rows under the box.
  const landlordFiles = {
    dir: async () => (boot.root.datasets.landlords ? (await loadManifest(boot.root, boot.datasets, "landlords"))?.files?.names : undefined),
    rows: (path: string) => pubJson<LandlordRow[]>(path),
  };
  const landlords = (text: string) => import("../../lib/landlordName").then((x) => x.landlordsNamed(text, landlordFiles, 8));
  const openLandlord = (id: string) => { picked.current = q; trackQuestion("parse", q); setAs("auto"); go(`/o/${id}`); };
  // Another page opens in place (lib/instantLinks); "Searching…" stays over this one until it does.
  const go = (href: string) => { pending?.hold(); openPage(href); };
  const pages = [
    { href: "/compare", label: m.app_ex_page_compare() },
    { href: "/stories", label: m.app_ex_page_stories() },
    ...(boot.root.datasets.asp ? [{ href: CURB_MAP_HREF, label: m.app_ex_page_asp() }] : []),
    { href: "/places", label: m.app_ex_page_places() },
    { href: "/catalog", label: m.app_ex_page_catalog({ n: String(boot.listed) }) },
  ];
  // The rows, then the page capsules, in arrow-key order. Forgetting a recent search shortens the
  // list: the chosen row stays inside it.
  // Nothing is chosen until the arrows or the pointer choose: Enter on the empty box never reruns or
  // fills a row by itself (QA-107).
  const exAt = ex < 0 ? -1 : Math.min(ex, rows.length + pages.length - 1);
  // An example fills the box and leaves the cursor at its end: the question is sent with Enter or
  // the button, so a misplaced tap never runs a search nobody meant to ask.
  // A recent search runs again (it is the reader's own); an example only fills the box.
  const pickRow = (row: ExampleRow) => {
    if (row.kind !== "recent") return fillExample(row.q);
    setQ(row.q);
    setExClosed(true);
    setNote(null);
    void submit(row.q);
  };
  const fillExample = (text: string) => {
    // Lists for the words just put in the box wait for the next keystroke: what Enter does is send them.
    picked.current = text;
    setQ(text);
    setExClosed(true);
    setNote(null);
    const el = input.current;
    if (!el) return;
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(text.length, text.length));
  };
  const pick = (h: AddressHit) => {
    picked.current = h.label;
    // The question log keeps an address search only as its tract (ADR 0017).
    trackQuestion("address", "[address]", h.tract ? `tract:${h.tract}` : undefined);
    setHits([]);
    setText(h.label);
    setNote(null);
    if (h.href) return go(h.href);
    return onPlace(h.place ?? { kind: "address", id: h.tract ?? "", name: h.label, center: [h.lon, h.lat], ...(h.bin ? { bin: h.bin } : {}) }, { q: h.label }, h.at);
  };

  // "Compare" on an address: the comparison opens on that home, its box waiting for the second.
  const compareHit = async (h: AddressHit) => {
    picked.current = h.label;
    setHits([]);
    const bbl = h.bin ? await import("../../routes/compare").then((m) => m.lotOfBin({ data: h.bin! })).catch(() => null) : null;
    go(bbl ? `/compare?e=${encodeURIComponent(`lot:${bbl}`)}` : "/compare");
  };

  // Enter shows it was taken on the same frame: the working line and the cover start before the
  // search reads a word, and stop once it has decided (or, for Ask, once Ask has answered).
  const lensWait = !!asking && !drawn && search.layers.includes("rent");
  const parkOnly = !!boot.root.datasets.asp && search.layers.includes("asp") && !search.layers.includes("rent") && !search.steps.length && !search.query;
  const submit = (typed: string, forceAsk = false) => {
    if (!typed.trim()) return Promise.resolve();
    shutLists();
    pending?.start(typed.trim());
    return send(typed, forceAsk).finally(() => pending?.settle());
  };
  // Typed here with an answer on screen: a reply to it is asked with it, anything else is a new search.
  const typedIn = async (typed: string) => {
    if (typed.trim()) shutLists();
    if (follow && as === "auto" && search.q && typed.trim() && (await follow(typed.trim()).catch(() => false))) return;
    return submit(typed);
  };
  const send = async (typed: string, forceAsk = false) => {
    if (!typed.trim()) return;
    const mine = ++sends.current;
    const newer = () => mine !== sends.current;
    // Suggestions found for other text are not a pick.
    const shown = hitsFor.current === typed.trim() ? hits : [];
    // Sent again unchanged, a follow-up shown as typed is the question it was read as.
    const sent = search.q && typedAs(search.q)?.typed === typed.trim() ? search.q : typed;
    // A search typed in the page's language is read in the reader's words (lib/lang); the box and the
    // recents keep it as typed (lib/typed).
    const text = await readerWords(sent, getLocale());
    // Sent before the places were read (Enter as the page loads): wait for them (QA-465).
    const placesNow = await placesArrived();
    if (newer()) return;
    if (text !== sent.trim() && !typedAs(text)) keepTyped(text, sent);
    // A question sent closes the business suggestions under it until the next keystroke (QA-153).
    picked.current = text;
    // Picked as one kind of thing: only that kind is looked for, and the box goes back to Auto once found.
    if (as !== "auto") {
      const d = await routeSearch(text, { boot, search, places: placesNow, here, hits: shown, active, as, progress: setNote, whereAmI: browserPosition });
      if (newer()) return;
      remember(d, sent);
      if (d.do !== "say") setAs("auto");
      apply(d, text);
      return;
    }
    // What the search does is decided in features/search/route, where the golden search list checks it.
    // A question goes to Ask, which picks among the built-in answers: the search's own answer is
    // offered to it, never shown on the strength of its words alone. Choices and notes under the
    // box (which address, which station) stay with the search.
    if (askFlags.pick && (forceAsk || modeOf(sent) === "ask")) {
      const env = { boot, search, places: placesNow, here, hits: shown, active, recipes: askFlags.recipes, progress: setNote, whereAmI: browserPosition };
      const d = await routeSearch(text, env);
      if (newer()) return;
      remember(d, sent);
      if (d.do === "ask") {
        // The map's reading of the words is offered too: a ranking by the measure named, a map of it.
        // Not for stacked words: one measure's map would answer a stack with half of it (QA-426).
        const stacked = d.rule === "chain-ask" || (await import("../../lib/chainRead")).stackAsked(text);
        const map = !stacked && (d.rule === "asks-first" || d.rule === "finding") ? await routeSearch(text, { ...env, mapReading: true }).catch(() => undefined) : undefined;
        if (newer()) return;
        if (map && (map.do === "place" || map.do === "nav")) {
          const { describeDecision } = await import("../../lib/askFits");
          onAsk(d.text, false, { ...describeDecision(map, text), reading: true, show: () => apply({ ...map, track: undefined }, text) });
          return;
        }
        onAsk(d.text);
        return;
      }
      // A question the search can only answer with a note ("Which place?", a word it doesn't read)
      // goes to Ask, which answers it or says plainly what isn't held: a question never ends on a note.
      // A note that Pier doesn't hold what was asked in the shape asked (crimes by subway station) stays a
      // note: Ask would answer it with the nearest shape it does hold, as if that were the answer.
      if (d.do === "say" && d.rule === "dont-have-grain") return apply(d, text);
      if (d.do === "say") {
        onAsk(text.trim());
        return;
      }
      // A chain is read only when every word is one it carries (lib/chainRead): it opens as asked.
      if (d.do === "choose" || d.do === "hit" || d.do === "biz" || d.rule === "chain" || d.rule === "chain-one" || d.rule === "chain-loose" || d.rule === "chain-partial" || d.rule === "chain-add" || d.rule === "chain-edit" || d.rule === "need-stack") return apply(d, text);
      const { describeDecision } = await import("../../lib/askFits");
      if (d.track) trackQuestion(d.track.kind, d.track.text, d.track.ref);
      onAsk(text.trim(), false, { ...describeDecision(d, text), show: () => apply({ ...d, track: undefined }, text) });
      return;
    }
    const d = await routeSearch(text, { boot, search, places: placesNow, here, hits: shown, active, forceAsk: forceAsk && !askFlags.pick, recipes: askFlags.recipes, progress: setNote, whereAmI: browserPosition });
    if (newer()) return;
    remember(d, sent);
    apply(d, text);
  };
  // Recent searches keep what was found: words nothing could read are left out, and a place typed on
  // its own is kept by its name ("Bushwik" is kept as Bushwick).
  const remember = (d: Decision, sent: string) => {
    if (d.rule === "unread") return;
    const letters = (x: string) => x.toLowerCase().replace(/[^a-z]/g, "");
    const name = d.do === "place" && d.place.kind !== "address" ? d.place.name.replace(/\s*\(.*\)$/, "") : undefined;
    const alone = !!name && Math.abs(letters(sent).length - letters(name).length) <= 2 && letters(sent)[0] === letters(name)[0];
    addRecent(alone && name ? name : sent);
  };
  const apply = (d: Decision, text: string): void => {
    if (d.track) trackQuestion(d.track.kind, d.track.text, d.track.ref);
    setNote(d.note ?? null);
    setNoteShut(false);
    switch (d.do) {
      case "page": return go(withAsked(d.href, text));
      case "ask": return onAsk(d.text, false, undefined, d.about);
      case "place": return onPlace(d.place, d.patch);
      case "nav":
        if (d.rule === "chain-partial" && d.note && d.patch.chain) keepNote(d.patch.chain, d.note);
        nav(d.patch, { push: true, fresh: true });
        if (d.compare) onCompare(d.compare);
        return;
      case "stack":
        // The box empties for the next search; the chips under it now name each one.
        setShut(false);
        setText("");
        input.current?.blur();
        return nav(d.patch, { push: true });
      case "choose":
        // The search asks which one: its list is the answer, so it opens.
        setShut(false);
        hitsFor.current = (input.current?.value ?? text).trim();
        setHits(d.hits);
        setActive(d.active);
        return;
      case "hit": return pick(d.hit);
      case "biz": return openBiz(d.id);
      case "people":
        if (d.landing) apply({ ...d.landing, track: undefined, note: d.note }, text);
        return showPeople();
      case "say": return;
    }
  };

  // A question sent from elsewhere on the page (a note's link, a follow-up) runs here, as if typed.
  const stackOn = measuresOf(search.query);
  const submitRef = useRef(submit);
  const away = useRef<HTMLInputElement | null>(null);
  submitRef.current = submit;
  const fillRef = useRef(fillExample);
  fillRef.current = fillExample;
  useEffect(() => {
    const run = (e: Event) => {
      const q = (e as CustomEvent<string>).detail;
      if (typeof q !== "string" || !q) return;
      // Typed in another box (the home guide): its choices and notes show under that box, where the eyes are (QA-141).
      const box = (document.activeElement as HTMLElement | null)?.closest("form")?.querySelector("input");
      away.current = box && box !== input.current ? box : null;
      // Typing there again clears the note and the choices shown under it.
      away.current?.addEventListener("input", () => { setNote(null); setHits([]); }, { once: true });
      setText(q);
      void submitRef.current(q);
    };
    addEventListener("bh-run", run);
    // An example offered elsewhere on the page (features/brief): into this box, to be sent from here.
    const fill = (e: Event) => {
      const q = (e as CustomEvent<string>).detail;
      if (typeof q === "string" && q) fillRef.current(q);
    };
    addEventListener(FILL_EVENT, fill);
    // The guide's box typing (QA-149): the same address suggestions, shown under that box. Empty text
    // (the box lost focus or was cleared) closes them.
    const type = (e: Event) => {
      const q = (e as CustomEvent<string>).detail;
      if (typeof q !== "string") return;
      const el = document.activeElement;
      if (el instanceof HTMLInputElement && el !== input.current) away.current = el;
      // Business names show under that box too, as they do under this one (ADR 0024).
      setGuideBox(q && el instanceof HTMLInputElement && el !== input.current ? el : null);
      setShut(false);
      if (!q) return setHits([]);
      // Behind the guide's own keystroke: that box paints first, this one catches up.
      startTransition(() => setText(q));
    };
    addEventListener("bh-type", type);
    return () => {
      removeEventListener("bh-run", run);
      removeEventListener(FILL_EVENT, fill);
      removeEventListener("bh-type", type);
    };
  }, []);
  // A box that shows our notes in its own layout (the home guide) gets them as an event, so a note
  // takes its place in that layout and never floats over the controls under the box.
  useEffect(() => {
    const box = away.current;
    if (box?.isConnected && box.closest(`[${NOTE_INLINE}]`)) dispatchEvent(new CustomEvent(NOTE_EVENT, { detail: note && !hits.length ? note : null }));
  }, [note, hits.length]);
  const ran = useRef(false);
  useEffect(() => {
    if (!run || !places || ran.current) return;
    ran.current = true;
    setText(run);
    void submit(run).finally(() => onRan?.());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, places]);
  const floatNote = !!note && !noteShut && !hits.length && !showEx && !away.current?.isConnected && !!input.current;
  useEffect(() => {
    if (!floatNote) return;
    const down = (e: PointerEvent) => {
      const at = e.target as Node | null;
      if (at && (noteEl.current?.contains(at) || input.current?.closest("form")?.contains(at))) return;
      setNoteShut(true);
    };
    addEventListener("pointerdown", down, true);
    return () => removeEventListener("pointerdown", down, true);
  }, [floatNote]);
  // The row under the query: the street cleaning map alone has none (its own buttons set it, and the
  // query chips would be about another map).
  const chips = parkOnly ? null
    : simple ? (stackOn ? <div role="group" aria-label={m.search_on_map()} {...stylex.props(s.stack)}><StackChips refs={stackOn} nav={nav} /></div> : null) : (
      // While an answer is on its way the address still holds the default rent view, so the chips
      // would name rent for a moment before the answer's own measure: they hold their place, unseen.
      <div {...stylex.props(s.lens, lensWait && s.lensWait)} aria-hidden={lensWait || undefined}>
        <LensBar search={search} r={r} nav={nav} places={places} live={Object.keys(boot.root.datasets)} ev={ev} inputRef={input} here={here} drawn={drawn} />
      </div>
    );
  const refreshed = latestRefresh(boot.root.datasets);
  // The longest hint the box has room for (a phone or a small laptop gets a shorter one).
  const hint = useFitPlaceholder(input, here ? [m.search_placeholder_here({ place: here.label }), m.search_placeholder_short()] : [m.search_placeholder(), m.search_placeholder_mid(), m.search_placeholder_short()]);
  // Donations (ADR 0030): one short link in the header to the donate page, once donations are set up.
  const donate = useMoney().donate;
  const Brand = guide ? "div" : "h1";
  const dated = refreshed ? m.search_updated({ date: refreshDay(refreshed) }) : undefined;
  return (
    <header {...stylex.props(s.cmd)}>
      <div {...stylex.props(s.brand)}>
        {/* One h1 a page: beside the start panel its lede is the heading, so the name is not. */}
        <Brand {...stylex.props(s.h1)}><a href={localHref("/")} {...stylex.props(s.name)}><Logo /><span {...stylex.props(s.srOnly)}>{m.search_brand_sr()}</span></a></Brand>
      </div>
      <div {...stylex.props(s.q)}>
        <form role="search" onSubmit={(e) => { e.preventDefault(); void typedIn(q); }} {...stylex.props(s.form)}>
          <input ref={input} aria-busy={pending?.busy || undefined} onFocus={() => { if (!pending?.busy) setShut(false); away.current = null; setGuideBox(null); setFocused(true); setExClosed(false); setEx(-1); warmSearch(); }} value={q} onChange={(e) => {
              setQ(e.target.value);
              setShut(false);
              setNoteShut(true);
              // Emptied (a wrong example taken back): the examples come back.
              if (!e.target.value.trim()) { picked.current = null; setExClosed(false); setEx(-1); setNote(null); }
            }} autoComplete="off" spellCheck={false}
            role="combobox" aria-expanded={hits.length > 0 || (showEx && exShown)} aria-controls={hits.length ? "bh-address-list" : showEx && exShown ? EXAMPLES_ID : undefined}
            aria-activedescendant={hits.length ? `bh-addr-${active}` : showEx && exShown && exAt >= 0 ? `${EXAMPLES_ID}-${exAt}` : undefined}
            onKeyDown={(e) => {
              // Closed with Escape, the empty box's list opens again on the down arrow, as a select does.
              if (exClosed && !q.trim() && e.key === "ArrowDown") { e.preventDefault(); setExClosed(false); return setEx(-1); }
              if (showEx && !e.metaKey && !e.ctrlKey) {
                // The arrows wrap from the last row to the first and back.
                if (e.key === "ArrowDown") { e.preventDefault(); exByKey.current = true; return setEx((i) => (i + 1) % (rows.length + pages.length)); }
                if (e.key === "ArrowUp") { e.preventDefault(); exByKey.current = true; return setEx((i) => (i < 0 ? rows.length + pages.length - 1 : (i - 1 + rows.length + pages.length) % (rows.length + pages.length))); }
                if (e.key === "Enter" && rows[exAt]) { e.preventDefault(); return pickRow(rows[exAt]); }
                if (e.key === "Enter" && pages[exAt - rows.length]) { e.preventDefault(); return go(localHref(pages[exAt - rows.length]!.href)); }
                // The box is empty, so Delete has no text to remove: it forgets the chosen recent search.
                // Only a row the arrows chose: a pointer resting on a row never loses it to a stray key.
                if ((e.key === "Delete" || e.key === "Backspace") && exByKey.current && rows[exAt]?.kind === "recent") {
                  e.preventDefault();
                  // Shift forgets them all, as Clear does.
                  if (e.shiftKey) { setForgot((f) => [...f, ...rows.filter((x) => x.kind === "recent").map((x) => x.q)]); clearRecent(); return setEx(-1); }
                  return forget(rows[exAt].q);
                }
                if (e.key === "Escape") { e.preventDefault(); return setExClosed(true); }
              }
              if (e.key === "Escape" && floatNote) { e.preventDefault(); return setNoteShut(true); }
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && e.shiftKey) { e.preventDefault(); if (q.trim()) onAsk(q.trim(), true); return; }
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit(q, true); return; }
              if (!hits.length) return;
              if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % hits.length); }
              if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + hits.length) % hits.length); }
              if (e.key === "Escape") setHits([]);
            }}
            onBlur={() => { setFocused(false); setTimeout(() => setHits([]), 120); }}
            aria-label={m.search_input_label()} placeholder={hint} {...stylex.props(s.input)} />
          <ReadTag text={q} input={input.current} />
          {q.trim() && !hits.length && askFlags.pick ? (
            simple ? null : <button type="button" onClick={() => onAsk(q.trim(), true)} disabled={asking} {...stylex.props(s.askBtn)} title={m.search_deep_title()}>{m.search_deep()}</button>
          ) : q.trim() && !hits.length ? (
            <>
              <button type="button" onClick={() => void submit(q, true)} disabled={asking} {...stylex.props(s.askBtn)}>{asking ? m.search_asking() : m.search_ask()}</button>
              {simple ? null : <button type="button" onClick={() => onAsk(q.trim(), true)} disabled={asking} {...stylex.props(s.askBtn)} title={m.search_deep_title()}>{m.search_deep()}</button>}
            </>
          ) : null}
          {/* On a touch screen, once an example or a typed search is in the box: the one way to send it
              that a phone shows (the Return key's label varies by keyboard). */}
          {q.trim() && !hits.length && !pending?.busy ? <button type="submit" {...stylex.props(part.btn, part.solid, s.go, q === picked.current && s.goPicked)}>{m.search_go()}</button> : null}
          {pending?.busy ? <Working /> : null}
        </form>
        {hits.length && !shut && input.current && (as === "auto" || as === "address") ? createPortal(<div role="region" aria-label={m.app_addr_list()}>
          <ul id="bh-address-list" role="listbox" aria-label={away.current && note ? note : m.app_addr_list()} {...stylex.props(drop.box)}
            style={listAt(away.current?.isConnected ? away.current : input.current, !!away.current?.isConnected)}>
            <li role="presentation"><ReadAsRow input={away.current?.isConnected ? away.current : input.current} kinds={["address", "question"]} /></li>
            {away.current?.isConnected && note ? <li role="presentation" {...stylex.props(s.listNote)}>{note}</li>
              : hits.some((h) => h.id < 0 && !h.city) ? <li role="presentation" {...stylex.props(s.optSub, s.which)}>{m.search_which_one()}</li> : null}
            {hits.map((h, i) => (
              <li key={h.id} id={`bh-addr-${i}`} role="option" aria-selected={i === active} {...stylex.props(drop.row, s.opt, i === active && drop.on)}
                onMouseDown={(e) => { e.preventDefault(); pick(h); }} onMouseEnter={() => setActive(i)}>
                <KindIcon kind="address" />
                <span {...stylex.props(s.optText)}>
                  <span {...stylex.props(s.optMain)}>{h.label}</span>
                  <span {...stylex.props(s.optSub, !!h.bin && s.optSubCmp)}>{h.nta && places?.nta[h.nta] ? places.nta[h.nta]![0] : ""}</span>
                </span>
                {/* A pointer's shortcut, not a control inside the option (the comparison page is one Enter away there). */}
                {h.bin ? <span aria-hidden="true" title={m.search_compare_label({ address: h.label })}
                  onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); void compareHit(h); }} {...stylex.props(s.optCmp)}>{m.search_compare()}</span> : null}
              </li>
            ))}
          </ul></div>, document.body) : null}
        {driving && !shut && !editing && !hits.length && !showEx && q !== picked.current && !looksLikeAddress(q) && input.current && as !== "address" && as !== "question"
          ? <Suspense fallback={null}><BusinessSuggest q={q} input={guideBox?.isConnected ? guideBox : input.current} files={bizFiles} onPick={openBiz} place={typed === q ? placeTyped : undefined}
            places={typed === q ? placeRows : NO_ROWS} onPlace={(go) => { setText(go); void submit(go); }}
            areas={places} as={as} onReading={(k) => setListKind(k === "auto" ? null : k)} landlords={boot.root.datasets.landlords ? landlords : undefined} onLandlord={openLandlord}
            named={(t) => (places && boot.root.datasets.placenames && !looksLikeAddress(t)
              ? import("../../lib/buildingByName").then((m) => m.buildingNameTyped(t, boot, places), () => undefined) : Promise.resolve(undefined))} /></Suspense> : null}
        {showEx ? <Suspense fallback={null}><Examples rows={rows} anchor={input.current!} active={exAt} onPick={pickRow} onHover={(i) => { exByKey.current = false; setEx(i); }}
          onRemove={forget} onClear={() => { setForgot((f) => [...f, ...recent]); clearRecent(); setEx(-1); }} pages={pages} onShown={setExShown} /></Suspense> : null}
        {note && !hits.length && away.current?.isConnected && !away.current.closest(`[${NOTE_INLINE}]`) ? createPortal(
          <p role="status" {...stylex.props(drop.box, s.listNote)} style={listAt(away.current, true)}><NoteText note={note} /></p>, document.body) : null}
        {floatNote ? createPortal(
          <p ref={noteEl} role="status" {...stylex.props(drop.box, s.listNote, s.noteFloat)} style={{ ...listAt(input.current!, false), ...noteIndent(input.current!) }}><NoteText note={note} /></p>, document.body) : null}
        {note ? <div {...stylex.props(s.parse)} aria-live="polite"><span {...stylex.props(s.note)}><NoteText note={note} /></span></div> : null}
        {/* A phone shows the note in their place; a wide screen floats it, so the chips stay put. */}
        {chips && note ? <div {...stylex.props(s.wideOnly)}>{chips}</div> : chips}
      </div>
      <div {...stylex.props(s.phoneBtns)}>
        <TextButton sx={s.loc} aria-label={m.search_my_area_label()} onClick={() => locate(places, onPlace, setNote, input)}>{m.search_my_area()}</TextButton>
        <MoreMenu donate={!!donate} note={dated} />
      </div>
      <div {...stylex.props(s.meta)}>
        {donate ? (
          <a href={localHref(DONATE_PATH)} title={donateTitle()} {...stylex.props(part.btn, part.quiet)}>
            <svg aria-hidden="true" viewBox="0 0 16 16" {...stylex.props(s.heart)}><path d="M8 13.6S2 10.1 2 6.1A3.1 3.1 0 0 1 8 4.6a3.1 3.1 0 0 1 6 1.5c0 4-6 7.5-6 7.5Z" /></svg>
            {m.money_donate()}
          </a>
        ) : null}
        <SuggestLink />
        <button type="button" onClick={(e) => void share.go(e)} {...stylex.props(part.btn, part.raised)}><span aria-live="polite">{share.said || m.search_share()}</span></button>
        <MoreMenu note={dated} />
      </div>
    </header>
  );
}

/** "Use my location": the nearest tract centroid, computed in the browser. Coordinates never leave it. */
function locate(places: Places | undefined, onPlace: (p: NonNullable<Parsed["place"]>, question?: Partial<ViewSearch>) => void, setNote: (s: string | null) => void, input: React.RefObject<HTMLInputElement | null>) {
  const off = () => {
    setNote(m.search_location_off());
    input.current?.focus();
  };
  if (!places) return off();
  // Through the shared store, so the map marks the reader with the same dot as its own Near me.
  void locateMe().then((at) => {
    // A fix outside the city also comes back empty: say so rather than "location is off".
    if (!at) return whyNoSpot() === "outside" ? setNote(m.search_outside_nyc()) : off();
    const { lon: x, lat: y } = at;
    let best: [string, number] | undefined;
    for (const [id, t] of Object.entries(places.tract)) {
      const d = (t[3] - x) ** 2 * 0.58 + (t[4] - y) ** 2;
      if (!best || d < best[1]) best = [id, d];
    }
    if (!best || best[1] > 0.002) return setNote(m.search_outside_nyc());
    const t = places.tract[best[0]]!;
    setNote(null);
    onPlace({ kind: "tract", id: best[0], name: t[0], center: [t[3], t[4]] }, {});
  });
}

// Sizes on the space scale for the address list: a row's text inset and the small gap.
const INSET = `calc(${space.s2} + ${space.s0})`;
const NUDGE = `calc(${space.s1} + ${space.s0})`;
// The wide-screen bar is one row on the logo's center line: the search box's first row is a 32 px
// line (the Go capsule's height) with 4 px around it, and the box sits as far from the window's top
// as its bottom sits from the panes below (the grid's gutter included).
const LINE = space.s8;
const BOX = `calc(${LINE} + 2 * ${space.s1})`;
const ABOVE = `calc((${layout.cmd} - ${BOX}) / 2)`;
const WELL = `calc(${LINE} / 2 + ${space.s1})`;

const s = stylex.create({
  cmd: {
    gridArea: "cmd", display: "grid", position: "relative", zIndex: 6, overflow: { default: "hidden", [media.phone]: "visible" },
    // The logo and the links take what they need and the search box takes the rest, so it starts right
    // after the logo rather than at the edge of the side pane below.
    gridTemplateColumns: { default: "auto minmax(0,1fr) auto", [media.phone]: "minmax(0,1fr) auto" },
    // A phone's first row is every page's top bar (layout.cmd), so the logo sits where it does elsewhere.
    gridTemplateRows: { default: "1fr", [media.phone]: `${layout.cmd} auto` },
    // On the window, above the panes: no rules, the search box is the one thing with an edge.
    alignItems: { default: "start", [media.phone]: "stretch" }, backgroundColor: color.window, columnGap: { default: shape.gutter, [media.phone]: 0 },
    paddingTop: { default: 0, [media.phone]: "env(safe-area-inset-top, 0px)" },
    paddingBottom: { default: `calc(${ABOVE} - ${shape.gutter})`, [media.phone]: 0 },
  },
  // The logo sits at layout.logoInset from the window's top and left, as on every other page (the bar
  // starts one gutter in on wide screens); a phone's short bar centres it.
  brand: { display: "flex", alignItems: { default: "flex-start", [media.phone]: "center" }, gap: "10px",
    paddingTop: { default: layout.logoTop, [media.phone]: 0 },
    paddingInlineStart: { default: `calc(${layout.logoInset} - ${shape.gutter})`, [media.phone]: layout.logoInset },
    paddingInlineEnd: { default: "8px", [media.phone]: "16px" } },
  h1: { margin: 0, fontSize: "inherit", fontWeight: "inherit", lineHeight: "inherit" },
  srOnly: { position: "absolute", width: "1px", height: "1px", margin: "-1px", padding: 0, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap", borderWidth: 0 },
  name: { display: "flex", alignItems: "center", fontWeight: t.w600, fontSize: "15px", letterSpacing: "-0.01em", color: color.fg, textDecoration: "none" },
  // On wide screens a well with 4 px around 32 px rows: one row on its own, a second for the chips.
  // Its first row shares the logo's center line, and the Go capsule sits 4 px in from three edges.
  q: { display: "flex", flexDirection: "column", justifyContent: "center", alignSelf: { default: "start", [media.phone]: "stretch" },
    paddingInlineStart: { default: space.s3, [media.phone]: "16px" }, paddingInlineEnd: { default: space.s1, [media.phone]: "16px" },
    paddingTop: { default: space.s1, [media.phone]: 0 }, paddingBottom: { default: space.s1, [media.phone]: "4px" },
    minWidth: 0, gridColumn: { default: "auto", [media.phone]: "1 / -1" },
    // A rounded well on wide screens; a phone keeps its own full-width row. Its corners are concentric
    // with the Go capsule's: half the capsule's height plus the 4 px around it, drawn as round arcs
    // (a squircle corner never runs parallel to the capsule's half circle).
    backgroundColor: { default: color.well, [media.phone]: "transparent" }, borderRadius: WELL, cornerShape: "round",
    boxShadow: { default: `inset 0 0 0 1px ${color.edge}`, ":focus-within": `inset 0 0 0 ${shape.focus} ${color.ice}`, [media.phone]: null },
    marginBlock: 0, marginTop: { default: ABOVE, [media.phone]: 0 } },
  form: { display: "flex", alignItems: "center", gap: "10px", minWidth: 0, position: "relative",
    height: { default: LINE, [media.phone]: "auto" }, paddingInlineEnd: { default: space.s2, [media.phone]: 0 } },
  input: {
    flex: 1, minWidth: 0, borderWidth: 0, backgroundColor: "transparent", outline: "none", color: color.fg, padding: 0,
    // The caret alone is too faint a focus indicator: a 1 px ice underline while the query has focus.
    boxShadow: { default: null, ":focus-visible": `inset 0 -1px 0 ${color.ice}` },
    borderRadius: 0,
    fontSize: { default: t.lg, [media.phone]: t.touchInput }, lineHeight: { default: "24px", [media.phone]: "44px" }, height: { default: "24px", [media.phone]: "44px" },
    "::placeholder": { color: color.fg3 },
  },
  // One line on wide screens (never spilling over the map); it wraps on phones, where the bar grows.
  // A phone's note line; a wide screen floats the note under the box instead (noteFloat).
  parse: { display: { default: "none", [media.phone]: "block" }, alignItems: "center", flexWrap: { default: "nowrap", [media.phone]: "wrap" }, overflow: { default: "hidden", [media.phone]: "visible" }, whiteSpace: { default: "nowrap", [media.phone]: "normal" }, fontSize: t.sm, lineHeight: "18px", minHeight: layout.hit, color: color.fg3, marginTop: "2px",
    paddingLeft: { default: "32px", [media.noHover]: 0 } },
  note: { color: color.fg2 },
  askBtn: { flex: "none", borderWidth: 0, backgroundColor: "transparent", padding: 0, fontSize: t.sm, color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg } }, cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, display: { default: "inline", [media.noHover]: "none" } },
  lens: { display: "contents" },
  // Inherited through display: contents, so the row keeps its layout.
  lensWait: { visibility: "hidden" },
  stack: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px", marginTop: { default: 0, [media.phone]: "4px" }, minHeight: { default: LINE, [media.phone]: 0 }, fontSize: t.sm },
  wideOnly: { display: { default: "contents", [media.phone]: "none" } },
  noteFloat: { display: { default: "block", [media.phone]: "none" }, margin: 0 },
  listNote: { paddingInline: space.s3, paddingBlock: NUDGE, fontSize: t.sm, color: color.fg2 },
  opt: { justifyContent: "space-between", gap: INSET },
  // Pulled out to the box's 4 px inset, so the capsule sits evenly in the well's corner.
  go: { display: { default: "none", [media.noHover]: "inline-flex" }, flexShrink: 0, alignSelf: "center", marginInlineEnd: { default: `calc(-1 * ${space.s2})`, [media.phone]: 0 } },
  // On a wide screen too once an example filled the box: Return sends it, and so does this.
  goPicked: { display: "inline-flex" },
  // The address takes the room first and wraps between words, never inside one.
  optMain: { flex: "1 1 auto", overflowWrap: "break-word" },
  // Address and neighborhood on one line when both fit whole; otherwise the neighborhood goes under it.
  optText: { flex: 1, minWidth: 0, display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", columnGap: space.s4, rowGap: space.s0 },
  optCmp: { appearance: "none", display: "inline-flex", alignItems: "center", position: "relative", zIndex: 1, flexShrink: 0, font: "inherit", fontSize: t.sm, fontWeight: t.w500, color: color.fg, cursor: "pointer", minHeight: { default: layout.rowCompact, [media.noHover]: layout.touch }, paddingInline: space.s3, marginInlineEnd: `calc(-1 * ${NUDGE})`,
    borderRadius: shape.round, cornerShape: "round", borderWidth: layout.hairline, borderStyle: "solid", borderColor: color.edge2, backgroundColor: { default: color.raise, [media.hover]: { default: color.raise, ":hover": color.select } }, boxShadow: depth.lift },
  // On a phone the address needs the room more than its neighborhood does, next to Compare.
  optSubCmp: { display: { default: null, [media.phone]: "none" } },
  optSub: { fontSize: t.sm, color: color.fg3, minWidth: 0, overflowWrap: "break-word" },
  which: { display: "block", paddingInline: space.s3, paddingBlock: NUDGE },
  phoneBtns: { display: { default: "none", [media.phone]: "flex" }, alignItems: "center", gap: "16px", gridRow: "1", gridColumn: "2", alignSelf: "center", marginRight: "16px" },
  // No box: the top of a phone screen stays calm, and a box would read as a second search field.
  // Underlined text like "Chip in": the button's own bottom rule sat a finger's height below the word.
  loc: { display: "block", borderWidth: 0, borderBottomWidth: 0, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px",
    paddingInline: 0, minHeight: layout.touch, fontSize: t.md, color: color.fg },
  // The box's first row, so Donate, Share and More share its center line.
  meta: { whiteSpace: "nowrap", display: { default: "flex", [media.phone]: "none" }, alignItems: "center", gap: "6px", paddingInlineStart: "8px", paddingInlineEnd: "12px",
    height: BOX, marginTop: ABOVE },
  heart: { width: "14px", height: "14px", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinejoin: "round" },
});

/** The floating note's text starts where the query's text does (one left edge under the box). */
const noteIndent = (el: HTMLElement): CSSProperties => {
  const pane = el.closest("form")?.parentElement;
  return pane ? { paddingInlineStart: `${Math.max(0, el.getBoundingClientRect().left - pane.getBoundingClientRect().left - 1)}px` } : {};
};

/** Where the address list goes: under the box that asked, as wide as the header's box or the guide's field. */
const listAt = (el: HTMLElement, own: boolean) => dropAt(el, own ? layout.rail : undefined);


/** Scrolls to the People here block once it is drawn (it reads the census file first). */

function showPeople() {
  let n = 0;
  const look = () => {
    const el = document.querySelector<HTMLElement>('[aria-label="People here"]');
    if (el) return el.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    if (++n < 30) setTimeout(look, 150);
  };
  setTimeout(look, 50);
}

