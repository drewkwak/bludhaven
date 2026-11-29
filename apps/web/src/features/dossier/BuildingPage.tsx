// /b/{BBL}: one tax lot. Who owns it, what it is, every record filed against it month by month,
// what rent looks like in its tract, and the owner's other buildings. Modeled on JustFix's Who Owns
// What: the strip of monthly records is the thing people check first.
import * as stylex from "@stylexjs/stylex";
import { count, moeUsd, pct, usd } from "@bludhaven/schema/format";
import { BUILDING_LANES, formatBbl, laneSum, monthIndex } from "@bludhaven/schema/building";
import { useMemo } from "react";
import { DossierPage, Empty, Facts, LinkList, Section, pageStyles as ps } from "./Page";
import { EventStrip, type StripLane } from "./EventStrip";
import { RentBand } from "./RentBand";
import { Standing } from "./Standing";
import { buildingClass, LAND_USE, monthLong, monthShort, NY_DATE, prettyAddress, prettyOwner, rentChange } from "./format";
import type { BuildingView } from "./types";
import { buildingTitle } from "./meta";
import { keyText, networkTitle } from "../owners/words";

const START = monthIndex(2010, 1);


export function BuildingPage({ v }: { v: BuildingView }) {
  const { lot, place, meta } = v;
  const end = Math.max(...meta.lanes.map((l) => l.last ?? 0), START + 12);
  const lanes = useMemo<StripLane[]>(() => BUILDING_LANES.map((l) => {
    const m = meta.lanes.find((x) => x.key === l.key);
    const packed = lot.e[l.key];
    const cells = new Map<number, number>();
    if (packed) for (let i = 0; i < packed.length; i += 2) cells.set(packed[i]!, packed[i + 1]!);
    const strongP = l.key === "hpdviol" ? lot.e["hpdviol:C"] : undefined;
    const strong = strongP ? new Map<number, number>() : undefined;
    if (strongP) for (let i = 0; i < strongP.length; i += 2) strong!.set(strongP[i]!, strongP[i + 1]!);
    return {
      key: l.key, label: l.label, group: l.group, cells, ...(strong ? { strong } : {}),
      from: m ? Math.max(START, m.first ?? START) : null,
      recent: m ? laneSum(packed, end - 11, end) : null,
      total: m ? laneSum(packed, START, end) : null,
      ...(m ? {} : { note: "not loaded" }),
    };
  }), [lot, meta, end]);

  const title = buildingTitle(v);
  const ticks: [number, string][] = [];
  for (let y = 2010; monthIndex(y, 1) <= end; y += 2) ticks.push([monthIndex(y, 1), String(y)]);
  const recent = lanes.filter((l) => l.recent).sort((a, b) => b.recent! - a.recent!);
  const hazardous = laneSum(lot.e["hpdviol:C"], end - 11, end);
  const kind = buildingClass(lot.c);
  const notLoaded = lanes.filter((l) => l.note).map((l) => l.label);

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

  const facts: [React.ReactNode, React.ReactNode][] = [
    ["Owner of record", lot.o ? prettyOwner(lot.o) : lot.oh === "small" ? <span {...stylex.props(ps.dim)}>Not shown for small homes</span> : <span {...stylex.props(ps.dim)}>{meta.owners ? "None on file" : "Not loaded"}</span>],
    ["Homes", lot.u != null ? count(lot.u) : "–"],
    ["All units", lot.ut != null ? count(lot.ut) : "–"],
    ["Year built", lot.y ?? "–"],
    ["Floors", lot.f ?? "–"],
    ["Building class", lot.c ? <>{lot.c}<span {...stylex.props(ps.dim)}>{kind ? ` · ${kind}` : ""}</span></> : "–"],
    ["Land use", lot.lu ? LAND_USE[lot.lu] ?? lot.lu : "–"],
    ["ZIP", lot.z ? <a href={`/z/${lot.z}`} {...stylex.props(ps.a)}>{lot.z}</a> : "–"],
    ["Tax lot", formatBbl(v.bbl)],
    ["Census tract", place.tract ? <a href={`/t/${place.tract}`} {...stylex.props(ps.a)}>{place.tractName?.replace("Census tract", "Tract") ?? place.tract}</a> : "–"],
  ];

  return (
    <DossierPage
      trail={[
        { label: place.borough },
        ...(place.nta ? [{ href: `/n/${place.nta}`, label: place.ntaName ?? place.nta }] : []),
        ...(place.tract ? [{ href: `/t/${place.tract}`, label: place.tractName?.replace("Census tract", "Tract") ?? place.tract }] : []),
        { label: title },
      ]}
      kind="Building" id={`BBL ${formatBbl(v.bbl)}`} title={title}
      where={<>{place.ntaName ? `${place.ntaName}, ` : ""}{place.borough}{lot.z ? ` ${lot.z}` : ""}{lot.aka && lot.aka.length > 1 ? <span {...stylex.props(ps.dim)}> · also {lot.aka.filter((a) => a !== lot.a).slice(0, 3).map((a) => prettyAddress(a)).join(", ")}</span> : null}</>}
      lede={lede}
      actions={<>
        {place.tract ? <a href={`/?sel=tract:${place.tract}`} {...stylex.props(ps.action)}>Open the tract on the map</a> : null}
        <a href={`/compare?e=lot:${v.bbl}`} {...stylex.props(ps.action)}>Compare with another home</a>
      </>}
      main={
        <>
          <Section title="Records, month by month" aside={`2010 to ${monthShort(end)}`} id="strip">
            <EventStrip
              lanes={lanes} start={START} end={end} label="Records filed against this lot by month"
              recentLabel="12 months" totalLabel="Since 2010" unitWord="month"
              ticks={ticks} fmt={monthLong}
              caption={<>
                One mark per month; taller means more records that month, on a square-root scale so a single record still shows.
                Brighter HPD marks are class C violations, immediately hazardous. Hatching is before a source starts.
                Records count in the month they were issued, filed, received or executed.
                {notLoaded.length ? ` Not loaded in this build yet: ${notLoaded.join(", ")}.` : ""}
                {" "}Sources: NYC Open Data (HPD, DOB, DOF, DOI marshals, 311), through {monthShort(end)}.
              </>}
            />
          </Section>
          <Section title="Facts" aside={meta.plutoAsOf ? `PLUTO, ${NY_DATE(meta.plutoAsOf)}` : "PLUTO"} id="facts"
            caption="From the city's tax lot file (PLUTO). Homes are residential units; all units include stores and offices. Condominium buildings are one billing lot.">
            <Facts rows={facts} />
          </Section>
          {v.rent && latest ? (
            <Section title="Rent in this tract" aside={`${v.rent.baseYear ?? ""} dollars`} id="rent"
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
            </Section>
          ) : null}
        </>
      }
      side={
        <>
          {v.network ? (
            <Section title="Landlord network" aside={`${count(v.network.n)} lots`} id="network"
              caption={<>Grouped from HPD registrations: owners that share a name, a business address or a head officer. People's names are used only as hidden keys, never shown. One- and two-family homes are never included. A link can be wrong; the network page shows the evidence for each lot.</>}>
              <p {...stylex.props(s.net)}>
                <a href={`/o/${v.network.id}`} {...stylex.props(ps.a)}>{networkTitle(v.network.name, v.network.office)}</a>
                <span {...stylex.props(ps.dim)}> · {count(v.network.n)} lots, {count(v.network.units)} homes{v.network.orgs > 1 ? `, ${count(v.network.orgs)} owner names` : ""}</span>
              </p>
              {v.network.via.length ? (
                <ul {...stylex.props(s.via)} aria-label="What links this lot">
                  {v.network.via.slice(0, 4).map((k, i) => <li key={i} {...stylex.props(s.viaI)}>{keyText(k)}<span {...stylex.props(ps.dim)}>{k.n > 1 ? ` · ${count(k.n)} lots` : ""}</span></li>)}
                </ul>
              ) : null}
              <LinkList rows={v.network.lots.slice(0, 8).map(([b, a, u]) => ({ href: `/b/${b}`, label: prettyAddress(a) ?? formatBbl(b), value: u ? `${count(u)} ${u === 1 ? "home" : "homes"}` : null }))} />
              <p {...stylex.props(s.more)}><a href={`/o/${v.network.id}`} {...stylex.props(ps.a)}>Every lot and its evidence</a></p>
            </Section>
          ) : null}
          <Section title="Same owner" aside={v.owner ? `${count(v.owner.n)} lots` : undefined} id="owner"
            caption={v.owner ? <>Lots whose owner of record is spelled the same way, {count(v.owner.units)} homes in all. {v.network ? "The landlord network above also joins different LLC names." : "Different LLC names are joined only in landlord networks."}</>
              : lot.oh === "small" ? <>One- and two-family homes are usually owned by a person, so their owner is not shown and they are not linked.</> : undefined}>
            {v.owner && v.owner.lots.length ? (
              <LinkList rows={v.owner.lots.slice(0, 12).map(([b, a, u]) => ({ href: `/b/${b}`, label: prettyAddress(a) ?? formatBbl(b), value: u ? `${count(u)} ${u === 1 ? "home" : "homes"}` : null }))} />
            ) : <Empty>{lot.o ? "No other lots under this name." : lot.oh === "small" ? "Not shown." : meta.owners ? "No owner on file." : "Owners are not loaded in this build."}</Empty>}
            {v.owner && v.owner.lots.length > 12 ? <p {...stylex.props(s.more)}>and {count(v.owner.n - 1 - 12)} more</p> : null}
          </Section>
          {v.around && v.around.top.length ? (
            <Section title="Most active nearby" aside="this tract, 36 months" id="around"
              caption="Lots in the same tract with the most HPD violations, then the most records of any kind, in the last 36 months.">
              <LinkList rows={v.around.top.map(([b, a, u, h, all]) => ({ href: `/b/${b}`, label: prettyAddress(a) ?? formatBbl(b), sub: u ? `${count(u)} homes` : undefined, value: h ? `${count(h)} HPD` : `${count(all)}` }))} />
            </Section>
          ) : null}
          <Section title="Inside" id="inside">
            <LinkList rows={[
              ...(place.tract ? [{ href: `/t/${place.tract}`, label: place.tractName?.replace("Census tract", "Tract") ?? place.tract, sub: "census tract" }] : []),
              ...(place.nta ? [{ href: `/n/${place.nta}`, label: place.ntaName ?? place.nta, sub: "neighborhood" }] : []),
              ...(lot.z ? [{ href: `/z/${lot.z}`, label: `ZIP ${lot.z}` }] : []),
            ]} />
          </Section>
          {v.block?.length ? (
            <Section title="On this block" aside={`block ${Number(v.bbl.slice(1, 6))}`} id="block">
              <LinkList rows={v.block.map(([b, a, u]) => ({ href: `/b/${b}`, label: prettyAddress(a) ?? formatBbl(b), value: u ? `${count(u)} ${u === 1 ? "home" : "homes"}` : null }))} />
            </Section>
          ) : null}
          <Section title="Data" id="data" caption={<>Building files rebuilt {NY_DATE(meta.refreshed)}. Every number here is a count of public records; nothing is estimated except rent. <a href="/changelog" {...stylex.props(ps.a)}>What changed</a></>}>
            <Facts single rows={[["Lots in the city", count(meta.lots)], ["Record types loaded", `${meta.lanes.length} of ${BUILDING_LANES.length}`]]} />
          </Section>
        </>
      }
    />
  );
}


const s = stylex.create({
  stand: { marginTop: "20px" },
  rentLede: { marginTop: 0, marginBottom: "16px", color: "inherit", fontSize: "0.875rem", lineHeight: 1.55 },
  more: { marginTop: "6px", marginBottom: 0, fontSize: "0.75rem", opacity: 0.7 },
  net: { marginTop: 0, marginBottom: "10px", lineHeight: 1.5 },
  via: { listStyle: "none", margin: 0, marginBottom: "10px", padding: 0, fontSize: "0.8125rem", lineHeight: 1.5 },
  viaI: { paddingBlock: "2px" },
});
