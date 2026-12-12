// The command line: ask in plain words, see how the question was understood as one editable line.
import * as stylex from "@stylexjs/stylex";
import { lazy, startTransition, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { part, TextButton } from "@bludhaven/ui";
import type { Chain, ViewSearch } from "@bludhaven/schema";
import { latestRefresh, refreshDay } from "../../lib/freshness";
import { locateMe } from "../../lib/myLocation";
import { keepTyped, typedAs } from "../../lib/typed";
import { phrasebookFor, readerWords } from "../../lib/lang";
import { withAsked } from "../../lib/viewState";
import { placesTyped } from "../../lib/placeTyped";
import { useArrived } from "../../lib/useArrived";
import { inSeveralBoroughs, manhattanFirst } from "../../lib/addressTail";
import { measuresOf } from "../../lib/profileRef";
import { useFitPlaceholder } from "../../lib/fitPlaceholder";
import type { Here } from "../../lib/handoff";
import type { Boot } from "../../lib/boot";
import { loadManifest, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { geocodeAll, looksLikeAddress, parseQuestion, zipOnly, zipTopic, type Parsed } from "../../lib/parse";
import { boroughNamed, perBorough, sameAddress } from "../../lib/addressMatch";
import { addressesIn } from "../../lib/addresses";
import type { EventFrame } from "../../lib/eventFrame";
import { EXAMPLES_ID, exampleRows, type ExampleRow } from "../../lib/examples";
import type { Resolved } from "../../lib/view";
import { openPage, preloadPage } from "../../lib/instantLinks";
import { bblForBin } from "../../lib/building";
import { setReading, useSearchAs, type Reading } from "../../lib/searchAs";
import type { LandlordRow } from "../../lib/landlordName";
import type { Pending } from "../../lib/pending";
import { warmSearch } from "../../lib/warmSearch";
import { questionShaped } from "../../lib/askFit";
import type { BuiltIn } from "../../lib/askFits";
import { CURB_MAP_HREF } from "../../lib/parkAsk";
import { browserPosition } from "../../lib/helpAsk";
import { addRecent, clearRecent, removeRecent, useRecent } from "../../lib/recent";
import { FILL_EVENT, NOTE_EVENT, NOTE_INLINE } from "../../lib/searchNote";
import { getLocale, localHref } from "../../lib/i18n";
import { useEarlyTyping } from "../../lib/earlyTyping";
import { Logo } from "../brand/Logo";
import { SuggestLink } from "../shell/SuggestLink";
import { MoreMenu } from "../shell/MoreMenu";
import { useShareLink } from "../share/Share";
import { trackQuestion } from "../analytics/lazy";
import type { Nav } from "../shell/Workspace";
import { Working } from "../shell/Searching";
import { useMoney } from "../money/useMoney";
import { useAskFlags } from "../ask/useAskFlags";
import { DONATE_PATH, donateTitle } from "../money/config";
import { m } from "../../paraglide/messages.js";
import { LensBar, StackChips } from "./LensBar";
import type { AddressHit, Decision } from "./route";
import { AddressList, drop, dropAt, NoteText, ReadAsRow, ReadTag, useAddressHits } from "./Suggest";
const NUDGE = `calc(${space.s1} + ${space.s0})`;

const Examples = lazy(() => import("./Examples").then((x) => ({ default: x.Examples })));
const BusinessSuggest = lazy(() => import("./BusinessList").then((x) => ({ default: x.BusinessSuggest })));

const titled = (v: string) => v.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const cityHits = (typed: string, geo: Awaited<ReturnType<typeof geocodeAll>>): AddressHit[] => {
  const boro = boroughNamed(typed);
  return perBorough(geo.filter((c) => c.place.bbl && sameAddress(typed, c.house, c.street) && (!boro || c.borough === boro))).map((c, i) => {
    const label = `${titled(`${c.house} ${c.street}`)}${c.borough ? `, ${c.borough}` : ""}`;
    return { id: -1000 - i, label, lon: c.place.center[0], lat: c.place.center[1], tract: null, nta: null, city: true, place: { ...c.place, name: label } };
  });
};

const NO_ROWS: ReturnType<typeof placesTyped> = [];
const PLACES_WAIT = 8000;
const DIRECT_RULES = new Set(["chain", "chain-one", "chain-loose", "chain-partial", "chain-add", "chain-edit", "need-stack"]);
const keepNote = (chain: Chain, note: string) => void import("../../lib/chainNote").then((x) => x.keepChainNote(chain, note));

export function CommandLine({ boot, search, r, nav, places, simple, onPlace, onCompare, onAsk, asking, ev, here, run, onRan, drawn, pending, guide, follow }: {
  boot: Boot; search: ViewSearch; r: Resolved; nav: Nav; places: Places | undefined;
  guide?: boolean; simple?: boolean;
  onPlace: (p: NonNullable<Parsed["place"]>, question?: Partial<ViewSearch>, at?: string) => void;
  onCompare: (centers: [number, number][]) => void;
  onAsk: (q: string, deep?: boolean, box?: BuiltIn, about?: boolean) => void; asking: boolean; ev?: EventFrame;
  follow?: (text: string) => Promise<boolean>;
  pending?: Pick<Pending, "busy" | "start" | "step" | "settle" | "hold">;
  here?: Here; run?: string; onRan?: () => void; drawn?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const placesArrived = useArrived(places, PLACES_WAIT);
  const recent = useRecent();
  const askFlags = useAskFlags();
  const focusNta = search.focus?.startsWith("nta:") ? places?.nta[search.focus.slice(4)]?.[0] : undefined;
  const at = here ? { name: here.label, building: here.ref.startsWith("bbl:") } : focusNta ? { name: focusNta, building: false } : undefined;
  const [forgot, setForgot] = useState<string[]>([]);
  const forget = (x: string) => { removeRecent(x); setForgot((f) => [...f, x]); };
  const rows = useMemo(() => exampleRows(recent, boot.root.datasets, at, forgot), [recent, boot.root.datasets, at?.name, at?.building, forgot]);

  const [q, setQ] = useState(search.q ?? "");
  const [as, setAs] = useSearchAs();
  useEarlyTyping(input, setQ);
  const picked = useRef<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [noteShut, setNoteShut] = useState(false);
  const noteEl = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => setNoteShut(false), [note]);
  useEffect(() => { pending?.step(note); }, [note]);
  const share = useShareLink();
  useEffect(() => { void phrasebookFor(getLocale()); }, []);

  const [popped, setPopped] = useState(0);
  useEffect(() => {
    const onPop = () => setPopped((n) => n + 1);
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    const shown = typedAs(search.q)?.typed ?? search.q ?? "";
    picked.current = shown;
    setQ(shown);
  }, [search.q, popped]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
      const tag = (document.activeElement?.tagName ?? "").toLowerCase();
      if (e.key === "Escape" && tag !== "input" && !e.defaultPrevented) {
        if (search.sel.length) nav({ sel: [] }, { push: true });
        else if (search.query?.op === "relate" && search.focus) {
          const first = search.query.measures.find((x) => "dataset" in x);
          nav(first && "dataset" in first ? { query: undefined, layers: [first.dataset, "boro"], cat: first.cat } : { query: undefined, focus: undefined }, { push: true });
        } else if (search.focus) nav({ focus: undefined }, { push: true });
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [nav, search.sel.length, search.focus, search.query?.op]);

  const [hits, setHits] = useState<AddressHit[]>([]);
  const [active, setActive] = useState(0);
  const hitsFor = useRef("");
  const sends = useRef(0);
  const addrEnabled = q !== picked.current && looksLikeAddress(q) && q.trim().length >= 4 && addressesIn(q, 2).length <= 1 && !zipTopic(q, places?.zip, (t) => addressesIn(t).length > 0);
  const liveHits = useAddressHits(
    q,
    addrEnabled,
    (h, qTrim) => { hitsFor.current = qTrim; setHits(h); setActive(0); },
    async (raw, rawQ) => {
      const base = raw.length ? raw : cityHits(rawQ, await geocodeAll(rawQ).catch(() => []));
      return inSeveralBoroughs(base.map((x) => x.label)) ? [...base].sort((a, b) => manhattanFirst(a.label) - manhattanFirst(b.label)) : base;
    },
  );
  useEffect(() => { if (!addrEnabled && !liveHits.length) setHits([]); }, [addrEnabled, liveHits.length]);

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
  }, [hits, active, boot]);

  const [focused, setFocused] = useState(false);
  const [guideBox, setGuideBox] = useState<HTMLInputElement | null>(null);
  const driving = focused || !!guideBox;
  const [exClosed, setExClosed] = useState(false);
  const [ex, setEx] = useState(-1);
  const [exShown, setExShown] = useState(false);
  const exByKey = useRef(false);
  const showEx = focused && !exClosed && !note && !q.trim() && !hits.length && !!input.current && rows.length > 0;
  const typed = useDeferredValue(q);
  const [listKind, setListKind] = useState<Reading>(null);
  const reading: Reading = !q.trim() ? null : hits.length || looksLikeAddress(q) ? "address" : listKind ?? (questionShaped(q) ? "question" : null);
  useEffect(() => setReading(reading), [reading]);
  const emptied = !q.trim();
  useEffect(() => { if (emptied) setAs("auto"); }, [emptied, setAs]);

  const [chainRead, setChainRead] = useState<typeof import("../../lib/chainRead")>();
  useEffect(() => { if (search.chain && !chainRead) void import("../../lib/chainRead").then(setChainRead, () => {}); }, [search.chain, chainRead]);
  const editing = !!search.chain && !!chainRead && chainRead.editChain(typed, search.chain) !== null;
  const placeTyped = useMemo(() => {
    if (!driving || editing) return undefined;
    const z = zipOnly(typed);
    if (z) return `ZIP ${z}`;
    if (typed.trim().length < 3 || !places) return undefined;
    const p = parseQuestion(typed, places);
    return p.place && p.place.kind !== "address" && !p.compare && !p.measures?.length ? p.place.name : undefined;
  }, [typed, places, driving, editing]);
  const placeRows = useMemo(() => (!driving || editing || typed.trim().length < 2 || looksLikeAddress(typed) ? [] : placesTyped(typed, places)), [typed, places, driving, editing]);

  const go = (href: string) => { pending?.hold(); openPage(href); };
  const bizFiles = { manifest: () => loadManifest(boot.root, boot.datasets, "businesses"), read: pubJson };
  const openBiz = (id: string) => { picked.current = q; trackQuestion("parse", q); setAs("auto"); go(`/biz/${encodeURIComponent(id)}`); };
  const landlordFiles = {
    dir: async () => (boot.root.datasets.landlords ? (await loadManifest(boot.root, boot.datasets, "landlords"))?.files?.names : undefined),
    rows: (path: string) => pubJson<LandlordRow[]>(path),
  };
  const landlords = (text: string) => import("../../lib/landlordName").then((x) => x.landlordsNamed(text, landlordFiles, 8));
  const openLandlord = (id: string) => { picked.current = q; trackQuestion("parse", q); setAs("auto"); go(`/o/${id}`); };

  const pages = [
    { href: "/compare", label: m.app_ex_page_compare() },
    { href: "/stories", label: m.app_ex_page_stories() },
    ...(boot.root.datasets.asp ? [{ href: CURB_MAP_HREF, label: m.app_ex_page_asp() }] : []),
    { href: "/places", label: m.app_ex_page_places() },
    { href: "/catalog", label: m.app_ex_page_catalog({ n: String(boot.listed) }) },
  ];
  const exAt = ex < 0 ? -1 : Math.min(ex, rows.length + pages.length - 1);

  const fillExample = (text: string) => {
    picked.current = text;
    setQ(text);
    setExClosed(true);
    setNote(null);
    const el = input.current;
    if (!el) return;
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(text.length, text.length));
  };
  const pickRow = (row: ExampleRow) => {
    if (row.kind !== "recent") return fillExample(row.q);
    setQ(row.q);
    setExClosed(true);
    setNote(null);
    void submit(row.q);
  };
  const pick = (h: AddressHit) => {
    picked.current = h.label;
    trackQuestion("address", "[address]", h.tract ? `tract:${h.tract}` : undefined);
    setHits([]);
    setQ(h.label);
    setNote(null);
    if (h.href) return go(h.href);
    return onPlace(h.place ?? { kind: "address", id: h.tract ?? "", name: h.label, center: [h.lon, h.lat], ...(h.bin ? { bin: h.bin } : {}) }, { q: h.label }, h.at);
  };
  const compareHit = async (h: AddressHit) => {
    picked.current = h.label;
    setHits([]);
    const bbl = h.bin ? await import("../../routes/compare").then((x) => x.lotOfBin({ data: h.bin! })).catch(() => null) : null;
    go(bbl ? `/compare?e=${encodeURIComponent(`lot:${bbl}`)}` : "/compare");
  };

  const lensWait = !!asking && !drawn && search.layers.includes("rent");
  const parkOnly = !!boot.root.datasets.asp && search.layers.includes("asp") && !search.layers.includes("rent") && !search.steps.length && !search.query;
  const submit = (raw: string, forceAsk = false) => {
    if (!raw.trim()) return Promise.resolve();
    pending?.start(raw.trim());
    return send(raw, forceAsk).finally(() => pending?.settle());
  };
  const typedIn = async (raw: string) => {
    if (follow && as === "auto" && search.q && raw.trim() && (await follow(raw.trim()).catch(() => false))) return;
    return submit(raw);
  };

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
        setQ("");
        input.current?.blur();
        return nav(d.patch, { push: true });
      case "choose":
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

  const send = async (raw: string, forceAsk = false) => {
    if (!raw.trim()) return;
    const mine = ++sends.current;
    const newer = () => mine !== sends.current;
    const shown = hitsFor.current === raw.trim() ? hits : [];
    const sent = search.q && typedAs(search.q)?.typed === raw.trim() ? search.q : raw;
    const text = await readerWords(sent, getLocale());
    const placesNow = await placesArrived();
    if (newer()) return;
    if (text !== sent.trim() && !typedAs(text)) keepTyped(text, sent);
    picked.current = text;
    const { routeSearch } = await import("./route");
    const baseEnv = { boot, search, places: placesNow, here, hits: shown, active, progress: setNote, whereAmI: browserPosition };

    if (as !== "auto") {
      const d = await routeSearch(text, { ...baseEnv, as });
      if (newer()) return;
      remember(d, sent);
      if (d.do !== "say") setAs("auto");
      return apply(d, text);
    }
    if (askFlags.pick && (forceAsk || questionShaped(sent))) {
      const env = { ...baseEnv, recipes: askFlags.recipes };
      const d = await routeSearch(text, env);
      if (newer()) return;
      remember(d, sent);
      if (d.do === "ask") {
        const stacked = d.rule === "chain-ask" || (await import("../../lib/chainRead")).stackAsked(text);
        const map = !stacked && (d.rule === "asks-first" || d.rule === "finding") ? await routeSearch(text, { ...env, mapReading: true }).catch(() => undefined) : undefined;
        if (newer()) return;
        if (map && (map.do === "place" || map.do === "nav")) {
          const { describeDecision } = await import("../../lib/askFits");
          return onAsk(d.text, false, { ...describeDecision(map, text), reading: true, show: () => apply({ ...map, track: undefined }, text) });
        }
        return onAsk(d.text);
      }
      if (d.do === "say" && d.rule === "dont-have-grain") return apply(d, text);
      if (d.do === "say") return onAsk(text.trim());
      if (d.do === "choose" || d.do === "hit" || d.do === "biz" || DIRECT_RULES.has(d.rule)) return apply(d, text);
      const { describeDecision } = await import("../../lib/askFits");
      if (d.track) trackQuestion(d.track.kind, d.track.text, d.track.ref);
      return onAsk(text.trim(), false, { ...describeDecision(d, text), show: () => apply({ ...d, track: undefined }, text) });
    }
    const d = await routeSearch(text, { ...baseEnv, forceAsk: forceAsk && !askFlags.pick, recipes: askFlags.recipes });
    if (newer()) return;
    remember(d, sent);
    apply(d, text);
  };

  const stackOn = measuresOf(search.query);
  const submitRef = useRef(submit);
  const away = useRef<HTMLInputElement | null>(null);
  submitRef.current = submit;
  const fillRef = useRef(fillExample);
  fillRef.current = fillExample;
  useEffect(() => {
    const onRun = (e: Event) => {
      const val = (e as CustomEvent<string>).detail;
      if (typeof val !== "string" || !val) return;
      const box = (document.activeElement as HTMLElement | null)?.closest("form")?.querySelector("input");
      away.current = box && box !== input.current ? box : null;
      away.current?.addEventListener("input", () => { setNote(null); setHits([]); }, { once: true });
      setQ(val);
      void submitRef.current(val);
    };
    const onFill = (e: Event) => {
      const val = (e as CustomEvent<string>).detail;
      if (typeof val === "string" && val) fillRef.current(val);
    };
    const onType = (e: Event) => {
      const val = (e as CustomEvent<string>).detail;
      if (typeof val !== "string") return;
      const el = document.activeElement;
      if (el instanceof HTMLInputElement && el !== input.current) away.current = el;
      setGuideBox(val && el instanceof HTMLInputElement && el !== input.current ? el : null);
      if (!val) return setHits([]);
      startTransition(() => setQ(val));
    };
    addEventListener("bh-run", onRun);
    addEventListener(FILL_EVENT, onFill);
    addEventListener("bh-type", onType);
    return () => { removeEventListener("bh-run", onRun); removeEventListener(FILL_EVENT, onFill); removeEventListener("bh-type", onType); };
  }, []);

  useEffect(() => {
    const box = away.current;
    if (box?.isConnected && box.closest(`[${NOTE_INLINE}]`)) dispatchEvent(new CustomEvent(NOTE_EVENT, { detail: note && !hits.length ? note : null }));
  }, [note, hits.length]);

  const ran = useRef(false);
  useEffect(() => {
    if (!run || !places || ran.current) return;
    ran.current = true;
    setQ(run);
    void submit(run).finally(() => onRan?.());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, places]);

  const floatNote = !!note && !noteShut && !hits.length && !showEx && !away.current?.isConnected && !!input.current;
  useEffect(() => {
    if (!floatNote) return;
    const down = (e: PointerEvent) => {
      const el = e.target as Node | null;
      if (el && (noteEl.current?.contains(el) || input.current?.closest("form")?.contains(el))) return;
      setNoteShut(true);
    };
    addEventListener("pointerdown", down, true);
    return () => removeEventListener("pointerdown", down, true);
  }, [floatNote]);

  const chips = parkOnly ? null
    : simple ? (stackOn ? <div role="group" aria-label={m.search_on_map()} {...stylex.props(s.stack)}><StackChips refs={stackOn} nav={nav} /></div> : null) : (
      <div {...stylex.props(s.lens, lensWait && s.lensWait)} aria-hidden={lensWait || undefined}>
        <LensBar search={search} r={r} nav={nav} places={places} live={Object.keys(boot.root.datasets)} ev={ev} inputRef={input} here={here} drawn={drawn} />
      </div>
    );
  const refreshed = latestRefresh(boot.root.datasets);
  const hint = useFitPlaceholder(input, here ? [m.search_placeholder_here({ place: here.label }), m.search_placeholder_short()] : [m.search_placeholder(), m.search_placeholder_mid(), m.search_placeholder_short()]);
  const donate = useMoney().donate;
  const Brand = guide ? "div" : "h1";
  const dated = refreshed ? m.search_updated({ date: refreshDay(refreshed) }) : undefined;
  const anchorEl = away.current?.isConnected ? away.current : input.current;

  return (
    <header {...stylex.props(s.cmd)}>
      <div {...stylex.props(s.brand)}>
        <Brand {...stylex.props(s.h1)}><a href={localHref("/")} {...stylex.props(s.name)}><Logo /><span {...stylex.props(s.srOnly)}>{m.search_brand_sr()}</span></a></Brand>
      </div>
      <div {...stylex.props(s.q)}>
        <form role="search" onSubmit={(e) => { e.preventDefault(); void typedIn(q); }} {...stylex.props(s.form)}>
          <input ref={input} aria-busy={pending?.busy || undefined}
            onFocus={() => { away.current = null; setGuideBox(null); setFocused(true); setExClosed(false); setEx(-1); warmSearch(); }}
            value={q} onChange={(e) => {
              setQ(e.target.value);
              setNoteShut(true);
              if (!e.target.value.trim()) { picked.current = null; setExClosed(false); setEx(-1); setNote(null); }
            }}
            autoComplete="off" spellCheck={false} role="combobox"
            aria-expanded={hits.length > 0 || (showEx && exShown)}
            aria-controls={hits.length ? "bh-address-list" : showEx && exShown ? EXAMPLES_ID : undefined}
            aria-activedescendant={hits.length ? `bh-addr-${active}` : showEx && exShown && exAt >= 0 ? `${EXAMPLES_ID}-${exAt}` : undefined}
            onKeyDown={(e) => {
              if (exClosed && !q.trim() && e.key === "ArrowDown") { e.preventDefault(); setExClosed(false); return setEx(-1); }
              if (showEx && !e.metaKey && !e.ctrlKey) {
                const n = rows.length + pages.length;
                if (e.key === "ArrowDown") { e.preventDefault(); exByKey.current = true; return setEx((i) => (i + 1) % n); }
                if (e.key === "ArrowUp") { e.preventDefault(); exByKey.current = true; return setEx((i) => (i < 0 ? n - 1 : (i - 1 + n) % n)); }
                if (e.key === "Enter" && rows[exAt]) { e.preventDefault(); return pickRow(rows[exAt]); }
                if (e.key === "Enter" && pages[exAt - rows.length]) { e.preventDefault(); return go(localHref(pages[exAt - rows.length]!.href)); }
                if ((e.key === "Delete" || e.key === "Backspace") && exByKey.current && rows[exAt]?.kind === "recent") {
                  e.preventDefault();
                  if (e.shiftKey) { setForgot((f) => [...f, ...rows.filter((x) => x.kind === "recent").map((x) => x.q)]); clearRecent(); return setEx(-1); }
                  return forget(rows[exAt].q);
                }
                if (e.key === "Escape") { e.preventDefault(); return setExClosed(true); }
              }
              if (e.key === "Escape" && floatNote) { e.preventDefault(); return setNoteShut(true); }
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); if (e.shiftKey) { if (q.trim()) onAsk(q.trim(), true); } else void submit(q, true); return; }
              if (!hits.length) return;
              if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % hits.length); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + hits.length) % hits.length); }
              else if (e.key === "Escape") setHits([]);
            }}
            onBlur={() => { setFocused(false); setTimeout(() => setHits([]), 120); }}
            aria-label={m.search_input_label()} placeholder={hint} {...stylex.props(s.input)} />
          <ReadTag text={q} input={input.current} />
          {q.trim() && !hits.length ? (
            <>
              {!askFlags.pick ? <button type="button" onClick={() => void submit(q, true)} disabled={asking} {...stylex.props(s.askBtn)}>{asking ? m.search_asking() : m.search_ask()}</button> : null}
              {!simple ? <button type="button" onClick={() => onAsk(q.trim(), true)} disabled={asking} {...stylex.props(s.askBtn)} title={m.search_deep_title()}>{m.search_deep()}</button> : null}
            </>
          ) : null}
          {q.trim() && !hits.length && !pending?.busy ? <button type="submit" {...stylex.props(part.btn, part.solid, s.go, q === picked.current && s.goPicked)}>{m.search_go()}</button> : null}
          {pending?.busy ? <Working /> : null}
        </form>
        {hits.length && anchorEl && (as === "auto" || as === "address") ? (
          <AddressList id="bh-address-list" optionPrefix="bh-addr" anchor={anchorEl}
            style={listAt(anchorEl, !!away.current?.isConnected)}
            label={away.current && note ? note : undefined}
            hits={hits} active={active} areas={places} onPick={pick} onHover={setActive} onCompare={(h) => void compareHit(h)}
            header={
              <>
                <li role="presentation"><ReadAsRow input={anchorEl} kinds={["address", "question"]} /></li>
                {away.current?.isConnected && note ? <li role="presentation" {...stylex.props(s.listNote)}>{note}</li>
                  : hits.some((h) => h.id < 0 && !h.city) ? <li role="presentation" {...stylex.props(s.which)}>{m.search_which_one()}</li> : null}
              </>
            } />
        ) : null}
        {driving && !editing && !hits.length && !showEx && q !== picked.current && !looksLikeAddress(q) && input.current && as !== "address" && as !== "question" ? (
          <Suspense fallback={null}>
            <BusinessSuggest q={q} input={guideBox?.isConnected ? guideBox : input.current} files={bizFiles} onPick={openBiz}
              place={typed === q ? placeTyped : undefined} places={typed === q ? placeRows : NO_ROWS}
              onPlace={(val) => { setQ(val); void submit(val); }} areas={places} as={as}
              onReading={(k) => setListKind(k === "auto" ? null : k)}
              landlords={boot.root.datasets.landlords ? landlords : undefined} onLandlord={openLandlord}
              named={(val) => (places && boot.root.datasets.placenames && !looksLikeAddress(val)
                ? import("../../lib/buildingByName").then((x) => x.namesBuilding(val, boot, places), () => false) : Promise.resolve(false))} />
          </Suspense>
        ) : null}
        {showEx ? (
          <Suspense fallback={null}>
            <Examples rows={rows} anchor={input.current!} active={exAt} onPick={pickRow}
              onHover={(i) => { exByKey.current = false; setEx(i); }} onRemove={forget}
              onClear={() => { setForgot((f) => [...f, ...recent]); clearRecent(); setEx(-1); }} pages={pages} onShown={setExShown} />
          </Suspense>
        ) : null}
        {note && !hits.length && away.current?.isConnected && !away.current.closest(`[${NOTE_INLINE}]`) ? createPortal(
          <p role="status" {...stylex.props(drop.box, s.listNote)} style={listAt(away.current, true)}><NoteText note={note} /></p>, document.body) : null}
        {floatNote ? createPortal(
          <p ref={noteEl} role="status" {...stylex.props(drop.box, s.listNote, s.noteFloat)} style={{ ...listAt(input.current!, false), ...noteIndent(input.current!) }}><NoteText note={note} /></p>, document.body) : null}
        {note ? <div {...stylex.props(s.parse)} aria-live="polite"><span {...stylex.props(s.note)}><NoteText note={note} /></span></div> : null}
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

