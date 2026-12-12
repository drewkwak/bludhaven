// /b/{BBL}: one tax lot dossier — glance tabs, stage (Plan/3D/Sunlight/Then), and monthly event strip.
import * as stylex from "@stylexjs/stylex";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { SlideGroup } from "@bludhaven/ui";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { count, moeUsd, pct, usd } from "@bludhaven/schema/format";
import { BUILDING_LANES, formatBbl, laneSum, monthIndex, monthOf, RODENT_ACTIVE, unpack } from "@bludhaven/schema/building";
import { footCellKey, footCellOf, footXY } from "@bludhaven/schema/footprints";
import { walkMinutes } from "../../lib/subway";
import { BackButton } from "../shell/BackButton";
import { Share } from "../share/Share";
import { askedOnLot, cleanAsked } from "../../lib/asked";
import { askedOnBlock, askedTitle, sameAddress } from "../../lib/askedName";
import { themedSrc, useThemePick } from "../../lib/theme";
import { pubJson } from "../../lib/pub";
import { localHref } from "../../lib/i18n";
import { AERIAL_NOW, AERIAL_YEARS, taxPhotoLinks } from "../../lib/aerial";
import { upperFirst } from "../../lib/titleCase";
import { m } from "../../paraglide/messages.js";
import { Empty, Facts, LinkList, pageStyles as ps, rich, slot } from "./Page";
import { MapColumn, Panel, PhoneStage, ReportCard, Workspace, type CardRow } from "./stage/Workspace";
import { Worth } from "./stage/Worth";
import { PanMap } from "./stage/PanMap";
import { ZOOM_STEP } from "./stage/panView";
import { EventStrip, type StripLane } from "./EventStrip";
import { BetterNearby, GlanceTabs, HeadlineList, LifeOfBuilding, Stabilized, SunRow } from "./BuildingCards";
import { RentBand } from "./RentBand";
import { Standing } from "./Standing";
import { plainCount, plainLane } from "./plainLanes";
import { buildingClass, buildingWord, kindArticle, landUse, laneGroup, listOf, monthLong, monthShort, NY_DATE, prettyAddress, prettyOwner, rentChange, sideWord, usdShort } from "./format";
import type { BuildingView } from "./types";
import { buildingTitle, headerNames, lotName, tractLabel } from "./meta";
import { lastBedbug, openCounts, partialSale, rodents, sales, STAB_STALE_YEARS, stabilized, stabShown, type openViolations, youngPeak } from "./card";
import { saleWatch } from "./afterSale";
import { classWords, whereWords } from "./openviol";
import { keyText, landlordName, looksLikeAddress, networkTitle, sameOwner } from "../owners/words";
import { landlordSub, networkRecordText } from "./networkRecord";
import { acrossWords, daylightHours, floorWords, lossWords, nyMinuteNow, planLoss, sunDays, sunVerdict, telling, winterSunLine, type SunKey } from "./stage/hologram/days";
import type { DaySummary, SunBrief } from "./stage/hologram/sunwork";
import { briefOf } from "./stage/hologram/lotsun";
import { busiestHref } from "./links";
import { firstGroup, glanceGroups, type GroupKey } from "./glance";
import { pickHeadlines, sunHeadline, withSun } from "./headlineSun";
import { DonateCard, DonateNudge } from "../money/Ask";
import { useMoney } from "../money/useMoney";
import { trackArea } from "../analytics/lazy";
import { useEscape } from "../shell/useEscape";

const START = monthIndex(2010, 1), FT = 0.3048, PHONE_Q = "(max-width: 899.98px)";
const Hologram = lazy(() => import("./stage/hologram/Hologram"));
const SunPanel = lazy(() => import("./stage/hologram/SunPanel"));
const ThenView = lazy(() => import("./stage/ThenView"));
const LaneFocus = lazy(() => import("./LaneFocus"));
const SaleWatch = lazy(() => import("./SaleWatch"));
const Utilities = lazy(() => import("./Utilities").then((x) => ({ default: x.Utilities })));
const InsuranceLine = lazy(() => import("../money/Insurance").then((x) => ({ default: x.InsuranceLine })));
const SubwayPanel = lazy(() => import("../subway/SubwayPanel"));
const StreetCleaning = lazy(() => import("../park/StreetCleaning"));
const RestroomLine = lazy(() => import("../restrooms/RestroomLine"));
const BizHere = lazy(() => import("../business/BizHere"));

const lotsText = (n: number) => m.bld_lots({ count: n, n: count(n) });
const homesText = (n: number) => m.bld_homes({ count: n, n: count(n) });
const plainAddress = (a: string) => a.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

