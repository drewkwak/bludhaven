// /t/{geoid}, /n/{nta}, /z/{zip}: the building page's template for an area. Rent with its margin,
// a yearly strip of the same record types against the typical area of the same kind, the busiest
// buildings, and the places it contains or sits inside.
import * as stylex from "@stylexjs/stylex";
import { count, moeUsd, pct, usd } from "@bludhaven/schema/format";
import { formatBbl } from "@bludhaven/schema/building";
import { useMemo } from "react";
import { DossierPage, Empty, LinkList, Section, pageStyles as ps } from "./Page";
import { EventStrip, type StripLane } from "./EventStrip";
import { RentBand } from "./RentBand";
import { Standing } from "./Standing";
import { NY_DATE, prettyAddress, rentChange } from "./format";
import type { PlaceView } from "./types";
import { placeTitle } from "./meta";

const KIND = { tract: "Census tract", nta: "Neighborhood", zip: "ZIP code" } as const;
const OF = { tract: "tract", nta: "neighborhood", zip: "ZIP code" } as const;
const OFS = { tract: "tracts", nta: "neighborhoods", zip: "ZIP codes" } as const;
const GROUP: Record<string, string> = {
  hpd: "Housing code", hpdcomplaints: "Housing code", litigations: "Housing code", evictions: "Housing code",
  dobviol: "Buildings", ecb: "Buildings", dob: "Buildings", sales: "Ownership", "311x": "Street", nypd: "Street", collisions: "Street",
};


