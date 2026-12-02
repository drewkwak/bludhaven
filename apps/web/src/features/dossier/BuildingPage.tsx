// /b/{BBL}: one tax lot. Who owns it, what it is, every record filed against it month by month,
// what rent looks like in its tract, and the owner's other buildings. Modeled on JustFix's Who Owns
// What: the strip of monthly records is the thing people check first.
import type { SubwayFacts } from "../../lib/subway";
import { BackButton } from "../shell/BackButton";
import { Share } from "../findings/Share";
import { cleanAsked } from "../../lib/asked";
import { askedTitle, sameAddress } from "../../lib/askedName";
import * as stylex from "@stylexjs/stylex";
import { count, moeUsd, pct, usd } from "@bludhaven/schema/format";
import { BUILDING_LANES, formatBbl, laneSum, monthIndex, RODENT_ACTIVE, unpack } from "@bludhaven/schema/building";
import { footCellKey, footCellOf, footXY } from "@bludhaven/schema/footprints";
import { pubJson } from "../../lib/pub";
import { plainCount, plainLane } from "./plainLanes";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Empty, Facts, LinkList, pageStyles as ps } from "./Page";
import { MapColumn, Panel, PhoneStage, Workspace } from "./stage/Workspace";
import { ReportCard, type CardRow } from "./stage/ReportCard";
import { PanMap } from "./stage/PanMap";
import { ZOOM_STEP } from "./stage/panView";
import { Worth } from "./stage/Worth";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { EventStrip, type StripLane } from "./EventStrip";
import { RentBand } from "./RentBand";
import { Standing } from "./Standing";
import { buildingClass, LAND_USE, monthLong, monthShort, NY_DATE, prettyAddress, prettyOwner, rentChange } from "./format";
import type { BuildingView } from "./types";
import { buildingTitle, headerNames, lotName } from "./meta";
import { lastBedbug, openCounts, partialSale, rodents, sales, stabilized, type openViolations, youngPeak } from "./card";
import { Stabilized } from "./Stabilized";
import { SaleWatch } from "./SaleWatch";
import { saleWatch } from "./afterSale";
import { classWords } from "./openviol";
import { keyText, landlordName, looksLikeAddress, networkTitle } from "../owners/words";
import { landlordSub, networkRecordText } from "./networkRecord";
import { acrossWords, daylightHours, winterSunLine, floorWords, lossWords, nyMinuteNow, planLoss, sunDays, sunVerdict, telling, type SunKey } from "./stage/hologram/days";
import type { DaySummary, SunBrief } from "./stage/hologram/sunwork";
import { briefOf } from "./stage/hologram/lotsun";
import { busiestHref } from "./links";
import { BetterNearby, HeadlineList, LifeOfBuilding, SunRow, walkMin } from "./HomeReport";
import { GlanceTabs } from "./GlanceTabs";
import { firstGroup, glanceGroups, type GroupKey } from "./glance";
import { StudyLinks } from "../studies/StudyLinks";
import { pickHeadlines, sunHeadline, withSun } from "./headlineSun";
import { useMoney } from "../money/useMoney";
import { trackArea } from "../analytics/lazy";
import { useEscape } from "../shell/useEscape";
import { article } from "../../lib/article";
import { localHref } from "../../lib/i18n";

const START = monthIndex(2010, 1);
// The 3D view (ADR 0022) is its own chunk, fetched after the page is idle or when the stage is pointed at.
const Hologram = lazy(() => import("./stage/hologram/Hologram"));
// The sun view's controls (ADR 0023), fetched when Sun is chosen.
const SunPanel = lazy(() => import("./stage/hologram/SunPanel"));
// Only a link from a clicked count (#lane-…) shows it, so it loads then (G15).
const LaneFocus = lazy(() => import("./LaneFocus"));
// The renters-insurance referral (ADR 0030): its own chunk, loaded only when a referral link is set.
const Utilities = lazy(() => import("./Utilities").then((m) => ({ default: m.Utilities })));
const InsuranceLine = lazy(() => import("../money/Insurance").then((m) => ({ default: m.InsuranceLine })));
const NearestCam = lazy(() => import("../traffic/NearestCam"));
const SubwayPanel = lazy(() => import("../subway/SubwayPanel"));
const StreetCleaning = lazy(() => import("../park/StreetCleaning"));
const RestroomLine = lazy(() => import("../restrooms/RestroomLine"));