export function BuildingPage({ v, asked, simple = false }: { v: BuildingView; asked?: string; simple?: boolean }) {
  const { lot, place, meta } = v;
  const sun = useSun(v.sun), money = useMoney();
  const [phone, setPhone] = useState<boolean | null>(null), [mark, setMark] = useState<string | null>(null);
  useEffect(() => {
    const q = matchMedia(PHONE_Q), f = () => setPhone(q.matches);
    f(); q.addEventListener("change", f);
    return () => q.removeEventListener("change", f);
  }, []);
  useEffect(() => { if (place.nta) trackArea(place.nta); }, [place.nta]);

  const end = Math.max(...meta.lanes.map((l) => l.last ?? 0), START + 12);
  const lanes = useMemo<StripLane[]>(() => BUILDING_LANES.map((l) => {
    const got = meta.lanes.find((x) => x.key === l.key), packed = lot.e[l.key], cells = unpack(packed);
    let strong: Map<number, number> | undefined;
    if (l.key === "hpdviol" && lot.e["hpdviol:C"]) strong = unpack(lot.e["hpdviol:C"]);
    if (l.key === "rodent") {
      strong = new Map();
      for (const k of RODENT_ACTIVE) for (const [p, n] of unpack(lot.e[k])) strong.set(p, (strong.get(p) ?? 0) + n);
      if (!strong.size) strong = undefined;
    }
    return {
      key: l.key, label: plainLane(l.key, l.label), title: m.bld_lane_title({ plain: plainLane(l.key, l.label), label: l.label }),
      group: laneGroup(l.group), cells, ...(strong ? { strong } : {}),
      from: got ? Math.max(START, got.first ?? START) : null,
      recent: got ? laneSum(packed, end - 11, end) : null, total: got ? laneSum(packed, START, end) : null,
      ...(got ? {} : { note: m.bld_not_loaded() }),
    };
  }), [lot, meta, end]);

  const [focus, setFocus] = useState<{ key: string; c: boolean } | null>(null);
  useEffect(() => {
    const read = () => {
      const hit = /^#lane-([a-z0-9]+)(-c)?$/i.exec(location.hash);
      const key = hit && lanes.some((l) => l.key === hit[1] && !l.note) ? hit[1]! : null;
      setFocus(key ? { key, c: !!hit![2] && key === "hpdviol" } : null);
      if (key) document.getElementById("strip")?.scrollIntoView({ block: "start" });
    };
    read(); addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, [lanes]);

  const listedAs = buildingTitle(v), typed = typedTitle(cleanAsked(asked), v);
  const { title, under } = headerNames(lotName(v.status), typed, listedAs);
  const shown = [title, typed ?? "", listedAs, prettyAddress(lot.a) ?? ""].map((x) => x.toLowerCase());
  const also = [...new Set((lot.aka ?? []).map((a) => prettyAddress(a) ?? a))].filter((a) => !shown.some((x) => x.startsWith(a.toLowerCase()))).slice(0, 3);
  const ticks: [number, string][] = [];
  for (let y = 2010; monthIndex(y, 1) <= end; y += 2) ticks.push([monthIndex(y, 1), String(y)]);
  const recent = lanes.filter((l) => l.recent).sort((a, b) => b.recent! - a.recent!);
  const hazardous = laneSum(lot.e["hpdviol:C"], end - 11, end), kind = buildingClass(lot.c);
  const notLoaded = lanes.filter((l) => l.note).map((l) => l.label);
  const has = (k: string) => !!meta.measures?.some((x) => x.key === k), openMeta = meta.measures?.find((x) => x.key === "hpdviol.open");
  const open = openCounts(lot, v.openViol?.open), bed = lastBedbug(lot), rat = rodents(lot, end - 35, end);
  const sold = sales(lot), stab = stabilized(lot), watch = saleWatch(lot, end);

  const kindW = kind ?? buildingWord();
  const ownerDot = !!lot.o && !v.network && !(v.owner && v.owner.n > 1) && prettyOwner(lot.o).endsWith(".");
  const aboutLot = !(kind || lot.y || lot.u != null) ? null : (() => {
    const owner = !lot.o ? "" : v.network ? m.bld_lede_owner_network({ owner: slot(1), lots: lotsText(v.network.n) })
      : v.owner && v.owner.n > 1 ? m.bld_lede_owner_more({ owner: slot(1), count: v.owner.n - 1, n: count(v.owner.n - 1) }) : m.bld_lede_owner({ owner: slot(1) });
    const text = upperFirst(m.bld_lede_lot({
      kind: lot.y ? m.bld_lede_built({ year: lot.y, article: kindArticle(kindW), kind: kindW }) : m.bld_lede_kind({ article: kindArticle(kindW), kind: kindW }),
      homes: lot.u ? m.bld_lede_homes({ count: lot.u, n: slot(0) }) : "", floors: lot.f ? m.bld_lede_floors({ count: lot.f, n: lot.f }) : "", owner,
    }));
    return rich(ownerDot ? text.replace(/\.$/, "") : text, <b {...stylex.props(ps.b)}>{count(lot.u ?? 0)}</b>, lot.o ? <b {...stylex.props(ps.b)}>{prettyOwner(lot.o)}</b> : null);
  })();
  const top3 = recent.slice(0, 3);
  const lede = (
    <>
      {aboutLot ? <>{aboutLot} </> : null}
      {recent.length ? rich(m.bld_lede_recent({
        month: monthLong(end),
        list: listOf(top3.map((l, i) => (l.key === "hpdviol" && hazardous ? m.bld_lede_item_hazard : m.bld_lede_item)({ n: slot(i), what: plainCount(l.key, l.label, l.recent!), hazard: count(hazardous) }))),
        more: recent.length > 3 ? m.bld_lede_kinds({ n: recent.length }) : "",
      }), ...top3.map((l) => <b {...stylex.props(ps.b)}>{count(l.recent!)}</b>)) : m.bld_lede_none({ month: monthLong(end) })}
    </>
  );

  const rentPts = v.rent?.points.filter((p) => p.v != null) ?? [], latest = rentPts.at(-1);
  const base = rentPts.find((p) => p.year === 2010) ?? rentPts.find((p) => p.year === 2014) ?? rentPts.find((p) => p.year >= 2010);
  const ch = latest && base && base !== latest ? rentChange(base, latest) : null;
  const kindLine = upperFirst([kind ?? landUse(lot.lu) ?? upperFirst(buildingWord()), lot.u != null ? homesText(lot.u) : null].filter(Boolean).join(", "));
  const facts: [string, React.ReactNode][] = [
    [m.bld_fact_built(), lot.y ?? "–"], [m.bld_fact_floors(), lot.f ?? "–"], [m.bld_fact_class(), lot.c ?? "–"],
    [m.bld_fact_homes(), lot.u != null ? count(lot.u) : "–"], [m.bld_fact_units(), lot.ut != null ? count(lot.ut) : "–"],
    [m.bld_fact_zip(), lot.z ? <a href={localHref(`/z/${lot.z}`)} {...stylex.props(ps.a)}>{lot.z}</a> : "–"],
  ];
  const marks = has("sales.usd") ? sold.filter((x) => x.m >= START).map((x) => ({ at: x.m, label: x.usd != null && !partialSale(x.usd, lot.u) ? usdShort(x.usd) : m.bld_mark_deed() })) : undefined;
  const nycha = (v.home?.pool ?? []).find((h) => h.key === "kind" && h.tag === "public housing");
  const basePool = (v.home?.pool ?? []).filter((h) => !(h.key === "kind" && h.tag === "public housing"));
  const b = sun.brief, sunLine = b && b.hours.length ? winterSunLine(b) : null;
  const litHeadline = !sunLine && b && b.hours.length ? sunHeadline(v.bbl, { top: b.hours.at(-1)!, ground: b.hours[0]!, up: b.up, buildings: b.buildings }) : null;
  const reportItems = sunLine ? pickHeadlines(basePool) : withSun(pickHeadlines(basePool), litHeadline);
  const pool = litHeadline ? [...basePool, litHeadline] : basePool;
  const card = reportCard({ v, open, openLoaded: !!openMeta, bed, rat, sold, stab, salesLoaded: has("sales.usd") });
  const trail = [
    { label: place.borough },
    ...(place.nta ? [{ href: `/n/${place.nta}`, label: place.ntaName ?? place.nta }] : []),
    ...(place.tract ? [{ href: `/t/${place.tract}`, label: place.tractName ? tractLabel(place.tractName) : place.tract }] : []),
    { label: title },
  ];
  const stage = <StreetStage v={v} title={title} sun={sun} mark={mark} />;
  const sunPanel = sun.mode === "sun" ? (
    <Suspense fallback={null}>
      <SunPanel days={sun.days} chosen={sun.key} onDay={sun.setKey} minute={sun.minute} onMinute={sun.setMinute} d={sun.d} planned={v.planned ?? []} plans={sun.plans} onPlans={sun.setPlans} />
    </Suspense>
  ) : null;

  if (simple)
    return (
      <Workspace trail={trail} rightLabel={m.bld_connected_records()} layout="simple" right={null}
        left={
          <>
            <nav aria-label={m.bld_this_answer()} {...stylex.props(s.simpleBar)}>
              <BackButton />
              <a href={localHref("/")} {...stylex.props(s.simpleLink)}>{m.bld_new_question()}</a>
              <a href={localHref(`/b/${v.bbl}${asked ? `?${new URLSearchParams({ a: asked })}` : ""}`)} {...stylex.props(s.simpleLink)}>{m.bld_everything()}</a>
            </nav>
            <header {...stylex.props(s.hd)}>
              <h1 {...stylex.props(s.h1)}>{title}</h1>
              {under ? <div {...stylex.props(s.where)}>{under}</div> : null}
              <div {...stylex.props(s.where)}>{place.ntaName ? `${place.ntaName}, ` : ""}{place.borough}{lot.z ? ` ${lot.z}` : ""}</div>
            </header>
            <Sunlight v={v} sun={sun} />
          </>
        }
        mid={<MapColumn stage={stage}>{sunPanel}</MapColumn>}
      />
    );

  const station = v.subway ? { name: v.subway.home.c.n, routes: v.subway.home.c.r, m: v.subway.home.m } : v.home?.basics.station;
  const calls311 = lanes.find((l) => l.key === "311")?.recent ?? 0;
  const glanceStab = stab?.last.units && v.housing !== "public" && v.housing !== "none" && stab.last.year >= monthOf(end).year - STAB_STALE_YEARS ? stabShown(stab.last.units, lot.u ?? null) : 0;
  const bizRows = v.businesses?.rows;
  const all = glanceGroups(pool, {
    building: [lot.y ? m.bld_glance_built({ year: lot.y }) : null, lot.f ? m.bld_floors({ count: lot.f, n: lot.f }) : null, lot.u ? homesText(lot.u) : null].filter(Boolean).join(" · ") || null,
    pests: !rat.n ? null : rat.rats ? m.bld_glance_rats_found({ r: count(rat.rats), n: count(rat.n) }) : m.bld_glance_no_rats({ count: rat.n, n: count(rat.n) }),
    rent: glanceStab ? m.bld_glance_stab({ count: glanceStab, n: count(glanceStab) }) : latest && v.housing === "rental" ? m.bld_glance_area_rent({ usd: usd(latest.v!) }) : null,
    landlord: v.network ? m.bld_glance_network({ buildings: count(v.network.n), homes: count(v.network.units) }) : lot.o ? prettyOwner(lot.o) : null,
    transit: station ? (station.routes ? m.bld_walk_to_routes({ min: walkMinutes(station.m), station: station.name, routes: station.routes }) : m.bld_walk_to({ min: walkMinutes(station.m), station: station.name })) : null,
    street: [v.asp?.blocks.length ? m.bld_glance_cleaning() : null, calls311 ? m.bld_glance_311({ count: calls311, n: count(calls311) }) : null].filter(Boolean).join(" · ") || null,
    biz: !bizRows?.[0] ? null : bizRows.length > 1 ? m.bld_glance_biz_more({ name: bizRows[0].name, n: count(bizRows.length - 1) }) : bizRows[0].name,
  });
  const groups = all.filter((g) => !(g.key === "rent" && lot.u === 0 && !g.items.length));
  const inGroup = (k: GroupKey) => all.find((g) => g.key === k)!.items;
  const school = v.home?.basics.school;
  const panels: Record<GroupKey, React.ReactNode> = {
    building: (
      <>
        <HeadlineList items={inGroup("building")} />
        {v.openViol?.worst.length ? <StillOpen o={v.openViol} total={open.all} /> : null}
        <ReportCard title={m.bld_card_title()} aside={m.bld_card_aside()} rows={card} id="card" />
        <p {...stylex.props(s.lede)}>{lede}</p>
        <Sunlight v={v} sun={sun} />
        <ThenBox v={v} sun={sun} />
        {school ? <div {...stylex.props(s.pad)}><Facts single rows={[[m.bld_school(), <>{school.name}{school.above == null ? null : <span {...stylex.props(ps.dim)}> · {school.above ? m.bld_school_above() : m.bld_school_below()}</span>}</>]]} /></div> : null}
        {v.utilities ? <Suspense fallback={null}><Utilities {...v.utilities} /></Suspense> : null}
        {v.home?.better?.list.length ? <div {...stylex.props(s.pad)}><BetterNearby better={v.home.better} /></div> : null}
        <Worth w={v.worthLot} id="worth-lot" name={m.bld_this_building()} lead={m.bld_worth_lot_lead()} />
        <Worth w={v.worth} name={place.tractName ? tractLabel(place.tractName) : m.bld_this_tract()} lead={m.bld_worth_tract_lead()} />
        <div {...stylex.props(s.actions)}>{place.tract ? <a href={localHref(`/?sel=tract:${place.tract}`)} {...stylex.props(ps.action)}>{m.bld_open_tract()}</a> : null}</div>
        <dl {...stylex.props(s.facts)} aria-label={m.bld_facts_label()} id="facts">
          {facts.map(([k, x]) => <div key={k}><dt {...stylex.props(s.fk)}>{k}</dt><dd {...stylex.props(s.fv)}>{x}</dd></div>)}
        </dl>
        <p {...stylex.props(s.factsCap)}>
          {meta.plutoAsOf ? m.bld_facts_source_date({ date: NY_DATE(meta.plutoAsOf) }) : m.bld_facts_source()}
          {kind || lot.lu ? ` ${[kind && lot.c ? m.bld_facts_class({ c: lot.c, kind: kind.toLowerCase() }) : kind, landUse(lot.lu)].filter(Boolean).join("; ")}.` : ""}
          {openMeta ? ` ${openMeta.asOf ? m.bld_facts_open_date({ date: NY_DATE(openMeta.asOf) }) : m.bld_facts_open()}` : ""}
          {meta.lanes.some((l) => l.key === "bedbug") ? ` ${m.bld_facts_bedbug()}` : ""}
          {meta.lanes.some((l) => l.key === "rodent") ? ` ${m.bld_facts_rodent()}` : ""}
        </p>
        <Panel title={m.bld_inside()} id="inside">
          <LinkList rows={[
            ...(place.tract ? [{ href: `/t/${place.tract}`, label: place.tractName ? tractLabel(place.tractName) : place.tract, sub: m.bld_sub_tract() }] : []),
            ...(place.nta ? [{ href: `/n/${place.nta}`, label: place.ntaName ?? place.nta, sub: m.bld_sub_nta() }] : []),
            ...(lot.z ? [{ href: `/z/${lot.z}`, label: m.bld_zip_label({ zip: lot.z }) }] : []),
          ]} />
        </Panel>
        <Panel title={m.bld_data()} id="data" caption={m.bld_data_caption({ date: NY_DATE(meta.refreshed) })}>
          <Facts single rows={[[m.bld_data_lots(), count(meta.lots)], [m.bld_data_types(), m.bld_n_of({ a: meta.lanes.length, b: BUILDING_LANES.length })]]} />
        </Panel>
      </>
    ),
    pests: (
      <>
        <HeadlineList items={inGroup("pests")} />
        {inGroup("pests").length ? null : rat.rats ? <Empty>{m.bld_glance_rats_found({ r: count(rat.rats), n: count(rat.n) })}</Empty> : <Empty>{m.bld_pests_empty()}</Empty>}
        {money.insurance ? <Suspense fallback={null}><InsuranceLine items={reportItems} /></Suspense> : null}
      </>
    ),
    rent: (
      <>
        <HeadlineList items={inGroup("rent")} />
        {v.rent && latest ? (
          <Panel title={m.bld_rent_title()} aside={m.bld_dollars({ year: v.rent.baseYear ?? "" })} id="rent"
            caption={<>{m.bld_rent_cap_median({ tract: place.tractName ? tractLabel(place.tractName, true) : m.bld_this_tract_lower() })} {m.bld_rent_cap_band()} {m.bld_rent_cap_points()} {v.rent.stand?.amount ? `${m.bld_rent_cap_below({ n: count(v.rent.stand.amount.of) })} ` : null}{m.bld_source({ source: v.rent.source })}</>}>
            <p {...stylex.props(s.rentLede)}>
              {rich((ch ? (ch.clear ? m.bld_rent_lede_clear : m.bld_rent_lede_unclear) : m.bld_rent_lede)({
                amount: slot(0), moe: latest.m != null ? ` (${moeUsd(latest.m, latest.v!)})` : "", period: latest.period,
                pct: ch?.clear ? slot(1) : ch ? pct(ch.pct) : "", base: base?.period ?? "",
              }), <b {...stylex.props(ps.b)}>{latest.top ? m.bld_or_more({ v: usd(latest.v!, latest.m) }) : usd(latest.v!, latest.m)}</b>, ch ? <b {...stylex.props(ps.b)}>{pct(ch.pct)}</b> : null)}
            </p>
            <RentBand rent={v.rent} label={m.bld_this_tract()} />
            {v.rent.stand ? <div {...stylex.props(s.stand)}><Standing stand={v.rent.stand} period={latest.period} of={m.bld_tracts()} name={m.bld_this_tract()} /></div> : null}
          </Panel>
        ) : null}
        {stab ? (
          <Panel title={m.bld_stab_title()} aside={m.bld_stab_aside({ first: stab.first.year, last: stab.last.year })} id="stabilized"
            caption={<>{m.bld_stab_cap_means()} {m.bld_stab_cap_units()} {m.bld_sources({ sources: meta.rentstab?.sources.join("; ") ?? m.bld_stab_cap_dof() })}</>}>
            <Stabilized years={stab.years} homes={lot.u} />
            <p {...stylex.props(s.more)}><a href={localHref("/rent-stabilized#sure")} {...stylex.props(ps.a)}>{m.bld_stab_how()}</a></p>
          </Panel>
        ) : null}
      </>
    ),
    landlord: (
      <>
        <HeadlineList items={inGroup("landlord")} />
        {watch ? <Suspense fallback={null}><SaleWatch w={watch} /></Suspense> : null}
        {v.network ? (
          <Panel title={m.bld_network()} aside={lotsText(v.network.n)} id="network" caption={m.bld_network_cap()}>
            {v.network.record ? <p {...stylex.props(s.more)}>{networkRecordText(v.network.record)}</p> : null}
            <LinkList rows={v.network.lots.slice(0, 8).map(([x, a, u]) => ({ href: `/b/${x}`, label: prettyAddress(a) ?? formatBbl(x), value: u ? homesText(u) : null }))} />
            <p {...stylex.props(s.more)}><a href={localHref(`/o/${v.network.id}`)} {...stylex.props(ps.a)}>{m.bld_network_every()}</a></p>
          </Panel>
        ) : null}
        {v.network && !v.owner?.lots.length ? null : (
          <Panel title={m.bld_same_owner()} aside={v.owner ? lotsText(v.owner.n) : undefined} id="owner"
            caption={v.owner ? <>{m.bld_same_owner_cap({ n: count(v.owner.units) })} {v.network ? m.bld_same_owner_net() : m.bld_same_owner_llc()}</> : lot.oh === "small" ? m.bld_small_owner() : undefined}>
            {v.owner && v.owner.lots.length
              ? <LinkList rows={v.owner.lots.slice(0, 10).map(([x, a, u]) => ({ href: `/b/${x}`, label: prettyAddress(a) ?? formatBbl(x), value: u ? homesText(u) : null }))} />
              : <Empty>{lot.o ? m.bld_owner_no_other() : lot.oh === "small" ? m.bld_owner_not_shown() : meta.owners ? m.bld_owner_none() : m.bld_owner_not_loaded()}</Empty>}
            {v.owner && v.owner.lots.length > 10 ? <p {...stylex.props(s.more)}>{m.bld_and_more({ n: count(v.owner.n - 1 - 10) })}</p> : null}
          </Panel>
        )}
        {has("sales.usd") && sold.length ? (
          <Panel title={m.bld_sales()} aside={m.bld_sales_aside({ n: count(laneSum(lot.e.sales)) })} id="sales"
            caption={<>{m.bld_sales_cap()}{v.life ? ` ${m.bld_sales_cap_life()}` : null}</>}>
            <Facts single rows={sold.slice(0, 8).map((x) => [monthShort(x.m), x.usd != null ? <>{usd(x.usd)}{partialSale(x.usd, lot.u) ? <span {...stylex.props(ps.dim)}> · {m.bld_sale_part()}</span> : x.n > 1 ? <span {...stylex.props(ps.dim)}> · {m.bld_sales_n({ count: x.n, n: x.n })}</span> : null}</> : <span {...stylex.props(ps.dim)}>{m.bld_no_price()}</span>])} />
          </Panel>
        ) : null}
        {v.life?.events.length ? <div {...stylex.props(s.pad)}><LifeOfBuilding life={v.life} /></div> : null}
      </>
    ),
    transit: (
      <>
        <HeadlineList items={inGroup("transit")} />
        {v.subway ? <Suspense fallback={null}><SubwayPanel f={v.subway} at={lot.lon != null && lot.lat != null ? [lot.lon, lot.lat] : undefined} trip={v.trip} /></Suspense>
          : <Empty>{station ? m.bld_nearest_station({ station: station.name }) : m.bld_no_station()}</Empty>}
      </>
    ),
    street: (
      <>
        <HeadlineList items={inGroup("street")} />
        {v.asp?.blocks.length && lot.lon != null && lot.lat != null ? <Suspense fallback={null}><StreetCleaning near={v.asp} at={[lot.lon, lot.lat]} /></Suspense> : null}
        {v.restroom ? <Suspense fallback={null}><RestroomLine near={v.restroom} /></Suspense> : null}
        {v.around?.top.length ? (
          <Panel title={m.bld_around()} aside={m.bld_around_aside()} id="around" caption={m.bld_around_cap()}>
            <LinkList onMark={setMark} rows={v.around.top.map(([x, a, u, h, nAll]) => ({ href: busiestHref(x, h), mark: x, label: prettyAddress(a) ?? formatBbl(x), sub: u ? m.bld_homes_count({ count: u, n: count(u) }) : undefined, value: h ? m.bld_violations({ count: h, n: count(h) }) : m.bld_records({ count: nAll, n: count(nAll) }) }))} />
          </Panel>
        ) : null}
        {v.block?.length ? (
          <Panel title={m.bld_block()} aside={m.bld_block_aside({ n: Number(v.bbl.slice(1, 6)) })} id="block">
            <LinkList onMark={setMark} rows={v.block.map(([x, a, u]) => ({ href: `/b/${x}`, mark: x, label: prettyAddress(a) ?? formatBbl(x), value: u ? homesText(u) : null }))} />
          </Panel>
        ) : null}
      </>
    ),
    biz: v.businesses ? <Suspense fallback={null}><BizHere biz={v.businesses} /></Suspense> : null,
  };

  return (
    <Workspace trail={trail} rightLabel={m.bld_connected_records()} layout="simple" right={null}
      left={
        <>
          <div id="home-report" {...stylex.props(s.top)}>
            <header {...stylex.props(s.hd)}>
              <div {...stylex.props(s.ty)}><span>{kindLine}</span></div>
              <h1 {...stylex.props(s.h1)}>{title}</h1>
              {under ? <div {...stylex.props(s.where)}>{under}</div> : null}
              <div {...stylex.props(s.where)}>{place.ntaName ? `${place.ntaName}, ` : ""}{place.borough}{lot.z ? ` ${lot.z}` : ""}</div>
              {nycha ? (
                <div {...stylex.props(s.owner)}>
                  {nycha.href.includes("pact") ? <><b {...stylex.props(ps.b)}>{m.bld_pact()}</b> {nycha.body} </> : <><b {...stylex.props(ps.b)}>{m.bld_nycha()}</b> {m.bld_nycha_body()} </>}
                  <a href={localHref(nycha.href)} {...stylex.props(s.ownerA)}>{nycha.go}</a>
                </div>
              ) : lot.o ? (
                <div {...stylex.props(s.owner)}>
                  {v.network && !sameOwner(lot.o, v.network.name)
                    ? rich(m.bld_owner_group({ owner: slot(0), group: slot(1) }), <b {...stylex.props(ps.b)}>{prettyOwner(lot.o)}</b>,
                        <a href={localHref(`/o/${v.network.id}`)} {...stylex.props(s.ownerA)}>{m.bld_owner_group_link({ count: v.network.n, n: count(v.network.n) })}</a>)
                    : rich(m.bld_owner_record({ owner: slot(0) }), <b {...stylex.props(ps.b)}>{prettyOwner(lot.o)}</b>)}
                </div>
              ) : lot.oh === "small" ? <div {...stylex.props(s.owner)}>{m.bld_owner_small()}</div> : null}
              <div {...stylex.props(s.doRow)}>
                {(lot.u ?? 0) > 0 ? <a href={localHref(`/compare?e=lot:${v.bbl}`)} {...stylex.props(s.doBtn, s.doMain)}>{m.bld_compare()}</a> : null}
                <Share title={title} text={m.bld_share_text({ title })} label={m.bld_share()} style={s.doBtn} />
              </div>
            </header>
            {sunLine ? <div {...stylex.props(s.pad)}><SunRow line={sunLine} onSun={() => sun.open(false)} /></div> : null}
          </div>
          <GlanceTabs groups={groups} panels={panels} first={firstGroup(pool)}
            slot={<>{phone === true ? <><PhoneStage>{stage}</PhoneStage>{sunPanel}</> : phone === null ? <PhoneStage>{null}</PhoneStage> : null}<DonateCard /></>} />
          <DonateNudge path={`/b/${v.bbl}`} />
          <p {...stylex.props(s.lotLine)}>
            {also.length ? <>{m.bld_also({ list: also.join(", ") })} · </> : null}
            <span {...stylex.props(s.id)} title={m.bld_bbl_title()}>{m.bld_tax_lot({ bbl: formatBbl(v.bbl) })}</span>
          </p>
        </>
      }
      mid={
        <MapColumn stage={phone !== true ? stage : null} phoneElsewhere>
          {phone ? null : sunPanel}
          <div {...stylex.props(s.strip)} id="strip">
            {focus ? <Suspense fallback={null}><LaneFocus bbl={v.bbl} lane={lanes.find((l) => l.key === focus.key)!} c={focus.c ? unpack(lot.e["hpdviol:C"]) : null} end={end} openHere={focus.key === "hpdviol" && !!v.openViol?.worst.length} /></Suspense> : null}
            <EventStrip focus={focus?.key} laneHref={(k) => (focus?.key === k ? "#strip" : `#lane-${k}`)}
              lanes={lanes} start={START} end={end} label={m.bld_strip_label()} recentLabel={m.bld_strip_recent()} totalLabel={m.bld_strip_total()}
              unitWord="month" ticks={ticks} fmt={monthLong} {...(marks?.length ? { marks } : {})}
              caption={<>{m.bld_strip_cap_marks()} {m.bld_strip_cap_bright()}{marks?.length ? ` ${m.bld_strip_cap_sales()}` : ""}{notLoaded.length ? ` ${m.bld_strip_cap_missing({ list: notLoaded.join(", ") })}` : ""} {m.bld_strip_cap_agencies()} {m.bld_strip_cap_sources({ month: monthShort(end) })}</>} />
          </div>
        </MapColumn>
      }
    />
  );
}

function aboutHours(h: number, { unit = true, about = true }: { unit?: boolean; about?: boolean } = {}) {
  const r = Math.round(h * 2) / 2;
  if (r <= 0) return h > 0 ? m.bld_sun_under_half() : m.bld_sun_none();
  const whole = Math.floor(r), x = r % 1 ? `${whole || ""}½` : String(whole), n = r <= 1 ? 1 : r;
  if (!unit) return about ? m.bld_sun_about({ x }) : x;
  return about ? m.bld_sun_about_hours({ count: n, x }) : m.bld_sun_hours({ count: n, x });
}

function Sunlight({ v, sun }: { v: BuildingView; sun: SunState }) {
  const can = !!v.footprints && v.lot.lon != null && v.lot.lat != null, q = v.planned?.[0], b = sun.brief;
  if (!q && (!can || b === null)) return null;
  const n = b?.hours.length ?? 0, loss = b?.kept ? planLoss(b.hours, b.kept) : null;
  return (
    <section id="sunlight" aria-labelledby="sunlight-h" {...stylex.props(s.plan)}>
      <div {...stylex.props(s.planHd)}>
        <h2 id="sunlight-h" {...stylex.props(s.planH)}>{can && b !== null ? m.bld_sunlight() : m.bld_planned_nearby()}</h2>
        {can && b !== null ? <span {...stylex.props(s.planWhen)}>{m.bld_sun_shortest()}</span> : null}
      </div>
      {can && b !== null ? (
        <div {...stylex.props(s.planRow)}>
          <span aria-hidden="true" {...stylex.props(s.planMark)}>☀</span>
          <p {...stylex.props(s.planP)}>
            {b === undefined ? m.bld_sun_working() : (
              <>
                <b {...stylex.props(ps.b)}>{sunVerdict(b.hours[n - 1] ?? 0, b.hours[0] ?? 0, b.up)}</b>{" "}
                {n <= 1 ? rich(m.bld_sun_one({ h: slot(0), up: daylightHours(b.up) }), <b {...stylex.props(ps.b)}>{aboutHours(b.hours[0] ?? 0)}</b>)
                  : rich(m.bld_sun_floors({ top: slot(0), ground: slot(1), up: daylightHours(b.up) }), <b {...stylex.props(ps.b)}>{aboutHours(b.hours[n - 1]!)}</b>, <b {...stylex.props(ps.b)}>{aboutHours(b.hours[0]!, { unit: false })}</b>)}
                {(b.buildings ?? 1) > 1 ? ` ${m.bld_sun_measured({ at: acrossWords(b.buildings) })}` : ""}
                {b.summer ? ` ${n <= 1 ? m.bld_sun_summer_one({ h: aboutHours(b.summer.hours[0] ?? 0), up: daylightHours(b.summer.up) }) : m.bld_sun_summer_floors({ top: aboutHours(b.summer.hours.at(-1) ?? 0), ground: aboutHours(b.summer.hours[0] ?? 0, { unit: false, about: false }), up: daylightHours(b.summer.up) })}` : ""}
              </>
            )}{" "}
            <button type="button" onClick={() => sun.open(false)} {...stylex.props(s.planBtn)}>{m.bld_sun_see()}</button>
          </p>
        </div>
      ) : null}
      {q ? (
        <div {...stylex.props(s.planRow, can && b !== null && s.planNext)}>
          <span aria-hidden="true" {...stylex.props(s.planMark)}>▲</span>
          <p {...stylex.props(s.planP)}>
            <b {...stylex.props(ps.b)}>{(q.status === "permitted" ? m.bld_plan_permit : m.bld_plan_approved)({ stories: count(q.stories), dist: count(q.distM), side: sideWord(q.side) })}</b>
            {b?.kept ? (loss ? <> {rich(m.bld_plan_loss({ who: n > 1 ? floorWords(loss.floor) : m.bld_plan_the_building(), lost: slot(0), change: aboutHours(loss.to) !== aboutHours(loss.from) ? m.bld_plan_loss_change({ to: aboutHours(loss.to), from: aboutHours(loss.from, { about: false }) }) : "", every: loss.every ? m.bld_plan_loss_every() : "" }), <b {...stylex.props(ps.b)}>{lossWords(loss.lost)}</b>)}</> : ` ${m.bld_plan_no_loss()}`) : null}{" "}
            <span {...stylex.props(s.planWhen)}>
              {(q.address ? m.bld_plan_height_at : m.bld_plan_height)({ ft: count(Math.round(q.heightM / FT)), address: q.address ? plainAddress(q.address) : "" })}{" "}
              {(q.status === "permitted" ? m.bld_permit_issued : m.bld_plans_approved)({ date: NY_DATE(`${q.since}T12:00:00Z`) })} · {m.bld_dob_job({ job: q.job })}
            </span>
            {can && b !== null ? <> <button type="button" onClick={() => sun.open(true)} {...stylex.props(s.planBtn)}>{m.bld_plan_see()}</button></> : null}
          </p>
        </div>
      ) : null}
    </section>
  );
}

function ThenBox({ v, sun }: { v: BuildingView; sun: SunState }) {
  const air = v.lot.lon != null && v.lot.lat != null, photos = taxPhotoLinks(v.bbl);
  if (!air && !photos) return null;
  return (
    <section id="then" aria-labelledby="then-h" {...stylex.props(s.plan)}>
      <div {...stylex.props(s.planHd)}>
        <h2 id="then-h" {...stylex.props(s.planH)}>{m.bld_then_title()}</h2>
        <span {...stylex.props(s.planWhen)}>{m.bld_then_since({ year: AERIAL_YEARS[0]! })}</span>
      </div>
      {air ? (
        <div {...stylex.props(s.planRow)}>
          <span aria-hidden="true" {...stylex.props(s.planMark, s.thenMark)}>◩</span>
          <p {...stylex.props(s.planP)}>{m.bld_then_air({ old: AERIAL_YEARS[0]!, now: AERIAL_NOW })} <button type="button" onClick={sun.openThen} {...stylex.props(s.planBtn)}>{m.bld_then_see()}</button></p>
        </div>
      ) : null}
      {photos ? (
        <div {...stylex.props(s.planRow, air && s.planNext)}>
          <span aria-hidden="true" {...stylex.props(s.planMark, s.thenMark)}>▣</span>
          <p {...stylex.props(s.planP)}>
            {m.bld_then_photos()} <a href={localHref(photos.y1940)} target="_blank" rel="noopener noreferrer" {...stylex.props(s.planBtn)}>{m.bld_then_1940()}</a> ·{" "}
            <a href={localHref(photos.y1980)} target="_blank" rel="noopener noreferrer" {...stylex.props(s.planBtn)}>{m.bld_then_1980()}</a> <span {...stylex.props(s.planWhen)}>{m.bld_then_photos_src()}</span>
          </p>
        </div>
      ) : null}
    </section>
  );
}

function useSun(stored?: BuildingView["sun"]) {
  const [mode, setMode] = useState<"3d" | "plan" | "sun" | "then">("3d");
  const [days] = useState(() => sunDays()), [key, setKey] = useState<SunKey>("today"), [minute, setMinute] = useState(() => nyMinuteNow());
  const [got, setGot] = useState<DaySummary | null>(null), [plans, setPlans] = useState(true);
  const [brief, setBrief] = useState<SunBrief | null | undefined>(() => (stored ? briefOf(stored.lot, stored.days) : undefined));
  const [aim, setAim] = useState<"sun" | "loss" | null>(null);
  const briefDay = days.find((d) => d.key === "dec")!.day, summerDay = days.find((d) => d.key === "jun")!.day;
  const day = days.find((d) => d.key === key)!.day, d = got && got.day === day ? got : null;

  useEffect(() => {
    if (!d) return;
    if (aim && d.day === briefDay && (aim === "sun" || d.kept)) { setMinute(telling(d, aim)); setAim(null); }
    else if (minute < d.sunrise || minute > d.sunset) setMinute(Math.round((d.sunrise + d.sunset) / 20) * 10);
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps

  const scrollStage = () => document.getElementById("stage")?.scrollIntoView({ block: matchMedia(PHONE_Q).matches ? "start" : "nearest" });
  const open = (withPlans: boolean) => { setMode("sun"); setKey("dec"); setPlans(withPlans); setAim(withPlans ? "loss" : "sun"); scrollStage(); };
  const openThen = () => { setMode("then"); scrollStage(); };

  useEffect(() => {
    if (location.hash === "#then") { setMode("then"); requestAnimationFrame(scrollStage); }
    if (location.hash === "#sunlight") { setMode("sun"); setKey("dec"); setAim("sun"); }
    const go = () => { if (location.hash === "#sunlight") open(false); if (location.hash === "#then") openThen(); };
    addEventListener("hashchange", go);
    return () => removeEventListener("hashchange", go);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { mode, setMode, days, key, setKey, minute, setMinute, day, d, onDay: setGot, plans, setPlans, brief, setBrief, briefDay, summerDay, open, openThen };
}
type SunState = ReturnType<typeof useSun>;

function StreetStage({ v, title, sun, mark }: { v: BuildingView; title: string; sun: SunState; mark: string | null }) {
  const { lot } = v, net = v.network, own = !net && v.owner && v.owner.n > 1 ? v.owner : null;
  const [failed, setFailed] = useState(false), img = useRef<HTMLImageElement>(null), pick = useThemePick();
  useEffect(() => { if (img.current?.complete && !img.current.naturalWidth) setFailed(true); }, []);
  const map = failed || !v.map ? null : themedSrc(v.map, pick);
  const markRow = mark ? (v.around?.top.find((r) => r[0] === mark) ?? v.block?.find((r) => r[0] === mark)) : undefined;
  const markName = markRow ? (prettyAddress(markRow[1]) ?? formatBbl(markRow[0])) : null;
  const can3d = !!v.footprints && lot.lon != null && lot.lat != null;
  const [want, setWant] = useState(false), [ok3d, setOk3d] = useState<boolean | null>(null);
  const { mode, setMode } = sun;

  useEffect(() => {
    if (!can3d) return;
    void import("./stage/hologram/Hologram").catch(() => {});
    const [ix, iy] = footCellOf(...footXY(lot.lon!, lot.lat!));
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) void pubJson(`${v.footprints}${footCellKey(ix + dx, iy + dy)}.json`).catch(() => {});
  }, [can3d]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!can3d) return;
    let id = 0;
    const idle = typeof requestIdleCallback === "function";
    const go = () => { id = idle ? requestIdleCallback(() => setWant(true), { timeout: 1200 }) : setTimeout(() => setWant(true), 600) as unknown as number; };
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
    return () => { window.removeEventListener("load", go); if (idle) cancelIdleCallback(id); else clearTimeout(id); };
  }, [can3d]);

  const then = mode === "then" && lot.lon != null && lot.lat != null;
  const show3d = want && ok3d !== false && mode !== "plan" && !then, on3d = ok3d === true && mode !== "plan" && !then;
  const views3d = ok3d === true || (ok3d === null && can3d && then);
  const [tapWord, setTapWord] = useState("Click"), [turned, setTurned] = useState(false), [dragged, setDragged] = useState(false);
  const [reset, setReset] = useState(0), [zoom, setZoom] = useState({ n: 0, by: 1 }), [full, setFull] = useState(false);
  const lastMode = useRef(mode), [card, setCard] = useState<"open" | "shut" | null>(null), cardEl = useRef<HTMLDivElement>(null);

  useEffect(() => { if (lastMode.current !== mode) { lastMode.current = mode; setReset((n) => n + 1); } }, [mode]);
  useEscape(full, () => setFull(false));
  useEffect(() => { if (matchMedia("(pointer: coarse)").matches) setTapWord("Tap"); }, []);
  useEscape(card === "open", () => setCard("shut"));
  useEffect(() => {
    if (card !== "open" || !matchMedia(PHONE_Q).matches) return;
    const away = (e: PointerEvent) => { if (!cardEl.current?.contains(e.target as Node)) setCard("shut"); };
    const fold = () => setCard("shut");
    const timer = setTimeout(() => { document.addEventListener("pointerdown", away); addEventListener("scroll", fold, { passive: true, once: true }); }, 0);
    return () => { clearTimeout(timer); document.removeEventListener("pointerdown", away); removeEventListener("scroll", fold); };
  }, [card]);

  const intent = can3d && !want ? () => setWant(true) : undefined;
  return (
    <div id="stage" {...stylex.props(s.intent, full && s.full)} onPointerEnter={intent} onFocus={intent}>
      {map ? <PanMap img={img} src={map} wide={`${map}&s=2`} onError={() => setFailed(true)} alt={m.bld_map_alt({ title })} active={!on3d} zoom={zoom} />
        : <div {...stylex.props(s.noMap)}>{v.map ? m.bld_map_failed() : m.bld_map_pending()}</div>}
      {then ? <Suspense fallback={null}><ThenView lon={lot.lon!} lat={lot.lat!} zoom={zoom} reset={reset} /></Suspense> : null}
      {(net || own) && mode !== "sun" && !on3d && !then ? (
        <>
          <button type="button" aria-expanded={false} onClick={() => setCard("open")} {...stylex.props(s.overTab, card === "open" ? s.gone : s.shown)}>
            {net ? m.bld_network() : m.bld_same_owner()} · {lotsText((net ?? own)!.n)} <span aria-hidden="true">▾</span>
          </button>
          <div ref={cardEl} {...stylex.props(s.over, card === "open" ? s.block : s.gone)}>
            <div {...stylex.props(s.overK)}>
              <span>{net ? m.bld_network() : m.bld_same_owner()}</span>
              <span {...stylex.props(s.overR)}>{lotsText((net ?? own)!.n)}
                <button type="button" aria-label={m.bld_close_named({ name: net ? m.bld_network() : m.bld_same_owner() })} onClick={() => setCard("shut")} {...stylex.props(s.overX)}>×</button></span>
            </div>
            {net ? (
              <>
                <p {...stylex.props(s.overP)}>
                  {lot.o && !sameOwner(lot.o, net.name) ? (
                    <>
                      {rich(m.bld_net_one_of({ owner: slot(0), count: net.orgs, n: count(net.orgs) }), <b {...stylex.props(ps.b)}>{prettyOwner(lot.o)}</b>)}{" "}
                      {looksLikeAddress(net.name)
                        ? rich(m.bld_net_noname({ link: slot(0), n: count(net.units) }), <a href={localHref(`/o/${net.id}`)} {...stylex.props(s.overA)}>{m.bld_net_word()}</a>)
                        : rich(m.bld_net_named({ link: slot(0), n: count(net.units) }), <a href={localHref(`/o/${net.id}`)} {...stylex.props(s.overA)}>{networkTitle(net.name, net.office)}</a>)}
                    </>
                  ) : rich((net.orgs > 1 ? m.bld_net_owns_names : m.bld_net_owns)({ link: slot(0), n: count(net.units), k: count(net.orgs) }), <a href={localHref(`/o/${net.id}`)} {...stylex.props(s.overA)}>{networkTitle(net.name, net.office)}</a>)}
                </p>
                {net.record ? <p {...stylex.props(s.overP)}>{networkRecordText(net.record)} <a href={localHref(`/o/${net.id}`)} {...stylex.props(s.overA)}>{m.bld_net_see()}</a></p> : null}
                {net.via.length ? (
                  <div {...stylex.props(s.via)}>
                    <span>{m.bld_net_how()}</span>
                    <ul aria-label={m.bld_net_how()} {...stylex.props(s.viaList)}>{net.via.slice(0, 3).map((k, i) => <li key={i}>{keyText(k)}{k.n > 1 ? ` · ${lotsText(k.n)}` : ""}</li>)}</ul>
                  </div>
                ) : null}
              </>
            ) : <p {...stylex.props(s.overP)}>{rich(m.bld_own_owns({ owner: slot(0), count: own!.units, n: count(own!.units), lots: lotsText(own!.n) }), <b {...stylex.props(ps.b)}>{prettyOwner(own!.name)}</b>)}</p>}
          </div>
        </>
      ) : null}
      {show3d && lot.lon != null && lot.lat != null ? (
        <Suspense fallback={null}>
          <Hologram bbl={v.bbl} lon={lot.lon} lat={lot.lat} floors={lot.f ?? null} year={lot.y ?? null} name={title} cells={v.footprints!}
            onFloors={v.openViol?.onFloors ?? []} open={(v.openViol?.open.C ?? 0) + (v.openViol?.open.B ?? 0) + (v.openViol?.open.A ?? 0)}
            onState={(ok) => { setOk3d(ok); if (!ok && !v.sun) sun.setBrief(null); }} onBrief={sun.setBrief}
            {...(!v.sun || v.planned?.length ? { brief: sun.briefDay, briefSummer: sun.summerDay } : {})}
            sun={mode === "sun" ? { day: sun.day, minute: sun.minute, plans: sun.plans && !!v.planned?.length } : null} onSunDay={sun.onDay}
            onTurned={(tr) => { setTurned(tr); if (tr) setDragged(true); }} reset={reset} zoom={zoom} mark={mark} markName={markName}
            {...(v.planned?.length ? { planned: v.planned } : {})} />
        </Suspense>
      ) : null}
      {ok3d || (lot.lon != null && lot.lat != null) ? (
        <div {...stylex.props(s.viewsRow)}>
          {on3d && turned ? <button type="button" onClick={() => setReset((n) => n + 1)} {...stylex.props(s.reset)}>{m.bld_reset_view()}</button> : null}
          {ok3d || then ? <button type="button" aria-pressed={full} onClick={() => setFull((f) => !f)} {...stylex.props(s.reset)}>{full ? m.bld_close() : m.bld_expand()}</button> : null}
          <SlideGroup role="group" aria-label={m.bld_stage_view()} sx={s.views}>
            <button type="button" aria-pressed={!views3d ? !then : mode === "plan"} onClick={() => setMode(views3d ? "plan" : "3d")} {...stylex.props(s.view, (!views3d ? !then : mode === "plan") && s.viewOn)}>{m.bld_view_plan()}</button>
            {views3d ? <button type="button" aria-pressed={mode === "3d"} onClick={() => setMode("3d")} {...stylex.props(s.view, mode === "3d" && s.viewOn)}>3D</button> : null}
            {views3d ? <button type="button" aria-pressed={mode === "sun"} onClick={() => setMode("sun")} {...stylex.props(s.view, mode === "sun" && s.viewOn, s.viewSun)}>{m.bld_sunlight()}</button> : null}
            <button type="button" aria-pressed={then} onClick={() => setMode("then")} {...stylex.props(s.view, then && s.viewOn)}>{m.bld_view_then()}</button>
          </SlideGroup>
        </div>
      ) : null}
      {map || ok3d || then ? (
        <div role="group" aria-label={m.bld_zoom()} {...stylex.props(s.zoom)}>
          <button type="button" aria-label={m.bld_zoom_in()} onClick={() => setZoom((z) => ({ n: z.n + 1, by: ZOOM_STEP }))} {...stylex.props(s.zoomBtn)}>+</button>
          <button type="button" aria-label={m.bld_zoom_out()} onClick={() => setZoom((z) => ({ n: z.n + 1, by: 1 / ZOOM_STEP }))} {...stylex.props(s.zoomBtn)}>−</button>
        </div>
      ) : null}
      {then ? null : on3d && mode === "sun" ? (
        <div {...stylex.props(s.key)} aria-hidden="true">
          <span><i {...stylex.props(s.sw, s.swSun)} />{m.bld_key_wall_sun()}</span>
          {sun.plans && v.planned?.length ? <span><i {...stylex.props(s.sw, s.swLost)} />{m.bld_key_sun_taken()}</span> : <span>{m.bld_key_shadow()}</span>}
        </div>
      ) : on3d ? (
        <div {...stylex.props(s.hint, dragged && s.hintGone)} aria-hidden="true">{tapWord === "Tap" ? m.bld_key_drag_tap() : m.bld_key_drag()}</div>
      ) : map ? (
        <div {...stylex.props(s.key)} aria-hidden="true">
          <span><i {...stylex.props(s.sw, s.swThis)} />{m.bld_key_this_lot()}</span>
          <span><i {...stylex.props(s.sw, s.swBlock)} />{m.bld_key_same_block()}</span>
          <span {...stylex.props(s.attr)}>© OpenStreetMap</span>
        </div>
      ) : null}
    </div>
  );
}

function typedTitle(ask: string | undefined, v: BuildingView): string | undefined {
  if (ask == null) return undefined;
  const block = v.block ?? [];
  if (block.some(([b, a]) => b !== v.bbl && a != null && sameAddress(ask, a))) return undefined;
  if (!askedOnLot(ask, v.lot) && !askedOnBlock(ask, [v.lot.a, ...(v.lot.aka ?? []), ...block.map((x) => x[1])])) return undefined;
  return v.lot.a != null && sameAddress(ask, v.lot.a) ? undefined : askedTitle(ask);
}

function openSub(all: number, issued: number, year: number) {
  const before = all - issued;
  if (before > 0) return m.bld_fixed_before({ count: before, n: count(before), year });
  return issued > 0 ? m.bld_fixed_closed_of({ count: issued - all, n: count(issued - all), all: count(issued), year }) : m.bld_fixed_how();
}

function reportCard({ v, open, openLoaded, bed, rat, sold, stab, salesLoaded }: {
  v: BuildingView; open: ReturnType<typeof openViolations>; openLoaded: boolean; bed: ReturnType<typeof lastBedbug>;
  rat: ReturnType<typeof rodents>; sold: ReturnType<typeof sales>; stab: ReturnType<typeof stabilized>; salesLoaded: boolean;
}): CardRow[] {
  const { lot, meta } = v, out: CardRow[] = [], net = v.network;
  if (net)
    out.push({
      q: m.bld_q_landlord(), a: <a href={localHref(`/o/${net.id}${net.record?.worst ? "#worst" : ""}`)} {...stylex.props(ps.a)}>{landlordName(lot.o, net)}</a>,
      sub: landlordSub(net, v.bbl, (a) => prettyAddress(a) ?? m.bld_a_building(), net.record && lot.u && lot.u > 0 ? { violations: laneSum(lot.e.hpdviol, net.record.from, net.record.to), homes: lot.u } : undefined),
      bad: (net.record?.pct ?? 0) >= 75,
    });
  else if (lot.o && v.owner && v.owner.n > 1)
    out.push({ q: m.bld_q_landlord(), a: prettyOwner(lot.o), sub: m.bld_owner_owns({ lots: count(v.owner.n), homes: count(v.owner.units) }) });
  if (openLoaded) {
    const year = monthOf(START).year, issued = laneSum(lot.e.hpdviol, START), dob = laneSum(lot.e.dobviol, START);
    if (v.housing === "public" && !open.all && !issued)
      out.push({ q: m.bld_q_fixed(), a: m.bld_fixed_not_hpd(), dim: true, sub: m.bld_fixed_nycha() });
    else out.push(open.all
      ? { q: m.bld_q_fixed(), a: open.c ? m.bld_open_hazard({ count: open.all, n: count(open.all), c: count(open.c) }) : m.bld_open({ count: open.all, n: count(open.all) }), bad: open.c > 0, sub: openSub(open.all, issued, year) }
      : { q: m.bld_q_fixed(), a: m.bld_fixed_none_open(), sub: [issued > 0 ? m.bld_fixed_all_closed({ count: issued, n: count(issued), year }) : m.bld_fixed_none_issued({ year }), dob > 0 ? m.bld_fixed_dob_too({ count: dob, n: count(dob) }) : null].filter(Boolean).join("; ") });
  }
  const small = lot.u != null && lot.u < 3;
  if (meta.lanes.some((l) => l.key === "bedbug") && !(small && !bed))
    out.push(bed ? { q: m.bld_q_bedbugs(), a: bed.units ? m.bld_bed_units({ count: bed.units, n: count(bed.units), month: monthShort(bed.m) }) : m.bld_bed_none({ month: monthShort(bed.m) }), sub: m.bld_bed_from({ count: bed.filings, n: count(bed.filings) }) }
      : { q: m.bld_q_bedbugs(), a: m.bld_bed_no_filing(), dim: true, sub: m.bld_bed_must() });
  if (meta.lanes.some((l) => l.key === "rodent"))
    out.push(rat.n
      ? { q: m.bld_q_rats(), a: rat.rats ? m.bld_rats_found({ r: count(rat.rats), n: count(rat.n) }) : m.bld_rats_none({ count: rat.n, n: count(rat.n) }), bad: rat.rats > 0, sub: rat.lastRats != null ? m.bld_rats_last_doh({ month: monthShort(rat.lastRats) }) : m.bld_rats_doh() }
      : { q: m.bld_q_rats(), a: m.bld_rats_no_visits(), dim: true, sub: rat.lastRats != null ? m.bld_rats_last({ month: monthShort(rat.lastRats) }) : m.bld_rats_no_doh() });
  if (meta.rentstab && !(small && !stab))
    out.push(stab
      ? {
          q: m.bld_q_stab(), a: lot.u && stab.last.units >= lot.u ? m.bld_stab_all({ count: lot.u, n: count(lot.u) }) : lot.u ? m.bld_stab_some_of({ count: stab.last.units, n: count(stab.last.units), of: count(lot.u) }) : m.bld_stab_some({ count: stab.last.units, n: count(stab.last.units) }),
          sub: [stab.peak.units > stab.last.units ? (youngPeak(stab, lot.y) ? m.bld_stab_bill_first : m.bld_stab_bill_peak)({ year: stab.last.year, n: count(stab.peak.units), peak: stab.peak.year }) : m.bld_stab_bill({ year: stab.last.year }),
            lot.u && stab.last.units > lot.u ? m.bld_stab_bill_lists({ n: count(stab.last.units) }) : null].filter(Boolean).join("; "),
        }
      : { q: m.bld_q_stab(), a: m.bld_stab_none(), dim: true, sub: m.bld_years_range({ first: meta.rentstab.first, last: meta.rentstab.last }) });

  const priced = sold.filter((x) => x.usd != null), last = priced[0], prev = priced[1], deed = v.lastDeed;
  const dofNewer = last && deed && !partialSale(last.usd, lot.u) && last.m > monthIndex(Number(deed.d.slice(0, 4)), Number(deed.d.slice(5, 7)));
  if (deed && !dofNewer) {
    const mo = monthIndex(Number(deed.d.slice(0, 4)), Number(deed.d.slice(5, 7))), whole = deed.lots === 1 && !deed.part;
    out.push({ q: m.bld_q_deed(), a: `${usdShort(deed.usd)} · ${monthShort(mo)}`, sub: [deed.part ? m.bld_deed_part() : null, deed.lots > 1 ? m.bld_deed_with({ count: deed.lots - 1, n: count(deed.lots - 1) }) : null, whole && lot.u && lot.u > 1 ? m.bld_per_home({ usd: usdShort(deed.usd / lot.u) }) : null].filter(Boolean).join("; ") || m.bld_deed_records() });
  } else if (salesLoaded) {
    out.push(last
      ? v.housing === "coop" || v.housing === "condo"
        ? (last.n > 1 ? { q: m.bld_q_apt_sales(), a: `${count(last.n)} · ${monthShort(last.m)}`, sub: m.bld_apt_sales_sub({ avg: usdShort(last.usd! / last.n), total: usdShort(last.usd!) }) }
          : { q: m.bld_q_apt_sale(), a: `${usdShort(last.usd!)} · ${monthShort(last.m)}`, sub: v.housing === "coop" ? m.bld_apt_sale_coop() : m.bld_apt_sale_condo() })
        : partialSale(last.usd, lot.u) ? { q: m.bld_q_deed(), a: `${usdShort(last.usd!)} · ${monthShort(last.m)}`, dim: true, sub: m.bld_deed_partial() }
          : { q: m.bld_q_sold(), a: `${usdShort(last.usd!)} · ${monthShort(last.m)}`, sub: [lot.u && lot.u > 1 && last.n === 1 ? m.bld_per_home({ usd: usdShort(last.usd! / lot.u) }) : null, last.n > 1 ? m.bld_sold_month({ n: count(last.n) }) : null, prev && prev.usd! > 0 && last.n === 1 && prev.n === 1 ? m.bld_sold_times({ x: (last.usd! / prev.usd!).toFixed(1), year: monthShort(prev.m).slice(-4) }) : null].filter(Boolean).join("; ") || undefined }
      : { q: m.bld_q_sold(), a: m.bld_sold_none(), dim: true, sub: m.bld_sold_since() });
  }
  return out;
}

function StillOpen({ o, total }: { o: NonNullable<BuildingView["openViol"]>; total: number }) {
  const orders = o.open.I ?? 0;
  return (
    <section aria-labelledby="still-open" {...stylex.props(s.open)}>
      <h2 id="still-open" {...stylex.props(s.openH)}>
        <span {...stylex.props(s.openT)}>{m.bld_still_open()}</span>
        <span>{total > o.worst.length ? m.bld_worst_of({ count: o.worst.length, k: o.worst.length, n: count(total) }) : m.bld_open({ count: total, n: count(total) })}{orders ? ` · ${m.bld_orders({ count: orders, n: count(orders) })}` : ""}</span>
      </h2>
      <ol {...stylex.props(s.openList)}>
        {o.worst.map((x) => (
          <li key={x.id} {...stylex.props(s.openItem)}>
            <span {...stylex.props(s.openCls, x.cls === "C" && s.openBad)}>{x.cls}</span>
            <span>
              <span {...stylex.props(s.openText)}>{x.text}</span>
              <span {...stylex.props(s.openMeta)}>{[classWords(x.cls), whereWords(x), x.issued && /^\d{4}-\d{2}/.test(x.issued) ? m.bld_issued({ month: monthShort(monthIndex(+x.issued.slice(0, 4), +x.issued.slice(5, 7))) }) : null, x.rentImpairing ? m.bld_rent_impairing() : null].filter(Boolean).join(" · ")}</span>
            </span>
          </li>
        ))}
      </ol>
      <p {...stylex.props(s.more)}><a href={localHref("/building-violations#classes")} {...stylex.props(ps.a)}>{m.bld_open_how()}</a></p>
    </section>
  );
}

const s = stylex.create({
  pad: { paddingInline: space.s6, paddingBlock: space.s2 },
  top: { scrollMarginTop: layout.cmd },
  simpleBar: { display: "flex", alignItems: "center", justifyContent: "flex-start", columnGap: space.s5, paddingInline: space.s5, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, fontSize: t.sm },
  simpleLink: { color: { default: color.fg2, ":hover": color.fg }, textDecoration: "none", minHeight: layout.touch, display: "inline-flex", alignItems: "center" },
  hd: { paddingTop: "20px", paddingBottom: "16px", paddingInline: "24px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  ty: { display: "flex", justifyContent: "space-between", gap: "12px", fontSize: t.sm, color: color.fg3 },
  id: { fontVariantNumeric: "tabular-nums", letterSpacing: "0.02em", flexShrink: 0 },
  h1: { marginTop: "10px", marginBottom: "4px", fontSize: t.xl, lineHeight: t.lhTight, fontWeight: t.w600, letterSpacing: t.trackTitle, textWrap: "balance" },
  where: { color: color.fg2 },
  lotLine: { color: color.fg3, fontSize: t.sm, marginTop: "10px", marginBottom: "14px" },
  owner: { marginTop: "10px", fontSize: t.sm, color: color.fg3 },
  ownerA: { color: color.fg, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
  doRow: { display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "14px" },
  doBtn: { appearance: "none", display: "inline-flex", alignItems: "center", font: "inherit", fontSize: t.sm, fontWeight: t.w500, color: color.fg, textDecoration: "none", cursor: "pointer", minHeight: { default: "32px", [media.phone]: layout.hit }, paddingInline: "14px", borderRadius: shape.round, cornerShape: "round", borderWidth: 1, borderStyle: "solid", borderColor: color.edge, backgroundColor: { default: color.raise, ":hover": color.select }, outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  doMain: { backgroundColor: { default: color.solid, ":hover": color.fg2 }, color: color.onSolid, borderColor: "transparent", fontWeight: t.w600 },
  lede: { margin: 0, paddingBlock: "16px", paddingInline: "24px", fontSize: "0.9375rem", lineHeight: t.lhLede, color: color.fg2, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, textWrap: "pretty" },
  actions: { display: "flex", flexWrap: "wrap", columnGap: "20px", paddingBlock: "8px", paddingInline: "24px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  facts: { marginTop: "auto", marginBottom: 0, paddingTop: "12px", paddingInline: "24px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", columnGap: "14px", rowGap: "8px" },
  fk: { fontSize: t.sm, color: color.fg3 },
  fv: { margin: 0, color: color.fg, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  factsCap: { marginTop: "10px", marginBottom: 0, paddingBottom: "16px", paddingInline: "24px", fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  noMap: { position: "absolute", inset: 0, display: "grid", placeContent: "center", color: color.fg3, fontSize: t.sm },
  over: { position: "absolute", left: { default: "16px", [media.phone]: "8px" }, right: { default: null, [media.phone]: "8px" }, top: { default: "16px", [media.phone]: "8px" }, width: { default: "300px", [media.phone]: "auto" }, maxWidth: "calc(100% - 16px)", maxHeight: { default: null, [media.phone]: "calc(100% - 16px)" }, overflowY: "auto", paddingBlock: "12px", paddingInline: "14px", zIndex: 3, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule, boxShadow: depth.float, backgroundColor: { default: color.glass, [media.phone]: color.panel }, borderRadius: shape.radiusMd },
  overK: { display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: t.sm, color: color.fg3 },
  overR: { display: "inline-flex", alignItems: "center", gap: "8px" },
  overX: { appearance: "none", borderWidth: 0, backgroundColor: "transparent", color: { default: color.fg3, ":hover": color.fg }, font: "inherit", fontSize: t.md, cursor: "pointer", minWidth: layout.touch, minHeight: layout.touch, marginBlock: "-12px", marginRight: "-12px", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  overTab: { position: "absolute", left: "12px", top: "12px", zIndex: 2, appearance: "none", font: "inherit", fontSize: t.sm, color: color.fg, cursor: "pointer", minHeight: layout.touch, paddingInline: "14px", backgroundColor: color.glass, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule, boxShadow: depth.float, borderRadius: shape.round, cornerShape: "round", alignItems: "center", gap: "6px", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  shown: { display: "inline-flex" }, gone: { display: "none" }, block: { display: "block" },
  overP: { marginTop: "6px", marginBottom: 0, fontSize: t.md, lineHeight: 1.45, color: color.fg2 },
  overA: { color: color.fg, fontWeight: t.w500, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", ":hover": { textDecorationColor: color.fg2 } },
  viaList: { listStyle: "none", margin: 0, padding: 0, color: color.fg2 },
  via: { listStyle: "none", marginTop: "8px", marginBottom: 0, paddingTop: "8px", paddingInline: 0, borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule2, fontSize: t.sm, color: color.fg3, lineHeight: 1.6 },
  key: { position: "absolute", left: { default: "14px", [media.phone]: "8px" }, bottom: { default: "10px", [media.phone]: "8px" }, maxWidth: "calc(100% - 16px)", display: "flex", flexWrap: "wrap", gap: "4px 12px", alignItems: "center", fontSize: t.xs, color: color.fg2, pointerEvents: "none", backgroundColor: color.glass, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule, boxShadow: depth.float, paddingBlock: "4px", paddingInline: "8px", borderRadius: shape.radius },
  hint: { position: "absolute", left: "50%", bottom: { default: "10px", [media.phone]: "8px" }, transform: "translateX(-50%)", whiteSpace: "nowrap", pointerEvents: "none", fontSize: t.xs, color: color.fg2, backgroundColor: color.glass, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule, boxShadow: depth.float, paddingBlock: "4px", paddingInline: "10px", borderRadius: shape.round, opacity: 1, transitionProperty: "opacity", transitionDuration: motion.sheet, transitionTimingFunction: motion.easeOut },
  hintGone: { opacity: 0 },
  sw: { display: "inline-block", width: "10px", height: "10px", marginRight: "6px", verticalAlign: "-1px" },
  swThis: { backgroundColor: color.fg, borderRadius: "3px" },
  swSun: { backgroundColor: color.sun },
  swLost: { backgroundImage: `repeating-linear-gradient(135deg, ${color.sun} 0 1.5px, transparent 1.5px 4px)` },
  swBlock: { borderWidth: "1.5px", borderStyle: "solid", borderColor: color.fg3 },
  attr: { color: color.fg3 },
  plan: { marginInline: "24px", marginTop: "16px", paddingBlock: "12px", paddingInline: "14px", borderRadius: shape.radiusMd, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge, backgroundColor: color.well, boxShadow: depth.card },
  planHd: { display: "flex", justifyContent: "space-between", alignItems: "baseline", columnGap: "12px", marginBottom: "6px", fontSize: t.sm },
  planH: { margin: 0, fontSize: t.sm, fontWeight: t.w500, color: color.fg },
  planRow: { display: "flex", columnGap: "10px" },
  planNext: { marginTop: "10px", paddingTop: "10px", borderTopWidth: "1px", borderTopStyle: "dashed", borderTopColor: color.rule2 },
  planMark: { color: color.sun, fontSize: t.sm, lineHeight: t.lh },
  planP: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  planWhen: { color: color.fg3 },
  thenMark: { color: color.fg2 },
  planBtn: { appearance: "none", backgroundColor: "transparent", borderWidth: 0, borderBottomWidth: "1px", borderStyle: "solid", borderColor: color.edge2, padding: 0, font: "inherit", fontSize: t.sm, color: color.fg, cursor: "pointer", textAlign: "start", ":hover": { borderColor: color.fg2 }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  intent: { position: "absolute", inset: 0, scrollMarginTop: layout.cmd, isolation: "isolate" },
  full: { position: "fixed", inset: 0, zIndex: 40, backgroundColor: color.void },
  zoom: { position: "absolute", left: { default: "14px", [media.phone]: "auto" }, right: { default: null, [media.phone]: "8px" }, top: "50%", transform: "translateY(-50%)", zIndex: 1, display: "flex", flexDirection: "column", backgroundColor: color.glass, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule, boxShadow: depth.float, borderRadius: shape.radiusMd, overflow: "hidden" },
  zoomBtn: { appearance: "none", borderWidth: 0, backgroundColor: { default: "transparent", ":hover": color.raise }, color: color.fg, font: "inherit", fontSize: t.xl, lineHeight: 1, width: { default: "36px", [media.noHover]: layout.touch }, height: { default: "36px", [media.noHover]: layout.touch }, cursor: "pointer", outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` }, borderRadius: 0, borderBottomWidth: { default: "1px", ":last-child": 0 }, borderBottomStyle: "solid", borderBottomColor: color.glassRule },
  viewsRow: { position: "absolute", right: "14px", top: "12px", zIndex: 1, display: "flex", gap: "8px", alignItems: { default: "center", [media.phone]: "flex-end" }, flexDirection: { default: "row", [media.phone]: "column-reverse" } },
  reset: { appearance: "none", backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule, boxShadow: depth.float, borderRadius: shape.round, cornerShape: "round", backgroundColor: { default: color.glass, ":hover": color.select }, color: color.fg2, font: "inherit", fontSize: t.sm, paddingBlock: "4px", paddingInline: "10px", cursor: "pointer", outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  views: { display: "flex", gap: "2px", padding: "2px", backgroundColor: color.glass, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule, boxShadow: depth.float, borderRadius: shape.round, cornerShape: "round" },
  view: { appearance: "none", borderWidth: 0, borderRadius: shape.round, cornerShape: "round", backgroundColor: { default: "transparent", ":hover": color.raise }, color: color.fg3, font: "inherit", fontSize: t.sm, fontWeight: t.w500, paddingBlock: "4px", paddingInline: "10px", cursor: "pointer", outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  viewOn: { backgroundColor: { default: "transparent", ":hover": "transparent" }, color: color.fg },
  viewSun: { color: color.sun },
  strip: { paddingTop: "12px", paddingBottom: "14px", paddingInline: "20px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, scrollMarginTop: "12px" },
  stand: { marginTop: "20px" },
  rentLede: { marginTop: 0, marginBottom: "14px", color: "inherit", fontSize: "0.875rem", lineHeight: 1.55 },
  open: { paddingTop: "4px", paddingBottom: "12px", paddingInline: "24px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  openH: { marginTop: "10px", marginBottom: "2px", display: "flex", justifyContent: "space-between", gap: "12px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3 },
  openT: { color: color.fg, fontWeight: t.w500 },
  openList: { listStyle: "none", margin: 0, padding: 0 },
  openItem: { display: "grid", gridTemplateColumns: "20px minmax(0, 1fr)", columnGap: "10px", alignItems: "baseline", paddingBlock: "8px", borderBottomWidth: { default: "1px", ":last-child": 0 }, borderBottomStyle: "solid", borderBottomColor: color.rule },
  openCls: { fontSize: t.sm, fontWeight: t.w600, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  openBad: { color: color.danger },
  openText: { display: "block", fontSize: t.md, color: color.fg, lineHeight: t.lh, textWrap: "pretty" },
  openMeta: { display: "block", marginTop: "2px", fontSize: t.sm, color: color.fg3 },
  more: { marginTop: "6px", marginBottom: 0, fontSize: t.sm, color: color.fg3 },
});
