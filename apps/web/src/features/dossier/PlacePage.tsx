// /t/{geoid}, /n/{nta}, /z/{zip}: the building page's template for an area. Rent with its margin,
// a yearly strip of the same record types against the typical area of the same kind, the busiest
// buildings, and the places it contains or sits inside.
import * as stylex from "@stylexjs/stylex";
import { count, moeUsd, pct, usd } from "@bludhaven/schema/format";
import { formatBbl } from "@bludhaven/schema/building";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Empty, LinkList, pageStyles as ps } from "./Page";
import { MapColumn, Panel, Workspace } from "./stage/Workspace";
import { ReportCard, type CardRow } from "./stage/ReportCard";
import { Worth } from "./stage/Worth";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { EventStrip, type StripLane } from "./EventStrip";
import { RentBand } from "./RentBand";
import { Standing } from "./Standing";
import { shareText } from "./stand";
import { NY_DATE, prettyAddress, rentChange } from "./format";
import type { PlaceEvents, PlaceView } from "./types";
import { placeTitle } from "./meta";
import { busiestHref } from "./links";
import { trackArea } from "../analytics/lazy";
import { StudyLinks } from "../studies/StudyLinks";
import { ComparePlace } from "../compare/ComparePlace";
import { handoffHref } from "../../lib/handoff";

const NearestCam = lazy(() => import("../traffic/NearestCam"));

const KIND = { tract: "Census tract", nta: "Neighborhood", zip: "ZIP code" } as const;
const OF = { tract: "tract", nta: "neighborhood", zip: "ZIP code" } as const;
const OFS = { tract: "tracts", nta: "neighborhoods", zip: "ZIP codes" } as const;
/** Activity, not trouble: many sales or permits aren't a warning, so they aren't drawn as one. */
const NEUTRAL = new Set(["sales", "dob"]);
const GROUP: Record<string, string> = {
  hpd: "Housing code", hpdcomplaints: "Housing code", litigations: "Housing code", evictions: "Housing code",
  dobviol: "Buildings", ecb: "Buildings", dob: "Buildings", sales: "Ownership", "311x": "Street", nypd: "Street", collisions: "Street",
};