export function PlacePage({ v }: { v: PlaceView }) {
  const years = v.events.flatMap((e) => e.years);
  const start = Math.max(2010, Math.min(...years, 2010));
  const end = Math.max(...years, start + 1);
  const lanes = useMemo<StripLane[]>(() => v.events.map((e) => {
    const cells = new Map<number, number>();
    const ref = new Map<number, number>();
    e.years.forEach((y, i) => {
      if (e.values[i] != null) cells.set(y, e.values[i]!);
      if (e.typical[i] != null && y !== e.partialYear) ref.set(y, e.typical[i]!);
    });
    const last = e.partialYear != null && e.years.includes(e.partialYear) ? e.partialYear - 1 : e.years[e.years.length - 1]!;
    const li = e.years.indexOf(last);
    return {
      key: e.ds, label: e.label, group: GROUP[e.ds] ?? "Other", cells, ref, from: e.years[0] ?? null,
      recent: li >= 0 ? e.values[li] ?? 0 : null,
      total: li >= 0 ? (e.typical[li] ?? null) : null,
    };
  }).sort((a, b) => Object.keys(GROUP).indexOf(a.key) - Object.keys(GROUP).indexOf(b.key)), [v]);
  const lastFull = Math.max(...v.events.map((e) => (e.partialYear != null ? e.partialYear - 1 : e.years[e.years.length - 1]!)), 0);

  const pts = v.rent?.points.filter((p) => p.v != null) ?? [];
  const latest = pts[pts.length - 1];
  const base = pts.find((p) => p.year === 2014) ?? pts.find((p) => p.year >= 2010);
  const ch = latest && base && base !== latest ? rentChange(base, latest) : null;
  const above = lanes.filter((l) => l.recent != null && l.total != null && l.total > 0 && l.recent >= 2 * l.total);

  const lede = (
    <>
      {latest ? (
        <>Median gross rent is <b {...stylex.props(ps.b)}>{usd(latest.v!, latest.m)}{latest.top ? " or more" : ""}</b> a month
          {latest.m != null ? ` (${moeUsd(latest.m, latest.v!)}, ${latest.period})` : ` (${latest.period})`}
          {ch ? (ch.clear ? <>, <b {...stylex.props(ps.b)}>{pct(ch.pct)}</b> since {base!.period} after inflation. </> : <>, {pct(ch.pct)} since {base!.period}, within the margin of error. </>) : ". "}</>
      ) : <>The Census Bureau publishes no median rent for this {OF[v.kind]}. </>}
      {v.lots ? <>{count(v.lots.lots)} tax lots hold {count(v.lots.units)} homes. </> : null}
      {above.length ? <>In {lastFull}, {above.slice(0, 3).map((l, i, a) => <span key={l.key}>{i > 0 ? (i === a.length - 1 ? " and " : ", ") : ""}{l.label.replace(/^(?!HPD|DOB|ECB)./, (c) => c.toLowerCase())}</span>)} ran at least twice the typical {OF[v.kind]}.</> : null}
    </>
  );

  const trail = [
    ...v.parents.slice().reverse().map((p) => (p.kind === "nta" ? { href: `/n/${p.id}`, label: p.name } : { label: p.name })),
    { label: placeTitle(v) },
  ];
  const ticks: [number, string][] = [];
  for (let y = start; y <= end; y += 4) ticks.push([y, String(y)]);
  return (
    <DossierPage
      trail={trail} kind={KIND[v.kind]} id={v.id} title={placeTitle(v)}
      where={v.parents.length ? v.parents.map((p) => p.name).join(", ") : undefined}
      lede={lede}
      actions={<a href={v.kind === "tract" ? `/?sel=tract:${v.id}` : v.kind === "nta" ? `/?focus=nta:${v.id}` : `/?focus=zip:${v.id}`} {...stylex.props(ps.action)}>Open on the map</a>}
      main={
        <>
          {v.rent?.stand && latest ? (
            <Section title="Where it stands" aside={`among ${count(v.rent.stand.amount?.of ?? 0)} ${OFS[v.kind]}`} id="stand"
              caption={<>Each tick above the color bar is one percentile of every {OF[v.kind]} in the city, so ticks crowd where most places are. The bracket is
                this {OF[v.kind]}'s 90% margin of error; the short gray tick is the typical {OF[v.kind]}. The colors are the map's.
                {v.rent.stand.change ? ` Change compares ${v.rent.stand.basePeriod} with ${latest.period} in ${v.rent.baseYear ?? ""} dollars; top-coded places are left out.` : ""}</>}>
              <Standing stand={v.rent.stand} period={latest.period} of={OFS[v.kind]} name={`This ${OF[v.kind]}`} />
            </Section>
          ) : null}
          {lanes.length ? (
            <Section title="Records, year by year" aside={`${start} to ${end}`} id="strip">
              <EventStrip
                lanes={lanes} start={start} end={end} label={`Records in this ${OF[v.kind]} by year`}
                recentLabel={String(lastFull)} totalLabel="Typical" unitWord="year" ratio
                ticks={ticks} fmt={(y) => String(y)}
                caption={<>
                  One mark per year; taller means more, on a square-root scale. The thin line is the typical {OF[v.kind]} on the same scale, and the readout gives it after the slash. The right-hand columns compare {lastFull}, the last full year,
                  with the median {OF[v.kind]} in the city; the bar is the ratio on a doubling scale, bright at twice or half typical and beyond. Hatching is before a source starts; {end} is the year to date.
                  {v.events.some((e) => e.crosswalked) ? " Evictions and some permits are moved onto 2020 tracts from older boundaries by housing units." : ""}
                  {" "}Source: NYC Open Data, refreshed {NY_DATE(v.events.map((e) => e.refreshed).sort().pop()!)}.
                </>}
              />
            </Section>
          ) : null}
          {v.rent && latest ? (
            <Section title="Rent" aside={`${v.rent.baseYear ?? ""} dollars`} id="rent"
              caption={<>Median gross rent, all renter households. The band is the 90% margin of error.{v.kind === "tract" ? " The dashed line is the neighborhood; the dotted line is" : " The dotted line is"} the typical {OF[v.kind]} in the city. Each point is a five-year ACS estimate, so neighboring points share years.
                {v.kind === "tract" ? " Tracts have no estimates from 2001 to 2008." : ""} Hollow points are top-coded. Source: {v.rent.source}.</>}>
              <RentBand rent={v.rent} label={`This ${OF[v.kind]}`} />
            </Section>
          ) : null}
          {v.children.length ? (
            <Section title="Tracts in this neighborhood" aside={`${v.children.length} tracts · rent ${pts.length ? latest!.period : ""}`} id="tracts"
              caption="Median gross rent in each tract's latest five-year estimate, with its margin of error. Top-coded tracts are at the survey's ceiling, so their true median is higher.">
              <LinkList rows={v.children.slice().sort((a, b) => (b.rent?.v ?? -1) - (a.rent?.v ?? -1)).map((c) => ({
                href: `/t/${c.id}`, label: c.name.replace("Census tract", "Tract"),
                value: c.rent?.v != null ? <>{usd(c.rent.v, c.rent.m)}{c.rent.top ? " or more" : ""}<span {...stylex.props(ps.dim)}>{c.rent.m != null && !c.rent.top ? ` ${moeUsd(c.rent.m, c.rent.v)}` : c.rent.top ? " top-coded" : ""}</span></> : <span {...stylex.props(ps.dim)}>no estimate</span>,
              }))} />
            </Section>
          ) : null}
        </>
      }
      side={
        <>
          {v.lots ? (
            <Section title="Most active buildings" aside="36 months" id="buildings"
              caption={`Lots in this ${OF[v.kind]} with the most HPD violations, then the most records of any kind, in the last 36 months.`}>
              {v.lots.top.length ? (
                <LinkList rows={v.lots.top.map(([b, a, u, h, all]) => ({ href: `/b/${b}`, label: prettyAddress(a) ?? formatBbl(b), sub: u ? `${count(u)} homes` : undefined, value: h ? `${count(h)} HPD` : count(all) }))} />
              ) : <Empty>No records in the last 36 months.</Empty>}
            </Section>
          ) : null}
          {v.parents.length ? <Section title="Inside" id="inside">
            <LinkList rows={v.parents.filter((p) => p.kind === "nta").map((p) => ({ href: `/n/${p.id}`, label: p.name, sub: "neighborhood" }))} />
            {v.parents.some((p) => p.kind === "borough") ? <p {...stylex.props(s.boro)}>{v.parents.find((p) => p.kind === "borough")!.name}</p> : null}
          </Section> : null}
          {v.nearby?.length ? (
            <Section title="Nearby" id="nearby">
              <LinkList rows={v.nearby.map((x) => ({ href: `/${x.kind === "tract" ? "t" : x.kind === "nta" ? "n" : "z"}/${x.id}`, label: x.name, sub: x.sub }))} />
            </Section>
          ) : null}
        </>
      }
    />
  );
}


const s = stylex.create({
  boro: { margin: 0, paddingTop: "7px", borderTop: "1px solid", borderTopColor: "inherit", opacity: 0.7, fontSize: "0.8125rem" },
});
