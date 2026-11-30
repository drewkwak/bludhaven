// W3.D: the dossier. One template for every place: identity, a lede sentence with the value, its
// margin and its span, then key-value tables with right-aligned tabular numbers and neutral
// sparklines. No big-number tiles. Dossier text never uses the map's hues: a change shows by sign.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import {
  boroughOfGeoid,
  count,
  moeUsd,
  parseSel,
  pct,
  span,
  usd,
  type CubeEntry,
  type SelKind,
  type ViewSearch,
} from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import type { EventFrame } from "../../lib/eventFrame";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadProfile, useAsync, useDetails, type Places, type RentProfile } from "../../lib/data";
import { metricOf, rankNtas, trend, tractsIn } from "../../lib/stats";
import { Histogram, RankStrip, Segmented, TrendChart } from "@bludhaven/charts";
import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import { inRank, LEVEL_CUBES, placeUse, rankablePlace, type Frame, type Resolved } from "../../lib/view";
import type { Nav } from "../shell/Workspace";
import { useEventLanes } from "../timeline/events";
import { lastFullYear } from "../../lib/lastFullYear";
import { ratioText } from "../dossier/format";
import { Spark } from "./Spark";
import { People } from "./People";
import { PEOPLE_RE } from "../../lib/people";
import { acsRentCap } from "./pumsRent";
import type { Linked } from "./Focus";
// Each of these shows only for one kind of answer (a comparison, a focus, a set, the breakdown tab),
// so they load when one is asked for, not with the home page (G15).
const CompareDossier = lazy(() => import("./Compare").then((m) => ({ default: m.CompareDossier })));
const Breakdown = lazy(() => import("./Breakdown").then((m) => ({ default: m.Breakdown })));
const FocusDossier = lazy(() => import("./Focus").then((m) => ({ default: m.FocusDossier })));
const DevDossier = lazy(() => import("./SetDossier").then((m) => ({ default: m.DevDossier })));
const SetMeasure = lazy(() => import("./SetDossier").then((m) => ({ default: m.SetMeasure })));
const SetOnly = lazy(() => import("./SetDossier").then((m) => ({ default: m.SetOnly })));
import { activeMeasure, type SetFile } from "../../lib/sets";
import type { Focus } from "../../lib/stats";
import { onActivate } from "../../lib/activate";
import { rateText } from "../../lib/per";
import { countWords, lowerName } from "../../lib/lowerName";
import { StudyLinks } from "../studies/StudyLinks";

// Panels that only show after a selection load on demand, keeping them out of the first view.
const AreaDetail = lazy(() => import("./AreaDetail").then((m) => ({ default: m.AreaDetail })));
const DistrictRent = lazy(() => import("./DistrictRent").then((m) => ({ default: m.DistrictRent })));
const EventTypical = lazy(() => import("./EventTypical").then((m) => ({ default: m.EventTypical })));
const EventPlace = lazy(() => import("./EventPlace").then((m) => ({ default: m.EventPlace })));

interface Headline {
  baseline: number;
  latest: number;
  medianChange: number;
  iqrChange: [number, number];
  clearRise15: number;
  clearFall: number;
  withinMargin: number;
  tractsWithChange: number;
  tracts: number;
  medianAmount: number;
  rises: { id: string; c: number; m: number }[];
  city: { years: number[] } & Record<string, number[]> & { moe: Record<string, number[]> };
  boroughs: Record<string, { years: number[] } & Record<string, number[]> & { moe: Record<string, number[]> }>;
}

type DossierProps = Parameters<typeof DossierBody>[0];

/** Overview and, for a dataset with kinds, a Breakdown tab (interaction model v4). */
export function Dossier(p: DossierProps) {
  const [tab, setTab] = useState<"overview" | "breakdown">("overview");
  const ev = p.eventFrame;
  const can = !!ev?.categories.length && p.search.sel.length < 2;
  if (!can) return <DossierBody {...p} />;
  const place = p.focus?.name ?? "the city";
  return (
    <>
      <div role="tablist" aria-label="Dossier" {...stylex.props(s.dtabs)}>
        {(["overview", "breakdown"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            {...stylex.props(s.dtab, tab === k && s.dtabOn)}
          >
            {k === "overview" ? "Overview" : "Breakdown"}
          </button>
        ))}
      </div>
      {tab === "breakdown" ? (
        <Suspense fallback={null}>
          <Breakdown
            boot={p.boot}
            ev={ev!}
            inside={ev!.level === "tract" ? p.inside : undefined}
            place={place}
            search={p.search}
            nav={p.nav}
          />
        </Suspense>
      ) : (
        <DossierBody {...p} />
      )}
    </>
  );
}