export function PlacePage({ v }: { v: PlaceView }) {
  // Visits counted by neighborhood (ADR 0030): a neighborhood page, or the neighborhood a tract sits in.
  const nta = v.kind === "nta" ? v.id : v.kind === "tract" ? v.parents.find((p) => p.kind === "nta")?.id : undefined;
  useEffect(() => { if (nta) trackArea(nta); }, [nta]);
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
  // The map's own baseline (2006–10) where the series has it, so a tract, a ZIP and the home page
  // quote rent change over the same span (QA-51); a neighborhood's estimates start later.
  const base = pts.find((p) => p.year === 2010) ?? pts.find((p) => p.year === 2014) ?? pts.find((p) => p.year >= 2010);
  const ch = latest && base && base !== latest ? rentChange(base, latest) : null;
  // Largest first, in the lede and the glance alike (the lede took the first three in group order and
  // left out Midtown's 7.5× crime complaints, place audit cause C).
  const above = lanes
    .filter((l) => l.recent != null && l.total != null && l.total > 0 && l.recent >= 2 * l.total)
    .sort((a, b) => b.recent! / b.total! - a.recent! / a.total!);

  const lede = (
    <>
      {latest ? (
        <>Median gross rent is <b {...stylex.props(ps.b)}>{usd(latest.v!, latest.m)}{latest.top ? " or more" : ""}</b> a month
          {/* The figure is inflation-adjusted, so say which dollars (spot-check, Nov 30). */}
          {` (${[latest.m != null ? moeUsd(latest.m, latest.v!) : null, latest.period, v.rent?.baseYear ? `in ${v.rent.baseYear} dollars` : null].filter(Boolean).join(", ")})`}
          {ch ? (ch.clear ? <>, <b {...stylex.props(ps.b)}>{pct(ch.pct)}</b> since {base!.period} after inflation{v.kind === "nta" && base!.year > 2010 ? ` (estimates on the 2020 neighborhood lines start with ${base!.period}, so this span is shorter than a tract's)` : ""}. </> : <>, {pct(ch.pct)} since {base!.period}, within the margin of error. </>) : ". "}</>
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
  const title = placeTitle(v);
  const glance: CardRow[] = [];
  const am = v.rent?.stand?.amount, cm = v.rent?.stand?.change;
  if (latest) glance.push({ q: "Median rent", a: <>{usd(latest.v!, latest.m)}{latest.top ? " or more" : ""}</>,
    sub: am ? (latest.top ? `At the census cap, tied with the other top ${OFS[v.kind]}` : shareText(am.pct, am.of, OFS[v.kind])) : latest.m != null ? moeUsd(latest.m, latest.v!) : undefined });
  if (ch && base) glance.push({ q: `Since ${base.period}`, a: pct(ch.pct), dim: !ch.clear,
    sub: !ch.clear ? "Within the margin of error" : cm ? `${shareText(cm.pct, cm.of, OFS[v.kind], "Faster", "Slower")}, after inflation` : "After inflation" });
  if (v.lots) glance.push({ q: "Homes", a: count(v.lots.units), sub: `On ${count(v.lots.lots)} tax lots` });
  // The drill-down rule: a count opens the records behind it. A place's records are on the map, that
  // dataset drawn and this place selected, where the panel names the buildings behind the count.
  const placeParam = v.kind === "tract" ? `sel=tract:${v.id}` : `focus=${v.kind}:${v.id}`;
  const laneHref = (ds: string) => `/?layers=${encodeURIComponent(ds)},boro&${placeParam}`;
  for (const l of above.slice(0, 3))
    glance.push({ q: l.label, a: <a href={laneHref(l.key)} {...stylex.props(s.glanceA)}>{`${(l.recent! / l.total!).toFixed(1)}× typical`}</a>, bad: !NEUTRAL.has(l.key), sub: `${count(l.recent!)} in ${lastFull}; the typical ${OF[v.kind]} had ${count(l.total!)}` });
  const mapHref = `/?${placeParam}`;
  return (
    <Workspace
      trail={trail} rightLabel="Connected places and buildings"
      left={
        <>
          <header {...stylex.props(s.hd)}>
            <div {...stylex.props(s.ty)}><span>{KIND[v.kind]}</span><span {...stylex.props(s.id)}>{v.id}</span></div>
            <h1 {...stylex.props(s.h1)}>{title}</h1>
            {v.parents.length ? <div {...stylex.props(s.where)}>{v.parents.map((p) => p.name).join(", ")}</div> : null}
            {/* Answered on the map, as the same words typed in the search box are. */}
            {v.kind === "nta" ? <ComparePlace name={title.replace(/\s*\(.*\)$/, "")} onCompare={(q) => location.assign(handoffHref(q))} /> : null}
          </header>
          <p {...stylex.props(s.lede)}>{lede}</p>
          <ReportCard title="At a glance" aside={latest ? latest.period : undefined} rows={glance} id="glance" />
          <StudyLinks nta={v.kind === "nta" ? v.id : v.parents.find((p) => p.kind === "nta")?.id} zip={v.kind === "zip" ? v.id : undefined} />
          <Worth w={v.worth} name={title} />
          <div {...stylex.props(s.actions)}><a href={mapHref} {...stylex.props(ps.action)}>Open on the map</a></div>
        </>
      }
      mid={
        <MapColumn stage={<PlaceStage v={v} title={title} />}>
          {lanes.length ? (
            <div {...stylex.props(s.strip)} id="strip">
              <EventStrip
                lanes={lanes} start={start} end={end} label={`Records in this ${OF[v.kind]} by year`}
                recentLabel={String(lastFull)} totalLabel="Typical" unitWord="year" ratio laneHref={laneHref}
                ticks={ticks} fmt={(y) => String(y)}
                caption={<>
                  One mark per year; taller means more, on a square-root scale. The thin line is the typical {OF[v.kind]} on the same scale, and the readout gives it after the slash. The right-hand columns compare {lastFull}, the last full year,
                  with the median {OF[v.kind]} in the city{v.kind === "nta" ? " (parks, cemeteries and airports left out)" : ""}; the bar is the ratio on a doubling scale, bright at twice or half typical and beyond. Hatching is before a source starts; {end} is the year to date.
                  {v.events.some((e) => e.crosswalked) ? " Evictions and some permits are moved onto 2020 tracts from older boundaries by housing units." : ""}
                  {cappedNote(v.events, lastFull)}
                  {" "}Source: NYC Open Data, refreshed {NY_DATE(v.events.map((e) => e.refreshed).sort().pop()!)}.
                </>}
              />
            </div>
          ) : null}
          {v.rent?.stand && latest ? (
            <Panel title="Where it stands" aside={`among ${count(v.rent.stand.amount?.of ?? 0)} ${OFS[v.kind]}`} id="stand"
              caption={<>Each tick above the color bar is one percentile of every {OF[v.kind]} in the city, so ticks crowd where most places are. The bracket is
                this {OF[v.kind]}'s 90% margin of error; the short gray tick is the typical {OF[v.kind]}. The colors are the map's.
                {v.rent.stand.change ? ` Change compares ${v.rent.stand.basePeriod} with ${latest.period} in ${v.rent.baseYear ?? ""} dollars; top-coded places are left out.` : ""}</>}>
              <Standing stand={v.rent.stand} period={latest.period} of={OFS[v.kind]} name={`This ${OF[v.kind]}`} />
            </Panel>
          ) : null}
          {v.rent && latest ? (
            <Panel title="Rent" aside={`${v.rent.baseYear ?? ""} dollars`} id="rent"
              caption={<>Median gross rent, ±90% margin.{v.kind === "tract" ? " Dashed: neighborhood. Dotted:" : " Dotted:"} typical {OF[v.kind]}. 5-year ACS; hollow is top-coded. {v.rent.source}.</>}>
              <RentBand rent={v.rent} label={`This ${OF[v.kind]}`} />
            </Panel>
          ) : null}
        </MapColumn>
      }
      right={
        <>
          {v.children.length ? (
            <Panel title="Tracts here" aside={`${v.children.length} · rent ${pts.length ? latest!.period : ""}`} id="tracts"
              caption="Latest 5-year median, ±90%. Top-coded: true median is higher.">
              <LinkList rows={v.children.slice().sort((a, b) => (b.rent?.v ?? -1) - (a.rent?.v ?? -1)).map((c) => ({
                href: `/t/${c.id}`, label: c.name.replace("Census tract", "Tract"),
                value: c.rent?.v != null ? <>{usd(c.rent.v, c.rent.m)}{c.rent.top ? " or more" : ""}<span {...stylex.props(ps.dim)}>{c.rent.m != null && !c.rent.top ? ` ${moeUsd(c.rent.m, c.rent.v)}` : c.rent.top ? " top-coded" : ""}</span></> : <span {...stylex.props(ps.dim)}>no estimate</span>,
              }))} />
            </Panel>
          ) : null}
          {v.lots ? (
            <Panel title="Most active buildings" aside="36 months" id="buildings"
              caption="Most HPD violations, then most records, last 36 months.">
              {v.lots.top.length ? (
                <LinkList rows={v.lots.top.map(([b, a, u, h, all]) => ({ href: busiestHref(b, h), label: prettyAddress(a) ?? formatBbl(b), sub: u ? `${count(u)} homes` : undefined, value: h ? `${count(h)} HPD` : count(all) }))} />
              ) : <Empty>No records in the last 36 months.</Empty>}
            </Panel>
          ) : null}
          {v.at ? <Suspense fallback={null}><NearestCam lon={v.at[0]} lat={v.at[1]} n={v.kind === "tract" ? 2 : 4} within={v.kind === "tract" ? 1200 : 1800} Box={Panel} /></Suspense> : null}
          {v.parents.length ? <Panel title="Inside" id="inside">
            <LinkList rows={v.parents.filter((p) => p.kind === "nta").map((p) => ({ href: `/n/${p.id}`, label: p.name, sub: "neighborhood" }))} />
            {v.parents.some((p) => p.kind === "borough") ? <p {...stylex.props(s.boro)}>{v.parents.find((p) => p.kind === "borough")!.name}</p> : null}
          </Panel> : null}
          {v.nearby?.length ? (
            <Panel title="Nearby" id="nearby">
              <LinkList rows={v.nearby.map((x) => ({ href: `/${x.kind === "tract" ? "t" : x.kind === "nta" ? "n" : "z"}/${x.id}`, label: x.name, sub: x.sub }))} />
            </Panel>
          ) : null}
        </>
      }
    />
  );
}

/** The stage: the place cut out of the city, its streets inside, and a key. */
function PlaceStage({ v, title }: { v: PlaceView; title: string }) {
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => { const el = img.current; if (el?.complete && !el.naturalWidth) setFailed(true); }, []);
  const map = failed ? null : v.map;
  return map ? (
    <>
      <img ref={img} src={map} onError={() => setFailed(true)} alt={`Map of ${title}, its streets inside its boundary`} {...stylex.props(s.map)} decoding="async" fetchPriority="high" />
      <div {...stylex.props(s.legend)} aria-hidden="true"><span><i {...stylex.props(s.sw)} />{title}</span><span {...stylex.props(s.attr)}>© OpenStreetMap</span></div>
    </>
  ) : <div {...stylex.props(s.noMap)}>{v.map ? "The map could not be drawn." : "The map appears once the basemap is published."}</div>;
}

const s = stylex.create({
  glanceA: { color: "inherit", textDecorationLine: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", ":hover": { textDecorationColor: "currentColor" } },
  hd: { paddingTop: "20px", paddingBottom: "16px", paddingInline: "24px", borderBottom: `1px solid ${color.rule}` },
  ty: { display: "flex", justifyContent: "space-between", gap: "12px", fontSize: t.sm, color: color.fg3 },
  id: { fontVariantNumeric: "tabular-nums", letterSpacing: "0.02em", flexShrink: 0 },
  h1: { marginTop: "10px", marginBottom: "4px", fontSize: t.xl, lineHeight: t.lhTight, fontWeight: t.w600, letterSpacing: t.trackTitle, textWrap: "balance" },
  where: { color: color.fg2 },
  lede: { margin: 0, paddingBlock: "16px", paddingInline: "24px", fontSize: "0.9375rem", lineHeight: t.lhLede, color: color.fg2, borderBottom: `1px solid ${color.rule}`, textWrap: "pretty" },
  actions: { display: "flex", flexWrap: "wrap", columnGap: "20px", paddingBlock: "8px", paddingInline: "24px" },
  strip: { paddingTop: "12px", paddingBottom: "14px", paddingInline: "20px", borderBottom: `1px solid ${color.rule}` },
  map: { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block", color: "transparent" },
  noMap: { position: "absolute", inset: 0, display: "grid", placeContent: "center", color: color.fg3, fontSize: t.sm },
  // On the panel color, so the map's own street names under it don't run through its words.
  legend: { position: "absolute", right: "14px", bottom: "10px", display: "flex", gap: "16px", alignItems: "center", fontSize: t.sm, color: color.fg2,
    backgroundColor: color.panel, paddingBlock: "2px", paddingInline: "8px" },
  sw: { display: "inline-block", width: "10px", height: "10px", marginRight: "6px", verticalAlign: "-1px", borderWidth: "1.5px", borderStyle: "solid", borderColor: color.ice },
  attr: { color: color.fg3 },
  boro: { margin: 0, paddingTop: "7px", borderTop: "1px solid", borderTopColor: "inherit", opacity: 0.7, fontSize: "0.8125rem" },
});

/**
 * Where one spot's records were capped in the year compared ("311 requests: one spot had 4,834 in 2025,
 * counted as 3,365"), so a count below the city's own isn't a mystery (neighborhood check, Nov 30).
 */
function cappedNote(events: readonly PlaceEvents[], year: number) {
  const parts = events.flatMap((e) => {
    const cs = (e.capped ?? []).filter((c) => c.year === year);
    if (!cs.length) return [];
    const had = cs.reduce((a, c) => a + c.count, 0), kept = cs.reduce((a, c) => a + c.counted, 0);
    const spots = cs.length === 1 ? "one spot" : `${cs.length} spots`;
    return [`${e.label}: ${spots} had ${count(had)} in ${year}, counted as ${count(kept)}`];
  });
  return parts.length ? ` Capped where one address books thousands: ${parts.join("; ")}.` : "";
}