export function BuildingPage({ v, asked, simple = false }: { v: BuildingView; asked?: string; simple?: boolean }) {
  const { lot, place, meta } = v;
  const sun = useSun(v.sun);
  const money = useMoney();
  // On a phone the stage sits after the first two headlines, not three screens down. Null
  // until hydrated: the stage renders in the middle column (hidden on a phone) with an empty box of its
  // size in the phone's place, then moves there on a phone.
  const [phone, setPhone] = useState<boolean | null>(null);
  /** The lot whose row is pointed at in Most active nearby or On this block: lit on the 3D view. */
  const [mark, setMark] = useState<string | null>(null);
  useEffect(() => {
    const q = matchMedia(PHONE_Q);
    const f = () => setPhone(q.matches);
    f();
    q.addEventListener("change", f);
    return () => q.removeEventListener("change", f);
  }, []);
  // Visits counted by neighborhood only (ADR 0030), never the building.
  useEffect(() => { if (place.nta) trackArea(place.nta); }, [place.nta]);
  const end = Math.max(...meta.lanes.map((l) => l.last ?? 0), START + 12);
  const lanes = useMemo<StripLane[]>(() => BUILDING_LANES.map((l) => {
    const m = meta.lanes.find((x) => x.key === l.key);
    const packed = lot.e[l.key];
    const cells = unpack(packed);
    // Brighter marks: HPD class C (immediately hazardous), and rodent inspections that found rats.
    let strong: Map<number, number> | undefined;
    if (l.key === "hpdviol" && lot.e["hpdviol:C"]) strong = unpack(lot.e["hpdviol:C"]);
    if (l.key === "rodent") {
      strong = new Map();
      for (const k of RODENT_ACTIVE) for (const [p, n] of unpack(lot.e[k])) strong.set(p, (strong.get(p) ?? 0) + n);
      if (!strong.size) strong = undefined;
    }
    return {
      key: l.key, label: plainLane(l.key, l.label), title: `${plainLane(l.key, l.label)} (${l.label} in the city's data)`, group: l.group, cells, ...(strong ? { strong } : {}),
      from: m ? Math.max(START, m.first ?? START) : null,
      recent: m ? laneSum(packed, end - 11, end) : null,
      total: m ? laneSum(packed, START, end) : null,
      ...(m ? {} : { note: "not loaded" }),
    };
  }), [lot, meta, end]);

  // A count clicked elsewhere ("HPD complaints 34" on /compare, a finding) arrives as #lane-<key>, or
  // #lane-hpdviol-c for class C: the strip scrolls into view with that lane lit and its months named.
  const [focus, setFocus] = useState<{ key: string; c: boolean } | null>(null);
  useEffect(() => {
    const read = () => {
      const m = /^#lane-([a-z0-9]+)(-c)?$/i.exec(location.hash);
      const key = m && lanes.some((l) => l.key === m[1] && !l.note) ? m[1]! : null;
      setFocus(key ? { key, c: !!m![2] && key === "hpdviol" } : null);
      if (key) document.getElementById("strip")?.scrollIntoView({ block: "start" });
    };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, [lanes]);

  // Named by the address the person searched when PLUTO lists the lot under another (lib/asked).
  const listedAs = buildingTitle(v);
  const ask = cleanAsked(asked);
  const typed = ask && !(v.lot.a && sameAddress(ask, v.lot.a)) ? askedTitle(ask) : undefined;
  // An official landmark goes by its name ("Empire State Building"), not its tax-lot address (QA-206);
  // the address the person typed, or the lot's, sits under it.
  const named = lotName(v.status);
  const { title, under } = headerNames(named, typed, listedAs);
  // The lot's other addresses, never the one the header already names (title or tax-lot listing).
  const shown = [title, typed ?? "", listedAs, prettyAddress(lot.a) ?? ""].map((x) => x.toLowerCase());
  const also = [...new Set((lot.aka ?? []).map((a) => prettyAddress(a) ?? a))]
    .filter((a) => !shown.some((x) => x.startsWith(a.toLowerCase())))
    .slice(0, 3);
  const ticks: [number, string][] = [];
  for (let y = 2010; monthIndex(y, 1) <= end; y += 2) ticks.push([monthIndex(y, 1), String(y)]);
  const recent = lanes.filter((l) => l.recent).sort((a, b) => b.recent! - a.recent!);
  const hazardous = laneSum(lot.e["hpdviol:C"], end - 11, end);
  const kind = buildingClass(lot.c);
  const notLoaded = lanes.filter((l) => l.note).map((l) => l.label);
  const has = (k: string) => !!meta.measures?.some((x) => x.key === k);
  const openMeta = meta.measures?.find((x) => x.key === "hpdviol.open");
  const open = openCounts(lot, v.openViol?.open);
  const bed = lastBedbug(lot);
  const rat = rodents(lot, end - 35, end);
  const sold = sales(lot);
  const stab = stabilized(lot);
  const watch = saleWatch(lot, end);

  // An owner spelled "… L.L.C." already ends the sentence (QA r60: "L.L.C..").
  const ownerDot = !!lot.o && !v.network && !(v.owner && v.owner.n > 1) && prettyOwner(lot.o).endsWith(".");
  const lede = (
    <>
      {kind || lot.y || lot.u != null ? (
        <>
          {lot.y ? `Built in ${lot.y}, ${article(kind ?? "building")}` : titleFirst(article(kind ?? "building"))}{" "}{kind ?? "building"}
          {/* "An office building with 0 homes" says nothing (QA r60). */}
          {lot.u ? <> with <b {...stylex.props(ps.b)}>{count(lot.u)}</b> {lot.u === 1 ? "home" : "homes"}</> : null}
          {lot.f ? ` on ${lot.f} ${lot.f === 1 ? "floor" : "floors"}` : ""}
          {lot.o ? <>, owned by <b {...stylex.props(ps.b)}>{prettyOwner(lot.o)}</b>{v.network ? `, part of a landlord network of ${lotsText(v.network.n)}` : v.owner && v.owner.n > 1 ? `, who owns ${count(v.owner.n - 1)} other ${v.owner.n - 1 === 1 ? "lot" : "lots"} in the city` : ""}</> : null}{ownerDot ? "" : "."}{" "}
        </>
      ) : null}
      {recent.length ? (
        <>
          In the twelve months to {monthLong(end)}, {recent.slice(0, 3).map((l, i, a) => (
            <span key={l.key}>{i > 0 ? (i === a.length - 1 ? " and " : ", ") : ""}<b {...stylex.props(ps.b)}>{count(l.recent!)}</b> {plainCount(l.key, l.label, l.recent!)}{l.key === "hpdviol" && hazardous ? ` (${count(hazardous)} immediately hazardous)` : ""}</span>
          ))}{recent.length > 3 ? `, among ${recent.length} kinds of record` : ""}.
        </>
      ) : <>No housing or building records were filed here in the twelve months to {monthLong(end)}.</>}
    </>
  );

  const rentPts = v.rent?.points.filter((p) => p.v != null) ?? [];
  const latest = rentPts[rentPts.length - 1];
  const base = rentPts.find((p) => p.year === 2010) ?? rentPts.find((p) => p.year === 2014) ?? rentPts.find((p) => p.year >= 2010);
  const ch = latest && base && base !== latest ? rentChange(base, latest) : null;

  const kindLine = [kind ?? (lot.lu ? LAND_USE[lot.lu] : null) ?? "Building", lot.u != null ? `${count(lot.u)} ${lot.u === 1 ? "home" : "homes"}` : null].filter(Boolean).join(", ");
  const facts: [string, React.ReactNode][] = [
    ["Built", lot.y ?? "–"], ["Floors", lot.f ?? "–"], ["Class", lot.c ?? "–"],
    ["Homes", lot.u != null ? count(lot.u) : "–"], ["All units", lot.ut != null ? count(lot.ut) : "–"],
    ["ZIP", lot.z ? <a href={localHref(`/z/${lot.z}`)} {...stylex.props(ps.a)}>{lot.z}</a> : "–"],
  ];
  const marks = has("sales.usd") ? sold.filter((x) => x.m >= START).map((x) => ({ at: x.m, label: x.usd != null && !partialSale(x.usd, lot.u) ? usdShort(x.usd) : "deed" })) : undefined;
  const nycha = (v.home?.pool ?? []).find((h) => h.key === "kind" && h.tag === "public housing");
  const report = (() => {
    const b = sun.brief;
    const lit = b && b.hours.length ? sunHeadline(v.bbl, { top: b.hours[b.hours.length - 1]!, ground: b.hours[0]!, up: b.up, buildings: b.buildings }) : null;
    const sunBasic = b && b.hours.length ? { top: b.hours[b.hours.length - 1]!, ground: b.hours[0]!, floors: b.hours.length, buildings: b.buildings } : null;
    // The sun has its own line at the top of the report (winterSunLine), so it isn't also a headline.
    const line = b && b.hours.length ? winterSunLine(b) : null;
    // Public housing is said once, in the header (nycha below), so the first card is a fact about the building
    // (Queensbridge North opens on its rats, not on what NYCHA is; home report audit, Nov 30).
    const pool = (v.home?.pool ?? []).filter((h) => !(h.key === "kind" && h.tag === "public housing"));
    return { items: line ? pickHeadlines(pool) : withSun(pickHeadlines(pool), lit), basics: { ...v.home?.basics, sun: sunBasic }, sunLine: line };
  })();
  const card = reportCard({ v, open, openLoaded: !!openMeta, bed, rat, sold, stab, salesLoaded: has("sales.usd") });
  const trail = [
    { label: place.borough },
    ...(place.nta ? [{ href: `/n/${place.nta}`, label: place.ntaName ?? place.nta }] : []),
    ...(place.tract ? [{ href: `/t/${place.tract}`, label: place.tractName?.replace("Census tract", "Tract") ?? place.tract }] : []),
    { label: title },
  ];

  const sunStage = (
    <MapColumn stage={<StreetStage v={v} title={title} sun={sun} mark={mark} />}>
      {sun.mode === "sun" ? (
        <Suspense fallback={null}>
          <SunPanel days={sun.days} chosen={sun.key} onDay={sun.setKey} minute={sun.minute} onMinute={sun.setMinute} d={sun.d}
            planned={v.planned ?? []} plans={sun.plans} onPlans={sun.setPlans} />
        </Suspense>
      ) : null}
    </MapColumn>
  );

  // Asked from the guide (ADR 0029, QA-116): the sunlight answer on its own, with the building
  // beside it; everything else on this page is one link away.
  if (simple)
    return (
      <Workspace
        trail={trail} rightLabel="Connected records" layout="simple" right={null}
        left={
          <>
            <nav aria-label="This answer" {...stylex.props(s.simpleBar)}>
              <BackButton />
              <a href={localHref("/")} {...stylex.props(s.simpleLink)}>New question</a>
              <a href={localHref(`/b/${v.bbl}${asked ? `?${new URLSearchParams({ a: asked })}` : ""}`)} {...stylex.props(s.simpleLink)}>Everything about this building</a>
            </nav>
            <header {...stylex.props(s.hd)}>
              <h1 {...stylex.props(s.h1)}>{title}</h1>
              {under ? <div {...stylex.props(s.where)}>{under}</div> : null}
              <div {...stylex.props(s.where)}>{place.ntaName ? `${place.ntaName}, ` : ""}{place.borough}{lot.z ? ` ${lot.z}` : ""}</div>
            </header>
            <Sunlight v={v} sun={sun} />
          </>
        }
        mid={sunStage}
      />
    );

  const stage = <StreetStage v={v} title={title} sun={sun} mark={mark} />;
  const sunPanel = sun.mode === "sun" ? (
    <Suspense fallback={null}>
      <SunPanel days={sun.days} chosen={sun.key} onDay={sun.setKey} minute={sun.minute} onMinute={sun.setMinute} d={sun.d}
        planned={v.planned ?? []} plans={sun.plans} onPlans={sun.setPlans} />
    </Suspense>
  ) : null;
  // The page at a glance (layout A): six groups, each with one line, and one group's detail at a time.
  const pool = (() => {
    const b = sun.brief;
    const lit = !report.sunLine && b && b.hours.length ? sunHeadline(v.bbl, { top: b.hours[b.hours.length - 1]!, ground: b.hours[0]!, up: b.up, buildings: b.buildings }) : null;
    const base = (v.home?.pool ?? []).filter((h) => !(h.key === "kind" && h.tag === "public housing"));
    return lit ? [...base, lit] : base;
  })();
  const station = withStation(report.basics, v.subway, !!v.trip).station;
  const calls311 = lanes.find((l) => l.key === "311")?.recent ?? 0;
  const groups = glanceGroups(pool, {
    building: [lot.y ? `Built ${lot.y}` : null, lot.f ? `${lot.f} ${lot.f === 1 ? "floor" : "floors"}` : null, lot.u ? `${count(lot.u)} ${lot.u === 1 ? "home" : "homes"}` : null].filter(Boolean).join(" · ") || null,
    pests: rat.n && !rat.rats ? `No rats found on ${count(rat.n)} ${rat.n === 1 ? "inspection" : "inspections"} in 3 years` : null,
    rent: stab?.last.units ? `${count(stab.last.units)} rent-stabilized ${stab.last.units === 1 ? "home" : "homes"}` : latest ? `Area median ${usd(latest.v!)} a month` : null,
    landlord: v.network ? `${count(v.network.n)} buildings, ${count(v.network.units)} homes` : lot.o ? prettyOwner(lot.o) : null,
    transit: station ? `${walkMin(station.m)} min to ${station.name}${station.routes ? ` (${station.routes})` : ""}` : null,
    street: [v.asp?.blocks.length ? "Street cleaning out front" : null, calls311 ? `${count(calls311)} 311 calls this year` : null].filter(Boolean).join(" · ") || null,
  });
  const inGroup = (k: GroupKey) => groups.find((g) => g.key === k)!.items;
  const school = report.basics.school;
  const panels: Record<GroupKey, React.ReactNode> = {
    building: (
      <>
        <HeadlineList items={inGroup("building")} />
        {v.openViol?.worst.length ? <StillOpen o={v.openViol} total={open.all} /> : null}
        <ReportCard title="Report card" aside="public records, this lot" rows={card} id="card" />
        <p {...stylex.props(s.lede)}>{lede}</p>
        <Sunlight v={v} sun={sun} />
        {school ? <div {...stylex.props(s.pad)}><Facts single rows={[["Zoned elementary school", <>{school.name}{school.above == null ? null : <span {...stylex.props(ps.dim)}> · {school.above ? "above" : "below"} similar schools</span>}</>]]} /></div> : null}
        {v.utilities ? <Suspense fallback={null}><Utilities {...v.utilities} /></Suspense> : null}
        {v.home?.better?.list.length ? <div {...stylex.props(s.pad)}><BetterNearby better={v.home.better} /></div> : null}
        <StudyLinks nta={place.nta} />
        <Worth w={v.worthLot} id="worth-lot" name="This building" lead="Against buildings like it, beyond what this page answers:" />
        <Worth w={v.worth} name={place.tractName?.replace("Census tract", "Tract") ?? "This tract"} lead="About the tract around it, beyond what this page answers:" />
          <div {...stylex.props(s.actions)}>
            {place.tract ? <a href={localHref(`/?sel=tract:${place.tract}`)} {...stylex.props(ps.action)}>Open the tract on the map</a> : null}
          </div>
          <dl {...stylex.props(s.facts)} aria-label="Tax lot facts" id="facts">
            {facts.map(([k, x]) => <div key={k}><dt {...stylex.props(s.fk)}>{k}</dt><dd {...stylex.props(s.fv)}>{x}</dd></div>)}
          </dl>
          <p {...stylex.props(s.factsCap)}>
            From the city's tax lot file (PLUTO{meta.plutoAsOf ? `, ${NY_DATE(meta.plutoAsOf)}` : ""}). Homes are residential units; all units include stores and offices.
            {kind || lot.lu ? ` ${[kind && lot.c ? `Class ${lot.c} is the city's code for ${kind.toLowerCase()}` : kind, lot.lu ? LAND_USE[lot.lu] : null].filter(Boolean).join("; ")}.` : ""}
            {openMeta ? ` Open violations are housing code violations from the city's housing agency (HPD) not yet closed${openMeta.asOf ? `, as of ${NY_DATE(openMeta.asOf)}` : ""}; closed means HPD recorded the fix.` : ""}
            {meta.lanes.some((l) => l.key === "bedbug") ? " Bedbug filings are the owner's own yearly report to HPD." : ""}
            {meta.lanes.some((l) => l.key === "rodent") ? " Rat visits are the Health Department's initial and follow-up inspections." : ""}
          </p>
          <Panel title="Inside" id="inside">
            <LinkList rows={[
              ...(place.tract ? [{ href: `/t/${place.tract}`, label: place.tractName?.replace("Census tract", "Tract") ?? place.tract, sub: "census tract" }] : []),
              ...(place.nta ? [{ href: `/n/${place.nta}`, label: place.ntaName ?? place.nta, sub: "neighborhood" }] : []),
              ...(lot.z ? [{ href: `/z/${lot.z}`, label: `ZIP ${lot.z}` }] : []),
            ]} />
          </Panel>
          <Panel title="Data" id="data" caption={<>Building files rebuilt {NY_DATE(meta.refreshed)}. Every number here is a count of public records; nothing is estimated except rent.</>}>
            <Facts single rows={[["Lots in the city", count(meta.lots)], ["Record types loaded", `${meta.lanes.length} of ${BUILDING_LANES.length}`]]} />
          </Panel>
      </>
    ),
    pests: (
      <>
        <HeadlineList items={inGroup("pests")} />
        {inGroup("pests").length ? null : <Empty>No rats, bedbugs or flood risk stand out in the city's records for this building.</Empty>}
        {money.insurance ? <Suspense fallback={null}><InsuranceLine items={report.items} /></Suspense> : null}
      </>
    ),
    rent: (
      <>
        <HeadlineList items={inGroup("rent")} />
          {v.rent && latest ? (
            <Panel title="Rent in this tract" aside={`${v.rent.baseYear ?? ""} dollars`} id="rent"
              caption={<>
                Median gross rent in {place.tractName?.replace("Census tract", "tract") ?? "this tract"}, all renter households, not this building.
                The band is the 90% margin of error; the dashed line is the neighborhood and the dotted line the typical tract in the city. Each point is a
                five-year ACS estimate, so neighboring points share years. Hollow points are top-coded. Below, the tract against all {v.rent.stand?.amount?.of.toLocaleString("en-US") ?? ""} tracts,
                on the map's color key. Source: {v.rent.source}.
              </>}>
              <p {...stylex.props(s.rentLede)}>
                <b {...stylex.props(ps.b)}>{usd(latest.v!, latest.m)}{latest.top ? " or more" : ""}</b> a month{latest.m != null ? ` (${moeUsd(latest.m, latest.v!)})` : ""} in {latest.period}
                {ch ? (ch.clear
                  ? <>, <b {...stylex.props(ps.b)}>{pct(ch.pct)}</b> since {base!.period} after inflation.</>
                  : <>, {pct(ch.pct)} since {base!.period} after inflation, which is within the margin of error, so not a clear change.</>) : "."}
              </p>
              <RentBand rent={v.rent} label="This tract" />
              {v.rent.stand ? <div {...stylex.props(s.stand)}><Standing stand={v.rent.stand} period={latest.period} of="tracts" name="This tract" /></div> : null}
            </Panel>
          ) : null}
          {stab ? (
            <Panel title="Rent-stabilized homes" aside={`${stab.first.year} to ${stab.last.year} bills`} id="stabilized"
              caption={<>
                Rent-stabilized means the rent can only rise by what the city's Rent Guidelines Board allows each year, and the tenant can always renew the lease.
                Units the owner reported as rent-stabilized on the lot's property tax bill each year. The dashed line is the homes on the lot today;
                a year with no bar had no bill on file. Sources: {meta.rentstab?.sources.join("; ") ?? "DOF tax bills"}.
              </>}>
              {/* The report's Rent line and the chart's own label already say it. */}
              <Stabilized years={stab.years} homes={lot.u} />
            </Panel>
          ) : null}
      </>
    ),
    landlord: (
      <>
        <HeadlineList items={inGroup("landlord")} />
        {watch ? <SaleWatch w={watch} /> : null}
          {v.network ? (
            <Panel title="Landlord network" aside={lotsText(v.network.n)} id="network"
              caption={<>Grouped from HPD registrations: owners that share a name, a business address or a head officer. People's names are used only as hidden keys, never shown. One- and two-family homes are never included. A link can be wrong; the network page shows the evidence for each lot.</>}>
              {v.network.record ? <p {...stylex.props(s.more)}>{networkRecordText(v.network.record)}</p> : null}
              <LinkList rows={v.network.lots.slice(0, 8).map(([b, a, u]) => ({ href: `/b/${b}`, label: prettyAddress(a) ?? formatBbl(b), value: u ? `${count(u)} ${u === 1 ? "home" : "homes"}` : null }))} />
              <p {...stylex.props(s.more)}><a href={localHref(`/o/${v.network.id}`)} {...stylex.props(ps.a)}>Every lot and its evidence</a></p>
            </Panel>
          ) : null}
          {/* "Same owner: 1 lot" under "Landlord network: 5 lots" read as a contradiction: the network says it all. */}
          {v.network && !v.owner?.lots.length ? null : <Panel title="Same owner" aside={v.owner ? lotsText(v.owner.n) : undefined} id="owner"
            caption={v.owner ? <>Lots whose owner of record is spelled the same way, {count(v.owner.units)} homes in all. {v.network ? "The landlord network also joins different LLC names." : "Different LLC names are joined only in landlord networks."}</>
              : lot.oh === "small" ? <>One- and two-family homes are usually owned by a person, so their owner is not shown and they are not linked.</> : undefined}>
            {v.owner && v.owner.lots.length ? (
              <LinkList rows={v.owner.lots.slice(0, 10).map(([b, a, u]) => ({ href: `/b/${b}`, label: prettyAddress(a) ?? formatBbl(b), value: u ? `${count(u)} ${u === 1 ? "home" : "homes"}` : null }))} />
            ) : <Empty>{lot.o ? "No other lots under this name." : lot.oh === "small" ? "Not shown." : meta.owners ? "No owner on file." : "Owners are not loaded in this build."}</Empty>}
            {v.owner && v.owner.lots.length > 10 ? <p {...stylex.props(s.more)}>and {count(v.owner.n - 1 - 10)} more</p> : null}
          </Panel>}
          {has("sales.usd") && sold.length ? (
            <Panel title="Sales" aside={`${count(laneSum(lot.e.sales))} in the sales file`} id="sales"
              caption={<>
                Sales the Department of Finance recorded with a price over $10,000. A sale of several lots shows its whole price on each one; two sales in one month show their total.
                {/* Stuy Town's "1 recorded" beside the timeline's $4 billion deeds read as a contradiction (review, Nov 30). */}
                {v.life ? " The timeline lists deeds from the property records, which this file can miss." : null}
              </>}>
              <Facts single rows={sold.slice(0, 8).map((x) => [monthShort(x.m), x.usd != null ? <>{usd(x.usd)}{partialSale(x.usd, lot.u) ? <span {...stylex.props(ps.dim)}> · a deed for part of it, not the building's price</span> : x.n > 1 ? <span {...stylex.props(ps.dim)}> · {x.n} sales</span> : null}</> : <span {...stylex.props(ps.dim)}>no price</span>])} />
            </Panel>
          ) : null}
        {v.life?.events.length ? <div {...stylex.props(s.pad)}><LifeOfBuilding life={v.life} /></div> : null}
      </>
    ),
    transit: (
      <>
        <HeadlineList items={inGroup("transit")} />
        {v.subway ? <Suspense fallback={null}><SubwayPanel f={v.subway} at={lot.lon != null && lot.lat != null ? [lot.lon, lot.lat] : undefined} trip={v.trip} /></Suspense>
          : <Empty>{station ? `${station.name} is the nearest station.` : "No subway station is near enough to walk."}</Empty>}
      </>
    ),
    street: (
      <>
        <HeadlineList items={inGroup("street")} />
        {v.asp?.blocks.length && lot.lon != null && lot.lat != null ? <Suspense fallback={null}><StreetCleaning near={v.asp} at={[lot.lon, lot.lat]} /></Suspense> : null}
        {/* One row until asked: a live picture costs a fetch every few seconds. */}
        {lot.lon != null && lot.lat != null ? <Suspense fallback={null}><NearestCam lon={lot.lon} lat={lot.lat} Box={Panel} folded /></Suspense> : null}
        {v.restroom ? <Suspense fallback={null}><RestroomLine near={v.restroom} /></Suspense> : null}
          {v.around && v.around.top.length ? (
            <Panel title="Most active nearby" aside="this tract, 36 months" id="around"
              caption="Lots in the same census tract with the most housing code violations, then the most records of any kind, in the last 36 months.">
              <LinkList onMark={setMark} rows={v.around.top.map(([b, a, u, h, all]) => ({ href: busiestHref(b, h), mark: b, label: prettyAddress(a) ?? formatBbl(b), sub: u ? `${count(u)} homes` : undefined, value: h ? `${count(h)} ${h === 1 ? "violation" : "violations"}` : `${count(all)} ${all === 1 ? "record" : "records"}` }))} />
            </Panel>
          ) : null}
          {v.block?.length ? (
            <Panel title="On this block" aside={`block ${Number(v.bbl.slice(1, 6))}`} id="block">
              <LinkList onMark={setMark} rows={v.block.map(([b, a, u]) => ({ href: `/b/${b}`, mark: b, label: prettyAddress(a) ?? formatBbl(b), value: u ? `${count(u)} ${u === 1 ? "home" : "homes"}` : null }))} />
            </Panel>
          ) : null}
      </>
    ),
  };
  return (
    <Workspace
      trail={trail} rightLabel="Connected records" layout="simple" right={null}
      left={
        <>
          {/* #home-report lands here, on the name, so the first screen says whose report it is (QA-165). */}
          <div id="home-report" {...stylex.props(s.top)}>
          <header {...stylex.props(s.hd)}>
            <div {...stylex.props(s.ty)}><span>{kindLine}</span></div>
            <h1 {...stylex.props(s.h1)}>{title}</h1>
            {under ? <div {...stylex.props(s.where)}>{under}</div> : null}
            <div {...stylex.props(s.where)}>
              {place.ntaName ? `${place.ntaName}, ` : ""}{place.borough}{lot.z ? ` ${lot.z}` : ""}
            </div>
            {nycha ? (
              <div {...stylex.props(s.owner)}>
                {nycha.href.includes("pact") ? (
                  <><b {...stylex.props(ps.b)}>Public housing, managed by a private company for NYCHA (PACT).</b> {nycha.body}{" "}</>
                ) : (
                  <><b {...stylex.props(ps.b)}>Public housing, run by the city's Housing Authority (NYCHA).</b> Rent is about 30% of household income, and repairs go to NYCHA (the MyNYCHA app or 718-707-7771), not 311, so the city's records below show only part of what goes wrong.{" "}</>
                )}
                <a href={localHref(nycha.href)} {...stylex.props(s.ownerA)}>{nycha.go}</a>
              </div>
            ) : lot.o ? <div {...stylex.props(s.owner)}>Owner of record <b {...stylex.props(ps.b)}>{prettyOwner(lot.o)}</b>
              {/* One name a renter can read: a second LLC name here read as a second owner (review, Nov 30). */}
              {v.network && !sameOwner(lot.o, v.network.name) ? <>, part of a <a href={localHref(`/o/${v.network.id}`)} {...stylex.props(s.ownerA)}>landlord group of {count(v.network.n)} buildings</a></> : null}</div>
              : lot.oh === "small" ? <div {...stylex.props(s.owner)}>Owner not shown for one- and two-family homes</div> : null}
            {/* On the first screen: weighing two homes starts here, and the link opens on the same home. */}
            <div {...stylex.props(s.doRow)}>
              {/* A lot with no homes (a terminal, a stadium, an office tower) has no home to weigh. */}
              {(lot.u ?? 0) > 0 ? <a href={localHref(`/compare?e=lot:${v.bbl}`)} {...stylex.props(s.doBtn, s.doMain)}>Compare with another home</a> : null}
              <Share title={title} text={`${title}: what the city's own records say about this building.`} label="Share" style={s.doBtn} />
            </div>
          </header>
          {report.sunLine ? <div {...stylex.props(s.pad)}><SunRow line={report.sunLine} onSun={() => sun.open(false)} /></div> : null}
          </div>
          <GlanceTabs groups={groups} panels={panels} first={firstGroup(pool)}
            // Before hydration the phone's slot is an empty box of the stage's size (CSS hides it on a wide
            // screen), so the street map is requested once, by the one stage that is mounted.
            slot={phone === true ? <><PhoneStage>{stage}</PhoneStage>{sunPanel}</> : phone === null ? <PhoneStage>{null}</PhoneStage> : null} />
          {/* The other addresses and the lot number, after the report so the first screen is facts (audit, Nov 30). */}
          <p {...stylex.props(s.lotLine)}>
            {also.length ? <>Also {also.join(", ")} · </> : null}
            <span {...stylex.props(s.id)} title="The city's borough, block and lot number for this property (BBL)">Tax lot {formatBbl(v.bbl)}</span>
          </p>
        </>
      }
      mid={
        <MapColumn stage={phone !== true ? stage : null} phoneElsewhere>
          {phone ? null : sunPanel}
          <div {...stylex.props(s.strip)} id="strip">
            {focus ? <Suspense fallback={null}><LaneFocus bbl={v.bbl} lane={lanes.find((l) => l.key === focus.key)!} c={focus.c ? unpack(lot.e["hpdviol:C"]) : null} end={end}
              openHere={focus.key === "hpdviol" && !!v.openViol?.worst.length} /></Suspense> : null}
            <EventStrip focus={focus?.key} laneHref={(k) => (focus?.key === k ? "#strip" : `#lane-${k}`)}
              lanes={lanes} start={START} end={end} label="Records filed against this lot by month"
              recentLabel="12 months" totalLabel="Since 2010" unitWord="month"
              ticks={ticks} fmt={monthLong} {...(marks?.length ? { marks } : {})}
              caption={<>
                Every record filed against this lot, one mark per month; taller means more, on a square-root scale so a single record still shows.
                Brighter housing code marks are the most serious violations, the ones the city calls immediately hazardous (class C); brighter rat marks are inspections that found rats. Hatching is before a source starts.
                {marks?.length ? " Dashed lines are recorded sales." : ""}
                {notLoaded.length ? ` Not loaded in this build yet: ${notLoaded.join(", ")}.` : ""}
                {" "}HPD is the city's housing agency and DOB its Department of Buildings; ECB violations are Buildings tickets judged at the city's hearings office.
                {" "}Sources: NYC Open Data (HPD; DOB; DOF, the Finance Department, for sales; DOHMH, the Health Department; city marshals for evictions; 311), through {monthShort(end)}.
              </>}
            />
          </div>
        </MapColumn>
      }
    />
  );
}

const FT = 0.3048;
const plainAddress = (a: string) => a.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
/** "About 7½ hours": rounded to the half hour, as the sun view's lanes are. */
function aboutHours(h: number) {
  const r = Math.round(h * 2) / 2;
  if (r <= 0) return h > 0 ? "under half an hour" : "no direct sun";
  const whole = Math.floor(r);
  return `about ${r % 1 ? `${whole || ""}½` : whole} ${r <= 1 ? "hour" : "hours"}`;
}
/** "About 8½" without the unit, for a second figure in the same sentence. */
const bare = (h: number) => aboutHours(h).replace(/ hours?$/, "");

/**
 * Sunlight and what is coming, answered on the page with no toggling (ADR 0025): the top and ground
 * floors' direct sun on the shortest day, worked out in the 3D view's worker once the page is idle,
 * and the nearest approved new building with the sun it would take. Each line opens the sun view.
 */
function Sunlight({ v, sun }: { v: BuildingView; sun: SunState }) {
  const can = !!v.footprints && v.lot.lon != null && v.lot.lat != null;
  const q = v.planned?.[0];
  const b = sun.brief;
  if (!q && (!can || b === null)) return null;
  const n = b?.hours.length ?? 0;
  // One answer with the 3D view's label (QA-115): the same floor and the same words for what it takes.
  const loss = b?.kept ? planLoss(b.hours, b.kept) : null;
  return (
    <section id="sunlight" aria-labelledby="sunlight-h" {...stylex.props(s.plan)}>
      <div {...stylex.props(s.planHd)}>
        <h2 id="sunlight-h" {...stylex.props(s.planH)}>{can && b !== null ? "Sunlight" : "Planned nearby"}</h2>
        {can && b !== null ? <span {...stylex.props(s.planWhen)}>Dec 21, the shortest day</span> : null}
      </div>
      {can && b !== null ? (
        <div {...stylex.props(s.planRow)}>
          <span aria-hidden="true" {...stylex.props(s.planMark)}>☀</span>
          <p {...stylex.props(s.planP)}>
            {b === undefined ? "Working out the sun on each floor…"
              : <>
                  <b {...stylex.props(ps.b)}>{sunVerdict(b.hours[n - 1] ?? 0, b.hours[0] ?? 0, b.up)}</b>{" "}
                  {n <= 1 ? <>It gets <b {...stylex.props(ps.b)}>{aboutHours(b.hours[0] ?? 0)}</b> of direct sun</>
                    : <>Top floor: <b {...stylex.props(ps.b)}>{aboutHours(b.hours[n - 1]!)}</b> of direct sun, ground floor <b {...stylex.props(ps.b)}>{bare(b.hours[0]!)}</b></>}
                  {`, of the ${daylightHours(b.up)} hours the sun is up.`}
                  {(b.buildings ?? 1) > 1 ? ` Measured at ${acrossWords(b.buildings)}.` : ""}
                  {b.summer ? (n <= 1 ? ` On Jun 21, the longest day: ${aboutHours(b.summer.hours[0] ?? 0)} of ${daylightHours(b.summer.up)}.`
                    : ` On Jun 21, the longest day: ${aboutHours(b.summer.hours[b.summer.hours.length - 1] ?? 0)} at the top and ${bare(b.summer.hours[0] ?? 0).replace(/^about /, "")} on the ground floor, of ${daylightHours(b.summer.up)}.`) : ""}
                </>}
            {" "}<button type="button" onClick={() => sun.open(false)} {...stylex.props(s.planBtn)}>See the sun hour by hour, floor by floor</button>
          </p>
        </div>
      ) : null}
      {q ? (
        <div {...stylex.props(s.planRow, can && b !== null && s.planNext)}>
          <span aria-hidden="true" {...stylex.props(s.planMark)}>▲</span>
          <p {...stylex.props(s.planP)}>
            <b {...stylex.props(ps.b)}>A {count(q.stories)}-story building {q.status === "permitted" ? "has its permit" : "has approved plans"}, {count(q.distM)} m to the {q.side}.</b>
            {b?.kept ? (loss ? <> Once it&apos;s up, it would cost {n > 1 ? floorWords(loss.floor) : "the building"} <b {...stylex.props(ps.b)}>{lossWords(loss.lost)}</b> of direct sun on the shortest day{aboutHours(loss.to) !== aboutHours(loss.from) ? ` (${aboutHours(loss.to)} instead of ${aboutHours(loss.from).replace(/^about /, "")})` : ""}{loss.every ? ", and every floor would lose some" : ""}.</>
              : " In winter it wouldn't cut the direct sun here.") : null}{" "}
            <span {...stylex.props(s.planWhen)}>
              {count(Math.round(q.heightM / FT))} ft{q.address ? `, at ${plainAddress(q.address)}` : ""}. {q.status === "permitted" ? `Permit issued ${NY_DATE(`${q.since}T12:00:00Z`)}` : `Plans approved ${NY_DATE(`${q.since}T12:00:00Z`)}, no permit yet`} · DOB job {q.job}
            </span>
            {can && b !== null ? <>{" "}<button type="button" onClick={() => sun.open(true)} {...stylex.props(s.planBtn)}>See what it would take</button></> : null}
          </p>
        </div>
      ) : null}
    </section>
  );
}

/**
 * The stage's view and the sun view's day (ADR 0023): held by the page, since the stage draws the sun
 * and the panel under it sets the day and the clock.
 */
/** media.phone's query, for script (StyleX consts are compiled away). */
const PHONE_Q = "(max-width: 899.98px)";

function useSun(stored?: BuildingView["sun"]) {
  const [mode, setMode] = useState<"3d" | "plan" | "sun">("3d");
  const [days] = useState(() => sunDays());
  const [key, setKey] = useState<SunKey>("today");
  const [minute, setMinute] = useState(() => nyMinuteNow());
  const [got, setGot] = useState<DaySummary | null>(null);
  // Planned buildings stand in the sun view until switched off (ADR 0025).
  const [plans, setPlans] = useState(true);
  // The page's sunlight brief: undefined while it is worked out, null when there is no 3D view to work it out in.
  // Worked out ahead for most lots (the lotsun set), so it shows with the page.
  const [brief, setBrief] = useState<SunBrief | null | undefined>(() => (stored ? briefOf(stored.lot, stored.days) : undefined));
  const briefDay = days.find((d) => d.key === "dec")!.day;
  const summerDay = days.find((d) => d.key === "jun")!.day;
  const day = days.find((d) => d.key === key)!.day;
  const d = got && got.day === day ? got : null;
  // Opened from the Sunlight box or a sunlight question: the clock goes to the moment that shows the point
  // (the most floors in sun, or the most sun the planned building would take), not to the time it is now.
  const [aim, setAim] = useState<"sun" | "loss" | null>(null);
  // A day that arrives with the clock outside daylight starts at its middle.
  useEffect(() => {
    if (!d) return;
    if (aim && d.day === briefDay && (aim === "sun" || d.kept)) {
      setMinute(telling(d, aim));
      setAim(null);
    } else if (minute < d.sunrise || minute > d.sunset) setMinute(Math.round((d.sunrise + d.sunset) / 20) * 10);
  }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  // Open the sun view on the shortest day, with or without the planned buildings, and bring the stage into view.
  const open = (withPlans: boolean) => {
    setMode("sun");
    setKey("dec");
    setPlans(withPlans);
    setAim(withPlans ? "loss" : "sun");
    // On a phone the stage goes to the top, so the floors' sun under it shows too.
    document.getElementById("stage")?.scrollIntoView({ block: matchMedia(PHONE_Q).matches ? "start" : "nearest" });
  };
  // A question about sunlight lands here with #sunlight: the sun view opens on the shortest day.
  useEffect(() => {
    if (location.hash === "#sunlight") {
      setMode("sun");
      setKey("dec");
      setAim("sun");
    }
    // And a link to #sunlight on the page itself (the report's sun line) opens it too, not just the box.
    const go = () => {
      if (location.hash === "#sunlight") open(false);
    };
    addEventListener("hashchange", go);
    return () => removeEventListener("hashchange", go);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { mode, setMode, days, key, setKey, minute, setMinute, day, d, onDay: setGot, plans, setPlans, brief, setBrief, briefDay, summerDay, open };
}
type SunState = ReturnType<typeof useSun>;

const PHONE = "(max-width: 899.98px)";

/** The stage: the street map, the network or owner over it, and the key. */
/** Two spellings of one owner ("EXAMPLE OWNER LLC" and "Example Owner, L.L.C."). */
const sameOwner = (a: string, b: string) => {
  const k = (x: string) => x.toUpperCase().replace(/[^A-Z0-9]+/g, " ").replace(/\b(L ?L ?C|INC|CORP|CO|LP|LTD)\b/g, "").trim();
  return k(a) === k(b);
};

function StreetStage({ v, title, sun, mark }: { v: BuildingView; title: string; sun: SunState; mark: string | null }) {
  const net = v.network, own = !net && v.owner && v.owner.n > 1 ? v.owner : null;
  // A map that fails to draw leaves the stage empty with a note, never a broken image.
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  // An error before hydration has no listener yet; read it off the element.
  useEffect(() => { const el = img.current; if (el?.complete && !el.naturalWidth) setFailed(true); }, []);
  const map = failed ? null : v.map;
  // The pointed-at row's address, tagged over that building in the 3D view (QA r60).
  const markRow = mark ? (v.around?.top.find((r) => r[0] === mark) ?? v.block?.find((r) => r[0] === mark)) : undefined;
  const markName = markRow ? (prettyAddress(markRow[1]) ?? formatBbl(markRow[0])) : null;
  // The 3D view: wanted once the page is idle, or at once on intent (pointer or focus on the stage).
  const { lot } = v;
  const can3d = !!v.footprints && lot.lon != null && lot.lat != null;
  const [want, setWant] = useState(false);
  const [ok3d, setOk3d] = useState<boolean | null>(null);
  const { mode, setMode } = sun;
  // Fetch the 3D view's code and the footprints around the lot at once, which costs the page nothing;
  // drawing waits for idle, so the building rises soon after instead of seconds later.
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
  const show3d = want && ok3d !== false && mode !== "plan";
  const on3d = ok3d === true && mode !== "plan";
  // "Tap" on a touch screen, "Click" with a mouse; worked out after the first paint so the server's page matches.
  const [tapWord, setTapWord] = useState("Click");
  const [turned, setTurned] = useState(false);
  const [reset, setReset] = useState(0);
  // Zoom for every view (+ and −, as well as the wheel and a pinch), and a full-window view to see it large.
  const [zoom, setZoom] = useState({ n: 0, by: 1 });
  const zoomIn = () => setZoom((z) => ({ n: z.n + 1, by: ZOOM_STEP }));
  const zoomOut = () => setZoom((z) => ({ n: z.n + 1, by: 1 / ZOOM_STEP }));
  // A switch between 3D and Sunlight starts from the first framing: a zoom kept from one view could
  // leave the other showing nothing but one wall.
  const lastMode = useRef(mode);
  useEffect(() => {
    if (lastMode.current === mode) return;
    lastMode.current = mode;
    setReset((n) => n + 1);
  }, [mode]);
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!full) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [full]);
  useEffect(() => { if (matchMedia("(pointer: coarse)").matches) setTapWord("Tap"); }, []);
  const intent = can3d && !want ? () => setWant(true) : undefined;
  // The landlord card: open by default on a wide screen, folded on a phone; a tap on it or × decides.
  const [card, setCard] = useState<"open" | "shut" | null>(null);
  const cardEl = useRef<HTMLDivElement>(null);
  useEscape(card === "open", () => setCard("shut"));
  useEffect(() => {
    if (card !== "open" || !matchMedia(PHONE).matches) return;
    // On a phone a tap outside it, or a scroll, folds it again.
    const away = (e: PointerEvent) => { if (!cardEl.current?.contains(e.target as Node)) setCard("shut"); };
    const fold = () => setCard("shut");
    const t = setTimeout(() => { document.addEventListener("pointerdown", away); addEventListener("scroll", fold, { passive: true, once: true }); }, 0);
    return () => { clearTimeout(t); document.removeEventListener("pointerdown", away); removeEventListener("scroll", fold); };
  }, [card]);
  return (
    <div id="stage" {...stylex.props(s.intent, full && s.full)} onPointerEnter={intent} onFocus={intent}>
      {map ? (
        <PanMap img={img} src={map} wide={`${map}&s=2`} onError={() => setFailed(true)} alt={`Street map: ${title} and the other lots on its block`} active={!on3d} zoom={zoom} />
      ) : <div {...stylex.props(s.noMap)}>{v.map ? "The street map could not be drawn." : "The street map appears once the basemap is published."}</div>}
      {/* In the sun view the card would hide what the sun falls on (and a planned building to the west). */}
      {(net || own) && mode !== "sun" ? (
        <>
        {/* The card would cover the building (QA-186; on a phone the whole map): it starts as one line to open, with a close. */}
        <button type="button" aria-expanded={false} onClick={() => setCard("open")}
          {...stylex.props(s.overTab, card === "open" ? s.gone : s.shown, on3d && s.phoneGone)}>
          {net ? "Landlord network" : "Same owner"} · {lotsText((net ?? own)!.n)} <span aria-hidden="true">▾</span>
        </button>
        <div ref={cardEl} {...stylex.props(s.over, card === "open" ? s.block : s.gone)}>
          <div {...stylex.props(s.overK)}><span>{net ? "Landlord network" : "Same owner"}</span>
            <span {...stylex.props(s.overR)}>{lotsText((net ?? own)!.n)}
              <button type="button" aria-label={`Close ${net ? "Landlord network" : "Same owner"}`} onClick={() => setCard("shut")} {...stylex.props(s.overX)}>×</button></span></div>
          {net ? (
            <>
              <p {...stylex.props(s.overP)}>
                {/* The owner of record and the network's name differ more often than not: say how they relate (QA-33). */}
                {v.lot.o && !sameOwner(v.lot.o, net.name) ? (
                  <>
                    This building's owner, <b {...stylex.props(ps.b)}>{prettyOwner(v.lot.o)}</b>, is one of {count(net.orgs)} owner names that HPD filings tie together.{" "}
                    {looksLikeAddress(net.name)
                      ? <>The <a href={localHref(`/o/${net.id}`)} {...stylex.props(s.overA)}>network</a> has no company name on file and holds {count(net.units)} homes in all.</>
                      : <>The network is named after the owner on most of its lots, <a href={localHref(`/o/${net.id}`)} {...stylex.props(s.overA)}>{networkTitle(net.name, net.office)}</a>, and holds {count(net.units)} homes in all.</>}
                  </>
                ) : (
                  <>
                    <a href={localHref(`/o/${net.id}`)} {...stylex.props(s.overA)}>{networkTitle(net.name, net.office)}</a> owns {count(net.units)} homes
                    {net.orgs > 1 ? ` under ${count(net.orgs)} owner names` : ""}.
                  </>
                )}
              </p>
              {net.record ? (
                <p {...stylex.props(s.overP)}>
                  {networkRecordText(net.record)}{" "}
                  <a href={localHref(`/o/${net.id}`)} {...stylex.props(s.overA)}>See its buildings</a>
                </p>
              ) : null}
              {net.via.length ? (
                <div {...stylex.props(s.via)}>
                  <span>How this building is linked</span>
                  <ul aria-label="How this building is linked" {...stylex.props(s.viaList)}>{net.via.slice(0, 3).map((k, i) => <li key={i}>{keyText(k)}{k.n > 1 ? ` · ${lotsText(k.n)}` : ""}</li>)}</ul>
                </div>
              ) : null}
            </>
          ) : (
            <p {...stylex.props(s.overP)}><b {...stylex.props(ps.b)}>{prettyOwner(own!.name)}</b> owns {count(own!.units)} {own!.units === 1 ? "home" : "homes"} on {lotsText(own!.n)} in the city.</p>
          )}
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
            onTurned={setTurned} reset={reset} zoom={zoom} mark={mark} markName={markName}
            {...(v.planned?.length ? { planned: v.planned } : {})} />
        </Suspense>
      ) : null}
      {ok3d ? (
        <div {...stylex.props(s.viewsRow)}>
        {on3d && turned ? <button type="button" onClick={() => setReset((n) => n + 1)} {...stylex.props(s.reset)}>Reset view</button> : null}
        <button type="button" aria-pressed={full} onClick={() => setFull((f) => !f)} {...stylex.props(s.reset)}>{full ? "Close" : "Expand"}</button>
        <div role="group" aria-label="Stage view" {...stylex.props(s.views)}>
          <button type="button" aria-pressed={mode === "plan"} onClick={() => setMode("plan")} {...stylex.props(s.view, mode === "plan" && s.viewOn)}>Plan</button>
          <button type="button" aria-pressed={mode === "3d"} onClick={() => setMode("3d")} {...stylex.props(s.view, mode === "3d" && s.viewOn)}>3D</button>
          <button type="button" aria-pressed={mode === "sun"} onClick={() => setMode("sun")} {...stylex.props(s.view, mode === "sun" && s.viewOn, s.viewSun)}>Sunlight</button>
        </div>
        </div>
      ) : null}
      {map || ok3d ? (
        <div role="group" aria-label="Zoom" {...stylex.props(s.zoom)}>
          <button type="button" aria-label="Zoom in" onClick={zoomIn} {...stylex.props(s.zoomBtn)}>+</button>
          <button type="button" aria-label="Zoom out" onClick={zoomOut} {...stylex.props(s.zoomBtn)}>−</button>
        </div>
      ) : null}
      {on3d && mode === "sun" ? (
        <div {...stylex.props(s.legend)} aria-hidden="true">
          <span><i {...stylex.props(s.sw, s.swThis)} />This building</span>
          <span><i {...stylex.props(s.sw, s.swSun)} />Wall in direct sun</span>
          <span>Drag to turn</span>
          {sun.plans && v.planned?.length ? <><span><i {...stylex.props(s.sw, s.swLost)} />Sun it would take</span><span><i {...stylex.props(s.sw, s.swPlan)} />Planned</span></> : <span>Dark ground is shadow</span>}
          <span {...stylex.props(s.attr)}>Outlines and heights: NYC Open Data</span>
        </div>
      ) : on3d ? (
        <div {...stylex.props(s.legend)} aria-hidden="true">
          <span><i {...stylex.props(s.sw, s.swThis)} />This building</span>
          <span><i {...stylex.props(s.sw, s.swNear)} />Neighbors</span>
          {v.planned?.length ? <span><i {...stylex.props(s.sw, s.swPlan)} />Planned</span> : null}
          <span>Drag to turn{tapWord === "Tap" ? " · tap a neighbor to open it" : ""}</span>
          <span {...stylex.props(s.attr)}>Outlines and heights: NYC Open Data</span>
        </div>
      ) : map ? (
        <div {...stylex.props(s.legend)} aria-hidden="true">
          <span><i {...stylex.props(s.sw, s.swThis)} />This lot</span>
          <span><i {...stylex.props(s.sw, s.swBlock)} />Same block</span>
          <span {...stylex.props(s.attr)}>© OpenStreetMap</span>
        </div>
      ) : null}
    </div>
  );
}

/** The five questions people ask first, answered from this lot's records; a question whose data is not in the build is left out. */
function reportCard({ v, open, openLoaded, bed, rat, sold, stab, salesLoaded }: {
  v: BuildingView; open: ReturnType<typeof openViolations>; openLoaded: boolean; bed: ReturnType<typeof lastBedbug>;
  rat: ReturnType<typeof rodents>; sold: ReturnType<typeof sales>; stab: ReturnType<typeof stabilized>; salesLoaded: boolean;
}): CardRow[] {
  const { lot, meta } = v;
  const out: CardRow[] = [];
  // Who owns it, first: the network behind the LLC (never a person's name), how big, its worst building.
  const net = v.network;
  if (net)
    out.push({ q: "Who's the landlord?", a: <a href={localHref(`/o/${net.id}${net.record?.worst ? "#worst" : ""}`)} {...stylex.props(ps.a)}>{landlordName(lot.o, net)}</a>,
      sub: landlordSub(net, v.bbl, (a) => prettyAddress(a) ?? "a building"), bad: (net.record?.pct ?? 0) >= 75 });
  else if (lot.o && v.owner && v.owner.n > 1)
    out.push({ q: "Who's the landlord?", a: prettyOwner(lot.o), sub: `Owns ${count(v.owner.n)} lots and ${count(v.owner.units)} homes under this name` });
  if (openLoaded) {
    const issued = laneSum(lot.e.hpdviol);
    // HPD doesn't enforce the housing code in NYCHA buildings, so an empty HPD record there is not a clean one.
    if (v.housing === "public" && !open.all && !issued)
      out.push({ q: "Violations fixed?", a: "Not in HPD's records", dim: true, sub: "Public housing repairs are NYCHA's; HPD doesn't inspect here" });
    else out.push(open.all
      ? { q: "Violations fixed?", a: <>{count(open.all)} open{open.c ? ` · ${count(open.c)} immediately hazardous` : ""}</>, bad: open.c > 0,
          sub: issued >= open.all ? `${count(issued - open.all)} of ${count(issued)} on file are closed` : "The city's housing agency (HPD) closes one when it records the fix" }
      : { q: "Violations fixed?", a: "None open", sub: issued ? `All ${count(issued)} on file are closed` : "None issued in the years this page covers" });
  }
  // A one- or two-family house never files a bedbug report and has no stabilized homes to count:
  // an empty answer there reads as a gap. Its cards show only what the city did record.
  const small = lot.u != null && lot.u < 3;
  if (meta.lanes.some((l) => l.key === "bedbug") && !(small && !bed))
    out.push(bed
      ? { q: "Bedbugs?", a: bed.units ? `${count(bed.units)} ${bed.units === 1 ? "unit" : "units"} reported, ${monthShort(bed.m)}` : `None reported, ${monthShort(bed.m)}`, sub: `From the owner's yearly bedbug report to the city (${count(bed.filings)} ${bed.filings === 1 ? "report" : "reports"} on file)` }
      : { q: "Bedbugs?", a: "No filing", dim: true, sub: "Buildings with three or more homes must file each year" });
  if (meta.lanes.some((l) => l.key === "rodent"))
    out.push(rat.n
      ? { q: "Rats?", a: rat.rats ? `Found on ${count(rat.rats)} of ${count(rat.n)} visits` : `None on ${count(rat.n)} ${rat.n === 1 ? "visit" : "visits"}`, bad: rat.rats > 0,
          sub: rat.lastRats != null ? `Last found ${monthShort(rat.lastRats)}; Health Department, 36 months` : "Health Department visits, 36 months" }
      : { q: "Rats?", a: "No visits", dim: true, sub: rat.lastRats != null ? `Last found ${monthShort(rat.lastRats)}` : "No Health Department visit in 36 months" });
  if (meta.rentstab && !(small && !stab))
    out.push(stab
      ? { q: "Rent-stabilized?", a: lot.u && stab.last.units >= lot.u ? `All ${count(lot.u)} homes` : `${count(stab.last.units)}${lot.u ? ` of ${count(lot.u)}` : ""} homes`,
          sub: [stab.peak.units > stab.last.units ? `${stab.last.year} tax bill; ${count(stab.peak.units)} ${youngPeak(stab, lot.y) ? "on its first bills, " : "in "}${stab.peak.year}` : `${stab.last.year} tax bill`,
            lot.u && stab.last.units > lot.u ? `the bill lists ${count(stab.last.units)}` : null].filter(Boolean).join("; ") }
      : { q: "Rent-stabilized?", a: "None on tax bills", dim: true, sub: `${meta.rentstab.first} to ${meta.rentstab.last}` });
  const priced = sold.filter((x) => x.usd != null);
  // In a co-op or condo the city's sales list is apartments: a $1.35M co-op share sale read as the
  // building's "last deed" (spot-check, Nov 30).
  const apartments = v.housing === "coop" || v.housing === "condo";
  const last = priced[0], prev = priced[1];
  // The city's deed records (ACRIS) and the timeline say the same, unless a newer full-price sale is on DOF's list (QA-189).
  const deed = v.lastDeed;
  const dofNewer = last && deed && !partialSale(last.usd, lot.u) && last.m > monthIndex(Number(deed.d.slice(0, 4)), Number(deed.d.slice(5, 7)));
  if (deed && !dofNewer) {
    const m = monthIndex(Number(deed.d.slice(0, 4)), Number(deed.d.slice(5, 7)));
    const whole = deed.lots === 1 && !deed.part;
    out.push({ q: "Last deed", a: `${usdShort(deed.usd)} · ${monthShort(m)}`,
      sub: [deed.part ? "for part of the property" : null, deed.lots > 1 ? `together with ${count(deed.lots - 1)} other ${deed.lots === 2 ? "property" : "properties"}` : null,
        whole && lot.u && lot.u > 1 ? `${usdShort(deed.usd / lot.u)} a home` : null].filter(Boolean).join("; ") || "From the city's property records" });
  } else if (salesLoaded) {
    out.push(last
      // The sales file sums a month's sales: two apartments sold in August read as one $318k sale
      // (spot-check, Nov 30), so a month with several says how many and their average.
      ? apartments ? (last.n > 1
          ? { q: "Last apartment sales", a: `${count(last.n)} · ${monthShort(last.m)}`,
              sub: `${usdShort(last.usd! / last.n)} on average, ${usdShort(last.usd!)} in all; from the city's sales list` }
          : { q: "Last apartment sale", a: `${usdShort(last.usd!)} · ${monthShort(last.m)}`,
              sub: `One ${v.housing === "coop" ? "co-op apartment's shares" : "condo apartment"}, from the city's sales list, not the whole building` })
      : partialSale(last.usd, lot.u) ? { q: "Last deed", a: `${usdShort(last.usd!)} · ${monthShort(last.m)}`, dim: true,
          sub: "Far too low for the whole building: likely a partial share or a transfer between related companies" }
      : { q: "Last sold", a: `${usdShort(last.usd!)} · ${monthShort(last.m)}`,
          sub: [lot.u && lot.u > 1 && last.n === 1 ? `${usdShort(last.usd! / lot.u)} a home` : null, last.n > 1 ? `${count(last.n)} sales that month, in all` : null,
            prev && prev.usd! > 0 && last.n === 1 && prev.n === 1 ? `${(last.usd! / prev.usd!).toFixed(1)}× the ${monthShort(prev.m).slice(-4)} price` : null].filter(Boolean).join("; ") || undefined }
      : { q: "Last sold", a: "No priced sale", dim: true, sub: "Recorded deeds since 2003" });
  }
  return out;
}

/**
 * What isn't fixed, by name: the worst still-open HPD violations (class C, immediately hazardous,
 * first; then B), newest first, each with where in the building and when HPD issued it.
 */
function StillOpen({ o, total }: { o: NonNullable<BuildingView["openViol"]>; total: number }) {
  // Class I orders (registration, paperwork) are listed but not counted, like the report card.
  const n = total, orders = o.open.I ?? 0;
  return (
    <section aria-labelledby="still-open" {...stylex.props(s.open)}>
      <h2 id="still-open" {...stylex.props(s.openH)}><span {...stylex.props(s.openT)}>Still open</span><span>{n > o.worst.length ? `the worst ${o.worst.length} of ${count(n)}` : `${count(n)} open`}{orders ? ` · ${count(orders)} ${orders === 1 ? "order" : "orders"}, not hazards` : ""}</span></h2>
      <ol {...stylex.props(s.openList)}>
        {o.worst.map((x) => (
          <li key={x.id} {...stylex.props(s.openItem)}>
            <span {...stylex.props(s.openCls, x.cls === "C" && s.openBad)}>{x.cls}</span>
            <span>
              <span {...stylex.props(s.openText)}>{x.text}</span>
              <span {...stylex.props(s.openMeta)}>{[classWords(x.cls), x.where, x.issued && /^\d{4}-\d{2}/.test(x.issued) ? `issued ${monthShort(monthIndex(+x.issued.slice(0, 4), +x.issued.slice(5, 7)))}` : null, x.rentImpairing ? "rent impairing (serious enough that tenants may be able to withhold rent)" : null].filter(Boolean).join(" · ")}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** $4.11B, $3.85M, $610k, $9,500. */
function usdShort(v: number) {
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2).replace(/\.?0+$/, "")}B`;
  // $999,999 is "$1M", not "$1000k" (spot-check, Nov 30).
  if (v >= 1e6 || Math.round(v / 1e3) >= 1000) return `$${(v / 1e6).toFixed(v >= 1e7 ? 1 : 2).replace(/\.?0+$/, "")}M`;
  if (v >= 1e4) return `$${Math.round(v / 1e3)}k`;
  return usd(v);
}

const s = stylex.create({
  // A block inside a group's tab, in line with the page's other sections.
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
  doRow: { display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "14px" },
  doBtn: { appearance: "none", display: "inline-flex", alignItems: "center", font: "inherit", fontSize: t.sm, fontWeight: t.w500, color: color.fg, textDecoration: "none", cursor: "pointer",
    minHeight: { default: "32px", [media.phone]: layout.hit }, paddingInline: "12px", borderWidth: 1, borderStyle: "solid", borderColor: color.rule2,
    backgroundColor: { default: color.raise, ":hover": color.instrument }, outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  doMain: { borderColor: color.fg3 },
  lede: { margin: 0, paddingBlock: "16px", paddingInline: "24px", fontSize: "0.9375rem", lineHeight: t.lhLede, color: color.fg2, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, textWrap: "pretty" },
  actions: { display: "flex", flexWrap: "wrap", columnGap: "20px", paddingBlock: "8px", paddingInline: "24px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  facts: { marginTop: "auto", marginBottom: 0, paddingTop: "12px", paddingInline: "24px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule,
    display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", columnGap: "14px", rowGap: "8px" },
  fk: { fontSize: t.sm, color: color.fg3 },
  fv: { margin: 0, color: color.fg, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  factsCap: { marginTop: "10px", marginBottom: 0, paddingBottom: "16px", paddingInline: "24px", fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  noMap: { position: "absolute", inset: 0, display: "grid", placeContent: "center", color: color.fg3, fontSize: t.sm },
  // On a phone, opened, it is a solid sheet across the top of the map (the 3D lines must not show through the words).
  over: { position: "absolute", left: { default: "16px", [media.phone]: "8px" }, right: { default: null, [media.phone]: "8px" }, top: { default: "16px", [media.phone]: "8px" },
    width: { default: "300px", [media.phone]: "auto" }, maxWidth: "calc(100% - 16px)", maxHeight: { default: null, [media.phone]: "calc(100% - 16px)" }, overflowY: "auto",
    paddingBlock: "12px", paddingInline: "14px", zIndex: 3, backgroundColor: { default: color.instrument, [media.phone]: color.panel }, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2, backdropFilter: "blur(6px)" },
  ownerA: { color: color.fg, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
  overK: { display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: t.sm, color: color.fg3 },
  overR: { display: "inline-flex", alignItems: "center", gap: "8px" },
  overX: { appearance: "none", borderWidth: 0, backgroundColor: "transparent", color: { default: color.fg3, ":hover": color.fg }, font: "inherit", fontSize: t.md,
    cursor: "pointer", minWidth: layout.touch, minHeight: layout.touch, marginBlock: "-12px", marginRight: "-12px", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  overTab: { position: "absolute", left: "12px", top: "12px", zIndex: 2, appearance: "none", font: "inherit", fontSize: t.sm, color: color.fg, cursor: "pointer",
    minHeight: layout.touch, paddingInline: "12px", backgroundColor: color.instrument, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2, alignItems: "center", gap: "6px",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  shown: { display: "inline-flex" },
  gone: { display: "none" },
  block: { display: "block" },
  overP: { marginTop: "6px", marginBottom: 0, fontSize: t.md, lineHeight: 1.45, color: color.fg2 },
  overA: { color: color.fg, fontWeight: t.w500, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", ":hover": { textDecorationColor: color.fg2 } },
  viaList: { listStyle: "none", margin: 0, padding: 0, color: color.fg2 },
  via: { listStyle: "none", marginTop: "8px", marginBottom: 0, paddingTop: "8px", paddingInline: 0, borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule2, fontSize: t.sm, color: color.fg3, lineHeight: 1.6 },
  // A solid plate, so a street label drawn under the corner can't run through the legend's words.
  legend: { position: "absolute", right: { default: "14px", [media.phone]: "8px" }, left: { default: null, [media.phone]: "8px" }, bottom: { default: "10px", [media.phone]: "8px" },
    display: "flex", flexWrap: "wrap", gap: { default: "16px", [media.phone]: "4px 12px" }, alignItems: "center", fontSize: t.sm, color: color.fg2,
    backgroundColor: color.instrument, paddingBlock: "4px", paddingInline: "10px", borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2 },
  sw: { display: "inline-block", width: "10px", height: "10px", marginRight: "6px", verticalAlign: "-1px" },
  swThis: { backgroundColor: color.fg },
  swNear: { borderWidth: "1px", borderStyle: "solid", borderColor: color.fg3, boxSizing: "border-box" },
  // On a phone the 3D view's notes take the stage's top left, where the owner tab sits.
  phoneGone: { display: { default: null, [media.phone]: "none" } },
  swSun: { backgroundColor: color.sun },
  swLost: { backgroundImage: `repeating-linear-gradient(135deg, ${color.sun} 0 1.5px, transparent 1.5px 4px)` },
  swPlan: { borderWidth: "1px", borderStyle: "dashed", borderColor: color.fg2, boxSizing: "border-box" },
  plan: { marginInline: "24px", marginTop: "16px", paddingBlock: "12px", paddingInline: "14px", borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2 },
  planHd: { display: "flex", justifyContent: "space-between", alignItems: "baseline", columnGap: "12px", marginBottom: "6px", fontSize: t.sm },
  planH: { margin: 0, fontSize: t.sm, fontWeight: t.w500, color: color.fg },
  planRow: { display: "flex", columnGap: "10px" },
  planNext: { marginTop: "10px", paddingTop: "10px", borderTopWidth: "1px", borderTopStyle: "dashed", borderTopColor: color.rule2 },
  planMark: { color: color.sun, fontSize: t.sm, lineHeight: t.lh },
  planP: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  planWhen: { color: color.fg3 },
  planBtn: { appearance: "none", backgroundColor: "transparent", borderWidth: 0, borderBottomWidth: "1px", borderStyle: "solid", borderColor: color.rule2,
    padding: 0, font: "inherit", fontSize: t.sm, color: color.fg, cursor: "pointer", textAlign: "start",
    ":hover": { borderColor: color.fg2 }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  swBlock: { borderWidth: "1.5px", borderStyle: "solid", borderColor: color.fg3 },
  attr: { color: color.fg3 },
  // Its own stacking layer: the card and its tab stay under the sticky page header while scrolling.
  intent: { position: "absolute", inset: 0, scrollMarginTop: layout.cmd, isolation: "isolate" },
  // Expanded: the stage takes the whole window over the page, until Close or Escape.
  full: { position: "fixed", inset: 0, zIndex: 40, backgroundColor: color.void },
  // + and − on the stage's left edge, where neither the callouts (right) nor the owner tab (top) sit.
  zoom: { position: "absolute", left: "14px", top: "50%", transform: "translateY(-50%)", zIndex: 1, display: "flex", flexDirection: "column",
    borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2, backgroundColor: color.instrument },
  zoomBtn: { appearance: "none", borderWidth: 0, backgroundColor: { default: "transparent", ":hover": color.raise }, color: color.fg, font: "inherit", fontSize: t.xl, lineHeight: 1,
    width: "36px", height: "36px", cursor: "pointer", outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` },
    borderBottomWidth: { default: "1px", ":last-child": 0 }, borderBottomStyle: "solid", borderBottomColor: color.rule2 },
  // The view switch, with Reset view beside it (under it on a phone, where the 3D notes take the left).
  viewsRow: { position: "absolute", right: "14px", top: "12px", zIndex: 1, display: "flex", gap: "8px", alignItems: { default: "center", [media.phone]: "flex-end" },
    flexDirection: { default: "row", [media.phone]: "column-reverse" } },
  reset: { appearance: "none", borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2, backgroundColor: { default: color.instrument, ":hover": color.raise }, color: color.fg2,
    font: "inherit", fontSize: t.sm, paddingBlock: "4px", paddingInline: "10px", cursor: "pointer", outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  views: { display: "flex", borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2, backgroundColor: color.instrument },
  view: { appearance: "none", borderWidth: 0, backgroundColor: { default: "transparent", ":hover": color.raise }, color: color.fg3, font: "inherit", fontSize: t.sm,
    paddingBlock: "4px", paddingInline: "10px", cursor: "pointer", outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  viewOn: { backgroundColor: color.raise, color: color.fg },
  viewSun: { color: color.sun },
  strip: { paddingTop: "12px", paddingBottom: "14px", paddingInline: "20px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, scrollMarginTop: "12px" },
  stand: { marginTop: "20px" },
  rentLede: { marginTop: 0, marginBottom: "14px", color: "inherit", fontSize: "0.875rem", lineHeight: 1.55 },
  open: { paddingTop: "4px", paddingBottom: "12px", paddingInline: "24px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  openH: { marginTop: "10px", marginBottom: "2px", display: "flex", justifyContent: "space-between", gap: "12px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3 },
  openT: { color: color.fg, fontWeight: t.w500 },
  openList: { listStyle: "none", margin: 0, padding: 0 },
  openItem: { display: "grid", gridTemplateColumns: "20px minmax(0, 1fr)", columnGap: "10px", alignItems: "baseline", paddingBlock: "8px",
    borderBottomWidth: { default: "1px", ":last-child": 0 }, borderBottomStyle: "solid", borderBottomColor: color.rule },
  openCls: { fontSize: t.sm, fontWeight: t.w600, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  openBad: { color: color.danger },
  openText: { display: "block", fontSize: t.md, color: color.fg, lineHeight: t.lh, textWrap: "pretty" },
  openMeta: { display: "block", marginTop: "2px", fontSize: t.sm, color: color.fg3 },
  more: { marginTop: "6px", marginBottom: 0, fontSize: t.sm, color: color.fg3 },
});

/** "a" or "an" before a word ("an elevator apartment building"). */
const titleFirst = (w: string) => w[0]!.toUpperCase() + w.slice(1);
const lotsText = (n: number) => `${count(n)} ${n === 1 ? "lot" : "lots"}`;

/** The summary's nearest subway from the Subway panel's own station when there is one: the entrance
 * data joins every line in a complex's neighborhood (Herald Sq listed the 4, 5, 6 and L; QA-234). */
function withStation<B extends { station?: { name: string; routes: string; m: number; panel?: boolean; trip?: boolean } | null }>(b: B, f: SubwayFacts | null | undefined, trip?: boolean): B {
  if (!f || !b) return b;
  return { ...b, station: { name: f.home.c.n, routes: f.home.c.r, m: f.home.m, panel: true, trip } };
}