function DossierBody({
  boot,
  r,
  fr,
  places,
  sel,
  selIndex,
  search,
  nav,
  onSelect,
  focus,
  inside,
  onFocus,
  linked,
  ranked,
  mix,
  setFile,
  eventFrame,
  withFrame,
  podium = 0,
  finding,
}: {
  boot: Boot;
  r: Resolved;
  fr: Frame | undefined;
  places: Places | undefined;
  sel: { kind: string; id: string } | undefined;
  selIndex: number;
  search: ViewSearch;
  nav: Nav;
  onSelect: (id: string) => void;
  focus?: Focus;
  inside?: Set<string>;
  onFocus: (f: string | undefined) => void;
  linked: Linked;
  ranked?: { id: string; v: number | null; n?: number; per?: string }[];
  /** Each ranked place's census mix, when the question asked who lives there. */
  mix?: Record<string, string>;
  setFile?: SetFile;
  stepTracts?: Set<string>;
  eventFrame?: EventFrame;
  /** A second dataset asked with rent ("rent and crime in Bushwick"): its own answer beside rent's. */
  withFrame?: EventFrame;
  /** How many of the ranked rows an Ask answer above already shows; the list starts after them. */
  podium?: number;
  /** A finding heads the panel: its own months are the lead, so the dataset's all-categories count stays out (QA-66). */
  finding?: boolean;
}) {
  const compared = search.sel
    .map(parseSel)
    .filter((x): x is { kind: SelKind; id: string } => !!x && x.kind !== "nycha");
  if (compared.length >= 2)
    return (
      <Suspense fallback={null}>
        <CompareDossier boot={boot} r={r} fr={fr} places={places} ids={compared} nav={nav} />
      </Suspense>
    );
  if (sel?.kind === "nycha" && setFile && fr && places)
    return (
      <Suspense fallback={null}>
        <DevDossier id={sel.id} set={setFile} fr={fr} places={places} r={r} onSelect={onSelect} />
      </Suspense>
    );
  // A NYCHA set; a measure of another dataset around it falls through to that dataset's dossier.
  const nycha = activeMeasure(search.steps);
  if (search.steps.some((x) => x.kind === "set") && !sel && !focus && nycha.measure?.measure !== "layer") {
    if (!setFile || !fr || !places) return <Skeleton kind="Set" id="" />;
    const { measure } = nycha;
    if (measure)
      return (
        <Suspense fallback={null}>
          <SetMeasure
            set={setFile}
            step={measure}
            steps={search.steps}
            rent={boot.datasets.rent!}
            {...{ r, fr, places, search, nav, onSelect, linked }}
          />
        </Suspense>
      );
    return (
      <Suspense fallback={null}>
        <SetOnly set={setFile} rent={boot.datasets.rent!} {...{ r, fr, nav, onSelect }} />
      </Suspense>
    );
  }
  // Drawn as dots, the same test the workspace uses (pinCat): a DCWP category with the businesses set.
  const pinned = search.layers[0] === "dcwp" && !!search.cat && !!boot.root.datasets.businesses;
  const top =
    ranked && !sel ? (
      <Ranked
        r={r}
        ranked={ranked}
        places={places}
        rank={search.rank}
        onSelect={onSelect}
        linked={linked}
        where={focus?.name}
        ev={eventFrame}
        skip={podium}
        mix={mix}
      />
    ) : null;
  // A dataset on the map leads the selected place's panel, at the place's own level.
  const lead =
    sel && eventFrame && (sel.kind === "tract" || sel.kind === "nta" || sel.kind === "zip") ? eventFrame : undefined;
  if (sel && r.info.level === "tract" && sel.kind === "tract")
    return (
      <TractDossier {...{ boot, r, fr, places, id: sel.id, selIndex, search, nav, onSelect, onFocus, ev: lead }} />
    );
  if (sel && fr && selIndex >= 0)
    return (
      <AreaDossier
        {...{
          boot,
          r,
          fr,
          places,
          id: sel.id,
          selIndex,
          nav,
          baseYear: boot.datasets.rent?.base_year,
          tractEntry: boot.datasets.rent?.cubes[LEVEL_CUBES.tract!],
          ev: lead,
        }}
      />
    );
  // "Who lives in Astoria": People here leads, and rent folds away under it (QA-175).
  const asksPeople = focus?.kind === "nta" && !!search.q && PEOPLE_RE.test(search.q) && !search.query;
  if (focus && inside && fr && places && r.info.level === "tract")
    return (
      <>
        {top}
        {eventFrame ? (
          <EventLead
            ev={eventFrame}
            inside={inside}
            places={places}
            focusName={focus.name}
            onSelect={onSelect}
            linked={linked}
            ranked={!!top}
            noCount={finding}
            pinned={pinned}
            typical={focus.kind === "nta" ? { ids: focus.ids, boot } : undefined}
          />
        ) : null}
        {withFrame && !eventFrame ? (
          <EventLead
            ev={withFrame}
            inside={inside}
            places={places}
            focusName={focus.name}
            onSelect={onSelect}
            linked={linked}
            typical={focus.kind === "nta" ? { ids: focus.ids, boot } : undefined}
          />
        ) : null}
        {asksPeople ? <People boot={boot} level="nta" id={focus.ids.join("+")} /> : null}
        <RentBelow on={!search.layers.includes("rent") || asksPeople} where={focus.name}>
          <Suspense fallback={null}>
            <FocusDossier
              boot={boot}
              rent={boot.datasets.rent!}
              {...{ r, fr, places, focus, inside, search, nav, onSelect, onFocus: (f: string) => onFocus(f), linked }}
            />
          </Suspense>
        </RentBelow>
      </>
    );
  if (search.focus && (!fr || !places)) return <Skeleton kind="Neighborhood" id={search.focus.split(":")[1] ?? ""} />;
  return (
    <>
      {top}
      {eventFrame && places ? (
        <EventLead
          ev={eventFrame}
          places={places}
          onSelect={onSelect}
          linked={linked}
          ranked={!!top}
          noCount={finding}
          pinned={pinned}
        />
      ) : null}
      {withFrame && !eventFrame && places ? (
        <EventLead ev={withFrame} places={places} onSelect={onSelect} linked={linked} />
      ) : null}
      <RentBelow on={!search.layers.includes("rent")} where="New York City">
        <CityDossier {...{ boot, r, fr, places, search, onSelect, onFocus, linked }} />
      </RentBelow>
    </>
  );
}

/**
 * Under a question about a dataset (evictions, rats, crime), the place's rent dossier is not the
 * answer, so it waits closed under its own heading instead of reading as the answer in big type.
 */
function RentBelow({ on, where, children }: { on: boolean; where: string; children: ReactNode }) {
  if (!on) return <>{children}</>;
  return (
    <details {...stylex.props(s.rentBelow)}>
      <summary {...stylex.props(s.rentSum)}>Rent in {where}</summary>
      {children}
    </details>
  );
}

