// W2.D: the docked console layout orchestrator. Data lives in useWorkspaceData, Ask/follow-up
// state lives in useAskSession, and panels/overlays mount around the central Stage.
import * as stylex from "@stylexjs/stylex";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { TextButton } from "@bludhaven/ui";
import { MAX_SEL, parseSel, type ViewSearch } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import type { Parsed } from "../../lib/parse";
import { parseFocus } from "../../lib/stats";
import { CENSUS_RE } from "../../lib/people";
import { profileQuery } from "../../lib/profileRef";
import { isLeaving } from "../../lib/pageLoad";
import { AnswerHover, AnswerMap, AnswerMarks, type AnswerPaint, type MarkLight } from "../../lib/answerMap";
import { readHandoff, VIA, type Here } from "../../lib/handoff";
import { localHref } from "../../lib/i18n";
import { latestRefresh, refreshDay } from "../../lib/freshness";
import { typedAs } from "../../lib/typed";
import { usePending } from "../../lib/pending";
import { CommandLine } from "../search/CommandLine";
import { Stage, type StageApi } from "../viewer/Stage";
import { Legend } from "../legend/Legend";
import { Lanes } from "../timeline/Lanes";
import { Dossier } from "../place/Dossier";
import { Brief } from "../brief/Brief";
import { Guide } from "../guide/Guide";
import { goalsFor } from "../guide/goals";
import { track } from "../analytics/lazy";
import type { AroundAt } from "../around/Around";
import type { StackView } from "../place/stackLayer";
import { BackButton } from "./BackButton";
import { PickSlot, PresentBar, Sheet } from "./Sheet";
import { Searching } from "./Searching";
import { NET_TEXT, SOLO_TEXT, useWorkspaceData } from "./useWorkspaceData";
import { useAskSession } from "./useAskSession";
import { m } from "../../paraglide/messages.js";

const HelpList = lazy(() => import("../help/HelpList"));
const PriorityPanel = lazy(() => import("../priority-streets/PriorityPanel"));
const ParkPanel = lazy(() => import("../park/ParkPanel"));
const StackFeed = lazy(() => import("../place/StackFeed"));
const AddMeasure = lazy(() => import("../place/AddMeasure").then((x) => ({ default: x.AddMeasure })));
const QueryPanel = lazy(() => import("../place/QueryPanel").then((x) => ({ default: x.QueryPanel })));
const ChainPanel = lazy(() => import("../place/ChainPanel").then((x) => ({ default: x.ChainPanel })));
const AnswerCard = lazy(() => import("../ask/AnswerCard").then((x) => ({ default: x.AnswerCard })));
const Thread = lazy(() => import("../ask/FollowUp").then((x) => ({ default: x.Thread })));
const ReportView = lazy(() => import("../ask/Report").then((x) => ({ default: x.ReportView })));
const AroundMenu = lazy(() => import("../around/Around").then((x) => ({ default: x.AroundMenu })));
const NetLots = lazy(() => import("../owners/NetLots").then((x) => ({ default: x.NetLots })));

export type Nav = (patch: Partial<ViewSearch>, opts?: { push?: boolean; fresh?: boolean }) => void;
type Place = NonNullable<Parsed["place"]>;

export function idLevel(id: string, drawn: string): string {
  if (/^[A-Z]{2}\d{4}$/.test(id)) return "nta";
  if (/^\d{11}$/.test(id)) return "tract";
  if (/^\d{5}$/.test(id)) return "zip";
  return drawn;
}

const HANDED_WAIT_MS = 6000;
const GUIDE_AT = "bh-guide-at";
const ownEntry = () => {
  try { return typeof location !== "undefined" && sessionStorage.getItem(GUIDE_AT) === location.search; }
  catch { return false; }
};

