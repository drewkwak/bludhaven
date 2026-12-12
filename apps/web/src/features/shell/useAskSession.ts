// Ask session state for Workspace: running local/model Ask queries, Turnstile retries, address
// landing/fallback, AnswerCard body/followups derivation, and sessionStorage follow-up thread.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fillHeadline, NO_VALUE, parseSearch, parseSel, queryOf, restoreSearch, serializeQuery, serializeSearch, type AskVia, type Query, type ViewSearch } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, useAsync, type Places } from "../../lib/data";
import type { EventFrame } from "../../lib/eventFrame";
import type { Frame, Resolved } from "../../lib/view";
import { parseFocus, tractsIn, type Focus, type Trend } from "../../lib/stats";
import { tractsFor, whereLabel, type SetFile } from "../../lib/sets";
import { withinAt, type JoinStats, type Series } from "../../lib/join";
import { askQuestion, slotValues } from "../../lib/ask";
import type { BuiltIn } from "../../lib/askFits";
import { ChallengeError, loadPool, type PoolStatus } from "../../lib/pool";
import { raceRankAnswer, ranksByRace } from "../../lib/people";
import { keepTyped, typedAs } from "../../lib/typed";
import { areaName, bodyData, boroughOf, layoutOf, localAnswer, modelFollowups, nextViews, suggestedLayer, yearlyTotals } from "../../lib/answer";
import { bblForBin, type Building } from "../../lib/building";
import { openPage } from "../../lib/instantLinks";
import { withSimple } from "../../lib/viewState";
import { aboutPage } from "../../lib/aboutPage";
import { removeRecent } from "../../lib/recent";
import { getLocale } from "../../lib/i18n";
import { readerWords } from "../../lib/lang";
import { upperFirst } from "../../lib/titleCase";
import type { Here } from "../../lib/handoff";
import type { Pending } from "../../lib/pending";
import { track, trackQuestion } from "../analytics/lazy";
import { useAskFlags } from "../ask/useAskFlags";
import type { AskState, Next } from "../ask/AnswerCard";
import { RUN_EVENT } from "../brief/Brief";
import type { StageApi } from "../viewer/Stage";
import type { Nav } from "./Workspace";
import { areaWords } from "./useWorkspaceData";
import { m } from "../../paraglide/messages.js";

type AskDone = Extract<AskState, { status: "done" }>;
type AddressHit = { label: string; lon: number; lat: number; tract: string | null; bin?: string | null };
export type Asked = { q: string; typed?: string; said?: string; search: ViewSearch };
const TRAIL_KEY = "bh-thread";

function readTrail(q: string | undefined): Asked[] {
  try {
    const j = JSON.parse(sessionStorage.getItem(TRAIL_KEY) ?? "null") as { at?: string; trail?: Asked[] } | null;
    return q && j?.at === q && Array.isArray(j.trail) ? j.trail : [];
  } catch {
    return [];
  }
}

