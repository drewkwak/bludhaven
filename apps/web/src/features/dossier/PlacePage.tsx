// /t/{geoid}, /n/{nta}, /z/{zip}: the building page's template for an area. Rent with its margin,
// a yearly strip of the same record types against the typical area of the same kind, the busiest
// buildings, and the places it contains or sits inside.
import * as stylex from "@stylexjs/stylex";
import { count, moeUsd, pct, usd } from "@bludhaven/schema/format";
import { formatBbl } from "@bludhaven/schema/building";
import { useEffect, useMemo, useRef, useState } from "react";
import { Empty, LinkList, pageStyles as ps } from "./Page";
import { MapColumn, Panel, Workspace } from "./stage/Workspace";
import { ReportCard, type CardRow } from "./stage/ReportCard";
import { Worth } from "./stage/Worth";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { EventStrip, type StripLane } from "./EventStrip";
import { RentBand } from "./RentBand";
import { Standing } from "./Standing";
import { NY_DATE, prettyAddress, rentChange } from "./format";
import type { PlaceView } from "./types";
import { placeTitle } from "./meta";

const KIND = {
  tract: "Census tract",
  nta: "Neighborhood",
  zip: "ZIP code",
} as const;
const OF = { tract: "tract", nta: "neighborhood", zip: "ZIP code" } as const;
const OFS = {
  tract: "tracts",
  nta: "neighborhoods",
  zip: "ZIP codes",
} as const;
const GROUP: Record<string, string> = {
  hpd: "Housing code",
  hpdcomplaints: "Housing code",
  litigations: "Housing code",
  evictions: "Housing code",
  dobviol: "Buildings",
  ecb: "Buildings",
  dob: "Buildings",
  sales: "Ownership",
  "311x": "Street",
  nypd: "Street",
  collisions: "Street",
};

