// /b/{BBL}: one tax lot. Who owns it, what it is, every record filed against it month by month,
// what rent looks like in its tract, and the owner's other buildings. Modeled on JustFix's Who Owns
// What: the strip of monthly records is the thing people check first.
import * as stylex from "@stylexjs/stylex";
import { count, moeUsd, pct, usd } from "@bludhaven/schema/format";
import { BUILDING_LANES, formatBbl, laneSum, monthIndex, RODENT_ACTIVE, unpack } from "@bludhaven/schema/building";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Empty, Facts, LinkList, pageStyles as ps } from "./Page";
import { MapColumn, Panel, Workspace } from "./stage/Workspace";
import { ReportCard, type CardRow } from "./stage/ReportCard";
import { Worth } from "./stage/Worth";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { EventStrip, type StripLane } from "./EventStrip";
import { RentBand } from "./RentBand";
import { Standing } from "./Standing";
import { buildingClass, LAND_USE, monthLong, monthShort, NY_DATE, prettyAddress, prettyOwner, rentChange } from "./format";
import type { BuildingView } from "./types";
import { buildingTitle } from "./meta";
import { lastBedbug, openViolations, rodents, sales, stabilized } from "./card";
import { Stabilized } from "./Stabilized";
import { classWords } from "./openviol";
import { keyText, networkTitle } from "../owners/words";

const START = monthIndex(2010, 1);
// The 3D view (ADR 0022) is its own chunk, fetched after the page is idle or when the stage is pointed at.
const Hologram = lazy(() => import("./stage/hologram/Hologram"));



