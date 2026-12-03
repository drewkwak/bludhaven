// An analysis recipe's answer (ADR 0039): the numbers our code computed, worded from this page's
// own templates in its language, with every caveat the recipe attached. No model wrote any of it.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import {
  ymOf,
  type Analysis,
  type BuildingGroup,
  type Change,
  type CompareBuildings,
  type ProfileBuildings,
  type Rate,
  type RecipeMeasure,
  type RecipeScope,
  type RecipeWarning,
} from "@bludhaven/schema";
import { m } from "../../paraglide/messages.js";
import { intlLocale } from "../../lib/i18n";

// Each label named on its own: indexing the message namespace by a built key would pull every
// message into this chunk and split the route bundles around it.
const MEASURE_LABEL: Record<RecipeMeasure, () => string> = {
  "311": () => m.ask_an_m_311(),
  "bedbug.units": () => m.ask_an_m_bedbug_units(),
  "collisions.crashes": () => m.ask_an_m_collisions_crashes(),
  "collisions.cyclists": () => m.ask_an_m_collisions_cyclists(),
  "collisions.injured": () => m.ask_an_m_collisions_injured(),
  "collisions.pedestrians": () => m.ask_an_m_collisions_pedestrians(),
  dobcomp: () => m.ask_an_m_dobcomp(),
  dobviol: () => m.ask_an_m_dobviol(),
  ecb: () => m.ask_an_m_ecb(),
  evict: () => m.ask_an_m_evict(),
  hpdcomp: () => m.ask_an_m_hpdcomp(),
  "hpdcomp.appliance": () => m.ask_an_m_hpdcomp_appliance(),
  "hpdcomp.door-window": () => m.ask_an_m_hpdcomp_door_window(),
  "hpdcomp.electric": () => m.ask_an_m_hpdcomp_electric(),
  "hpdcomp.elevator": () => m.ask_an_m_hpdcomp_elevator(),
  "hpdcomp.flooring-stairs": () => m.ask_an_m_hpdcomp_flooring_stairs(),
  "hpdcomp.heat-hot-water": () => m.ask_an_m_hpdcomp_heat_hot_water(),
  "hpdcomp.paint-plaster": () => m.ask_an_m_hpdcomp_paint_plaster(),
  "hpdcomp.plumbing": () => m.ask_an_m_hpdcomp_plumbing(),
  "hpdcomp.safety": () => m.ask_an_m_hpdcomp_safety(),
  "hpdcomp.unsanitary-condition": () => m.ask_an_m_hpdcomp_unsanitary_condition(),
  "hpdcomp.water-leak": () => m.ask_an_m_hpdcomp_water_leak(),
  hpdviol: () => m.ask_an_m_hpdviol(),
  "hpdviol.c": () => m.ask_an_m_hpdviol_c(),
  litig: () => m.ask_an_m_litig(),
  "nypd.complaints": () => m.ask_an_m_nypd_complaints(),
  "nypd.felony": () => m.ask_an_m_nypd_felony(),
  "rodent.active": () => m.ask_an_m_rodent_active(),
  "rodents.active": () => m.ask_an_m_rodents_active(),
  "rodents.inspections": () => m.ask_an_m_rodents_inspections(),
  shootings: () => m.ask_an_m_shootings(),
};

/** A measure's label in the page's language. */
export const measureLabel = (k: RecipeMeasure): string => MEASURE_LABEL[k]?.() ?? k;

const WARN: Record<RecipeWarning, () => string> = {
  association: () => m.ask_an_w_association(),
  effort_changed: () => m.ask_an_w_effort_changed(),
  small_base: () => m.ask_an_w_small_base(),
  buildings_only: () => m.ask_an_w_buildings_only(),
  uneven: () => m.ask_an_w_uneven(),
};

const BORO: Record<number, string> = { 1: "Manhattan", 2: "Bronx", 3: "Brooklyn", 4: "Queens", 5: "Staten Island" };