export function useAskSession({
  boot, search, r, fr, places, sel, focus, answerAt, inside, evFrame, evWorking,
  measure, setFile, stepTracts, join, joined, joinName, primarySeries, second, focusTrend,
  ranked, rankApart, rankPer, peopleMixFor, here, routes, stage, nav, navUrl, sent, guideRef, handing, askedRef,
}: {
  boot: Boot; search: ViewSearch; r: Resolved | undefined; fr: Frame | undefined; places: Places | undefined;
  sel: { kind: string; id: string } | undefined; focus: Focus | undefined; answerAt: Focus | undefined;
  inside: Set<string> | undefined; evFrame: EventFrame | undefined; evWorking: Set<string> | undefined;
  measure: { rel: "around" | "inside" | "outside" | "compare" } | undefined; setFile: SetFile | undefined;
  stepTracts: Set<string> | undefined; join: Extract<ViewSearch["steps"][number], { kind: "where" }> | undefined;
  joined: JoinStats | undefined; joinName: string; primarySeries: Series | undefined; second: Series | undefined;
  focusTrend: Trend | undefined;
  ranked: { id: string; v: number | null; n?: number; per?: string; capped?: boolean }[] | undefined;
  rankApart: { id: string; v: number; n: number }[] | undefined;
  rankPer: "homes" | "residents" | undefined; peopleMixFor: (askQ?: string) => Record<string, string> | undefined;
  here: Here | null; routes: Record<string, unknown>; stage: React.RefObject<StageApi | null>;
  nav: Nav; navUrl: Nav; sent: Pending;
  guideRef: React.RefObject<boolean>; handing: React.RefObject<boolean>;
  askedRef: React.MutableRefObject<{ q: string; how: { route: string; models: string[]; cost: number } } | null>;
}) {
  const [ask, setAsk] = useState<AskState | null>(null);
  const [building, setBuilding] = useState<Building | null>(null);
  const [pool, setPool] = useState<PoolStatus | undefined>(undefined);
  const askCtl = useRef<AbortController | null>(null);
  const askFor = useRef<string | undefined>(undefined);
  const answers = useRef(new Map<string, AskDone>());
  const builtInsRef = useRef<{ q: string; list: BuiltIn[] } | undefined>(undefined);
  const asked = useRef(false);
  const askFlags = useAskFlags();

  useEffect(() => {
    if (ask?.status === "asking") asked.current = true;
    else if (ask || asked.current) { asked.current = false; sent.end(); }
  }, [ask?.status]);

  const resetAsk = useCallback(() => {
    askCtl.current?.abort();
    askFor.current = undefined;
    setAsk(null);
    setBuilding(null);
  }, []);

  const landAddress = useCallback((p: { id: string; name: string; center: [number, number]; bin?: string; bbl?: string }, q?: string, at = "home-report") => {
    const toTract = () => {
      const askedQ = q ?? p.name;
      if (/^\d{11}$/.test(p.id)) {
        nav({ q: askedQ, level: "tract", sel: [`tract:${p.id}`] }, { push: true, fresh: true });
        void stage.current?.areaAt(p.center[0], p.center[1]);
      } else {
        nav({ q: askedQ, level: "tract" }, { push: true, fresh: true });
        void stage.current?.areaAt(p.center[0], p.center[1]).then((id) => id && navUrl({ sel: [`tract:${id}`] }, { push: false }));
      }
      stage.current?.fly(p.center, 16, "place");
      setBuilding({ label: p.name, ...(q ? { q } : {}) });
    };
    if (!boot.root.datasets.buildings || !("/b/$bbl" in routes)) return toTract();
    sent.hold();
    const open = (bbl: string | undefined) => (bbl ? openPage(`/b/${bbl}?a=${encodeURIComponent(p.name)}#${at}`, handing.current) : toTract());
    if (p.bbl) return open(p.bbl);
    if (p.bin) return bblForBin(boot, p.bin).then(open, toTract);
    toTract();
  }, [boot, routes, nav, navUrl, stage, sent, handing]);

  const addressFallback = useCallback(async (q: string, signal: AbortSignal) => {
    const { addressesIn } = await import("../../lib/askLocal");
    const [a, more] = addressesIn(q);
    if (!a || more) return false;
    const hit = await fetch(`/api/v1/search?v=3&q=${encodeURIComponent(a)}`, { signal })
      .then((res) => (res.ok ? (res.json() as Promise<{ data?: AddressHit[] }>) : { data: [] }))
      .then((j) => j.data?.[0], () => undefined);
    if (!hit || signal.aborted) return false;
    askCtl.current = null;
    trackQuestion("address", "[address]", hit.tract ? `tract:${hit.tract}` : undefined);
    void landAddress({ id: hit.tract ?? "", name: hit.label, center: [hit.lon, hit.lat], ...(hit.bin ? { bin: hit.bin } : {}) }, q);
    return true;
  }, [landAddress]);

  const askModel = useCallback((q: string, deep = false, turnstile?: string, via: AskVia = "typed", from: ViewSearch = search, kept = false, builtIns: BuiltIn[] = []) => {
    askCtl.current?.abort();
    if (deep && !turnstile) track("deep");
    const ctl = (askCtl.current = new AbortController());
    askFor.current = q;
    setAsk(kept ? null : { status: "asking", q, deep, steps: [] });
    const onStep = (text: string) => { if (!ctl.signal.aborted) setAsk((a) => (a?.status === "asking" && a.q === q ? { ...a, steps: [...a.steps, text] } : a)); };
    const ctxSearch = (from.q || (/\b(my|this|here|our|nearby|near me)\b/i.test(q) && (from.sel.length || from.focus))) && !deep ? serializeSearch(from) : {};
    askQuestion(q, ctxSearch, ctl.signal, deep, onStep, turnstile, turnstile ? "retry" : via, builtIns.map((b) => b.words))
      .then((a) => {
        if (ctl.signal.aborted) return;
        if (a.refusal === "not_data") removeRecent(q.trim().replace(/\s+/g, " "));
        const chosen = a.fit !== undefined ? builtIns[a.fit] : a.how.route === "fallback" && !a.refusal ? builtIns.find((b) => b.ok) : undefined;
        if (chosen) { askFor.current = undefined; setAsk(null); chosen.show(); return; }
        void loadPool(ctl.signal).then((p) => { if (p) setPool(p); });
        const measKey = (x: ViewSearch["query"]) => JSON.stringify(x?.measures ?? null);
        if (kept && (a.refusal || a.how.route === "fallback" || measKey(((v) => v.query ?? queryOf(v))(parseSearch(a.search))) !== measKey(from.query ?? queryOf(from)))) {
          askFor.current = undefined;
          setAsk(null);
          return;
        }
        askedRef.current = { q, how: a.how };
        if (Object.keys(a.search).length) {
          const next = parseSearch(a.search);
          navUrl({ ...restoreSearch(a.search), q }, { push: false, fresh: true });
          const f = parseFocus(next.focus, places);
          const tr = next.sel[0]?.startsWith("tract:") ? places?.tract[next.sel[0].slice(6)] : undefined;
          const both = next.sel.length > 1 && places ? next.sel.map((x) => {
            const [kind, id] = x.split(":") as [string, string];
            const n = kind === "nta" ? places.nta[id] : undefined, t = kind === "tract" ? places.tract[id] : undefined;
            return n ? ([n[2], n[3]] as const) : t ? ([t[3], t[4]] as const) : kind === "zip" ? places.zip?.[id] : undefined;
          }).filter((x): x is readonly [number, number] => !!x) : [];
          if (f?.bbox && !next.rank) stage.current?.fitBox(f.bbox);
          else if (both.length > 1) {
            const xs = both.map((x) => x[0]), ys = both.map((x) => x[1]);
            stage.current?.fitBox([Math.min(...xs) - 0.03, Math.min(...ys) - 0.025, Math.max(...xs) + 0.03, Math.max(...ys) + 0.025]);
          } else if (tr) stage.current?.fly([tr[3], tr[4]], 13.3, "place");
        }
        if ((a.refusal || a.how.route === "fallback") && a.refusal !== "private_person" && !deep) {
          void Promise.all([import("../../lib/askShapes"), import("../../lib/parse"), import("../../lib/namedPlaces")]).then(async ([{ closestShape, isShape }, { parseQuestion, trailingPlace }, names]) => {
            if (ctl.signal.aborted) return;
            const askedP = parseQuestion(q, places).place;
            const shown = from.sel.length === 1 ? parseFocus(from.sel[0], places) : parseFocus(from.focus, places);
            const area = (p?: { kind: string; name: string }) => (p && (p.kind === "nta" || p.kind === "borough") ? p.name : undefined);
            const tail = places ? trailingPlace(q) : undefined;
            const index = places ? await names.loadNames(boot).catch(() => undefined) : undefined;
            const whole = q.replace(/[?.!\s]+$/, "");
            const found = index ? (tail ? names.findLeading(tail.name, index) : undefined) ?? names.namedPlaceOf(q, index) ?? (whole.split(/\s+/).length <= 4 ? names.findLeading(whole, index) : undefined) : undefined;
            const hoodName = area(askedP)?.toLowerCase();
            const lead = found && (!hoodName || (found.name.length > hoodName.length && found.name.toLowerCase().includes(hoodName))) ? found : undefined;
            const tract = lead && places ? await names.tractOfName(lead.place, boot, places).catch(() => undefined) : undefined;
            const hood = tract ? places?.nta[places?.tract[tract]?.[1] ?? ""] : undefined;
            if (ctl.signal.aborted) return;
            if (lead) stage.current?.fly([lead.place.x, lead.place.y], 14, "place");
            else if (askedP && "center" in askedP && askedP.center && (askedP.kind === "nta" || askedP.kind === "tract")) stage.current?.fly(askedP.center as [number, number], 13.3, "place");
            const place = (lead ? undefined : area(askedP)) ?? hood?.[0].replace(/\s*\(.*\)$/, "") ?? (/\b(my|this|here|our|around here|nearby)\b/i.test(q) ? area(shown) : undefined);
            const closest = a.followups.find((f) => isShape(f) && (!place || f.toLowerCase().includes(place.toLowerCase()))) ?? closestShape(q, place) ?? (place ? `everything about ${place}` : undefined);
            const done = closest && closest.toLowerCase() !== q.toLowerCase() ? { ...a, followups: [closest, ...a.followups.filter((f) => f !== closest)].slice(0, 3) } : a;
            answers.current.set(q, { status: "done", answer: done });
            setAsk({ status: "done", answer: done });
          });
          return;
        }
        answers.current.set(q, { status: "done", answer: a });
        setAsk({ status: "done", answer: a });
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return;
        const fallback = builtIns.find((b) => b.ok);
        if (fallback && !(e instanceof ChallengeError)) { askFor.current = undefined; setAsk(null); fallback.show(); return; }
        if (kept) { askFor.current = undefined; setAsk(null); }
        else if (e instanceof ChallengeError) setAsk({ status: "checking", q, deep, sitekey: e.sitekey });
        else setAsk({ status: "error", q, error: e instanceof Error ? e.message : m.app_ask_failed() });
      });
  }, [navUrl, search, places, boot, stage]);

  const following = useRef<string | null>(null);
  const runAsk = useCallback((q: string, deep = false, turnstile?: string, via: AskVia = "typed", box?: BuiltIn, aboutFlag = false) => {
    askCtl.current?.abort();
    if (turnstile) return askModel(q, deep, turnstile, via, search, false, builtInsRef.current?.q === q ? builtInsRef.current.list : []);
    if (ranksByRace(q)) {
      const ctl = (askCtl.current = new AbortController());
      askFor.current = q;
      if (search.q !== q) navUrl({ q }, { push: true, fresh: true });
      trackQuestion("parse", q);
      void import("../../lib/parse").then(({ parseQuestion }) => {
        if (ctl.signal.aborted) return;
        const named = places ? parseQuestion(q, places).place : undefined;
        const a = { ...raceRankAnswer(named && (named.kind === "nta" || named.kind === "tract") ? named.name : undefined), q };
        answers.current.set(q, { status: "done", answer: a });
        setAsk({ status: "done", answer: a });
      });
      return;
    }
    const from = search;
    const keepSimple = search.simple || guideRef.current;
    const handed0 = handing.current;
    if (search.q !== q) navUrl({ q }, { push: true, fresh: true });
    setBuilding(null);
    if (deep) return askModel(q, deep, turnstile, via, from);
    const lot = here?.ref.startsWith("bbl:") ? here.ref.slice(4) : undefined;
    const ctx = here && (aboutFlag || aboutPage(q, here, places)) ? { ...from, sel: [here.ref], focus: undefined } : from;
    const ctl = (askCtl.current = new AbortController());
    askFor.current = q;
    const onStep = (text: string) => { if (!ctl.signal.aborted) setAsk({ status: "asking", q, deep, steps: [text] }); };
    const qv = import("../../lib/queryView");
    const finding = askFlags.recipes && !askFlags.pick ? import("../../lib/questions").then((x) => x.findingAsked(q)).catch(() => false) : Promise.resolve(false);
    async function showLocal(res: { kind: "query"; query: Query } | { kind: "href"; href: string }, signal: AbortSignal = ctl.signal) {
      trackQuestion("parse", q);
      askFor.current = undefined;
      setAsk(null);
      if (res.kind === "query") {
        const { viewOfQuery } = await qv;
        if (!signal.aborted) navUrl({ ...viewOfQuery(res.query, boot.root.datasets), query: res.query, q }, { push: false, fresh: true });
      } else { sent.hold(); openPage(keepSimple ? withSimple(res.href) : res.href, handed0); }
    }
    void finding
      .then((f) => (f ? undefined : import("../../lib/askLocal")))
      .then((x) => x?.localRoute(q, { search: ctx, boot, building: building?.bbl ?? (ctx !== from ? lot : undefined), buildingName: building?.bbl ? building.label : ctx !== from && lot ? here?.label : undefined, about: !building?.bbl && ctx !== from && !!lot, routes, signal: ctl.signal, onStep }))
      .catch(() => undefined)
      .then(async (res) => {
        if (ctl.signal.aborted) return;
        const same = res?.kind === "query" && !!from.query && from.q !== q && following.current === q && JSON.stringify(serializeQuery(res.query)) === JSON.stringify(serializeQuery(from.query));
        const turn = same ? (await import("../../lib/followup")).turnOf(q.slice(q.lastIndexOf(", ") + 2))?.kind : undefined;
        if (same && turn !== "time" && turn !== "hour" && turn !== "normal") {
          const { viewOfQuery } = await qv;
          if (ctl.signal.aborted) return;
          navUrl({ ...viewOfQuery(res.query, boot.root.datasets), query: res.query, q }, { push: false, fresh: true });
          return askModel(q, deep, turnstile, via, ctx, true);
        }
        const need = res?.kind === "query" && res.query.measures.some((x) => "dataset" in x && x.dataset === "ask");
        const plain = !!res && !(await import("../../lib/askFit")).questionShaped(q);
        if (ctl.signal.aborted) return;
        if (askFlags.pick && !need && !plain) {
          const [{ describeQuery, describeHref, entityNamer, offered, overTimeOf, queryOverTime, readsBoth }, { answerFits, timeAsked }, { parseQuestion }, { addressesIn }] = await Promise.all([import("../../lib/askFits"), import("../../lib/askFit"), import("../../lib/parse"), import("../../lib/addresses")]);
          if (ctl.signal.aborted) return;
          const yearly = res?.kind === "query" && timeAsked(q) ? overTimeOf(res.query) : undefined;
          const stacked = !(res?.kind === "query" && readsBoth(res.query)) && (await import("../../lib/chainRead")).stackAsked(q);
          const loc = stacked ? undefined : (yearly ? { kind: "query" as const, query: yearly } : res);
          const read = places ? parseQuestion(q, places).patch.layers?.find((l) => l !== "boro" && l !== "rent") : undefined;
          const name = entityNamer(addressesIn(q)[0], building?.bbl ? building.label : lot ? here?.label : undefined, (id) => places?.nta[id]?.[0]);
          const list: BuiltIn[] = offered(q, [
            ...(loc && !(loc.kind === "href" && box?.words === describeHref(loc.href))
              ? [{ words: loc.kind === "query" ? describeQuery(loc.query, name) : describeHref(loc.href), ok: loc.kind === "query" ? answerFits(q, loc.query, read) : !timeAsked(q), overTime: loc.kind === "query" && queryOverTime(loc.query), show: () => void showLocal(loc, askCtl.current?.signal) }]
              : []),
            ...(box ? [box] : []),
          ]);
          builtInsRef.current = { q, list };
          if (list.length || res) return askModel(q, deep, turnstile, via, ctx, false, list);
        }
        if (!res) {
          if (await addressFallback(q, ctl.signal).catch(() => false)) return;
          if (!ctl.signal.aborted) askModel(q, deep, turnstile, via, ctx);
          return;
        }
        await showLocal(res);
      });
  }, [navUrl, search, building, here, askModel, routes, addressFallback, boot, places, askFlags, guideRef, handing, sent]);

  useEffect(() => {
    if (search.q === askFor.current) return;
    askCtl.current?.abort();
    const again = search.q ? answers.current.get(search.q) : undefined;
    askFor.current = again ? search.q : undefined;
    setAsk(again ?? null);
  }, [search.q]);
  useEffect(() => { if (building && search.q !== (building.q ?? building.label)) setBuilding(null); }, [search.q, building]);

  const selName = sel?.kind === "tract" && places?.tract[sel.id] ? `${places.tract[sel.id]![0].replace("Census tract", "Tract")}, ${places.nta[places.tract[sel.id]![1]]?.[0] ?? ""}` : undefined;
  const askValues = useMemo(() => (ask?.status === "done" && r ? slotValues({ search, r, fr, ev: evFrame, working: evWorking, placeName: focus?.name ?? selName, places, join: joined, ...(rankPer && ranked ? { rate: { per: rankPer, rows: ranked } } : {}) }) : {}),
    [ask, r, fr, evFrame, evWorking, focus?.name, selName, places, search, joined, rankPer, ranked]);
  const answer = ask?.status === "done" ? ask.answer : undefined;
  const askLayout = answer ? layoutOf(answer) : undefined;
  const evSrc = askLayout === "trend" ? evFrame?.src : undefined;
  const evTrend = useAsync(evSrc ? async () => { const [ids, cube] = await Promise.all([loadIds(evSrc.ids), loadCube(evSrc.series)]); return yearlyTotals(cube, ids, evWorking, evSrc.scale, NO_VALUE); } : null, [evSrc?.series, evWorking]).data;

  const selKey = search.sel.join();
  const compareSets = useMemo(() => {
    if (askLayout !== "compare" || !places || !r) return undefined;
    const lvl = evFrame?.level ?? r.info.level;
    return search.sel.map(parseSel).filter((x) => !!x && x.kind !== "nycha").map((x) => {
      const { kind, id } = x!;
      const name = kind === "borough" ? parseFocus(`borough:${id}`, places)?.name ?? id : areaName(places, id).name;
      if (kind === lvl) return { id, name, ids: new Set([id]) };
      const tracts = kind === "tract" ? new Set([id]) : kind === "nta" || kind === "borough" ? tractsIn({ kind, id }, places) : undefined;
      return { id, name, ids: withinAt(lvl as "tract" | "nta" | "zip", tracts, places) ?? new Set<string>() };
    });
  }, [askLayout, places, r?.info.level, evFrame?.level, selKey]);

  const nychaGroups = useMemo(() => {
    if (join && joined && join.cmp !== "vs") {
      const ids = (primarySeries?.ids ?? []).filter((id) => !joined.lit.has(id) && (!inside || joined.level !== "tract" || inside.has(id)));
      const l = whereLabel(join, second?.label ?? joinName);
      return [{ label: m.app_group_lit({ areas: upperFirst(areaWords(joined.level).many()), where: l }), ids: joined.lit }, { label: areaWords(joined.level).everyOther(), ids: new Set(ids) }];
    }
    if (!measure || !setFile || !fr) return undefined;
    if (measure.rel === "compare") return [{ label: m.app_group_near_nycha(), ids: tractsFor(setFile, "around", fr.ids) }, { label: m.app_group_away_nycha(), ids: tractsFor(setFile, "outside", fr.ids) }];
    if (!stepTracts) return undefined;
    const lit = measure.rel === "inside" ? m.app_group_inside_nycha() : measure.rel === "outside" ? m.app_group_away_nycha() : m.app_group_near_nycha();
    return [{ label: lit, ids: stepTracts }, { label: m.app_every_other_tract(), ids: new Set(fr.ids.filter((id) => !stepTracts.has(id))) }];
  }, [measure?.rel, setFile, fr, stepTracts, join?.cmp, joined, primarySeries, second?.label, joinName, inside]);

  const borough = useMemo(() => boroughOf(focus, places), [focus?.id, places]);
  const askBody0 = useMemo(() => (answer && askLayout && r
    ? bodyData(askLayout, { search, r, fr, ev: evFrame, working: evWorking, placeName: focus?.name ?? selName, places, ranked, rankApart, rankPer, groups: nychaGroups, borough, trend: evTrend, rentTrend: focusTrend, compare: compareSets, join: joined && primarySeries && second ? { pairs: joined.pairs, rho: joined.rho, level: joined.level, a: primarySeries, b: second } : undefined })
    : undefined), [answer, askLayout, r, fr, evFrame, evWorking, focus?.name, selName, places, ranked, rankApart, rankPer, nychaGroups, borough, joined, primarySeries, second, evTrend, focusTrend, compareSets, search]);
  const peopleMix = useMemo(() => peopleMixFor(answer?.q), [peopleMixFor, answer?.q]);
  const askBody = useMemo(() => (askBody0?.kind === "podium" && peopleMix ? { ...askBody0, mix: peopleMix } : askBody0), [askBody0, peopleMix]);
  const askNext = useMemo((): Next[] => {
    if (!answer) return [];
    if (askLayout === "closest")
      return answer.followups.map((f) => { const id = suggestedLayer(f, LAYER_INFO); return id ? { kind: "view" as const, label: f, patch: { layers: [id, "boro"], cat: undefined, rank: undefined, steps: [] } } : { kind: "ask" as const, label: f }; });
    return [...nextViews(search, { placeName: focus?.name, focus, ev: evFrame }).map((v) => ({ kind: "view" as const, ...v })), ...modelFollowups(answer).map((f) => ({ kind: "ask" as const, label: f }))].slice(0, 4);
  }, [answer, askLayout, search, focus, evFrame]);

  // Follow-up thread persisted for the tab's session.
  const [trail, setTrail] = useState<Asked[]>([]);
  useEffect(() => {
    const kept = readTrail(search.q);
    if (kept.length) { following.current = search.q ?? null; setTrail(kept); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      if (trail.length && search.q) sessionStorage.setItem(TRAIL_KEY, JSON.stringify({ at: search.q, trail }));
      else sessionStorage.removeItem(TRAIL_KEY);
    } catch { /* storage off */ }
  }, [trail, search.q]);
  useEffect(() => {
    if (!search.q) return;
    const back = trail.findIndex((x) => x.search.q === search.q);
    if (back >= 0) setTrail(trail.slice(0, back));
    else if (following.current !== search.q) setTrail([]);
    if (following.current !== search.q) following.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.q]);

  const [about, setAbout] = useState<string | undefined>(undefined);
  const aboutAt = focus?.name ?? answerAt?.name;
  useEffect(() => {
    let live = true;
    if (!search.q) { setAbout(undefined); return; }
    void import("../../lib/followup").then(({ comparedOf, placeOf }) => {
      if (live) setAbout(comparedOf(search.q!, places) ?? placeOf(search.q!, places) ?? aboutAt);
    });
    return () => { live = false; };
  }, [search.q, places, aboutAt]);

  const followUp = useCallback(async (text: string) => {
    if (!search.q) return;
    const [{ followUp: read }, { readerFor }] = await Promise.all([import("../../lib/followup"), import("../search/route")]);
    const reader = await readerFor({ boot, places }).catch(() => undefined);
    const f = read(await readerWords(text, getLocale()), { q: search.q, place: about, query: search.query ?? queryOf(search), read: reader }, places);
    if (f.say !== undefined) { dispatchEvent(new CustomEvent(RUN_EVENT, { detail: text })); return; }
    const said = ask?.status === "done" && ask.answer.headline ? fillHeadline(ask.answer.headline, askValues) : undefined;
    const was = typedAs(search.q)?.typed;
    setTrail((tr) => [...tr, { q: search.q!, ...(was ? { typed: was } : {}), ...(said ? { said } : {}), search }]);
    keepTyped(f.q, text, was ?? search.q);
    following.current = f.q;
    track("followup", "typed", answer?.how.qid);
    dispatchEvent(new CustomEvent(RUN_EVENT, { detail: f.q }));
  }, [search, about, places, ask, askValues, boot, answer?.how.qid]);

  const openAsked = useCallback((i: number) => {
    const it = trail[i];
    if (!it) return;
    following.current = it.search.q ?? null;
    setTrail(trail.slice(0, i));
    nav(it.search, { push: true, fresh: true });
  }, [trail, nav]);

  const barFollow = useCallback(async (text: string) => {
    if (!search.q || search.chain) return false;
    const [{ followUp: read, barTurn }, { readerFor }] = await Promise.all([import("../../lib/followup"), import("../search/route")]);
    const reader = await readerFor({ boot, places }).catch(() => undefined);
    const words = await readerWords(text, getLocale());
    if (!barTurn(words, read(words, { q: search.q, place: about, query: search.query ?? queryOf(search), read: reader }, places))) return false;
    void followUp(text);
    return true;
  }, [search, about, places, boot, followUp]);

  const onView = useCallback((v: { label: string; patch: Partial<ViewSearch> }) => {
    if (!answer) return;
    track("followup", "view", answer.how.qid);
    const local = localAnswer(answer, v.label, { ...search, ...v.patch });
    const a = { ...local, how: { ...local.how, ...(answer.how.qid ? { qid: answer.how.qid } : {}) } };
    askedRef.current = { q: a.q, how: a.how };
    askFor.current = a.q;
    answers.current.set(a.q, { status: "done", answer: a });
    nav({ ...v.patch, q: a.q }, { push: true });
    setAsk({ status: "done", answer: a });
  }, [answer, search, nav]);

  return {
    ask, setAsk, askFor, askCtl, answer, askLayout, askValues, askBody, askNext, pool, peopleMix,
    building, resetAsk, landAddress, runAsk, onView, trail, openAsked, barFollow,
  };
}