/** A dataset question answered first: its count here, the year before, and the areas with the most. */
function EventLead({
  ev,
  inside,
  places,
  focusName,
  onSelect,
  linked,
  ranked,
  noCount,
  pinned,
  typical,
}: {
  ev: EventFrame;
  inside?: Set<string>;
  places: Places;
  focusName?: string;
  onSelect: (id: string) => void;
  linked: Linked;
  /** The ranked list is already shown above: don't repeat it. */
  ranked?: boolean;
  /** Leave out the year's count and its line: a finding above already leads with its own. */
  noCount?: boolean;
  /** The map draws the category's businesses as dots (ADR 0030): their key counts them, so the
   *  license records by tract, all categories, would read as a second, smaller count (QA-215). */
  pinned?: boolean;
  /** The neighborhoods asked about: the count gets "is that a lot?" against the typical one (QA-232). */
  typical?: { ids: readonly string[]; boot: Boot };
}) {
  const name = LAYER_INFO[ev.dataset]?.name ?? ev.dataset;
  const details = useDetails();
  const lanes = useEventLanes({ layers: [] } as unknown as ViewSearch, undefined, inside, [ev.dataset]);
  const lane = lanes[0];
  const yi = lane ? lane.years.indexOf(ev.year) : -1;
  const now = yi >= 0 ? lane!.values[yi] : null;
  const prev = yi > 0 ? lane!.values[yi - 1] : null;
  // The category asked about leads ("heat complaints in Flatbush" led with all 311, 53,257, not its
  // 8,934 heat complaints; Ask audit Q15): the map's own frame is that category, summed over the place.
  const catNow =
    ev.catLabel && ev.level === "tract" && !ev.change
      ? ev.frame.ids.reduce((a, id, i) => a + (!inside || inside.has(id) ? (ev.frame.areas[i]!.value ?? 0) : 0), 0)
      : null;
  // A measure published as its own cube (bedbugs' units with bedbugs) is not one of the dataset's
  // categories: "of 5,020 across all categories" would add up filings, not units.
  const ownCube = !!ev.cat && !ev.categories.some((c) => c.key === ev.cat);
  const rows = ev.frame.ids
    .map((id, i) => ({ id, v: ev.frame.areas[i]!.value }))
    .filter(
      (x) =>
        x.v != null &&
        (!inside || ev.level !== "tract" || inside.has(x.id)) &&
        rankablePlace(ev.level, x.id, (t) => places.tract[t]?.[1]),
    )
    .sort((a, b) => b.v! - a.v!)
    .slice(0, 8);
  const label = (id: string) =>
    ev.level === "tract"
      ? (places.tract[id]?.[0].replace("Census tract", "Tract") ?? id) +
        (places.tract[id] ? ` · ${places.nta[places.tract[id]![1]]?.[0] ?? ""}` : "")
      : ev.level === "nta"
        ? (places.nta[id]?.[0] ?? id)
        : `ZIP ${id}`;
  if (pinned)
    return (
      <div {...stylex.props(s.blk, s.answer)}>
        <h3 {...stylex.props(s.h3)}>
          <span {...stylex.props(s.answerH)}>
            {ev.catLabel ?? name}
            {focusName ? ` in ${focusName}` : ", citywide"}
          </span>
        </h3>
        <p {...stylex.props(s.mth)}>One dot per licensed business, active or lapsed.</p>
      </div>
    );
  return (
    <div {...stylex.props(s.blk, s.answer)}>
      <h3 {...stylex.props(s.h3)}>
        <span {...stylex.props(s.answerH)}>
          {name}
          {focusName ? ` in ${focusName}` : ", citywide"}
        </span>
        <span>{ev.period}</span>
      </h3>
      {noCount ? null : (
        <p {...stylex.props(s.leadNum)}>
          {catNow != null && now != null && ownCube ? (
            <>
              <b {...stylex.props(s.b)}>{count(catNow)}</b> {ev.catLabel!.toLowerCase()} in {ev.year}.
            </>
          ) : catNow != null && now != null ? (
            <>
              <b {...stylex.props(s.b)}>{count(catNow)}</b> {ev.catLabel!.toLowerCase()} in {ev.year}, of {count(now)}{" "}
              across all categories{prev ? ` (all categories ${pct((now / prev - 1) * 100, 0)} on ${ev.year - 1})` : ""}
              .
            </>
          ) : now != null ? (
            <>
              <b {...stylex.props(s.b)}>{count(now)}</b> in {ev.year}
              {ev.catLabel ? " across all categories" : ""}
              {prev ? `, ${pct((now / prev - 1) * 100, 0)} on ${ev.year - 1}` : ""}.
            </>
          ) : (
            "–"
          )}
          {typical && now != null ? (
            <Suspense fallback={null}>
              <EventTypical ev={ev} ids={typical.ids} boot={typical.boot} places={places} />
            </Suspense>
          ) : null}
        </p>
      )}
      {/* The lane is every category; beside one category's count it would read as that category's trend (QA Re-test 60). */}
      {lane && !noCount && catNow == null ? (
        <Spark values={yi >= 0 ? lane.values.slice(0, yi + 1) : lane.values} w={300} h={36} />
      ) : null}
      {ranked ? null : (
        <table {...stylex.props(s.table)}>
          <tbody>
            {rows.map((x, i) => (
              <tr
                key={x.id}
                tabIndex={ev.level === "tract" ? 0 : undefined}
                {...stylex.props(s.go, i > 0 && s.ruled)}
                onClick={() => ev.level === "tract" && onSelect(x.id)}
                onKeyDown={onActivate(() => ev.level === "tract" && onSelect(x.id))}
                onMouseEnter={() => linked.setListHover(x.id)}
                onMouseLeave={() => linked.setListHover(null)}
              >
                <td {...stylex.props(s.td, s.rk)}>{i + 1}</td>
                <td {...stylex.props(s.td)}>{label(x.id)}</td>
                <td {...stylex.props(s.td, s.v)}>{count(x.v!)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p {...stylex.props(s.mth)}>
        {ranked ? "" : "Most "}
        {lowerName(name)}
        {ev.catLabel ? ` (${lowerName(ev.catLabel)})` : ""} by{" "}
        {ev.level === "nta" ? "neighborhood" : ev.level === "zip" ? "ZIP" : "tract"}, {ev.period}.{" "}
        {details?.[ev.dataset]?.notes ?? ""}
      </p>
    </div>
  );
}

/** The answer to a superlative question, first: the ten tracts, lit on the map. */
function Ranked({
  r,
  ranked,
  places,
  rank,
  onSelect,
  linked,
  where,
  ev,
  skip = 0,
  mix,
}: {
  r: Resolved;
  ranked: { id: string; v: number | null; n?: number; per?: string; capped?: boolean }[];
  places: Places | undefined;
  rank?: "top" | "bottom";
  onSelect: (id: string) => void;
  linked: Linked;
  where?: string;
  ev?: EventFrame;
  skip?: number;
  mix?: Record<string, string>;
}) {
  const from = Math.max(0, Math.min(skip, ranked.length));
  const amount = r.lens === "amount" || !!ev;
  // One measure per list: a rate per 1,000 when the rows carry one, else the count (Ask audit).
  const perW = ev ? ranked.find((x) => x.per)?.per : undefined;
  const fmt = (v: number) => (perW ? rateText(v) : ev ? count(v) : amount ? usd(v) : pct(v));
  // Top-coded medians tie at the cap (lib/rank keeps the tie whole): show the "+", list ten, say how many share it.
  const capped = ranked.filter((x) => x.capped);
  const unit =
    (ev ? ev.level : r.info.level) === "nta"
      ? "neighborhoods"
      : (ev ? ev.level : r.info.level) === "zip"
        ? "ZIPs"
        : "tracts";
  const evName = ev
    ? `${ev.catLabel ? `${lowerName(ev.catLabel)} ` : ""}${lowerName(LAYER_INFO[ev.dataset]?.name ?? ev.dataset)}`
    : "";
  const what = ev
    ? `${rank === "top" ? "Most" : "Fewest"} ${ev.catLabel ? countWords(ev) : evName}`
    : amount
      ? rank === "top"
        ? "Highest rent"
        : "Lowest rent"
      : rank === "top"
        ? "Largest clear rises after inflation"
        : "Largest clear falls after inflation";
  return (
    <div {...stylex.props(s.blk, s.answer)}>
      <h3 {...stylex.props(s.h3)}>
        <span {...stylex.props(s.answerH)}>
          {what}
          {perW ? ` per 1,000 ${perW}` : ""}
          {where ? ` in ${where}` : ""}
        </span>
        <span>{ev ? ev.period : per(r, r.year)}</span>
      </h3>
      <table {...stylex.props(s.table)}>
        {perW ? (
          <thead>
            <tr>
              <td {...stylex.props(s.td)} />
              <td {...stylex.props(s.td)} />
              <td {...stylex.props(s.td, s.v, s.dimText, s.nowrap)}>per 1,000 · all</td>
            </tr>
          </thead>
        ) : null}
        <tbody>
          {ranked.slice(from, Math.max(from, 10)).map((x, j) => {
            const i = j + from;
            const t0 = places?.tract[x.id],
              n0 = places?.nta[x.id];
            return (
              <tr
                key={x.id}
                tabIndex={0}
                {...stylex.props(s.go, j > 0 && s.ruled)}
                onClick={() => onSelect(x.id)}
                onKeyDown={onActivate(() => onSelect(x.id))}
                onMouseEnter={() => linked.setListHover(x.id)}
                onMouseLeave={() => linked.setListHover(null)}
              >
                <td
                  {...stylex.props(s.td, s.rk)}
                  title={x.capped && capped.length > 1 ? "Tied at the Census cap" : undefined}
                >
                  {x.capped && capped.length > 1 ? "=1" : i + 1}
                </td>
                <td {...stylex.props(s.td)}>
                  {t0
                    ? `${t0[0].replace("Census tract", "Tract")}`
                    : n0
                      ? n0[0]
                      : unit === "ZIPs"
                        ? `ZIP ${x.id}`
                        : x.id}
                  <span {...stylex.props(s.dimText)}>
                    {t0 ? ` · ${places?.nta[t0[1]]?.[0] ?? ""}` : n0?.[1] ? ` · ${n0[1]}` : ""}
                  </span>
                  {mix?.[x.id] ? <span {...stylex.props(s.mixLine)}>{mix[x.id]}</span> : null}
                </td>
                <td {...stylex.props(s.td, s.v, s.nowrap)}>
                  {x.v != null ? `${fmt(x.v)}${x.capped ? "+" : ""}` : "–"}
                  {perW && x.n != null ? <span {...stylex.props(s.dimText)}> · {count(x.n)}</span> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p {...stylex.props(s.mth)}>
        {capped.length > 1
          ? `${count(capped.length)} ${unit} are tied at the Census cap of ${fmt(capped[0]!.v!)}+ and can't be ranked. `
          : ""}
        {from ? `1 to ${from} are in the answer above. ` : ""}
        {ranked.length} {unit}, outlined on the map.
        {mix ? " Who lives there: census 5-year estimates, ±90% margin. Context, not a cause." : ""}
        {perW
          ? ` Ordered by the rate per 1,000 ${perW}; the count follows it. Places with too few ${perW} to carry a rate are left out.`
          : ""}
        {amount ? "" : " Changes within their margin of error, or too uncertain to rank, are left out."}
      </p>
    </div>
  );
}

const per = (r: Resolved, y: number) => r.info.entry.periods[y] ?? span(y);

function CityDossier({
  boot,
  r,
  fr,
  places,
  search,
  onSelect,
  onFocus,
  linked,
}: {
  boot: Boot;
  r: Resolved;
  fr: Frame | undefined;
  places: Places | undefined;
  search: ViewSearch;
  onSelect: (id: string) => void;
  onFocus: (f: string) => void;
  linked: Linked;
}) {
  const rent = boot.datasets.rent!;
  const h = rent.headline as unknown as Headline;
  const amount = r.lens === "amount";
  const city = h.city;
  const ci = city.years.indexOf(h.latest);
  const cityV = city[r.basis]?.[ci];
  const cityM = city.moe[r.basis]?.[ci];
  const latestPer = per(r, h.latest);
  const isDefault = r.lens === "change" && r.from === h.baseline && r.year === h.latest && r.basis === "real-all";
  // Rises whose estimates the map holds out of ranks (a margin over half the value) don't lead here either.
  const sure = new Map(
    fr && r.info.level === "tract" ? fr.ids.map((id, k) => [id, inRank(fr.areas[k]!)] as const) : [],
  );
  const rises = (h?.rises ?? []).filter((x) => sure.get(x.id) !== false);
  return (
    <div>
      <div {...stylex.props(s.dh)}>
        <div {...stylex.props(s.ty)}>
          <span>City</span>
          <span {...stylex.props(s.id)}>{h.tracts.toLocaleString("en-US")} tracts</span>
        </div>
        <h2 {...stylex.props(s.h2)}>New York City</h2>
        <div {...stylex.props(s.where)}>Five boroughs, {per(r, r.year)}</div>
      </div>
      <p {...stylex.props(s.lede)}>
        {amount || !isDefault ? (
          <>
            Citywide, the median renter household paid <b {...stylex.props(s.b)}>{cityV != null ? usd(cityV) : "–"}</b>{" "}
            a month in {h.latest}
            {cityM != null ? ` (${moeUsd(cityM)}, ACS 1-year)` : ""}
            {r.basis === "nominal" ? "" : `, in ${rent.base_year} dollars`}. The typical tract's median was{" "}
            {usd(h.medianAmount)} in {latestPer}.
          </>
        ) : (
          <>
            In the typical tract, rent {h.medianChange >= 0 ? "rose" : "fell"}{" "}
            <b {...stylex.props(s.b)}>{pct(h.medianChange)}</b> after inflation from {per(r, h.baseline)} to {latestPer}{" "}
            (half of tracts between {pct(h.iqrChange[0])} and {pct(h.iqrChange[1])}).{" "}
            <b {...stylex.props(s.b)}>{h.clearRise15.toLocaleString("en-US")}</b> tracts rose a clear 15% or more,{" "}
            {h.clearFall.toLocaleString("en-US")} fell clearly, and {h.withinMargin.toLocaleString("en-US")} changed by
            less than their margin of error.
          </>
        )}
      </p>
      <details {...stylex.props(s.blk)} open={!!search.rail}>
        <summary {...stylex.props(s.summary)}>
          <span {...stylex.props(s.sumL)}>Largest clear rises after inflation</span>
          <span>{rises.length} neighborhoods</span>
        </summary>
        <table {...stylex.props(s.table)}>
          <tbody>
            {rises.map((x, i) => {
              const tr = places?.tract[x.id];
              return (
                <tr
                  key={x.id}
                  onClick={() => onSelect(x.id)}
                  {...stylex.props(s.go, i > 0 && s.ruled)}
                  tabIndex={0}
                  onKeyDown={onActivate(() => onSelect(x.id))}
                >
                  <td {...stylex.props(s.td)}>
                    {tr ? `${tr[0].replace("Census tract", "Tract")}, ${places?.nta[tr[1]]?.[0] ?? ""}` : x.id}
                  </td>
                  <td {...stylex.props(s.td, s.v)}>{pct(x.c)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p {...stylex.props(s.mth)}>
          {per(r, h.baseline)} to {latestPer}, real {rent.base_year} dollars. Tracts whose change is within its margin
          of error are left out; one tract per neighborhood.
        </p>
      </details>
      <details {...stylex.props(s.blk)}>
        <summary {...stylex.props(s.summary)}>
          <span {...stylex.props(s.sumL)}>Boroughs</span>
          <span>ACS 1-year, {h.latest}</span>
        </summary>
        <table {...stylex.props(s.table)}>
          <tbody>
            {Object.entries(h.boroughs).map(([id, b], i) => {
              const j = b.years.indexOf(h.latest);
              const first = b.years.indexOf(h.baseline);
              const v = b[r.basis]?.[j];
              const v0 = b[r.basis]?.[first];
              return (
                <tr
                  key={id}
                  {...stylex.props(s.go, i > 0 && s.ruled)}
                  tabIndex={0}
                  onClick={() => onFocus(`borough:${id}`)}
                  onKeyDown={onActivate(() => onFocus(`borough:${id}`))}
                >
                  <td {...stylex.props(s.td)}>{boroughOfGeoid(id) ?? id}</td>
                  <td {...stylex.props(s.td, s.v)}>{v != null ? usd(v) : "–"}</td>
                  <td {...stylex.props(s.td, s.v, s.dimText)}>{v != null && v0 ? pct((v / v0 - 1) * 100) : ""}</td>
                  <td {...stylex.props(s.td, s.sp)}>
                    <Spark values={b[r.basis] ?? []} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p {...stylex.props(s.mth)}>
          Change since {h.baseline}, {r.basis === "nominal" ? "nominal" : "after inflation"}. Borough: 1-year estimates,
          not comparable with tract 5-year spans.
        </p>
      </details>
      {r.info.level === "tract" ? (
        <CityExplore r={r} fr={fr} places={places} onFocus={onFocus} linked={linked} />
      ) : null}
      <Sources
        ids={["rent", "geo", ...Object.keys(boot.datasets).filter((d) => d !== "rent" && d !== "geo")]}
        boot={boot}
      />
    </div>
  );
}

function TractDossier({
  boot,
  r,
  fr,
  places,
  id,
  selIndex,
  onSelect,
  onFocus,
  nav,
  ev,
}: {
  boot: Boot;
  r: Resolved;
  fr: Frame | undefined;
  places: Places | undefined;
  id: string;
  selIndex: number;
  search: ViewSearch;
  nav: Nav;
  onSelect: (id: string) => void;
  onFocus: (f: string) => void;
  /** The dataset the map shows: it leads, and rent moves down as context. */
  ev?: EventFrame;
}) {
  const rent = boot.datasets.rent!;
  const prof = useAsync(() => loadProfile(rent, id), [id, rent.version]).data;
  const t0 = places?.tract[id];
  const nta = t0 ? places?.nta[t0[1]] : undefined;
  const a = fr && selIndex >= 0 ? fr.areas[selIndex] : undefined;
  const events = useEventLanes({ ...({} as ViewSearch), layers: [], sel: [] } as unknown as ViewSearch, id).filter(
    (e) => e.scope === "this tract",
  );
  const countYear = lastFullYear(events) ?? r.year;
  const p = prof?.id === id ? prof : undefined;
  const vals = p ? (p.value[r.basis] ?? []) : [];
  const i = p ? p.years.indexOf(r.year) : -1;
  const v = i >= 0 ? vals[i] : a?.value;
  const m = i >= 0 ? p!.moe[r.basis]?.[i] : a?.moe;
  const top = a?.top;
  const yearsWith = p ? p.years.filter((_, j) => vals[j] != null) : [];
  if (!p || !fr || !places) return <Skeleton kind="Census tract" id={id} />;
  const rentBlock = (
    <>
      <Suspense fallback={null}>
        <DistrictRent level="tract" id={id} />
      </Suspense>
      <p {...stylex.props(s.lede)}>
        {v == null ? (
          placeUse("tract", id, places) ? (
            <>
              Few or no people rent here: it's {placeUse("tract", id, places)}, so there is no median rent to publish.
            </>
          ) : (
            <>
              The Census Bureau published no median gross rent for this tract in {per(r, r.year)}, too few renters
              answered.
            </>
          )
        ) : top ? (
          <>
            This tract's published median gross rent is <b {...stylex.props(s.b)}>{usd(acsRentCap(r.year))}+</b> a month
            ({per(r, r.year)}), the census cap. The true median is higher.
          </>
        ) : (
          <>
            In this tract, from the Census tables, median gross rent is <b {...stylex.props(s.b)}>{usd(v, m)}</b> a
            month
            {m != null ? ` (${moeUsd(m, v)}, ${per(r, r.year)})` : ` (${per(r, r.year)})`}
            {!top && a?.change != null ? (
              a.clear ? (
                <>
                  , <b {...stylex.props(s.b)}>{pct(a.change)}</b> since {per(r, r.from)} after inflation.
                </>
              ) : (
                <>
                  , {pct(a.change)} since {per(r, r.from)} after inflation, within the margin ({"±"}{" "}
                  {a.changeMoe?.toFixed(1)}%): not a clear change.
                </>
              )
            ) : (
              "."
            )}
          </>
        )}
      </p>
      <TractTrend
        r={r}
        id={id}
        nta={t0?.[1]}
        ntaName={nta?.[0]}
        borough={t0?.[2] ?? ""}
        places={places}
        prof={p}
        nav={nav}
        baseYear={rent.base_year}
      />
    </>
  );
  return (
    <div>
      <div {...stylex.props(s.dh)}>
        <div {...stylex.props(s.ty)}>
          <span>Census tract</span>
          <span {...stylex.props(s.id)}>{id}</span>
        </div>
        <h2 {...stylex.props(s.h2)}>{t0?.[0] ?? `Tract ${id}`}</h2>
        <div {...stylex.props(s.where)}>
          {nta ? `${nta[0]}, ` : ""}
          {t0?.[2] ?? boroughOfGeoid(id)}
        </div>
        <PageLink href={`/t/${id}`} what="tract" />
      </div>
      <People boot={boot} level="tract" id={id} />
      <StudyLinks nta={t0?.[1]} />
      {ev ? (
        <Suspense
          fallback={
            <div {...stylex.props(s.blk)}>
              <div {...stylex.props(s.skChart)} />
            </div>
          }
        >
          <EventPlace ev={ev} id={id} level="tract" places={places} nav={nav} />
        </Suspense>
      ) : (
        rentBlock
      )}
      <div {...stylex.props(s.blk)}>
        <h3 {...stylex.props(s.h3)}>
          <span>Across datasets</span>
          <span>
            rent {per(r, r.year)}
            {events.length ? `; counts ${countYear}` : ""}
          </span>
        </h3>
        <table {...stylex.props(s.table)}>
          <tbody>
            <tr {...stylex.props(s.go)}>
              <td {...stylex.props(s.td)}>Median rent</td>
              <td {...stylex.props(s.td, s.v)}>{v == null ? "–" : top ? `${usd(acsRentCap(r.year))}+` : usd(v, m)}</td>
              <td {...stylex.props(s.td, s.ratio)} />
              <td {...stylex.props(s.td, s.sp)}>
                <Spark values={vals} />
              </td>
            </tr>
            {events
              .filter((e) => e.id !== ev?.dataset)
              .map((e) => {
                const j = e.years.indexOf(countYear);
                const x = j >= 0 ? e.values[j] : null;
                const ty = j >= 0 ? (e.typical?.[j] ?? null) : null;
                const rt = ratioText(x ?? null, ty);
                const shown = rt ? Number.parseFloat(rt) : NaN;
                return (
                  <tr key={e.id} {...stylex.props(s.ruled)}>
                    <td {...stylex.props(s.td)}>
                      {e.name}
                      {e.scope !== "this tract" ? <span {...stylex.props(s.dimText)}> · {e.scope}</span> : null}
                    </td>
                    <td {...stylex.props(s.td, s.v)}>{x != null ? count(x) : "–"}</td>
                    <td
                      {...stylex.props(s.td, s.ratio, (shown >= 2 || shown <= 0.5) && s.ratioOn)}
                      title={ty != null ? `Typical tract: ${count(Math.round(ty))}` : undefined}
                    >
                      {rt ?? ""}
                    </td>
                    <td {...stylex.props(s.td, s.sp)}>
                      <Spark values={e.values} typical={e.typical} at={j} />
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
        {events.some((e) => e.typical) ? (
          <p {...stylex.props(s.mth)}>
            × is the count against the median tract the same year; 2× or more, or half or less, is brighter. The dotted
            line in each sparkline is that median tract.
          </p>
        ) : null}
      </div>
      {ev ? (
        <>
          <h3 {...stylex.props(s.h3, s.ctx)}>
            <span>Rent, for context</span>
          </h3>
          {rentBlock}
        </>
      ) : null}
      <div {...stylex.props(s.blk)}>
        <h3 {...stylex.props(s.h3)}>
          <span>Properties</span>
        </h3>
        <table {...stylex.props(s.table)}>
          <tbody>
            <tr>
              <td {...stylex.props(s.td, s.k)}>Boundary</td>
              <td {...stylex.props(s.td, s.v)}>2020 tract</td>
            </tr>
            <tr {...stylex.props(s.ruled)}>
              <td {...stylex.props(s.td, s.k)}>Rent estimates</td>
              <td {...stylex.props(s.td, s.v)}>
                {yearsWith.length
                  ? `${yearsWith.length}, ${yearsWith[0]} to ${per(r, yearsWith[yearsWith.length - 1]!)}`
                  : "–"}
              </td>
            </tr>
            {p && p.xw.some((x) => x) ? (
              <tr {...stylex.props(s.ruled)}>
                <td {...stylex.props(s.td, s.k)}>Before 2020</td>
                <td {...stylex.props(s.td, s.v)}>Moved from older tracts</td>
              </tr>
            ) : null}
            {p && p.top.some((x) => x) ? (
              <tr {...stylex.props(s.ruled)}>
                <td {...stylex.props(s.td, s.k)}>Top-coded</td>
                <td {...stylex.props(s.td, s.v)}>
                  {p.years
                    .filter((_, j) => p.top[j])
                    .map((y) => per(r, y))
                    .join(", ")}
                </td>
              </tr>
            ) : null}
            <tr {...stylex.props(s.ruled)}>
              <td {...stylex.props(s.td, s.k)}>No tract data</td>
              <td {...stylex.props(s.td, s.v)}>2001 to 2008</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div {...stylex.props(s.blk)}>
        <h3 {...stylex.props(s.h3)}>
          <span>Connected</span>
        </h3>
        <table {...stylex.props(s.table)}>
          <tbody>
            {nta && t0 ? (
              <tr
                {...stylex.props(s.go)}
                tabIndex={0}
                onClick={() => onFocus(`nta:${t0[1]}`)}
                onKeyDown={onActivate(() => onFocus(`nta:${t0[1]}`))}
              >
                <td {...stylex.props(s.td, s.k)}>Inside</td>
                <td {...stylex.props(s.td)}>
                  {nta[0]} <span {...stylex.props(s.dimText)}>· show neighborhood</span>
                </td>
              </tr>
            ) : null}
            <tr
              {...stylex.props(s.go, s.ruled)}
              tabIndex={0}
              onClick={() => onFocus(`borough:${id.slice(0, 5)}`)}
              onKeyDown={onActivate(() => onFocus(`borough:${id.slice(0, 5)}`))}
            >
              <td {...stylex.props(s.td, s.k)}>Inside</td>
              <td {...stylex.props(s.td)}>{t0?.[2] ?? boroughOfGeoid(id)}</td>
            </tr>
            <Similar id={id} r={r} places={places} onSelect={onSelect} />
          </tbody>
        </table>
      </div>
      <Sources ids={["rent", ...Object.keys(boot.datasets).filter((d) => d !== "rent" && d !== "geo")]} boot={boot} />
    </div>
  );
}

/**
 * Citywide: brush the distribution of every tract, and the neighborhoods at each end. Until the
 * frame and places load it renders the same blocks empty, at the same height, so nothing below
 * it moves when they arrive (CLS).
 */
function CityExplore({
  r,
  fr,
  places,
  onFocus,
  linked,
}: {
  r: Resolved;
  fr: Frame | undefined;
  places: Places | undefined;
  onFocus: (f: string) => void;
  linked: Linked;
}) {
  const amount = r.lens === "amount";
  const fmt = (v: number) => (amount ? usd(v) : pct(v, 0));
  const vals = useMemo(() => (fr ? fr.ids.map((_, i) => metricOf(r, fr, i)) : []), [fr, r.lens]);
  const city = useMemo(() => vals.filter((v): v is number => v != null), [vals]);
  const rank = useMemo(() => (fr && places ? rankNtas(r, fr, places, undefined) : undefined), [fr, places, r.lens]);
  const [brush, setBrush] = useState<[number, number] | null>(null);
  const ids = (b: [number, number] | null) =>
    b && fr ? new Set(fr.ids.filter((_, i) => vals[i] != null && vals[i]! >= b[0] && vals[i]! < b[1])) : null;
  const ready = !!fr && !!places;
  const lit = ids(brush);
  const row = (x: { id: string; name: string; v: number }, i: number, n: number) => (
    <tr
      key={x.id}
      {...stylex.props(s.go, i > 0 && s.ruled)}
      tabIndex={0}
      onClick={() => onFocus(`nta:${x.id}`)}
      onKeyDown={onActivate(() => onFocus(`nta:${x.id}`))}
    >
      <td {...stylex.props(s.td, s.rk)}>{n}</td>
      <td {...stylex.props(s.td)}>
        {x.name}
        <span {...stylex.props(s.dimText)}> · {places?.nta[x.id]?.[1]}</span>
      </td>
      <td {...stylex.props(s.td, s.v)}>{fmt(x.v)}</td>
    </tr>
  );
  return (
    <>
      <div {...stylex.props(s.blk)}>
        <h3 {...stylex.props(s.h3)}>
          <span>{amount ? "Rent across all tracts" : "Change across all tracts"}</span>
          <span>{per(r, r.year)}</span>
        </h3>
        <Histogram
          values={city}
          cityValues={city}
          breaks={fr?.breaks ?? []}
          format={ready ? fmt : () => "\u00a0"}
          brush={brush}
          onBrush={(b) => {
            if (!ready) return;
            setBrush(b);
            linked.setHighlight(ids(b));
          }}
          summary={ready ? `${city.length} tracts with values.` : "Loading tracts."}
        />
        <p {...stylex.props(s.mth)}>
          {brush && lit ? (
            <>
              {lit.size.toLocaleString("en-US")} tracts between {fmt(brush[0])} and {fmt(brush[1])}, outlined on the
              map.{" "}
              <button
                type="button"
                {...stylex.props(s.inline)}
                onClick={() => {
                  setBrush(null);
                  linked.setHighlight(null);
                }}
              >
                Clear
              </button>
            </>
          ) : (
            <>Drag across the bars to find those tracts on the map.</>
          )}
        </p>
      </div>
      {rank || !ready ? (
        <div {...stylex.props(s.blk)} aria-busy={!ready}>
          <h3 {...stylex.props(s.h3)}>
            <span>Neighborhoods, by their typical tract</span>
            <span>{rank?.of ?? "\u00a0"}</span>
          </h3>
          <RankStrip values={rank?.rows ?? []} format={fmt} onPick={(id) => onFocus(`nta:${id}`)} />
          <table {...stylex.props(s.table)}>
            <tbody>
              {rank ? (
                <>
                  {rank.rows.slice(0, 5).map((x, i) => row(x, i, i + 1))}
                  <tr>
                    <td colSpan={3} {...stylex.props(s.td, s.dimText)}>
                      …
                    </td>
                  </tr>
                  {rank.rows.slice(-3).map((x, i) => row(x, i + 1, rank.of - 2 + i))}
                </>
              ) : (
                // Nine placeholder rows, one line each, the height of the real list.
                Array.from({ length: 9 }, (_, i) => (
                  <tr key={i} {...stylex.props(i > 0 && s.ruled)}>
                    <td colSpan={3} {...stylex.props(s.td)}>
                      {"\u00a0"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <p {...stylex.props(s.mth)}>Under 3 tracts with values: left out.</p>
        </div>
      ) : null}
    </>
  );
}

/** The tract's rent path, with its margin band, against its neighborhood, borough and city. */
function TractTrend({
  r,
  id,
  nta,
  ntaName,
  borough,
  places,
  prof,
  nav,
  baseYear,
}: {
  r: Resolved;
  id: string;
  nta?: string;
  ntaName?: string;
  borough: string;
  places: Places;
  prof: RentProfile;
  nav: Nav;
  baseYear?: number;
}) {
  const st = useAsync(async () => {
    const [ids, cube] = await Promise.all([loadIds(r.info.entry.ids), loadCube(r.info.entry.series[r.basis]!)]);
    const inN = nta ? tractsIn({ kind: "nta", id: nta }, places) : new Set<string>();
    return trend(cube, ids, inN, id.slice(0, 5));
  }, [id, r.basis, nta]).data;
  if (!st)
    return (
      <div {...stylex.props(s.blk)}>
        <div {...stylex.props(s.skChart)} />
      </div>
    );
  const vals = st.years.map((y) => {
    const i = prof.years.indexOf(y);
    return i >= 0 ? (prof.value[r.basis]?.[i] ?? null) : null;
  });
  const moes = st.years.map((y) => {
    const i = prof.years.indexOf(y);
    return i >= 0 ? (prof.moe[r.basis]?.[i] ?? null) : null;
  });
  return (
    <div {...stylex.props(s.blk)}>
      <h3 {...stylex.props(s.h3)}>
        <span>Rent over time</span>
        <Segmented
          label="Dollars"
          value={r.basis === "nominal" ? "nominal" : "real"}
          onChange={(v) => nav({ dollars: v }, { push: true })}
          options={[
            ["real", "After inflation"],
            ["nominal", "Nominal"],
          ]}
        />
      </h3>
      <TrendChart
        years={st.years}
        series={[
          { key: "t", label: "This tract", values: vals, style: "solid", strong: true },
          ...(ntaName
            ? [
                {
                  key: "n",
                  label: ntaName.length > 22 ? "Neighborhood" : ntaName,
                  values: st.area,
                  style: "dashed" as const,
                },
              ]
            : []),
          { key: "c", label: "City", values: st.city, style: "dotted" },
        ]}
        band={{
          lo: vals.map((v, i) => (v != null && moes[i] != null ? v - moes[i]! : null)),
          hi: vals.map((v, i) => (v != null && moes[i] != null ? v + moes[i]! : null)),
          label: "90% margin",
        }}
        current={r.year}
        baseline={r.lens === "change" ? r.from : undefined}
        format={(v) => usd(v)}
        gaps={[[2000, 2009]]}
        onPick={(y) => nav({ year: y })}
        summary={`Median gross rent by year, ±90% margin, vs ${ntaName ?? "its neighborhood"} and the city.`}
      />
      <p {...stylex.props(s.mth)}>
        Neighborhood and city lines are the typical tract{borough ? "" : ""}.{" "}
        {r.basis === "nominal" ? "Nominal dollars." : `${baseYear} dollars.`} Click to move the map's year.
      </p>
    </div>
  );
}

/** "Similar": the 5 nearest tracts by Euclidean distance between z-scored real rent paths. */
function Similar({
  id,
  r,
  places,
  onSelect,
}: {
  id: string;
  r: Resolved;
  places: Places | undefined;
  onSelect: (id: string) => void;
}) {
  const st = useAsync(async () => {
    const { loadCube, loadIds } = await import("../../lib/data");
    const [ids, cube] = await Promise.all([loadIds(r.info.entry.ids), loadCube(r.info.entry.series["real-all"]!)]);
    const ys = cube.years.filter((y) => y.year >= 2010);
    const zs = (i: number) => {
      const v = ys.map((y) => (y.value[i] === 65535 ? NaN : y.value[i]!));
      if (v.some(Number.isNaN)) return undefined;
      const mu = v.reduce((a, b) => a + b, 0) / v.length;
      const sd = Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / v.length) || 1;
      return v.map((x) => (x - mu) / sd);
    };
    const me = ids.indexOf(id);
    const a = me >= 0 ? zs(me) : undefined;
    if (!a) return [];
    const out: [string, number][] = [];
    for (let i = 0; i < ids.length; i++) {
      if (i === me) continue;
      const b = zs(i);
      if (!b) continue;
      out.push([ids[i]!, Math.sqrt(a.reduce((acc, x, k) => acc + (x - b[k]!) ** 2, 0))]);
    }
    return out
      .sort((x, y) => x[1] - y[1])
      .slice(0, 5)
      .map(([x]) => x);
  }, [id]);
  if (!st.data?.length) return null;
  return (
    <tr {...stylex.props(s.ruled)}>
      <td {...stylex.props(s.td, s.k)}>Similar</td>
      <td {...stylex.props(s.td)}>
        {st.data.map((x, i) => (
          <span key={x}>
            {i ? ", " : ""}
            <button type="button" onClick={() => onSelect(x)} {...stylex.props(s.inline)}>
              {places?.tract[x]?.[0].replace("Census tract ", "") ?? x}
              {places?.tract[x]
                ? ` ${places.tract[x]![2] === places.tract[id]?.[2] ? "" : `(${places.tract[x]![2]})`}`
                : ""}
            </button>
          </span>
        ))}
        <div {...stylex.props(s.dimText)}>closest rent path since 2010</div>
      </td>
    </tr>
  );
}

function AreaDossier({
  boot,
  r,
  fr,
  places,
  id,
  selIndex,
  nav,
  baseYear,
  tractEntry,
  ev,
}: {
  boot: Boot;
  r: Resolved;
  fr: Frame;
  places: Places | undefined;
  id: string;
  selIndex: number;
  nav: Nav;
  baseYear?: number;
  tractEntry?: CubeEntry;
  ev?: EventFrame;
}) {
  const a = fr.areas[selIndex]!;
  const n = places?.nta[id];
  const kind = r.info.level === "nta" ? "Neighborhood" : "ZIP code";
  return (
    <div>
      <div {...stylex.props(s.dh)}>
        <div {...stylex.props(s.ty)}>
          <span>{kind}</span>
          <span {...stylex.props(s.id)}>{id}</span>
        </div>
        <h2 {...stylex.props(s.h2)}>{n?.[0] ?? (r.info.level === "zip" ? `ZIP ${id}` : id)}</h2>
        <div {...stylex.props(s.where)}>{n?.[1] ?? ""}</div>
        <PageLink
          href={`/${r.info.level === "zip" ? "z" : "n"}/${id}`}
          what={r.info.level === "zip" ? "ZIP" : "neighborhood"}
        />
      </div>
      {r.info.level === "nta" || r.info.level === "zip" ? <People boot={boot} level={r.info.level} id={id} /> : null}
      <StudyLinks nta={r.info.level === "nta" ? id : undefined} zip={r.info.level === "zip" ? id : undefined} />
      {ev ? (
        <>
          <Suspense
            fallback={
              <div {...stylex.props(s.blk)}>
                <div {...stylex.props(s.skChart)} />
              </div>
            }
          >
            <EventPlace ev={ev} id={id} level={r.info.level === "zip" ? "zip" : "nta"} places={places} nav={nav} />
          </Suspense>
          <h3 {...stylex.props(s.h3, s.ctx)}>
            <span>Rent, for context</span>
          </h3>
        </>
      ) : null}
      {r.info.level === "nta" ? (
        <Suspense fallback={null}>
          <DistrictRent level="nta" id={id} />
        </Suspense>
      ) : null}
      <p {...stylex.props(s.lede)}>
        {a.value == null ? (
          <>No published median for {per(r, r.year)}.</>
        ) : a.top ? (
          <>
            The median gross rent here is <b {...stylex.props(s.b)}>{usd(acsRentCap(r.year))}+</b> a month (
            {per(r, r.year)}): at the survey's cap, so the true median is higher.
          </>
        ) : (
          <>
            Median gross rent is <b {...stylex.props(s.b)}>{usd(a.value, a.moe)}</b> a month
            {a.moe != null ? ` (${moeUsd(a.moe, a.value)}, ${per(r, r.year)})` : ""}.
            {a.change != null ? (
              <>
                {" "}
                {a.clear ? "It changed " : "Its change of "}
                <b {...stylex.props(s.b)}>{pct(a.change)}</b> since {per(r, r.from)} after inflation
                {a.clear ? "." : " is within the margin of error."}
              </>
            ) : null}
          </>
        )}
      </p>
      <Suspense
        fallback={
          <div {...stylex.props(s.blk)}>
            <div {...stylex.props(s.skChart)} />
          </div>
        }
      >
        <AreaDetail
          {...{ r, fr, places, id, selIndex, nav, baseYear, tractEntry }}
          period={per(r, r.year)}
          fromPeriod={per(r, r.from)}
        />
      </Suspense>
      {r.info.level === "nta" ? (
        <p {...stylex.props(s.mth, s.pad)}>
          Neighborhood medians are computed from tract distributions, not published by the Census.
        </p>
      ) : null}
    </div>
  );
}

/** The place's own page: every dataset for it on one shareable, server-rendered page. */
function PageLink({ href, what }: { href: string; what: string }) {
  return (
    <a href={href} {...stylex.props(s.page)}>
      Open the {what} page →
    </a>
  );
}

/** Sized like the content it stands in for, so nothing jumps when it arrives. */
export function Skeleton({ kind, id }: { kind: string; id: string }) {
  return (
    <div aria-busy="true">
      <div {...stylex.props(s.dh)}>
        <div {...stylex.props(s.ty)}>
          <span>{kind}</span>
          <span {...stylex.props(s.id)}>{id}</span>
        </div>
        <div {...stylex.props(s.skH)} />
        <div {...stylex.props(s.skL, s.skShort)} />
      </div>
      <div {...stylex.props(s.lede)}>
        <div {...stylex.props(s.skL)} />
        <div {...stylex.props(s.skL)} />
        <div {...stylex.props(s.skL, s.skShort)} />
      </div>
    </div>
  );
}

function Sources({ ids, boot }: { ids: string[]; boot: Boot }) {
  // The inlined datasets' sources come with the page; the catalog chunk loads only for the rest.
  const missing = ids.some((d) => boot.root.datasets[d] && !boot.sources?.[d]);
  const loaded = useDetails(missing);
  const details = missing ? loaded : boot.sources;
  return (
    <div {...stylex.props(s.blk)}>
      <h3 {...stylex.props(s.h3)}>
        <span>Sources</span>
        <span>refreshed</span>
      </h3>
      <table {...stylex.props(s.table)}>
        <tbody>
          {ids
            .filter((d) => details?.[d] && boot.root.datasets[d])
            .map((d, i) => (
              <tr key={d} {...stylex.props(i > 0 && s.ruled)}>
                <td {...stylex.props(s.td)}>
                  <a href={details![d]!.sourceUrl} {...stylex.props(s.a)} target="_blank" rel="noreferrer">
                    {details![d]!.source}
                  </a>
                </td>
                <td {...stylex.props(s.td, s.v, s.dimText)}>
                  {new Date(boot.root.datasets[d]!.refreshed_at).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  })}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
      <p {...stylex.props(s.mth)}>
        <a href="/catalog" {...stylex.props(s.a)}>
          All {Object.keys(boot.root.datasets).length - 1} datasets in the catalog
        </a>
      </p>
      <p {...stylex.props(s.mth)}>
        <a href="/places" {...stylex.props(s.a)}>
          Every neighborhood and ZIP code, with its own page
        </a>
      </p>
    </div>
  );
}

export const dossierStyles = stylex.create({});

const s = stylex.create({
  rentBelow: { borderTop: `1px solid ${color.rule}` },
  rentSum: {
    cursor: "pointer",
    paddingBlock: "12px",
    paddingInline: "20px",
    fontSize: t.sm,
    color: { default: color.fg3, ":hover": color.fg },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  ratio: {
    width: "40px",
    paddingLeft: "6px",
    fontSize: t.sm,
    color: color.fg3,
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  ratioOn: { color: color.fg2 },
  dtabs: {
    display: "flex",
    gap: "18px",
    paddingInline: "20px",
    paddingTop: "8px",
    borderBottom: `1px solid ${color.rule}`,
    position: "sticky",
    top: 0,
    backgroundColor: color.panel,
    zIndex: 2,
  },
  dtab: {
    borderWidth: 0,
    backgroundColor: "transparent",
    paddingBlock: "8px",
    paddingInline: 0,
    fontSize: t.md,
    position: "relative",
    cursor: "pointer",
    color: { default: color.fg3, ":hover": color.fg2 },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  dtabOn: {
    color: { default: color.fg, ":hover": color.fg },
    "::after": {
      content: '""',
      position: "absolute",
      left: 0,
      right: 0,
      bottom: "-1px",
      height: "1px",
      backgroundColor: color.fg,
    },
  },
  dh: { paddingTop: "18px", paddingInline: "20px", paddingBottom: "16px" },
  ty: { fontSize: t.sm, color: color.fg3, display: "flex", justifyContent: "space-between" },
  id: { fontSize: t.xs, fontVariantNumeric: "tabular-nums" },
  h2: {
    marginTop: "6px",
    marginBottom: "2px",
    fontSize: t.xl,
    lineHeight: t.lhTight,
    fontWeight: t.w600,
    letterSpacing: t.trackTitle,
    textWrap: "balance",
  },
  where: { color: color.fg2 },
  page: {
    display: "inline-block",
    marginTop: "8px",
    fontSize: t.sm,
    color: { default: color.fg3, ":hover": color.fg },
    textDecoration: "none",
    transitionProperty: "color",
    transitionDuration: motion.fade,
  },
  lede: {
    marginTop: 0,
    marginBottom: 0,
    paddingInline: "20px",
    paddingBottom: "18px",
    fontSize: t.lg,
    lineHeight: t.lhLede,
    color: color.fg2,
    borderBottom: `1px solid ${color.rule}`,
  },
  b: { color: color.fg, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  blk: { paddingTop: "14px", paddingInline: "20px", paddingBottom: "12px", borderBottom: `1px solid ${color.rule}` },
  ctx: { paddingTop: "16px", paddingInline: "20px", marginBottom: 0 },
  h3: {
    marginTop: 0,
    marginBottom: "6px",
    fontSize: t.sm,
    fontWeight: t.w400,
    color: color.fg3,
    display: "flex",
    justifyContent: "space-between",
  },
  summary: {
    listStyle: "none",
    cursor: "pointer",
    display: "flex",
    justifyContent: "space-between",
    fontSize: t.sm,
    color: color.fg3,
    minHeight: { default: "24px", [media.phone]: "44px" },
    alignItems: "center",
    "::-webkit-details-marker": { display: "none" },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  sumL: {
    color: color.fg,
    "::before": { content: '"\\25B8"', display: "inline-block", marginRight: "8px", color: color.fg2 },
  },
  table: { width: "100%", borderCollapse: "collapse", fontSize: "inherit", color: "inherit", marginTop: "6px" },
  td: { paddingBlock: "6px", paddingInline: 0, textAlign: "left", fontWeight: t.w400, verticalAlign: "middle" },
  ruled: { borderTop: `1px solid ${color.rule}` },
  k: { color: color.fg3, width: "38%" },
  v: { textAlign: "right", fontVariantNumeric: "tabular-nums", paddingLeft: "12px" },
  sp: { width: "64px", paddingLeft: "12px" },
  go: {
    cursor: "pointer",
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  mth: { marginTop: "8px", marginBottom: 0, fontSize: t.sm, color: color.fg3 },
  pad: { paddingInline: "20px", paddingBlock: "12px" },
  dimText: { color: color.fg3, fontSize: t.sm },
  mixLine: { display: "block", color: color.fg3, fontSize: t.sm },
  nowrap: { whiteSpace: "nowrap", verticalAlign: "top" },
  inline: {
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    color: color.fg2,
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    cursor: "pointer",
    ":hover": { color: color.fg },
  },
  answer: { backgroundColor: color.raise },
  answerH: { color: color.fg, fontWeight: t.w500 },
  leadNum: { marginBlock: "4px 8px", fontSize: t.lg, color: color.fg2 },
  rk: { width: "32px", color: color.fg3, fontVariantNumeric: "tabular-nums" },
  skChart: { height: "170px", backgroundColor: color.raise },
  skH: { height: "24px", width: "60%", marginTop: "8px", marginBottom: "6px", backgroundColor: color.raise },
  skL: { height: "14px", width: "100%", marginTop: "8px", backgroundColor: color.raise },
  skShort: { width: "45%" },
  a: { color: color.fg2, textDecoration: "none", ":hover": { color: color.fg, textDecoration: "underline" } },
});