const num = (n: number, digits = 0) =>
  n.toLocaleString(intlLocale(), { maximumFractionDigits: digits, minimumFractionDigits: digits });
const pct = (r: number | null) => (r == null ? "—" : `${r >= 1 ? "+" : "−"}${num(Math.abs(r - 1) * 100)}%`);

/** "Dec 2025 – Nov 2026" in the page's language. */
export function spanText([a, b]: [number, number]): string {
  const f = new Intl.DateTimeFormat(intlLocale(), { month: "short", year: "numeric", timeZone: "UTC" });
  const d = (x: number) => new Date(`${ymOf(x)}-15T00:00:00Z`);
  return `${f.format(d(a))} – ${f.format(d(b))}`;
}

const scopeName = (s: RecipeScope, names: Record<string, string>) =>
  s.level === "city" ? m.ask_an_city() : (names[s.id] ?? (s.level === "borough" ? (BORO[Number(s.id)] ?? s.id) : s.id));

export function AnalysisView({ a }: { a: { result: Analysis; names: Record<string, string> } }) {
  const r = a.result;
  return (
    <div {...stylex.props(s.wrap)}>
      {r.kind === "compare_buildings" ? (
        <Compare r={r} names={a.names} />
      ) : r.kind === "profile_buildings" ? (
        <Profile r={r} />
      ) : r.kind === "change" ? (
        <ChangeView r={r} names={a.names} />
      ) : (
        <RateView r={r} names={a.names} />
      )}
      <ul {...stylex.props(s.notes)} aria-label={m.tpl_ask_assumptions()}>
        {r.warnings.map((w) => (
          <li key={w} {...stylex.props(s.note)}>
            {WARN[w]()}
          </li>
        ))}
        <li {...stylex.props(s.note)}>{m.ask_an_source()}</li>
      </ul>
    </div>
  );
}

function Bars({
  rows,
  unit,
}: {
  rows: { label: string; value: number; sub?: string; strong?: boolean }[];
  unit: (v: number) => string;
}) {
  const max = Math.max(...rows.map((x) => x.value), 0) || 1;
  return (
    <ul {...stylex.props(s.bars)}>
      {rows.map((x) => (
        <li key={x.label} {...stylex.props(s.row)}>
          <span {...stylex.props(s.label, x.strong && s.strong)}>{x.label}</span>
          <span {...stylex.props(s.value, x.strong && s.strong)}>{unit(x.value)}</span>
          <span {...stylex.props(s.track)} aria-hidden="true">
            <i {...stylex.props(s.bar, x.strong && s.barStrong)} style={{ inlineSize: `${(x.value / max) * 100}%` }} />
          </span>
          {x.sub ? <span {...stylex.props(s.sub)}>{x.sub}</span> : null}
        </li>
      ))}
    </ul>
  );
}