function locate(places: Places | undefined, onPlace: (p: NonNullable<Parsed["place"]>, question?: Partial<ViewSearch>) => void, setNote: (s: string | null) => void, input: React.RefObject<HTMLInputElement | null>) {
  const off = () => { setNote(m.search_location_off()); input.current?.focus(); };
  if (!places) return off();
  void locateMe().then((at) => {
    if (!at) return off();
    let best: [string, number] | undefined;
    for (const [id, tr] of Object.entries(places.tract)) {
      const d = (tr[3] - at.lon) ** 2 * 0.58 + (tr[4] - at.lat) ** 2;
      if (!best || d < best[1]) best = [id, d];
    }
    if (!best || best[1] > 0.002) return setNote(m.search_outside_nyc());
    const tr = places.tract[best[0]]!;
    setNote(null);
    onPlace({ kind: "tract", id: best[0], name: tr[0], center: [tr[3], tr[4]] }, {});
  });
}

const LINE = space.s8;
const BOX = `calc(${LINE} + 2 * ${space.s1})`;
const ABOVE = `calc((${layout.cmd} - ${BOX}) / 2)`;

const s = stylex.create({
  cmd: { gridArea: "cmd", display: "grid", position: "relative", zIndex: 6, overflow: { default: "hidden", [media.phone]: "visible" }, gridTemplateColumns: { default: "auto minmax(0,1fr) auto", [media.phone]: "minmax(0,1fr) auto" }, gridTemplateRows: { default: "1fr", [media.phone]: `${layout.cmd} auto` }, alignItems: { default: "start", [media.phone]: "stretch" }, backgroundColor: color.window, columnGap: { default: shape.gutter, [media.phone]: 0 }, paddingTop: { default: 0, [media.phone]: "env(safe-area-inset-top, 0px)" }, paddingBottom: { default: `calc(${ABOVE} - ${shape.gutter})`, [media.phone]: 0 } },
  brand: { display: "flex", alignItems: { default: "flex-start", [media.phone]: "center" }, gap: "10px", paddingTop: { default: layout.logoTop, [media.phone]: 0 }, paddingInlineStart: { default: `calc(${layout.logoInset} - ${shape.gutter})`, [media.phone]: layout.logoInset }, paddingInlineEnd: { default: "8px", [media.phone]: "16px" } },
  h1: { margin: 0, fontSize: "inherit", fontWeight: "inherit", lineHeight: "inherit" },
  srOnly: { position: "absolute", width: "1px", height: "1px", margin: "-1px", padding: 0, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap", borderWidth: 0 },
  name: { display: "flex", alignItems: "center", fontWeight: t.w600, fontSize: "15px", letterSpacing: "-0.01em", color: color.fg, textDecoration: "none" },
  q: { display: "flex", flexDirection: "column", justifyContent: "center", alignSelf: { default: "start", [media.phone]: "stretch" }, paddingInlineStart: { default: space.s3, [media.phone]: "16px" }, paddingInlineEnd: { default: space.s1, [media.phone]: "16px" }, paddingTop: { default: space.s1, [media.phone]: 0 }, paddingBottom: { default: space.s1, [media.phone]: "4px" }, minWidth: 0, gridColumn: { default: "auto", [media.phone]: "1 / -1" }, backgroundColor: { default: color.well, [media.phone]: "transparent" }, borderRadius: shape.radiusMd, boxShadow: { default: `inset 0 0 0 1px ${color.edge}`, ":focus-within": `inset 0 0 0 1px ${color.edge2}`, [media.phone]: null }, marginBlock: 0, marginTop: { default: ABOVE, [media.phone]: 0 } },
  form: { display: "flex", alignItems: "center", gap: "10px", minWidth: 0, position: "relative", height: { default: LINE, [media.phone]: "auto" }, paddingInlineEnd: { default: space.s2, [media.phone]: 0 } },
  input: { flex: 1, minWidth: 0, borderWidth: 0, backgroundColor: "transparent", outline: "none", color: color.fg, padding: 0, boxShadow: { default: null, ":focus-visible": `inset 0 -1px 0 ${color.ice}` }, borderRadius: 0, fontSize: { default: t.lg, [media.phone]: t.touchInput }, lineHeight: { default: "24px", [media.phone]: "44px" }, height: { default: "24px", [media.phone]: "44px" }, "::placeholder": { color: color.fg3 } },
  parse: { display: { default: "none", [media.phone]: "block" }, alignItems: "center", flexWrap: { default: "nowrap", [media.phone]: "wrap" }, overflow: { default: "hidden", [media.phone]: "visible" }, whiteSpace: { default: "nowrap", [media.phone]: "normal" }, fontSize: t.sm, lineHeight: "18px", minHeight: layout.hit, color: color.fg3, marginTop: "2px", paddingLeft: { default: "32px", [media.noHover]: 0 } },
  note: { color: color.fg2 },
  askBtn: { flex: "none", borderWidth: 0, backgroundColor: "transparent", padding: 0, fontSize: t.sm, color: { default: color.fg3, ":hover": color.fg }, cursor: "pointer", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, display: { default: "inline", [media.noHover]: "none" } },
  lens: { display: "contents" },
  lensWait: { visibility: "hidden" },
  stack: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px", marginTop: { default: 0, [media.phone]: "4px" }, minHeight: { default: LINE, [media.phone]: 0 }, fontSize: t.sm },
  wideOnly: { display: { default: "contents", [media.phone]: "none" } },
  noteFloat: { display: { default: "block", [media.phone]: "none" }, margin: 0 },
  listNote: { paddingInline: space.s3, paddingBlock: NUDGE, fontSize: t.sm, color: color.fg2 },
  go: { display: { default: "none", [media.noHover]: "inline-flex" }, flexShrink: 0, alignSelf: "center", marginInlineEnd: { default: `calc(-1 * ${space.s2})`, [media.phone]: 0 } },
  goPicked: { display: "inline-flex" },
  which: { display: "block", paddingInline: space.s3, paddingBlock: NUDGE, fontSize: t.sm, color: color.fg3 },
  phoneBtns: { display: { default: "none", [media.phone]: "flex" }, alignItems: "center", gap: "16px", gridRow: "1", gridColumn: "2", alignSelf: "center", marginRight: "16px" },
  loc: { display: "block", borderWidth: 0, borderBottomWidth: 0, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", paddingInline: 0, minHeight: layout.touch, fontSize: t.md, color: color.fg },
  meta: { whiteSpace: "nowrap", display: { default: "flex", [media.phone]: "none" }, alignItems: "center", gap: "6px", paddingInlineStart: "8px", paddingInlineEnd: "12px", height: BOX, marginTop: ABOVE },
  heart: { width: "14px", height: "14px", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinejoin: "round" },
});

const noteIndent = (el: HTMLElement): CSSProperties => {
  const pane = el.closest("form")?.parentElement;
  return pane ? { paddingInlineStart: `${Math.max(0, el.getBoundingClientRect().left - pane.getBoundingClientRect().left - 1)}px` } : {};
};
const listAt = (el: HTMLElement, own: boolean) => dropAt(el, own ? layout.rail : undefined);

function showPeople() {
  let n = 0;
  const look = () => {
    const el = document.querySelector<HTMLElement>('[aria-label="People here"]');
    if (el) return el.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    if (++n < 30) setTimeout(look, 150);
  };
  setTimeout(look, 50);
}