export function Workspace({ boot, search, nav: navProp, handoff }: { boot: Boot; search: ViewSearch; nav: Nav; handoff?: boolean }) {
  const guideRef = useRef(false);
  const handing = useRef(false);
  const sent = usePending();
  const stage = useRef<StageApi | null>(null);
  const askedRef = useRef<{ q: string; how: { route: string; models: string[]; cost: number } } | null>(null);
  const resetAskRef = useRef<() => void>(() => {});

  const [paintRaw, setPaint] = useState<AnswerPaint | null>(null);
  const [markLit, setMarkLit] = useState<number | null>(null);
  const [markPicked, setMarkPicked] = useState<MarkLight["picked"]>(null);
  const markLight = useMemo<MarkLight>(() => ({
    lit: markLit, picked: markPicked, light: setMarkLit,
    pick: (i, from) => { setMarkLit(i); setMarkPicked({ i, from, at: Date.now() }); },
  }), [markLit, markPicked]);
  useEffect(() => { setMarkLit(null); setMarkPicked(null); }, [paintRaw]);

  const [here, setHere] = useState<Here | null>(null);
  const [handed, setHanded] = useState<string | undefined>(undefined);
  const [waiting, setWaiting] = useState(!!handoff);
  const doneWaiting = useCallback(() => {
    if (isLeaving()) return;
    setWaiting(false);
    const u = new URL(location.href);
    if (u.searchParams.has(VIA)) {
      u.searchParams.delete(VIA);
      history.replaceState(history.state, "", u.pathname + u.search + u.hash);
    }
  }, []);
  useEffect(() => {
    const h = readHandoff(location.hash);
    if (!h) return doneWaiting();
    handing.current = true;
    history.replaceState(history.state, "", location.pathname + location.search);
    if (h.here) setHere(h.here);
    setHanded(h.q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const navUrl = useCallback<Nav>((patch, opts) => {
    const step = Object.keys(patch).some((k) => k !== "z" && k !== "pitch" && k !== "bearing");
    if (step) sent.end();
    const o = handing.current && step && opts?.push ? { ...opts, push: false } : opts;
    if (step) handing.current = false;
    const fromGuide = guideRef.current && !("explore" in patch) && step;
    navProp(fromGuide ? { ...patch, simple: true } : patch, o);
  }, [navProp, sent]);

  const nav = useCallback<Nav>((patch, opts) => {
    if (opts?.fresh) resetAskRef.current();
    if (patch.sel?.length || patch.focus) setHere(null);
    navUrl(patch, opts);
  }, [navUrl]);

  const sel = search.sel.map(parseSel).filter((x) => x !== undefined)[0];
  const [stack, setStack] = useState<StackView | null>(null);
  const [listHover, setListHover] = useState<string | null>(null);
  const [around, setAround] = useState<AroundAt | null>(null);
  const [sheetFull, setSheetFull] = useState(false);
  const [keyOpen, setKeyOpen] = useState(false);

  const data = useWorkspaceData({ boot, search, sel, paintRaw, stack, here, stage, askedRef });
  const {
    rent, r, places, ntaOf, fr, focus, inside, selInside, measure, setFile, stepTracts, focusTrend,
    primaryDs, evRaw, evFrame, evPending, paint, withDs, withFrame, join, primarySeries, second, joined, joinName,
    encoding, solo, later, camOn, cameras, pins, pinsOn, pinsAlone, pinShade, setPinShade, subwayOn, subwayMap,
    working, several, highlight, setHighlight, evWorking, rankPer, rankedAll, ranked, peopleMixFor,
    caption, keys, netView, neutralView, serial,
  } = data;

  const simple = search.simple;
  const answerEs = (simple || search.query?.op === "compare") && !search.focus && search.query ? search.query.entities.filter((e) => e.kind !== "city") : undefined;
  const answerAtKey = answerEs?.length && answerEs.length <= MAX_SEL && answerEs.every((e) => e.kind === "nta") ? `nta:${answerEs.map((e) => e.id).join("+")}` : undefined;
  const answerAt = useMemo(() => (answerAtKey ? parseFocus(answerAtKey, places) : undefined), [answerAtKey, places]);

  const routes = useRouter().routesByPath as unknown as Record<string, unknown>;
  const askSess = useAskSession({
    boot, search, r, fr, places, sel, focus, answerAt, inside, evFrame, evWorking,
    measure, setFile, stepTracts, join, joined, joinName, primarySeries, second, focusTrend,
    ranked, rankApart: rankedAll?.apart, rankPer, peopleMixFor, here, routes, stage, nav, navUrl, sent, guideRef, handing, askedRef,
  });
  resetAskRef.current = askSess.resetAsk;
  const { ask, setAsk, askFor, askCtl, answer, askLayout, askValues, askBody, askNext, pool, peopleMix, building, landAddress, runAsk, onView, trail, openAsked, barFollow } = askSess;

  const shownLevel = useRef<string | undefined>(undefined);
  shownLevel.current = evFrame?.level ?? r?.info.level;

  const select = useCallback((id: string | null, how: "map" | "list" | "search" = "map", add = false, question?: Partial<ViewSearch>) => {
    if (!id) return add ? undefined : nav({ sel: [], ...(search.query?.op === "profile" ? { query: undefined } : {}) }, { push: true });
    if (add && !id.startsWith("nycha:")) {
      const key = `${idLevel(id, shownLevel.current ?? r?.info.level ?? "tract")}:${id}`;
      const same = search.sel.filter((x) => x.split(":")[0] === key.split(":")[0]);
      return nav({ sel: same.includes(key) ? same.filter((x) => x !== key) : [...same, key].slice(-4) }, { push: true });
    }
    if (id.startsWith("nycha:")) return nav({ sel: [id] }, { push: true });
    if (question) nav({ ...question, level: "tract", sel: [`tract:${id}`] }, { push: true, fresh: true });
    else {
      const lv = idLevel(id, shownLevel.current ?? r?.info.level ?? "tract");
      const follow = search.query?.op === "profile" && (lv === "tract" || lv === "nta" || lv === "zip") ? { query: profileQuery({ kind: lv, id }) }
        : search.query && how === "map" ? { query: undefined, q: undefined } : {};
      const level = lv !== r?.info.level && (lv === "tract" || lv === "nta" || lv === "zip") ? { level: lv as "tract" | "nta" | "zip" } : {};
      nav({ sel: [`${lv}:${id}`], ...level, ...follow }, { push: true });
    }
    if (how !== "map" && places) {
      const tr = places.tract[id] ?? null, nt = places.nta[id];
      const c = tr ? ([tr[3], tr[4]] as [number, number]) : nt ? ([nt[2], nt[3]] as [number, number]) : undefined;
      if (c) stage.current?.fly(c, question || r?.info.level === "tract" ? 13.3 : 12.2, "place");
    }
  }, [nav, places, r?.info.level, search.sel, search.query]);

  const setFocus = useCallback((f: string | undefined, _how: "search" | "list" = "search", question?: Partial<ViewSearch>) => {
    if (question) nav({ ...question, focus: f, sel: [], level: question.level ?? "tract" }, { push: true, fresh: true });
    else nav({ focus: f, sel: [], ...(f && r?.info.level !== "tract" ? { level: "tract" as const } : {}) }, { push: true });
    const ff = parseFocus(f, places);
    if (ff?.bbox) stage.current?.fitBox(ff.bbox);
  }, [nav, places, r?.info.level]);

  const lowerSheet = () => {
    setSheetFull(false);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  const lotAnswer = search.query?.entities.length === 1 && search.query.entities[0]!.kind === "lot" ? search.query.entities[0]!.id : undefined;
  useEffect(() => { if (lotAnswer) setSheetFull(true); }, [lotAnswer]);
  useEffect(() => { if (search.simple && search.q && !lotAnswer) setSheetFull(false); }, [search.simple, search.q, lotAnswer]);

  const one = search.sel.length === 1 && sel && (sel.kind === "tract" || sel.kind === "nta" || sel.kind === "zip") ? sel : undefined;
  useEffect(() => {
    if (!one || !r) return;
    const kind = idLevel(one.id, one.kind) as "tract" | "nta" | "zip";
    if (kind !== one.kind) nav({ sel: [`${kind}:${one.id}`], level: kind });
    else if (kind !== search.level) nav({ level: kind });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [one?.kind, one?.id, search.level, !!r]);

  const sharedAt = useRef(serial.z && !ownEntry() ? serial.z : undefined);
  if (!serial.z) sharedAt.current = undefined;
  const askingHanded = useRef(false);
  const ranHanded = useCallback(() => {
    if (!askFor.current) return doneWaiting();
    askingHanded.current = true;
    setTimeout(doneWaiting, HANDED_WAIT_MS);
  }, [doneWaiting, askFor]);
  useEffect(() => {
    if (!waiting || !askingHanded.current) return;
    if (askFor.current && ask?.status !== "done" && ask?.status !== "error" && ask?.status !== "checking") return;
    askingHanded.current = false;
    doneWaiting();
  }, [waiting, ask, search, doneWaiting, askFor]);

  const guide = !waiting && !ask && !sharedAt.current && Object.keys(serial).every((k) => k === "z" || k === "pitch" || k === "bearing");
  guideRef.current = guide || waiting;
  useEffect(() => {
    if (!guide) return;
    try { sessionStorage.setItem(GUIDE_AT, location.search); } catch { /* storage off */ }
  });

  const level0 = !search.rail && !search.sel.length && !search.q && !search.focus && !search.steps.length && !search.chain && search.layers.join() === "rent,boro";
  const severalAt = several ? (search.focus ?? (search.query!.entities[0]?.kind === "nta" ? `nta:${search.query!.entities[0].id}` : undefined)) : undefined;
  const selIndex = useMemo(() => (sel && fr ? fr.ids.indexOf(sel.id) : -1), [sel?.id, fr]);
  const onePlace = paint?.kind === "points" && paint.points.length === 1;
  const askBlank = !!ask && (ask.status !== "done" || !Object.keys(ask.answer.search).length) && !paint && !search.query && !search.focus && !search.sel.length && search.layers.join() === "rent,boro";
  const peopleAsked = !!search.q && CENSUS_RE.test(search.q) && !search.query && search.layers.join() === "rent,boro";
  const legendOff = askBlank || peopleAsked || pinsAlone || (simple && onePlace) || (simple && !paint && !!search.query && !search.focus && !search.sel.length && search.layers.join() === "rent,boro");
  const noLanes = !!(paint || simple || solo || netView || (several && stack));
  const addHere = !ask && !search.query && focus && primaryDs && !sel
    ? <Suspense fallback={null}><AddMeasure kinds={(evFrame?.categories.length ?? 0) > 1} current={search.cat ? { dataset: primaryDs, cat: search.cat } : { dataset: primaryDs }} place={focus.name.replace(/\s*\(.*\)$/, "")} nav={nav} /></Suspense>
    : null;

  if (!r) return <main {...stylex.props(s.empty)}><h1 {...stylex.props(s.emptyH)}>{m.app_no_data()}{import.meta.env.DEV ? <> Run <code>bun pipeline all</code>.</> : ` ${m.app_no_data_later()}`}</h1></main>;

  return (
    <div {...stylex.props(s.app, level0 && s.onelane, simple && s.simple, guide && s.guided)}>
      {waiting || sent.cover ? (
        <Searching q={sent.cover?.q ?? handed} leaving={!waiting && !!sent.cover?.leaving} held={!waiting}
          step={(ask?.status === "asking" ? ask.steps.at(-1) : undefined) ?? sent.cover?.step ?? m.app_searching_read()} />
      ) : null}
      {guide ? (
        <Guide onExplore={() => nav({ explore: true, lens: "amount" }, { push: true })} datasets={boot.listed} goals={goalsFor(boot.root.datasets)} busy={sent.busy}
          updated={((x) => (x ? refreshDay(x) : undefined))(latestRefresh(boot.root.datasets))} />
      ) : null}
      <div {...stylex.props(guide ? s.gone : s.contents)}>
        <a href="#dossier" {...stylex.props(s.skip)}>{m.app_skip()}</a>
        <CommandLine boot={boot} search={search} r={r} nav={nav} places={places} simple={simple} pending={sent} guide={!!guide} follow={barFollow}
          onAsk={(q, deep, box, aboutFlag) => { sent.toAsk(); runAsk(q, deep, undefined, "typed", box, aboutFlag); }}
          asking={ask?.status === "asking"} ev={evFrame}
          {...(here ? { here } : {})} {...(handed ? { run: handed, onRan: ranHanded } : {})} {...(paint?.kind === "areas" ? { drawn: paint.title } : {})}
          onPlace={(p: Place, question?: Partial<ViewSearch>, at?: string) => {
            if (p.kind === "address") { void landAddress(p, question?.q, at); return; }
            if (p.kind === "tract") return select(p.id, "search", false, question ?? {});
            setFocus(`${p.kind}:${p.id}`, "search", question ?? {});
          }}
          onCompare={(pts) => {
            const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
            stage.current?.fitBox([Math.min(...xs) - 0.03, Math.min(...ys) - 0.025, Math.max(...xs) + 0.03, Math.max(...ys) + 0.025]);
          }} />
      </div>
      <Stage ref={stage} boot={boot} r={r} fr={fr} search={search} selected={sel && sel.kind !== "nycha" ? sel.id : null} onSelect={(id, add) => select(id, "map", add)} nav={nav}
        focus={focus ?? answerAt} inside={working} highlight={highlight} listHover={listHover} places={places} onListHover={setListHover} setFile={setFile} caption={caption} eventFrame={evFrame} paint={paint} marks={markLight} encoding={encoding}
        cameras={camOn ? cameras : undefined} pins={pinsOn ? { v: pins!, shade: pinShade && !!evRaw, onShade: evRaw ? setPinShade : undefined } : undefined}
        subway={subwayOn ? { file: subwayMap.data, failed: !!subwayMap.error } : undefined}
        neutral={paint?.kind === "marks" || !!solo || legendOff || !!evPending} stack={several ? stack?.layer : null}
        onAround={(a) => setAround({ ...a, level: (evFrame?.level ?? r.info.level) as AroundAt["level"] })} quiet={guide} simple={simple} />
      {several && !guide ? <Suspense fallback={null}><StackFeed boot={boot} places={places} focusId={severalAt} refs={several} onStack={setStack} /></Suspense> : null}
      <div {...stylex.props(guide ? s.gone : s.contents)}>
        <PresentBar nav={nav} />
        {around ? <Suspense fallback={null}><AroundMenu at={around} boot={boot} places={places} nav={nav} search={search} onClose={() => setAround(null)} /></Suspense> : null}
        {legendOff ? null : (
          <section {...stylex.props(s.lanes, !keyOpen && s.lanesFold, noLanes && s.lanesOne, solo === "restrooms" && s.lanesPhoneOff)} aria-label={m.app_legend_label()}>
            <Legend fold={!keyOpen} r={r} fr={fr} search={search} nav={nav} rent={rent} keys={several && stack ? [] : keys} eventFrame={several && stack ? undefined : evFrame}
              neutral={neutralView || !!solo || !!(several && stack) || !!evPending}
              neutralText={several && stack ? { title: m.app_stack_title({ n: String(stack.measures.length) }), sub: m.app_stack_sub({ span: stack.span }) } : evPending ? { title: evPending, sub: m.app_loading_counts() } : solo ? SOLO_TEXT[solo](!!later) : netView ? NET_TEXT() : undefined}
              paint={several && stack ? undefined : paint} encoding={encoding} simple={simple} stack={several && stack ? stack.measures : undefined}
              corner={<button type="button" aria-expanded={keyOpen} onClick={() => setKeyOpen(!keyOpen)} {...stylex.props(s.keyBtn)}>{keyOpen ? m.app_key_less() : m.app_key_more()}</button>} />
            {noLanes ? null : (
              <div {...stylex.props(s.lanesWrap, !keyOpen && s.lanesWrapFold)}>
                <Lanes r={r} rent={rent} search={search} nav={nav}
                  clock={evFrame && primaryDs ? { years: evFrame.fullYears.length ? evFrame.fullYears : evFrame.years, year: evFrame.year, label: (y) => (y === evFrame.year ? evFrame.period : String(y)) } : undefined}
                  maxEvents={keys.length ? 1 : 3} selId={r.info.level === "tract" && sel?.kind === "tract" ? sel.id : undefined} oneLane={level0}
                  focus={focus && focusTrend && !sel ? { name: focus.name, trend: focusTrend, inside: inside! } : undefined}
                  area={sel && (sel.kind === "nta" || sel.kind === "zip") && r.info.level === sel.kind ? { id: sel.id, kind: sel.kind, inside: selInside } : undefined} />
              </div>
            )}
          </section>
        )}
        <Sheet full={sheetFull} setFull={setSheetFull}>
          {simple ? (
            <nav aria-label={m.app_this_answer()} {...stylex.props(s.simpleBar)}>
              <BackButton />
              <a href={localHref("/")} {...stylex.props(s.simpleLink)}>{m.app_new_question()}</a>
              <TextButton onClick={() => nav({ explore: true, simple: false }, { push: true })}>{m.app_explore()}</TextButton>
            </nav>
          ) : null}
          {guide ? null : <PickSlot />}
          {trail.length ? <Suspense fallback={null}><Thread trail={trail} onOpen={openAsked} /></Suspense> : null}
          {ask ? (
            <Suspense fallback={null}>
              <AnswerCard state={ask} values={askValues} asked={typedAs} layout={askLayout} body={askBody} next={askNext} pool={pool}
                onAsk={(q) => { track("followup", "ask", answer?.how.qid); runAsk(q, false, undefined, "followup"); }}
                onHow={() => track("how", answer?.how.route, answer?.how.qid)}
                onToken={(tok) => { if (ask.status === "checking") runAsk(ask.q, ask.deep, tok); }}
                onClose={() => { askCtl.current?.abort(); askFor.current = undefined; setAsk(null); }}
                onView={onView} onHover={setListHover} onPick={(id) => { track("drill", askLayout, answer?.how.qid); select(id, "list"); }}
                report={(a) => <ReportView report={a.report!} how={a.how} boot={boot} places={places} search={search} nav={nav} />} />
            </Suspense>
          ) : null}
          {!ask && !search.q && !search.net && !search.focus && !sel && !search.steps.length && !search.chain && search.layers.join() === "rent,boro" ? <Brief datasets={boot.listed} help={!!boot.root.datasets.help} /> : null}
          {building && !ask ? (
            <div {...stylex.props(s.building)}>
              <span {...stylex.props(s.bKick)}>{m.app_address()}</span>
              <span {...stylex.props(s.bName)}>{building.label}</span>
              <span {...stylex.props(s.bGo)}>{boot.root.datasets.buildings ? m.app_no_lot() : m.app_no_building_records()}</span>
            </div>
          ) : null}
          {search.chain && !search.query ? <AnswerMap.Provider value={setPaint}><AnswerHover.Provider value={setListHover}><Suspense fallback={null}><ChainPanel chain={search.chain} boot={boot} places={places} nav={nav} sel={search.sel[0]} /></Suspense></AnswerHover.Provider></AnswerMap.Provider> : null}
          {search.query ? <AnswerMap.Provider value={setPaint}><AnswerHover.Provider value={setListHover}><AnswerMarks.Provider value={markLight}><Suspense fallback={null}><QueryPanel query={search.query} q={search.q} boot={boot} places={places} nav={nav} ask={runAsk} focus={severalAt} /></Suspense></AnswerMarks.Provider></AnswerHover.Provider></AnswerMap.Provider> : null}
          {simple ? null : addHere}
          {!several && !search.net && search.sel.length < 2 && sel && (sel.kind === "tract" || sel.kind === "nta") && (sel.kind === "nta" || ntaOf(sel.id)) ? (
            <Suspense fallback={null}>
              <AddMeasure kinds={(evFrame?.categories.length ?? 0) > 1} current={primaryDs ? (search.cat ? { dataset: primaryDs, cat: search.cat } : { dataset: primaryDs }) : undefined}
                place={(places?.nta[sel.kind === "nta" ? sel.id : ntaOf(sel.id)!]?.[0] ?? m.app_this_neighborhood()).replace(/\s*\(.*\)$/, "")}
                nav={nav} at={{ focus: `nta:${sel.kind === "nta" ? sel.id : ntaOf(sel.id)}`, sel: [], rank: undefined }} />
            </Suspense>
          ) : null}
          {search.net && !sel ? (
            <a href={localHref(`/o/${search.net}`)} {...stylex.props(s.building)}>
              <span {...stylex.props(s.bKick)}>{m.app_owner_network()}</span>
              <span {...stylex.props(s.bName)}>{search.q ?? m.app_lots_title()}</span>
              <span {...stylex.props(s.bGo)}>{m.app_lots_go()}</span>
            </a>
          ) : null}
          {search.net && !sel ? <Suspense fallback={null}><NetLots boot={boot} id={search.net} /></Suspense> : null}
          {solo === "asp" && !search.query && !sel ? <Suspense fallback={null}><ParkPanel boot={boot} q={search.q} at={search.z && search.z.zoom >= 15 ? [search.z.lon, search.z.lat] : undefined} onGo={(lon, lat) => { lowerSheet(); stage.current?.fly([lon, lat], 17.5, "place"); }} /></Suspense> : null}
          {solo === "priority" && !search.query && !sel ? <Suspense fallback={null}><PriorityPanel q={search.q} onGo={(lon, lat, zoom) => { lowerSheet(); stage.current?.fly([lon, lat], zoom, "place"); }} onBoard={(q) => nav({ q })} onLight={(b, n) => stage.current?.lightPriority(b, n)} /></Suspense> : null}
          {solo === "restrooms" && !search.query && !sel ? <Suspense fallback={null}><HelpList boot={boot} view={search.z} onGo={(lon, lat) => { lowerSheet(); stage.current?.fly([lon, lat], 16.5, "place"); }} onFit={(b) => stage.current?.fitBox(b)} /></Suspense> : null}
          {search.chain || ((search.query || search.net || (solo && solo !== "cams")) && !sel && !search.focus) || several || (simple && search.query) || askBlank ? null : (
            <div key={sel ? `sel:${sel.id}` : search.focus ? `focus:${search.focus}` : search.steps.length ? `steps:${search.steps.length}` : "city"} {...stylex.props(s.enter)}>
              <Dossier podium={askBody?.kind === "podium" ? askBody.rows.length : undefined} boot={boot} r={r} fr={fr} places={places} sel={sel} selIndex={selIndex} search={search} nav={nav}
                onSelect={(id) => select(id, "list")} focus={focus} inside={inside} onFocus={(f) => setFocus(f, "list")}
                linked={{ setHighlight, setListHover }} ranked={ranked} mix={peopleMix} setFile={setFile} stepTracts={stepTracts} eventFrame={evFrame}
                withFrame={withFrame?.dataset === withDs ? withFrame : undefined} pending={evPending} />
            </div>
          )}
          {simple ? addHere : null}
        </Sheet>
      </div>
    </div>
  );
}

const PEEK = `min(${layout.sheetPeek}, calc(4 * ${layout.touch}), max(calc(2 * ${layout.touch}), calc(100dvh - 11 * ${layout.touch})))`;
const fadeIn = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });
const STAGE_FLOOR = "auto minmax(max(24dvh, calc(340px - 24dvh)),1fr) minmax(0,auto)";

const s = stylex.create({
  contents: { display: "contents" },
  gone: { display: "none" },
  guided: { gridTemplateColumns: { default: "minmax(0, 30rem) minmax(0,1fr)", [media.phone]: "minmax(0,1fr)" }, gridTemplateRows: { default: "minmax(0,1fr)", [media.phone]: "minmax(0,1fr) 0" }, gridTemplateAreas: { default: '"guide stage"', [media.phone]: '"guide" "stage"' }, paddingTop: { default: shape.gutter, [media.phone]: 0 }, paddingBottom: { default: shape.gutter, [media.phone]: 0 } },
  simple: { gridTemplateColumns: { default: `minmax(0,1fr) minmax(${layout.dossier}, 32rem)`, [media.narrow]: `minmax(0,1fr) ${layout.dossierNarrow}`, [media.phone]: "minmax(0,1fr)" }, gridTemplateRows: { default: "auto minmax(0,1fr) auto", [media.phone]: "auto minmax(0,1fr) auto" }, gridTemplateAreas: { default: '"cmd cmd" "stage dos" "lanes dos"', [media.phone]: '"cmd" "stage" "lanes"' } },
  simpleBar: { display: "flex", alignItems: "center", justifyContent: "flex-start", gap: "20px", paddingBlock: "8px", paddingInline: "20px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, fontSize: t.sm },
  simpleLink: { color: { default: color.fg2, ":hover": color.fg }, textDecoration: "none", minHeight: layout.touch, display: "inline-flex", alignItems: "center" },
  building: { display: "grid", gap: "2px", paddingBlock: "14px", paddingInline: "20px", textDecoration: "none", color: color.fg, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2, backgroundColor: { default: "transparent", ":hover": color.raise }, transitionProperty: "background-color", transitionDuration: motion.fade, animationName: fadeIn, animationDuration: motion.fade, animationTimingFunction: motion.easeOut },
  bKick: { fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  bName: { fontSize: t.md, fontWeight: t.w500 },
  bGo: { fontSize: t.sm, color: color.fg3 },
  enter: { animationName: fadeIn, animationDuration: motion.fade, animationTimingFunction: motion.easeOut },
  app: { height: "100%", display: "grid", gridTemplateColumns: { default: `${layout.rail} minmax(0,1fr) ${layout.dossier}`, [media.narrow]: `${layout.railNarrow} minmax(0,1fr) ${layout.dossierNarrow}`, [media.phone]: "minmax(0,1fr)" }, gridTemplateRows: { default: `auto minmax(0,1fr) minmax(${layout.lanes}, auto)`, [media.phone]: STAGE_FLOOR }, gridTemplateAreas: { default: '"cmd cmd cmd" "stage stage dos" "lanes lanes dos"', [media.phone]: '"cmd" "stage" "lanes"' }, gap: { default: shape.gutter, [media.phone]: 0 }, paddingLeft: { default: shape.gutter, [media.phone]: "env(safe-area-inset-left, 0px)" }, paddingRight: { default: shape.gutter, [media.phone]: "env(safe-area-inset-right, 0px)" }, paddingBottom: { default: shape.gutter, [media.phone]: PEEK } },
  onelane: { gridTemplateRows: { default: `auto minmax(0,1fr) minmax(${layout.lanes0}, auto)`, [media.phone]: STAGE_FLOOR } },
  lanesPhoneOff: { display: { default: null, [media.phone]: "none" } },
  lanesOne: { gridTemplateRows: { default: "auto", [media.phone]: "max-content" } },
  lanesFold: { gridTemplateRows: { default: "auto minmax(0,1fr)", [media.phone]: "max-content" }, overflowY: { default: "visible", [media.phone]: "hidden" } },
  lanesWrap: { display: { default: "contents", [media.phone]: "block" }, minWidth: 0, minHeight: 0 },
  lanesWrapFold: { display: { default: "contents", [media.phone]: "none" } },
  keyBtn: { display: { default: "none", [media.phone]: "inline-flex" }, alignItems: "center", flexShrink: 0, marginBlock: "-12px", marginRight: "-12px", minHeight: layout.touch, paddingInline: "12px", borderWidth: 0, backgroundColor: "transparent", color: color.fg2, fontSize: t.sm, cursor: "pointer", whiteSpace: "nowrap", textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "-4px" },
  lanes: { gridArea: "lanes", backgroundColor: color.panel, borderRadius: { default: shape.radiusLg, [media.phone]: 0 }, boxShadow: { default: depth.pane, [media.phone]: null }, display: "grid", gridTemplateRows: { default: "auto minmax(0,1fr)", [media.phone]: "max-content 64px" }, position: "relative", minWidth: 0, minHeight: 0, overflowY: { default: null, [media.phone]: "auto" } },
  skip: { position: "fixed", zIndex: 100, top: "8px", left: "8px", paddingInline: "12px", paddingBlock: "6px", fontSize: t.sm, color: color.fg, backgroundColor: color.panel, textDecoration: "none", outline: `1px solid ${color.ice}`, transform: { default: "translateY(-200%)", ":focus-visible": "none" } },
  empty: { display: "grid", placeContent: "center", height: "100%", color: color.fg2 },
  emptyH: { margin: 0, fontSize: "inherit", fontWeight: "inherit" },
});