function Compare({ r }: { r: CompareBuildings; names: Record<string, string> }) {
  const condition = measureLabel(r.condition);
  const outcome = measureLabel(r.outcome);
  const head =
    r.ratio == null
      ? m.ask_an_cmp_thin({ outcome })
      : r.ratio >= 1.1
        ? m.ask_an_cmp_more({ condition, outcome, ratio: num(r.ratio, 1) })
        : r.ratio <= 0.9
          ? m.ask_an_cmp_fewer({ condition, outcome, ratio: num(r.ratio, 1) })
          : m.ask_an_cmp_same({ condition, outcome });
  const g = (label: string, x: BuildingGroup, strong?: boolean) => ({
    label,
    value: x.per100,
    strong,
    sub: m.ask_an_bldgs({ lots: num(x.lots), homes: num(x.homes) }),
  });
  return (
    <>
      <p {...stylex.props(s.h)}>{head}</p>
      <p {...stylex.props(s.cap)}>{m.ask_an_cmp_outcome({ outcome, span: spanText(r.outcomeSpan) })}</p>
      <p {...stylex.props(s.capFaint)}>
        {m.ask_an_cmp_split({ condition, span: spanText(r.window) })} · {m.ask_an_cut({ cut: num(r.cut, 2) })}
      </p>
      <Bars
        unit={(v) => num(v, 1)}
        rows={[
          g(m.ask_an_g_none(), r.groups.none),
          g(m.ask_an_g_some(), r.groups.some),
          g(m.ask_an_g_many(), r.groups.many, true),
        ]}
      />
      {r.boroughs.length > 1 ? (
        <>
          <p {...stylex.props(s.capFaint)}>{m.ask_an_boro_head()}</p>
          <ul {...stylex.props(s.boros)}>
            {r.boroughs.map((b) => (
              <li key={b.boro} {...stylex.props(s.boro)}>
                <span>{BORO[b.boro]}</span>
                <span {...stylex.props(s.value)}>{m.ask_an_vs({ none: num(b.none, 1), many: num(b.many, 1) })}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}

function Profile({ r }: { r: ProfileBuildings }) {
  const condition = measureLabel(r.condition);
  const { most, none } = r.groups;
  const head =
    most.meanAge == null || none.meanAge == null
      ? m.ask_an_prof_thin({ condition })
      : m.ask_an_prof_head({ condition, age: num(most.meanAge), noneAge: num(none.meanAge) });
  const row = (label: string, x: ProfileBuildings["groups"]["all"], strong?: boolean) => ({
    label: `${label} · ${x.meanAge == null ? "—" : m.ask_an_prof_row({ age: num(x.meanAge), year: String(x.medianYear) })}`,
    value: x.meanAge ?? 0,
    strong,
    sub: m.ask_an_prof_sub({
      lots: num(x.lots),
      old: num(x.eras[0]),
      mid: num(x.eras[1]),
      late: num(x.eras[2]),
      homes: num(x.medianHomes),
    }),
  });
  return (
    <>
      <p {...stylex.props(s.h)}>{head}</p>
      <p {...stylex.props(s.capFaint)}>{m.ask_an_prof_cap({ condition, span: spanText(r.window) })}</p>
      <Bars
        unit={() => ""}
        rows={[
          row(m.ask_an_g_none(), r.groups.none),
          row(m.ask_an_g_some(), r.groups.some),
          row(m.ask_an_g_many(), r.groups.many),
          row(m.ask_an_g_most(), r.groups.most, true),
          row(m.ask_an_g_all(), r.groups.all),
        ]}
      />
    </>
  );
}

function ChangeView({ r, names }: { r: Change; names: Record<string, string> }) {
  const place = scopeName(r.scope, names);
  const measure = measureLabel(r.measure);
  const city = r.scope.level === "city";
  // "Which year had the most": every year held, the peak first in the headline and marked.
  const years = r.years && r.years.length > 2 ? r.years : undefined;
  const peak = years?.reduce((best, y) => (y.n > best.n ? y : best), years[0]!);
  const head =
    r.asked === "when" && peak
      ? m.ask_an_ch_peak({ place, measure, span: spanText(peak.span), n: num(peak.n) })
      : r.verdict === "unclear" && r.effort
        ? m.ask_an_ch_unclear({
            place,
            effort: measureLabel(r.effort.measure),
            pct: pct(r.effort.before ? r.effort.after / r.effort.before : null),
          })
        : m.ask_an_ch_head({ place, measure, pct: pct(r.ratio) });
  const verdict =
    r.verdict === "unclear"
      ? m.ask_an_v_unclear()
      : r.verdict === "up"
        ? city
          ? m.ask_an_v_up_city()
          : m.ask_an_v_up()
        : r.verdict === "down"
          ? city
            ? m.ask_an_v_down_city()
            : m.ask_an_v_down()
          : city
            ? m.ask_an_v_flat_city()
            : m.ask_an_v_flat();
  return (
    <>
      <p {...stylex.props(s.h)}>{head}</p>
      <p {...stylex.props(s.verdict)}>
        {verdict}
        {!city && r.verdict !== "unclear" ? ` · ${m.ask_an_ch_city({ pct: pct(r.cityRatio) })}` : ""}
      </p>
      <Bars
        unit={(v) => num(v)}
        rows={
          years
            ? [...years]
                .reverse()
                .map((y) => ({
                  label: spanText(y.span),
                  value: y.n,
                  strong: r.asked === "when" ? y === peak : y === years[0],
                }))
            : [
                { label: spanText(r.before.span), value: r.before.n },
                { label: spanText(r.after.span), value: r.after.n, strong: true },
              ]
        }
      />
      {r.effort ? (
        <>
          <p {...stylex.props(s.capFaint)}>
            {m.ask_an_effort({
              effort: measureLabel(r.effort.measure),
              before: num(r.effort.before),
              after: num(r.effort.after),
            })}
          </p>
          <p {...stylex.props(s.capFaint)}>
            {m.ask_an_share({ before: `${num(r.effort.shareBefore, 1)}%`, after: `${num(r.effort.shareAfter, 1)}%` })}
          </p>
        </>
      ) : null}
    </>
  );
}

function RateView({ r, names }: { r: Rate; names: Record<string, string> }) {
  const measure = measureLabel(r.measure);
  const scope = scopeName(r.scope, names);
  const one = r.mode === "one" ? r.places[0] : undefined;
  const head = one
    ? m.ask_an_rate_one({ place: names[one.id] ?? one.id, value: num(one.per1000, 1), measure })
    : r.mode === "top"
      ? m.ask_an_rate_top({ measure, scope })
      : m.ask_an_rate_bottom({ measure, scope });
  const rows = r.places.map((p, i) => ({
    label: names[p.id] ?? p.id,
    value: p.per1000,
    strong: i === 0,
    sub: `${num(p.n)} · ${num(p.homes)}`,
  }));
  if (one)
    rows.push({ label: scope, value: r.base.per1000, strong: false, sub: `${num(r.base.n)} · ${num(r.base.homes)}` });
  return (
    <>
      <p {...stylex.props(s.h)}>{head}</p>
      <p {...stylex.props(s.capFaint)}>{spanText(r.span)}</p>
      <Bars unit={(v) => num(v, 1)} rows={rows} />
      {one ? null : (
        <p {...stylex.props(s.capFaint)}>
          {m.ask_an_base({ scope, value: num(r.base.per1000, 1) })} · {m.ask_an_ranked({ n: num(r.ranked) })}
        </p>
      )}
    </>
  );
}

const s = stylex.create({
  wrap: { display: "grid", gap: "6px", marginBottom: "10px" },
  h: {
    margin: 0,
    fontSize: t.lg,
    lineHeight: t.lhLede,
    color: color.fg,
    fontWeight: t.w500,
    textWrap: "pretty",
    fontVariantNumeric: "tabular-nums",
  },
  verdict: { margin: 0, fontSize: t.md, color: color.fg2 },
  cap: { margin: "4px 0 0", fontSize: t.sm, color: color.fg2 },
  capFaint: { margin: 0, fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  bars: { listStyle: "none", margin: "2px 0", padding: 0, display: "grid", gap: "8px" },
  row: { display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", columnGap: "10px", alignItems: "baseline" },
  label: { fontSize: t.md, color: color.fg2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  value: { fontSize: t.md, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  strong: { color: color.fg, fontWeight: t.w500 },
  track: { gridColumn: "1 / 3", display: "block", height: "2px", marginTop: "4px", backgroundColor: color.rule },
  bar: { display: "block", height: "100%", backgroundColor: color.fg3 },
  barStrong: { backgroundColor: color.fg },
  sub: { gridColumn: "1 / 3", fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  boros: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "2px" },
  boro: { display: "flex", justifyContent: "space-between", fontSize: t.sm, color: color.fg3 },
  notes: {
    listStyle: "none",
    margin: "4px 0 0",
    padding: 0,
    display: "flex",
    flexWrap: "wrap",
    columnGap: "14px",
    rowGap: "2px",
  },
  note: { fontSize: t.sm, color: color.fg3, "::before": { content: '"· "' } },
});