export function PlacePage({ v }: { v: PlaceView }) {
  const years = v.events.flatMap((e) => e.years);
  const start = Math.max(2010, Math.min(...years, 2010));
  const end = Math.max(...years, start + 1);
  const lanes = useMemo<StripLane[]>(
    () =>
      v.events
        .map((e) => {
          const cells = new Map<number, number>();
          const ref = new Map<number, number>();
          e.years.forEach((y, i) => {
            if (e.values[i] != null) cells.set(y, e.values[i]!);
            if (e.typical[i] != null && y !== e.partialYear)
              ref.set(y, e.typical[i]!);
          });
          const last =
            e.partialYear != null && e.years.includes(e.partialYear)
              ? e.partialYear - 1
              : e.years[e.years.length - 1]!;
          const li = e.years.indexOf(last);
          return {
            key: e.ds,
            label: e.label,
            group: GROUP[e.ds] ?? "Other",
            cells,
            ref,
            from: e.years[0] ?? null,
            recent: li >= 0 ? (e.values[li] ?? 0) : null,
            total: li >= 0 ? (e.typical[li] ?? null) : null,
          };
        })
        .sort(
          (a, b) =>
            Object.keys(GROUP).indexOf(a.key) -
            Object.keys(GROUP).indexOf(b.key),
        ),
    [v],
  );
  const lastFull = Math.max(
    ...v.events.map((e) =>
      e.partialYear != null ? e.partialYear - 1 : e.years[e.years.length - 1]!,
    ),
    0,
  );

  const pts = v.rent?.points.filter((p) => p.v != null) ?? [];
  const latest = pts[pts.length - 1];
  const base =
    pts.find((p) => p.year === 2014) ?? pts.find((p) => p.year >= 2010);
  const ch =
    latest && base && base !== latest ? rentChange(base, latest) : null;
  const above = lanes.filter(
    (l) =>
      l.recent != null &&
      l.total != null &&
      l.total > 0 &&
      l.recent >= 2 * l.total,
  );

  const lede = (
    <>
      {latest ? (
        <>
          Median gross rent is{" "}
          <b {...stylex.props(ps.b)}>
            {usd(latest.v!, latest.m)}
            {latest.top ? " or more" : ""}
          </b>{" "}
          a month
          {latest.m != null
            ? ` (${moeUsd(latest.m, latest.v!)}, ${latest.period})`
            : ` (${latest.period})`}
          {ch ? (
            ch.clear ? (
              <>
                , <b {...stylex.props(ps.b)}>{pct(ch.pct)}</b> since{" "}
                {base!.period} after inflation.{" "}
              </>
            ) : (
              <>
                , {pct(ch.pct)} since {base!.period}, within the margin of
                error.{" "}
              </>
            )
          ) : (
            ". "
          )}
        </>
      ) : (
        <>The Census Bureau publishes no median rent for this {OF[v.kind]}. </>
      )}
      {v.lots ? (
        <>
          {count(v.lots.lots)} tax lots hold {count(v.lots.units)} homes.{" "}
        </>
      ) : null}
      {above.length ? (
        <>
          In {lastFull},{" "}
          {above.slice(0, 3).map((l, i, a) => (
            <span key={l.key}>
              {i > 0 ? (i === a.length - 1 ? " and " : ", ") : ""}
              {l.label.replace(/^(?!HPD|DOB|ECB)./, (c) => c.toLowerCase())}
            </span>
          ))}{" "}
          ran at least twice the typical {OF[v.kind]}.
        </>
      ) : null}
    </>
  );

  const trail = [
    ...v.parents
      .slice()
      .reverse()
      .map((p) =>
        p.kind === "nta"
          ? { href: `/n/${p.id}`, label: p.name }
          : { label: p.name },
      ),
    { label: placeTitle(v) },
  ];
  const ticks: [number, string][] = [];
  for (let y = start; y <= end; y += 4) ticks.push([y, String(y)]);
  const title = placeTitle(v);
  const glance: CardRow[] = [];
  const am = v.rent?.stand?.amount,
    cm = v.rent?.stand?.change;
  if (latest)
    glance.push({
      q: "Median rent",
      a: (
        <>
          {usd(latest.v!, latest.m)}
          {latest.top ? " or more" : ""}
        </>
      ),
      sub: am
        ? `Higher than ${Math.round(am.pct)}% of ${count(am.of)} ${OFS[v.kind]}`
        : latest.m != null
          ? moeUsd(latest.m, latest.v!)
          : undefined,
    });
  if (ch && base)
    glance.push({
      q: `Since ${base.period}`,
      a: pct(ch.pct),
      dim: !ch.clear,
      sub: !ch.clear
        ? "Within the margin of error"
        : cm
          ? `Faster than ${Math.round(cm.pct)}% of ${OFS[v.kind]}, after inflation`
          : "After inflation",
    });
  if (v.lots)
    glance.push({
      q: "Homes",
      a: count(v.lots.units),
      sub: `On ${count(v.lots.lots)} tax lots`,
    });
  for (const l of above
    .slice()
    .sort((a, b) => b.recent! / b.total! - a.recent! / a.total!)
    .slice(0, 3))
    glance.push({
      q: l.label,
      a: `${(l.recent! / l.total!).toFixed(1)}× typical`,
      bad: true,
      sub: `${count(l.recent!)} in ${lastFull}; the typical ${OF[v.kind]} had ${count(l.total!)}`,
    });
  const mapHref =
    v.kind === "tract"
      ? `/?sel=tract:${v.id}`
      : v.kind === "nta"
        ? `/?focus=nta:${v.id}`
        : `/?focus=zip:${v.id}`;
  return (
    <Workspace
      trail={trail}
      rightLabel="Connected places and buildings"
      left={
        <>
          <header {...stylex.props(s.hd)}>
            <div {...stylex.props(s.ty)}>
              <span>{KIND[v.kind]}</span>
              <span {...stylex.props(s.id)}>{v.id}</span>
            </div>
            <h1 {...stylex.props(s.h1)}>{title}</h1>
            {v.parents.length ? (
              <div {...stylex.props(s.where)}>
                {v.parents.map((p) => p.name).join(", ")}
              </div>
            ) : null}
          </header>
          <p {...stylex.props(s.lede)}>{lede}</p>
          <ReportCard
            title="At a glance"
            aside={latest ? latest.period : undefined}
            rows={glance}
            id="glance"
          />
          <Worth w={v.worth} name={title} />
          <div {...stylex.props(s.actions)}>
            <a href={mapHref} {...stylex.props(ps.action)}>
              Open on the map
            </a>
          </div>
        </>
      }
      mid={
        <MapColumn stage={<PlaceStage v={v} title={title} />}>
          {lanes.length ? (
            <div {...stylex.props(s.strip)} id="strip">
              <EventStrip
                lanes={lanes}
                start={start}
                end={end}
                label={`Records in this ${OF[v.kind]} by year`}
                recentLabel={String(lastFull)}
                totalLabel="Typical"
                unitWord="year"
                ratio
                ticks={ticks}
                fmt={(y) => String(y)}
                caption={
                  <>
                    One mark per year; taller means more, on a square-root
                    scale. The thin line is the typical {OF[v.kind]} on the same
                    scale, and the readout gives it after the slash. The
                    right-hand columns compare {lastFull}, the last full year,
                    with the median {OF[v.kind]} in the city; the bar is the
                    ratio on a doubling scale, bright at twice or half typical
                    and beyond. Hatching is before a source starts; {end} is the
                    year to date.
                    {v.events.some((e) => e.crosswalked)
                      ? " Evictions and some permits are moved onto 2020 tracts from older boundaries by housing units."
                      : ""}{" "}
                    Source: NYC Open Data, refreshed{" "}
                    {NY_DATE(
                      v.events
                        .map((e) => e.refreshed)
                        .sort()
                        .pop()!,
                    )}
                    .
                  </>
                }
              />
            </div>
          ) : null}
          {v.rent?.stand && latest ? (
            <Panel
              title="Where it stands"
              aside={`among ${count(v.rent.stand.amount?.of ?? 0)} ${OFS[v.kind]}`}
              id="stand"
              caption={
                <>
                  Each tick above the color bar is one percentile of every{" "}
                  {OF[v.kind]} in the city, so ticks crowd where most places
                  are. The bracket is this {OF[v.kind]}'s 90% margin of error;
                  the short gray tick is the typical {OF[v.kind]}. The colors
                  are the map's.
                  {v.rent.stand.change
                    ? ` Change compares ${v.rent.stand.basePeriod} with ${latest.period} in ${v.rent.baseYear ?? ""} dollars; top-coded places are left out.`
                    : ""}
                </>
              }
            >
              <Standing
                stand={v.rent.stand}
                period={latest.period}
                of={OFS[v.kind]}
                name={`This ${OF[v.kind]}`}
              />
            </Panel>
          ) : null}
          {v.rent && latest ? (
            <Panel
              title="Rent"
              aside={`${v.rent.baseYear ?? ""} dollars`}
              id="rent"
              caption={
                <>
                  Median gross rent, all renter households. The band is the 90%
                  margin of error.
                  {v.kind === "tract"
                    ? " The dashed line is the neighborhood; the dotted line is"
                    : " The dotted line is"}{" "}
                  the typical {OF[v.kind]} in the city. Each point is a
                  five-year ACS estimate, so neighboring points share years.
                  {v.kind === "tract"
                    ? " Tracts have no estimates from 2001 to 2008."
                    : ""}{" "}
                  Hollow points are top-coded. Source: {v.rent.source}.
                </>
              }
            >
              <RentBand rent={v.rent} label={`This ${OF[v.kind]}`} />
            </Panel>
          ) : null}
        </MapColumn>
      }
      right={
        <>
          {v.children.length ? (
            <Panel
              title="Tracts here"
              aside={`${v.children.length} · rent ${pts.length ? latest!.period : ""}`}
              id="tracts"
              caption="Median gross rent in each tract's latest five-year estimate, with its margin of error. Top-coded tracts are at the survey's ceiling, so their true median is higher."
            >
              <LinkList
                rows={v.children
                  .slice()
                  .sort((a, b) => (b.rent?.v ?? -1) - (a.rent?.v ?? -1))
                  .map((c) => ({
                    href: `/t/${c.id}`,
                    label: c.name.replace("Census tract", "Tract"),
                    value:
                      c.rent?.v != null ? (
                        <>
                          {usd(c.rent.v, c.rent.m)}
                          {c.rent.top ? " or more" : ""}
                          <span {...stylex.props(ps.dim)}>
                            {c.rent.m != null && !c.rent.top
                              ? ` ${moeUsd(c.rent.m, c.rent.v)}`
                              : c.rent.top
                                ? " top-coded"
                                : ""}
                          </span>
                        </>
                      ) : (
                        <span {...stylex.props(ps.dim)}>no estimate</span>
                      ),
                  }))}
              />
            </Panel>
          ) : null}
          {v.lots ? (
            <Panel
              title="Most active buildings"
              aside="36 months"
              id="buildings"
              caption={`Lots in this ${OF[v.kind]} with the most HPD violations, then the most records of any kind, in the last 36 months.`}
            >
              {v.lots.top.length ? (
                <LinkList
                  rows={v.lots.top.map(([b, a, u, h, all]) => ({
                    href: `/b/${b}`,
                    label: prettyAddress(a) ?? formatBbl(b),
                    sub: u ? `${count(u)} homes` : undefined,
                    value: h ? `${count(h)} HPD` : count(all),
                  }))}
                />
              ) : (
                <Empty>No records in the last 36 months.</Empty>
              )}
            </Panel>
          ) : null}
          {v.parents.length ? (
            <Panel title="Inside" id="inside">
              <LinkList
                rows={v.parents
                  .filter((p) => p.kind === "nta")
                  .map((p) => ({
                    href: `/n/${p.id}`,
                    label: p.name,
                    sub: "neighborhood",
                  }))}
              />
              {v.parents.some((p) => p.kind === "borough") ? (
                <p {...stylex.props(s.boro)}>
                  {v.parents.find((p) => p.kind === "borough")!.name}
                </p>
              ) : null}
            </Panel>
          ) : null}
          {v.nearby?.length ? (
            <Panel title="Nearby" id="nearby">
              <LinkList
                rows={v.nearby.map((x) => ({
                  href: `/${x.kind === "tract" ? "t" : x.kind === "nta" ? "n" : "z"}/${x.id}`,
                  label: x.name,
                  sub: x.sub,
                }))}
              />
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
  useEffect(() => {
    const el = img.current;
    if (el?.complete && !el.naturalWidth) setFailed(true);
  }, []);
  const map = failed ? null : v.map;
  return map ? (
    <>
      <img
        ref={img}
        src={map}
        onError={() => setFailed(true)}
        alt={`Map of ${title}, its streets inside its boundary`}
        {...stylex.props(s.map)}
        decoding="async"
        fetchPriority="high"
      />
      <div {...stylex.props(s.legend)} aria-hidden="true">
        <span>
          <i {...stylex.props(s.sw)} />
          {title}
        </span>
        <span {...stylex.props(s.attr)}>© OpenStreetMap</span>
      </div>
    </>
  ) : (
    <div {...stylex.props(s.noMap)}>
      {v.map
        ? "The map could not be drawn."
        : "The map appears once the basemap is published."}
    </div>
  );
}

const s = stylex.create({
  hd: {
    paddingTop: "20px",
    paddingBottom: "16px",
    paddingInline: "24px",
    borderBottom: `1px solid ${color.rule}`,
  },
  ty: {
    display: "flex",
    justifyContent: "space-between",
    gap: "12px",
    fontSize: t.sm,
    color: color.fg3,
  },
  id: {
    fontVariantNumeric: "tabular-nums",
    letterSpacing: "0.02em",
    flexShrink: 0,
  },
  h1: {
    marginTop: "10px",
    marginBottom: "4px",
    fontSize: t.xl,
    lineHeight: t.lhTight,
    fontWeight: t.w600,
    letterSpacing: t.trackTitle,
    textWrap: "balance",
  },
  where: { color: color.fg2 },
  lede: {
    margin: 0,
    paddingBlock: "16px",
    paddingInline: "24px",
    fontSize: "0.9375rem",
    lineHeight: t.lhLede,
    color: color.fg2,
    borderBottom: `1px solid ${color.rule}`,
    textWrap: "pretty",
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    columnGap: "20px",
    paddingBlock: "8px",
    paddingInline: "24px",
  },
  strip: {
    paddingTop: "12px",
    paddingBottom: "14px",
    paddingInline: "20px",
    borderBottom: `1px solid ${color.rule}`,
  },
  map: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    display: "block",
    color: "transparent",
  },
  noMap: {
    position: "absolute",
    inset: 0,
    display: "grid",
    placeContent: "center",
    color: color.fg3,
    fontSize: t.sm,
  },
  legend: {
    position: "absolute",
    right: "14px",
    bottom: "10px",
    display: "flex",
    gap: "16px",
    alignItems: "center",
    fontSize: t.sm,
    color: color.fg2,
  },
  sw: {
    display: "inline-block",
    width: "10px",
    height: "10px",
    marginRight: "6px",
    verticalAlign: "-1px",
    borderWidth: "1.5px",
    borderStyle: "solid",
    borderColor: color.ice,
  },
  attr: { color: color.fg3 },
  boro: {
    margin: 0,
    paddingTop: "7px",
    borderTop: "1px solid",
    borderTopColor: "inherit",
    opacity: 0.7,
    fontSize: "0.8125rem",
  },
});