export function BuildingPage({ v }: { v: BuildingView }) {
  const { lot, place, meta } = v;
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
      key: l.key, label: l.label, group: l.group, cells, ...(strong ? { strong } : {}),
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

  const title = buildingTitle(v);
  const ticks: [number, string][] = [];
  for (let y = 2010; monthIndex(y, 1) <= end; y += 2) ticks.push([monthIndex(y, 1), String(y)]);
  const recent = lanes.filter((l) => l.recent).sort((a, b) => b.recent! - a.recent!);
  const hazardous = laneSum(lot.e["hpdviol:C"], end - 11, end);
  const kind = buildingClass(lot.c);
  const notLoaded = lanes.filter((l) => l.note).map((l) => l.label);
  const has = (k: string) => !!meta.measures?.some((x) => x.key === k);
  const openMeta = meta.measures?.find((x) => x.key === "hpdviol.open");
  const open = openViolations(lot);
  const bed = lastBedbug(lot);
  const rat = rodents(lot, end - 35, end);
  const sold = sales(lot);
  const stab = stabilized(lot);

  const lede = (
    <>
      {kind || lot.y || lot.u != null ? (
        <>
          {lot.y ? `Built in ${lot.y}, a` : "A"}{" "}{kind ?? "building"}
          {lot.u != null ? <> with <b {...stylex.props(ps.b)}>{count(lot.u)}</b> {lot.u === 1 ? "home" : "homes"}</> : null}
          {lot.f ? ` on ${lot.f} ${lot.f === 1 ? "floor" : "floors"}` : ""}
          {lot.o ? <>, owned by <b {...stylex.props(ps.b)}>{prettyOwner(lot.o)}</b>{v.network ? `, part of a landlord network of ${count(v.network.n)} lots` : v.owner && v.owner.n > 1 ? `, who owns ${count(v.owner.n - 1)} other ${v.owner.n - 1 === 1 ? "lot" : "lots"} in the city` : ""}</> : null}.{" "}
        </>
      ) : null}
      {recent.length ? (
        <>
          In the twelve months to {monthLong(end)}, {recent.slice(0, 3).map((l, i, a) => (
            <span key={l.key}>{i > 0 ? (i === a.length - 1 ? " and " : ", ") : ""}<b {...stylex.props(ps.b)}>{count(l.recent!)}</b> {l.label.toLowerCase().replace(/^hpd|^dob|^ecb/i, (x) => x.toUpperCase())}{l.key === "hpdviol" && hazardous ? ` (${count(hazardous)} immediately hazardous)` : ""}</span>
          ))}{recent.length > 3 ? `, among ${recent.length} kinds of record` : ""}.
        </>
      ) : <>No housing or building records were filed here in the twelve months to {monthLong(end)}.</>}
    </>
  );

  const rentPts = v.rent?.points.filter((p) => p.v != null) ?? [];
  const latest = rentPts[rentPts.length - 1];
  const base = rentPts.find((p) => p.year === 2014) ?? rentPts.find((p) => p.year >= 2010);
  const ch = latest && base && base !== latest ? rentChange(base, latest) : null;

  const kindLine = [kind ?? (lot.lu ? LAND_USE[lot.lu] : null) ?? "Building", lot.u != null ? `${count(lot.u)} ${lot.u === 1 ? "home" : "homes"}` : null].filter(Boolean).join(", ");
  const facts: [string, React.ReactNode][] = [
    ["Built", lot.y ?? "–"], ["Floors", lot.f ?? "–"], ["Class", lot.c ?? "–"],
    ["Homes", lot.u != null ? count(lot.u) : "–"], ["All units", lot.ut != null ? count(lot.ut) : "–"],
    ["ZIP", lot.z ? <a href={`/z/${lot.z}`} {...stylex.props(ps.a)}>{lot.z}</a> : "–"],
  ];
  const marks = has("sales.usd") ? sold.filter((x) => x.m >= START).map((x) => ({ at: x.m, label: x.usd != null ? usdShort(x.usd) : "sale" })) : undefined;
  const card = reportCard({ v, open, openLoaded: !!openMeta, bed, rat, sold, stab, salesLoaded: has("sales.usd") });
  const trail = [
    { label: place.borough },
    ...(place.nta ? [{ href: `/n/${place.nta}`, label: place.ntaName ?? place.nta }] : []),
    ...(place.tract ? [{ href: `/t/${place.tract}`, label: place.tractName?.replace("Census tract", "Tract") ?? place.tract }] : []),
    { label: title },
  ];

  return (
    <Workspace
      trail={trail} rightLabel="Connected records"
      left={
        <>
          <header {...stylex.props(s.hd)}>
            <div {...stylex.props(s.ty)}><span>{kindLine}</span><span {...stylex.props(s.id)}>BBL {formatBbl(v.bbl)}</span></div>
            <h1 {...stylex.props(s.h1)}>{title}</h1>
            <div {...stylex.props(s.where)}>
              {place.ntaName ? `${place.ntaName}, ` : ""}{place.borough}{lot.z ? ` ${lot.z}` : ""}
              {lot.aka && lot.aka.length > 1 ? <div {...stylex.props(s.aka)}>Also {lot.aka.filter((a) => a !== lot.a).slice(0, 3).map((a) => prettyAddress(a)).join(", ")}</div> : null}
            </div>
            {lot.o ? <div {...stylex.props(s.owner)}>Owner of record <b {...stylex.props(ps.b)}>{prettyOwner(lot.o)}</b></div>
              : lot.oh === "small" ? <div {...stylex.props(s.owner)}>Owner not shown for one- and two-family homes</div> : null}
          </header>
          <p {...stylex.props(s.lede)}>{lede}</p>
          <ReportCard title="Report card" aside="public records, this lot" rows={card} id="card" />
          {v.openViol?.worst.length ? <StillOpen o={v.openViol} total={open.all} /> : null}
          <Worth w={v.worthLot} id="worth-lot" name="This building" lead="Against buildings like it, beyond what this page answers:" />
          <Worth w={v.worth} name={place.tractName?.replace("Census tract", "Tract") ?? "This tract"} lead="About the tract around it, beyond what this page answers:" />
          <div {...stylex.props(s.actions)}>
            {place.tract ? <a href={`/?sel=tract:${place.tract}`} {...stylex.props(ps.action)}>Open the tract on the map</a> : null}
            <a href={`/compare?e=lot:${v.bbl}`} {...stylex.props(ps.action)}>Compare with another home</a>
          </div>
          <dl {...stylex.props(s.facts)} aria-label="Tax lot facts">
            {facts.map(([k, x]) => <div key={k}><dt {...stylex.props(s.fk)}>{k}</dt><dd {...stylex.props(s.fv)}>{x}</dd></div>)}
          </dl>
          <p {...stylex.props(s.factsCap)}>
            From the city's tax lot file (PLUTO{meta.plutoAsOf ? `, ${NY_DATE(meta.plutoAsOf)}` : ""}). Homes are residential units; all units include stores and offices.
            {kind || lot.lu ? ` ${[kind, lot.lu ? LAND_USE[lot.lu] : null].filter(Boolean).join("; ")}.` : ""}
            {openMeta ? ` Open violations are HPD violations not yet closed${openMeta.asOf ? `, as of ${NY_DATE(openMeta.asOf)}` : ""}; closed means HPD recorded the fix.` : ""}
            {meta.lanes.some((l) => l.key === "bedbug") ? " Bedbug filings are the owner's own yearly report to HPD." : ""}
            {meta.lanes.some((l) => l.key === "rodent") ? " Rat visits are the Health Department's initial and follow-up inspections." : ""}
          </p>
        </>
      }
      mid={
        <MapColumn stage={<StreetStage v={v} title={title} />}>
          <div {...stylex.props(s.strip)} id="strip">
            {focus ? <LaneFocus lane={lanes.find((l) => l.key === focus.key)!} c={focus.c ? unpack(lot.e["hpdviol:C"]) : null} end={end}
              openHere={focus.key === "hpdviol" && !!v.openViol?.worst.length} /> : null}
            <EventStrip focus={focus?.key}
              lanes={lanes} start={START} end={end} label="Records filed against this lot by month"
              recentLabel="12 months" totalLabel="Since 2010" unitWord="month"
              ticks={ticks} fmt={monthLong} {...(marks?.length ? { marks } : {})}
              caption={<>
                Every record filed against this lot, one mark per month; taller means more, on a square-root scale so a single record still shows.
                Brighter HPD marks are class C violations, immediately hazardous; brighter rodent marks are visits that found rats. Hatching is before a source starts.
                {marks?.length ? " Dashed lines are recorded sales." : ""}
                {notLoaded.length ? ` Not loaded in this build yet: ${notLoaded.join(", ")}.` : ""}
                {" "}Sources: NYC Open Data (HPD, DOB, DOF, DOHMH, DOI marshals, 311), through {monthShort(end)}.
              </>}
            />
          </div>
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
        </MapColumn>
      }
      right={
        <>
          {stab ? (
            <Panel title="Rent-stabilized homes" aside={`${stab.first.year} to ${stab.last.year} bills`} id="stabilized"
              caption={<>
                Units the owner reported as rent-stabilized on the lot's property tax bill each year. The dashed line is the homes on the lot today;
                a year with no bar had no bill on file. Sources: {meta.rentstab?.sources.join("; ") ?? "DOF tax bills"}.
              </>}>
              <p {...stylex.props(s.rentLede)}>{stabLede(stab, lot.u)}</p>
              <Stabilized years={stab.years} homes={lot.u} />
            </Panel>
          ) : null}
          {has("sales.usd") && sold.length ? (
            <Panel title="Sales" aside={`${count(laneSum(lot.e.sales))} recorded`} id="sales"
              caption="Deeds the Department of Finance recorded with a price over $10,000. A sale of several lots shows its whole price on each one; two sales in one month show their total.">
              <Facts single rows={sold.slice(0, 8).map((x) => [monthShort(x.m), x.usd != null ? <>{usd(x.usd)}{x.n > 1 ? <span {...stylex.props(ps.dim)}> · {x.n} sales</span> : null}</> : <span {...stylex.props(ps.dim)}>no price</span>])} />
            </Panel>
          ) : null}
          {v.network ? (
            <Panel title="Landlord network" aside={`${count(v.network.n)} lots`} id="network"
              caption={<>Grouped from HPD registrations: owners that share a name, a business address or a head officer. People's names are used only as hidden keys, never shown. One- and two-family homes are never included. A link can be wrong; the network page shows the evidence for each lot.</>}>
              <LinkList rows={v.network.lots.slice(0, 8).map(([b, a, u]) => ({ href: `/b/${b}`, label: prettyAddress(a) ?? formatBbl(b), value: u ? `${count(u)} ${u === 1 ? "home" : "homes"}` : null }))} />
              <p {...stylex.props(s.more)}><a href={`/o/${v.network.id}`} {...stylex.props(ps.a)}>Every lot and its evidence</a></p>
            </Panel>
          ) : null}
          <Panel title="Same owner" aside={v.owner ? `${count(v.owner.n)} lots` : undefined} id="owner"
            caption={v.owner ? <>Lots whose owner of record is spelled the same way, {count(v.owner.units)} homes in all. {v.network ? "The landlord network also joins different LLC names." : "Different LLC names are joined only in landlord networks."}</>
              : lot.oh === "small" ? <>One- and two-family homes are usually owned by a person, so their owner is not shown and they are not linked.</> : undefined}>
            {v.owner && v.owner.lots.length ? (
              <LinkList rows={v.owner.lots.slice(0, 10).map(([b, a, u]) => ({ href: `/b/${b}`, label: prettyAddress(a) ?? formatBbl(b), value: u ? `${count(u)} ${u === 1 ? "home" : "homes"}` : null }))} />
            ) : <Empty>{lot.o ? "No other lots under this name." : lot.oh === "small" ? "Not shown." : meta.owners ? "No owner on file." : "Owners are not loaded in this build."}</Empty>}
            {v.owner && v.owner.lots.length > 10 ? <p {...stylex.props(s.more)}>and {count(v.owner.n - 1 - 10)} more</p> : null}
          </Panel>
          {v.around && v.around.top.length ? (
            <Panel title="Most active nearby" aside="this tract, 36 months" id="around"
              caption="Lots in the same tract with the most HPD violations, then the most records of any kind, in the last 36 months.">
              <LinkList rows={v.around.top.map(([b, a, u, h, all]) => ({ href: `/b/${b}`, label: prettyAddress(a) ?? formatBbl(b), sub: u ? `${count(u)} homes` : undefined, value: h ? `${count(h)} HPD` : `${count(all)}` }))} />
            </Panel>
          ) : null}
          {v.block?.length ? (
            <Panel title="On this block" aside={`block ${Number(v.bbl.slice(1, 6))}`} id="block">
              <LinkList rows={v.block.map(([b, a, u]) => ({ href: `/b/${b}`, label: prettyAddress(a) ?? formatBbl(b), value: u ? `${count(u)} ${u === 1 ? "home" : "homes"}` : null }))} />
            </Panel>
          ) : null}
          <Panel title="Inside" id="inside">
            <LinkList rows={[
              ...(place.tract ? [{ href: `/t/${place.tract}`, label: place.tractName?.replace("Census tract", "Tract") ?? place.tract, sub: "census tract" }] : []),
              ...(place.nta ? [{ href: `/n/${place.nta}`, label: place.ntaName ?? place.nta, sub: "neighborhood" }] : []),
              ...(lot.z ? [{ href: `/z/${lot.z}`, label: `ZIP ${lot.z}` }] : []),
            ]} />
          </Panel>
          <Panel title="Data" id="data" caption={<>Building files rebuilt {NY_DATE(meta.refreshed)}. Every number here is a count of public records; nothing is estimated except rent. <a href="/changelog" {...stylex.props(ps.a)}>What changed</a></>}>
            <Facts single rows={[["Lots in the city", count(meta.lots)], ["Record types loaded", `${meta.lanes.length} of ${BUILDING_LANES.length}`]]} />
          </Panel>
        </>
      }
    />
  );
}

/** The stage: the street map, the network or owner over it, and the key. */
function StreetStage({ v, title }: { v: BuildingView; title: string }) {
  const net = v.network, own = !net && v.owner && v.owner.n > 1 ? v.owner : null;
  // A map that fails to draw leaves the stage empty with a note, never a broken image.
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  // An error before hydration has no listener yet; read it off the element.
  useEffect(() => { const el = img.current; if (el?.complete && !el.naturalWidth) setFailed(true); }, []);
  const map = failed ? null : v.map;
  // The 3D view: wanted once the page is idle, or at once on intent (pointer or focus on the stage).
  const { lot } = v;
  const can3d = !!v.footprints && lot.lon != null && lot.lat != null;
  const [want, setWant] = useState(false);
  const [ok3d, setOk3d] = useState<boolean | null>(null);
  const [mode, setMode] = useState<"3d" | "plan">("3d");
  useEffect(() => {
    if (!can3d) return;
    let id = 0;
    const idle = typeof requestIdleCallback === "function";
    const go = () => { id = idle ? requestIdleCallback(() => setWant(true), { timeout: 2500 }) : setTimeout(() => setWant(true), 1200) as unknown as number; };
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
    return () => { window.removeEventListener("load", go); if (idle) cancelIdleCallback(id); else clearTimeout(id); };
  }, [can3d]);
  const show3d = want && ok3d !== false && mode === "3d";
  const on3d = ok3d === true && mode === "3d";
  const intent = can3d && !want ? () => setWant(true) : undefined;
  return (
    <div {...stylex.props(s.intent)} onPointerEnter={intent} onFocus={intent}>
      {map ? (
        <img ref={img} src={map} onError={() => setFailed(true)} alt={`Street map: ${title} and the other lots on its block`} {...stylex.props(s.map)} decoding="async" fetchPriority="high" />
      ) : <div {...stylex.props(s.noMap)}>{v.map ? "The street map could not be drawn." : "The street map appears once the basemap is published."}</div>}
      {net || own ? (
        <div {...stylex.props(s.over)}>
          <div {...stylex.props(s.overK)}><span>{net ? "Landlord network" : "Same owner"}</span><span>{count((net ?? own)!.n)} lots</span></div>
          {net ? (
            <>
              <p {...stylex.props(s.overP)}>
                <a href={`/o/${net.id}`} {...stylex.props(s.overA)}>{networkTitle(net.name, net.office)}</a> owns {count(net.units)} homes
                {net.orgs > 1 ? ` under ${count(net.orgs)} owner names` : ""}.
              </p>
              {net.via.length ? <ul {...stylex.props(s.via)} aria-label="What links this lot">{net.via.slice(0, 3).map((k, i) => <li key={i}>{keyText(k)}{k.n > 1 ? ` · ${count(k.n)} lots` : ""}</li>)}</ul> : null}
            </>
          ) : (
            <p {...stylex.props(s.overP)}><b {...stylex.props(ps.b)}>{prettyOwner(own!.name)}</b> owns {count(own!.units)} homes on {count(own!.n)} lots in the city.</p>
          )}
        </div>
      ) : null}
      {show3d && lot.lon != null && lot.lat != null ? (
        <Suspense fallback={null}>
          <Hologram bbl={v.bbl} lon={lot.lon} lat={lot.lat} floors={lot.f ?? null} year={lot.y ?? null} name={title} cells={v.footprints!}
            onFloors={v.openViol?.onFloors ?? []} open={Object.values(v.openViol?.open ?? {}).reduce((a, b) => a + (b ?? 0), 0)} onState={setOk3d} />
        </Suspense>
      ) : null}
      {ok3d ? (
        <div role="group" aria-label="Stage view" {...stylex.props(s.views)}>
          <button type="button" aria-pressed={mode === "plan"} onClick={() => setMode("plan")} {...stylex.props(s.view, mode === "plan" && s.viewOn)}>Plan</button>
          <button type="button" aria-pressed={mode === "3d"} onClick={() => setMode("3d")} {...stylex.props(s.view, mode === "3d" && s.viewOn)}>3D</button>
        </div>
      ) : null}
      {on3d ? (
        <div {...stylex.props(s.legend)} aria-hidden="true">
          <span><i {...stylex.props(s.sw, s.swThis)} />This building</span>
          <span>Drag to turn</span>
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

/**
 * What a clicked count was: the lane's total in the last twelve months, the months it fell in, newest
 * first, and the way back. Records are counted per month in the building files, so the months are as
 * close to "which ones" as this page gets; open HPD violations are listed by name under Still open.
 */
function LaneFocus({ lane, c, end, openHere }: { lane: StripLane; c: Map<number, number> | null; end: number; openHere: boolean }) {
  const cells = c ?? lane.cells;
  const months: [number, number][] = [];
  for (let m = end; m > end - 12; m--) { const n = cells.get(m) ?? 0; if (n) months.push([m, n]); }
  const n = months.reduce((a, [, x]) => a + x, 0);
  const label = c ? "Immediately hazardous HPD violations (class C)" : lane.label;
  const [back, setBack] = useState(false);
  useEffect(() => { try { setBack(new URL(document.referrer).origin === location.origin && history.length > 1); } catch { setBack(false); } }, []);
  return (
    <section {...stylex.props(s.focus)} aria-label={`What you clicked: ${label}`}>
      <div {...stylex.props(s.focusK)}><span>What you clicked</span>
        <span {...stylex.props(s.focusLinks)}>
          {back ? <button type="button" onClick={() => history.back()} {...stylex.props(s.focusA)}>← Back</button> : null}
          <a href="#strip" onClick={(e) => { e.preventDefault(); history.replaceState(null, "", location.pathname + location.search); dispatchEvent(new HashChangeEvent("hashchange")); }} {...stylex.props(s.focusA)}>Show every record type</a>
        </span>
      </div>
      <p {...stylex.props(s.focusP)}>
        <b {...stylex.props(s.focusB)}>{label}: {count(n)}</b> at this building in the twelve months to {monthLong(end)}
        {lane.total != null && !c ? <>, {count(lane.total)} since 2010</> : null}.
        {openHere ? <> The ones still open are listed by name under <a href="#still-open" {...stylex.props(s.focusA)}>Still open</a>.</> : null}
      </p>
      {months.length ? (
        <ol {...stylex.props(s.focusMonths)} aria-label="By month, newest first">
          {months.map(([m, x]) => <li key={m} {...stylex.props(s.focusMonth)}><span>{monthShort(m)}</span><b {...stylex.props(s.focusB)}>{count(x)}</b></li>)}
        </ol>
      ) : null}
    </section>
  );
}

/** The five questions people ask first, answered from this lot's records; a question whose data is not in the build is left out. */
function reportCard({ v, open, openLoaded, bed, rat, sold, stab, salesLoaded }: {
  v: BuildingView; open: ReturnType<typeof openViolations>; openLoaded: boolean; bed: ReturnType<typeof lastBedbug>;
  rat: ReturnType<typeof rodents>; sold: ReturnType<typeof sales>; stab: ReturnType<typeof stabilized>; salesLoaded: boolean;
}): CardRow[] {
  const { lot, meta } = v;
  const out: CardRow[] = [];
  if (openLoaded) {
    const issued = laneSum(lot.e.hpdviol);
    out.push(open.all
      ? { q: "Violations fixed?", a: <>{count(open.all)} open{open.c ? ` · ${count(open.c)} class C` : ""}</>, bad: open.c > 0,
          sub: issued >= open.all ? `${count(issued - open.all)} of ${count(issued)} on file are closed` : "HPD closes a violation when it records the fix" }
      : { q: "Violations fixed?", a: "None open", sub: issued ? `All ${count(issued)} on file are closed` : "No HPD violations on file" });
  }
  if (meta.lanes.some((l) => l.key === "bedbug"))
    out.push(bed
      ? { q: "Bedbugs?", a: bed.units ? `${count(bed.units)} ${bed.units === 1 ? "unit" : "units"}, ${monthShort(bed.m)}` : `None, ${monthShort(bed.m)}`, sub: `The owner's yearly filing to HPD; ${count(bed.filings)} on file` }
      : { q: "Bedbugs?", a: "No filing", dim: true, sub: "Buildings with three or more homes must file each year" });
  if (meta.lanes.some((l) => l.key === "rodent"))
    out.push(rat.n
      ? { q: "Rats?", a: rat.rats ? `Found on ${count(rat.rats)} of ${count(rat.n)} visits` : `None on ${count(rat.n)} ${rat.n === 1 ? "visit" : "visits"}`, bad: rat.rats > 0,
          sub: rat.lastRats != null ? `Last found ${monthShort(rat.lastRats)}; Health Department, 36 months` : "Health Department visits, 36 months" }
      : { q: "Rats?", a: "No visits", dim: true, sub: rat.lastRats != null ? `Last found ${monthShort(rat.lastRats)}` : "No Health Department visit in 36 months" });
  if (meta.rentstab)
    out.push(stab
      ? { q: "Rent-stabilized?", a: `${count(stab.last.units)}${lot.u ? ` of ${count(lot.u)}` : ""} homes`,
          sub: stab.peak.units > stab.last.units ? `${stab.last.year} tax bill; ${count(stab.peak.units)} in ${stab.peak.year}` : `${stab.last.year} tax bill` }
      : { q: "Rent-stabilized?", a: "None on tax bills", dim: true, sub: `${meta.rentstab.first} to ${meta.rentstab.last}` });
  if (salesLoaded) {
    const priced = sold.filter((x) => x.usd != null);
    const last = priced[0], prev = priced[1];
    out.push(last
      ? { q: "Last sold", a: `${usdShort(last.usd!)} · ${monthShort(last.m)}`,
          sub: [lot.u && lot.u > 1 && last.n === 1 ? `${usdShort(last.usd! / lot.u)} a home` : null, prev && prev.usd! > 0 ? `${(last.usd! / prev.usd!).toFixed(1)}× the ${monthShort(prev.m).slice(-4)} price` : null].filter(Boolean).join("; ") || undefined }
      : { q: "Last sold", a: "No priced sale", dim: true, sub: "Recorded deeds since 2003" });
  }
  return out;
}

/**
 * What isn't fixed, by name: the worst still-open HPD violations (class C, immediately hazardous,
 * first; then B), newest first, each with where in the building and when HPD issued it.
 */
function StillOpen({ o, total }: { o: NonNullable<BuildingView["openViol"]>; total: number }) {
  const n = Object.values(o.open).reduce((a, b) => a + (b ?? 0), 0) || total;
  return (
    <section aria-labelledby="still-open" {...stylex.props(s.open)}>
      <h2 id="still-open" {...stylex.props(s.openH)}><span {...stylex.props(s.openT)}>Still open</span><span>{n > o.worst.length ? `the worst ${o.worst.length} of ${count(n)}` : `${count(n)} open`}</span></h2>
      <ol {...stylex.props(s.openList)}>
        {o.worst.map((x) => (
          <li key={x.id} {...stylex.props(s.openItem)}>
            <span {...stylex.props(s.openCls, x.cls === "C" && s.openBad)}>{x.cls}</span>
            <span>
              <span {...stylex.props(s.openText)}>{x.text}</span>
              <span {...stylex.props(s.openMeta)}>{[classWords(x.cls), x.where, x.issued && /^\d{4}-\d{2}/.test(x.issued) ? `issued ${monthShort(monthIndex(+x.issued.slice(0, 4), +x.issued.slice(5, 7)))}` : null, x.rentImpairing ? "rent impairing" : null].filter(Boolean).join(" · ")}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** $3.85M, $610k, $9,500. */
function usdShort(v: number) {
  if (v >= 1e6) return `$${(v / 1e6).toFixed(v >= 1e7 ? 1 : 2).replace(/\.?0+$/, "")}M`;
  if (v >= 1e4) return `$${Math.round(v / 1e3)}k`;
  return usd(v);
}

/** "293 of 293 homes were rent-stabilized in 2007; 81 are on the 2024 bill, down 212." */
function stabLede(st: NonNullable<ReturnType<typeof stabilized>>, homes: number | null) {
  const { first, last, peak } = st;
  const of = homes ? ` of ${count(homes)} homes` : "";
  if (first.year === last.year) return <><b {...stylex.props(ps.b)}>{count(last.units)}</b>{of} on the {last.year} tax bill.</>;
  const d = last.units - peak.units;
  return (
    <>
      <b {...stylex.props(ps.b)}>{count(last.units)}</b>{of} rent-stabilized on the {last.year} tax bill
      {d < 0 ? <>, down {count(-d)} from {count(peak.units)} in {peak.year}.</> : last.units > first.units ? <>, up from {count(first.units)} in {first.year}.</> : <>, the same as in {first.year}.</>}
    </>
  );
}

const s = stylex.create({
  hd: { paddingTop: "20px", paddingBottom: "16px", paddingInline: "24px", borderBottom: `1px solid ${color.rule}` },
  ty: { display: "flex", justifyContent: "space-between", gap: "12px", fontSize: t.sm, color: color.fg3 },
  id: { fontVariantNumeric: "tabular-nums", letterSpacing: "0.02em", flexShrink: 0 },
  h1: { marginTop: "10px", marginBottom: "4px", fontSize: t.xl, lineHeight: t.lhTight, fontWeight: t.w600, letterSpacing: t.trackTitle, textWrap: "balance" },
  where: { color: color.fg2 },
  aka: { color: color.fg3, fontSize: t.sm, marginTop: "2px" },
  owner: { marginTop: "10px", fontSize: t.sm, color: color.fg3 },
  lede: { margin: 0, paddingBlock: "16px", paddingInline: "24px", fontSize: "0.9375rem", lineHeight: t.lhLede, color: color.fg2, borderBottom: `1px solid ${color.rule}`, textWrap: "pretty" },
  actions: { display: "flex", flexWrap: "wrap", columnGap: "20px", paddingBlock: "8px", paddingInline: "24px", borderTop: `1px solid ${color.rule}` },
  facts: { marginTop: "auto", marginBottom: 0, paddingTop: "12px", paddingInline: "24px", borderTop: `1px solid ${color.rule}`,
    display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", columnGap: "14px", rowGap: "8px" },
  fk: { fontSize: t.sm, color: color.fg3 },
  fv: { margin: 0, color: color.fg, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  factsCap: { marginTop: "10px", marginBottom: 0, paddingBottom: "16px", paddingInline: "24px", fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  map: { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block", color: "transparent" },
  noMap: { position: "absolute", inset: 0, display: "grid", placeContent: "center", color: color.fg3, fontSize: t.sm },
  over: { position: "absolute", left: "16px", top: "16px", width: "300px", maxWidth: "calc(100% - 32px)", paddingBlock: "12px", paddingInline: "14px",
    backgroundColor: color.instrument, border: `1px solid ${color.rule2}`, backdropFilter: "blur(6px)" },
  overK: { display: "flex", justifyContent: "space-between", fontSize: t.sm, color: color.fg3 },
  overP: { marginTop: "6px", marginBottom: 0, fontSize: t.md, lineHeight: 1.45, color: color.fg2 },
  overA: { color: color.fg, fontWeight: t.w500, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", ":hover": { textDecorationColor: color.fg2 } },
  via: { listStyle: "none", marginTop: "8px", marginBottom: 0, paddingTop: "8px", paddingInline: 0, borderTop: `1px solid ${color.rule2}`, fontSize: t.sm, color: color.fg3, lineHeight: 1.6 },
  legend: { position: "absolute", right: "14px", bottom: "10px", display: "flex", gap: "16px", alignItems: "center", fontSize: t.sm, color: color.fg2 },
  sw: { display: "inline-block", width: "10px", height: "10px", marginRight: "6px", verticalAlign: "-1px" },
  swThis: { backgroundColor: color.fg },
  swBlock: { borderWidth: "1.5px", borderStyle: "solid", borderColor: color.fg3 },
  attr: { color: color.fg3 },
  intent: { position: "absolute", inset: 0 },
  views: { position: "absolute", right: "14px", top: "12px", display: "flex", zIndex: 1, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2, backgroundColor: color.instrument },
  view: { appearance: "none", borderWidth: 0, backgroundColor: { default: "transparent", ":hover": color.raise }, color: color.fg3, font: "inherit", fontSize: t.sm,
    paddingBlock: "4px", paddingInline: "10px", cursor: "pointer", outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  viewOn: { backgroundColor: color.raise, color: color.fg },
  strip: { paddingTop: "12px", paddingBottom: "14px", paddingInline: "20px", borderBottom: `1px solid ${color.rule}`, scrollMarginTop: "12px" },
  focus: { marginBottom: "14px", paddingBlock: "12px", paddingInline: "14px", backgroundColor: color.raise, borderLeft: `2px solid ${color.ice}` },
  focusK: { display: "flex", justifyContent: "space-between", gap: "12px", fontSize: t.sm, color: color.fg3 },
  focusLinks: { display: "flex", gap: "16px" },
  focusA: { appearance: "none", borderWidth: 0, backgroundColor: "transparent", padding: 0, font: "inherit", cursor: "pointer",
    color: { default: color.fg2, ":hover": color.fg }, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px",
    outline: { default: "none", ":focus-visible": `1px solid ${color.ice}` } },
  focusP: { marginTop: "6px", marginBottom: 0, fontSize: t.md, lineHeight: 1.5, color: color.fg2 },
  focusB: { color: color.fg, fontWeight: t.w600, fontVariantNumeric: "tabular-nums" },
  focusMonths: { listStyle: "none", margin: 0, marginTop: "10px", padding: 0, display: "flex", flexWrap: "wrap", columnGap: "18px", rowGap: "4px", fontSize: t.sm, color: color.fg3 },
  focusMonth: { display: "inline-flex", gap: "6px", fontVariantNumeric: "tabular-nums" },
  stand: { marginTop: "20px" },
  rentLede: { marginTop: 0, marginBottom: "14px", color: "inherit", fontSize: "0.875rem", lineHeight: 1.55 },
  open: { paddingTop: "4px", paddingBottom: "12px", paddingInline: "24px", borderTop: `1px solid ${color.rule}` },
  openH: { marginTop: "10px", marginBottom: "2px", display: "flex", justifyContent: "space-between", gap: "12px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3 },
  openT: { color: color.fg, fontWeight: t.w500 },
  openList: { listStyle: "none", margin: 0, padding: 0 },
  openItem: { display: "grid", gridTemplateColumns: "20px minmax(0, 1fr)", columnGap: "10px", alignItems: "baseline", paddingBlock: "8px",
    borderBottom: { default: `1px solid ${color.rule}`, ":last-child": "none" } },
  openCls: { fontSize: t.sm, fontWeight: t.w600, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  openBad: { color: color.danger },
  openText: { display: "block", fontSize: t.md, color: color.fg, lineHeight: t.lh, textWrap: "pretty" },
  openMeta: { display: "block", marginTop: "2px", fontSize: t.sm, color: color.fg3 },
  more: { marginTop: "6px", marginBottom: 0, fontSize: t.sm, color: color.fg3 },
});
