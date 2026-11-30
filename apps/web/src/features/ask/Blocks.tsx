// The typed parts an answer is built from (lib/answer.ts picks the layout). Neutral only: the map
// is the one place with hue, so these use weight, rules and line style. Each value is computed in
// the browser; hovering a row lights its tract on the map, clicking selects it.
import * as stylex from "@stylexjs/stylex";
import { scaleLinear } from "d3-scale";
import { useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count, pct, signed, usd } from "@bludhaven/schema";
import {
  gapWords,
  shiftWords,
  type BodyData,
  type CompareData,
  type DeltaData,
  type FigureData,
  type PodiumData,
  type ScatterData,
  type SplitData,
  type TrendData,
} from "../../lib/answer";
import { corrWords, offPattern, rhoInterval } from "../../lib/join";

type Unit = "usd" | "pct" | "count";
const fmt = (u: Unit | "rate", v: number) =>
  u === "usd"
    ? usd(v)
    : u === "pct"
      ? pct(v)
      : u === "rate"
        ? v < 10
          ? v.toFixed(1)
          : count(Math.round(v))
        : count(v);
/** A difference between two values in the same unit: "+$360", "+4.1 pts", "+1,240". */
const diff = (u: Unit, v: number) =>
  u === "usd" ? signed(v).replace(/^(\D?)/, "$1$") : u === "pct" ? `${pct(v).replace("%", "")} pts` : signed(v);

export function Body({
  data,
  onHover,
  onPick,
}: {
  data: BodyData;
  onHover: (id: string | null) => void;
  onPick: (id: string) => void;
}) {
  if (data.kind === "figure") return <Figure d={data} />;
  if (data.kind === "podium") return <Podium d={data} onHover={onHover} onPick={onPick} />;
  if (data.kind === "delta") return <Delta d={data} />;
  if (data.kind === "trend") return <Trend d={data} />;
  if (data.kind === "compare") return <Compare d={data} onHover={onHover} onPick={onPick} />;
  if (data.kind === "scatter") return <Scatter d={data} onHover={onHover} onPick={onPick} />;
  return <Split d={data} />;
}

/** While the view's data loads: the body's own height, so nothing below it moves when it lands. */
export function BodySkeleton() {
  return (
    <div aria-hidden="true" {...stylex.props(s.skel)}>
      <i {...stylex.props(s.skelLine)} />
      <i {...stylex.props(s.skelLine, s.skelShort)} />
    </div>
  );
}

function Figure({ d }: { d: FigureData }) {
  return (
    <div {...stylex.props(s.block)}>
      {d.refs.length || d.share != null ? (
        <dl {...stylex.props(s.refs)}>
          {d.share != null ? <Kv k="Share of the city" v={pct(d.share * 100).replace("+", "")} /> : null}
          {d.refs.map((x) => (
            <Kv
              key={x.label}
              k={x.label}
              v={fmt(d.unit, x.value)}
              sub={d.unit === "count" ? undefined : diff(d.unit, d.value - x.value)}
            />
          ))}
          <Kv k={d.areaWord} v={count(d.areas)} />
        </dl>
      ) : null}
      {d.range ? <Range d={d} /> : null}
    </div>
  );
}

function Kv({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div {...stylex.props(s.kv)}>
      <dt {...stylex.props(s.k)}>{k}</dt>
      <dd {...stylex.props(s.v)}>
        {v}
        {sub ? <span {...stylex.props(s.sub)}> {sub}</span> : null}
      </dd>
    </div>
  );
}

/** The city's tracts from the 5th to the 95th percentile, its median ticked, this place's middle half as a bar. */
function Range({ d }: { d: FigureData }) {
  const r = d.range!;
  const [w, setW] = useState(320);
  const x = scaleLinear().domain([r.lo, r.hi]).range([0, w]).clamp(true);
  const H = 22;
  const label = r.mine
    ? `Middle half of its tracts: ${fmt(d.unit, r.mine[0])}–${fmt(d.unit, r.mine[1])}. City typical: ${fmt(d.unit, r.mid)}.`
    : `90% of city tracts: ${fmt(d.unit, r.lo)}–${fmt(d.unit, r.hi)}. Typical: ${fmt(d.unit, r.mid)}.`;
  return (
    <figure {...stylex.props(s.fig)}>
      <svg
        width="100%"
        height={H}
        role="img"
        aria-label={label}
        {...stylex.props(s.svg)}
        ref={(el) => {
          if (el && Math.abs(el.clientWidth - w) > 2) setW(el.clientWidth);
        }}
      >
        <line x1={0} x2={w} y1={H / 2} y2={H / 2} style={{ stroke: color.rule2 }} />
        {r.mine ? (
          <rect
            x={x(r.mine[0])}
            width={Math.max(2, x(r.mine[1]) - x(r.mine[0]))}
            y={H / 2 - 3}
            height={6}
            style={{ fill: color.fg }}
          />
        ) : null}
        <line x1={x(r.mid)} x2={x(r.mid)} y1={H / 2 - 7} y2={H / 2 + 7} style={{ stroke: color.fg2 }} strokeWidth={1} />
      </svg>
      <figcaption {...stylex.props(s.axis)}>
        <span>{fmt(d.unit, r.lo)}</span>
        <span {...stylex.props(s.axisMid)}>
          {r.mine ? "Bar: its middle half · tick: the city's typical tract" : "Tick: typical tract · line: nine in ten"}
        </span>
        <span>{fmt(d.unit, r.hi)}</span>
      </figcaption>
    </figure>
  );
}

function Podium({
  d,
  onHover,
  onPick,
}: {
  d: PodiumData;
  onHover: (id: string | null) => void;
  onPick: (id: string) => void;
}) {
  const max = Math.max(...d.rows.map((x) => Math.abs(x.value)), 1e-9);
  return (
    <div {...stylex.props(s.block)}>
      <ol {...stylex.props(s.rows)} aria-label={d.dir === "top" ? "Highest" : "Lowest"}>
        {d.rows.map((x, i) => (
          <li key={x.id}>
            <button
              type="button"
              onPointerEnter={() => onHover(x.id)}
              onPointerLeave={() => onHover(null)}
              onFocus={() => onHover(x.id)}
              onBlur={() => onHover(null)}
              onClick={() => onPick(x.id)}
              {...stylex.props(s.row)}
            >
              <span {...stylex.props(s.n)}>{x.capped && d.capped ? "=1" : i + 1}</span>
              <span {...stylex.props(s.who)}>
                <span {...stylex.props(s.name, i === 0 && s.first)}>{x.name}</span>
                <span {...stylex.props(s.whoSub)}>
                  {d.per && x.n != null ? `${count(x.n)} ${d.per.unit} in all` : x.sub}
                </span>
              </span>
              <span {...stylex.props(s.val, i === 0 && s.first)}>
                {fmt(d.unit, x.value)}
                {x.capped ? "+" : ""}
              </span>
              <span {...stylex.props(s.track)} aria-hidden="true">
                <i
                  {...stylex.props(s.bar, i === 0 && s.barFirst)}
                  style={{ inlineSize: `${(Math.abs(x.value) / max) * 100}%` }}
                />
              </span>
              {d.mix?.[x.id] ? <span {...stylex.props(s.mix)}>{d.mix[x.id]}</span> : null}
            </button>
          </li>
        ))}
      </ol>
      {d.apart?.length && d.per ? (
        <p {...stylex.props(s.note)}>
          Set apart:{" "}
          {d.apart
            .map((x) => `${x.name} (${fmt("rate", x.value)} per 1,000 ${d.per!.of}, ${count(x.n)} in all)`)
            .join("; ")}
          . Over 5× any other rate: likely repeat reports from one spot.
        </p>
      ) : null}
      {d.capped ? (
        <p {...stylex.props(s.note)}>
          {count(d.capped)} are tied at the Census cap of {fmt(d.unit, d.rows[0]!.value)}+ and can't be ranked against
          each other.
        </p>
      ) : null}
      {d.mix ? (
        <p {...stylex.props(s.note)}>Who lives there: census 5-year estimates, ±90% margin. Context, not a cause.</p>
      ) : null}
      <p {...stylex.props(s.note)}>
        {d.per ? `Right: per 1,000 ${d.per.of} (ACS); small places left out. ` : ""}
        {d.more ? `${count(d.more)} more outlined on the map.` : "Outlined on the map."}
      </p>
    </div>
  );
}

/** Then and now: the place's typical tract against the city's, as a slope from the baseline. */
function Delta({ d }: { d: DeltaData }) {
  const [w, setW] = useState(320);
  const H = 64;
  const lines = [
    { key: "place", label: d.city ? "here" : "", change: d.place.change, strong: true },
    ...(d.city ? [{ key: "city", label: "city", change: d.city.change, strong: false }] : []),
  ];
  const lo = Math.min(0, ...lines.map((l) => l.change)),
    hi = Math.max(0, ...lines.map((l) => l.change));
  const y = scaleLinear()
    .domain([lo, hi === lo ? lo + 1 : hi])
    .range([H - 6, 6]);
  const x0 = 4,
    x1 = Math.max(x0 + 40, w - 112);
  return (
    <div {...stylex.props(s.block)}>
      <dl {...stylex.props(s.refs)}>
        <Kv k={d.from} v={usd(d.place.before)} />
        <Kv k={d.to} v={usd(d.place.now)} sub={diff("usd", d.place.now - d.place.before)} />
        {d.city ? (
          <Kv
            k="City"
            v={pct(d.city.change)}
            sub={`${d.place.change >= d.city.change ? "+" : "−"}${Math.abs(d.place.change - d.city.change).toFixed(1)} pts here`}
          />
        ) : null}
      </dl>
      {d.series ? (
        <DeltaLine d={d} />
      ) : (
        <figure {...stylex.props(s.fig)}>
          <svg
            width="100%"
            height={H}
            role="img"
            {...stylex.props(s.svg)}
            ref={(el) => {
              if (el && Math.abs(el.clientWidth - w) > 2) setW(el.clientWidth);
            }}
            aria-label={`Typical tract ${pct(d.place.change)} from ${d.from} to ${d.to}${d.city ? `; the city ${pct(d.city.change)}` : ""}.`}
          >
            <line x1={x0} x2={x1} y1={y(0)} y2={y(0)} style={{ stroke: color.rule }} />
            {lines.map((l) => (
              <g key={l.key}>
                <line
                  x1={x0}
                  x2={x1}
                  y1={y(0)}
                  y2={y(l.change)}
                  style={{ stroke: l.strong ? color.fg : color.fg3 }}
                  strokeWidth={l.strong ? 1.5 : 1.25}
                  strokeDasharray={l.strong ? undefined : "4 3"}
                />
                <circle
                  cx={x1}
                  cy={y(l.change)}
                  r={l.strong ? 2.5 : 2}
                  style={{ fill: l.strong ? color.fg : color.fg3 }}
                />
                <text x={x1 + 8} y={y(l.change) + 4} {...stylex.props(s.slopeLabel, l.strong && s.slopeStrong)}>
                  {pct(l.change)} {l.label}
                </text>
              </g>
            ))}
          </svg>
          <figcaption {...stylex.props(s.axis)}>
            <span>{d.from}</span>
            <span>{d.to}</span>
            <span />
          </figcaption>
        </figure>
      )}
      <p {...stylex.props(s.note)}>
        {pct(d.clear * 100, 0).replace("+", "")} of its {count(d.areas)} tracts changed by more than their margin of
        error.
      </p>
    </div>
  );
}

/**
 * Year by year: the place's count as a line, the city's shape beside it (scaled to the place's
 * average, dashed), and a lasting change in level drawn as the two levels it moved between. Only
 * full years are drawn: the year counted to date is smaller and would read as a drop. Hover reads one year.
 */
function Trend({ d: all }: { d: TrendData }) {
  const [w, setW] = useState(320);
  const [hot, setHot] = useState<number | null>(null);
  const H = 92,
    pad = 6;
  const keep = all.years.map((y, i) => (y === all.partial ? -1 : i)).filter((i) => i >= 0);
  const d = {
    ...all,
    years: keep.map((i) => all.years[i]!),
    place: keep.map((i) => all.place[i]!),
    ...(all.city ? { city: keep.map((i) => all.city![i]!) } : {}),
  };
  const n = d.years.length;
  const full = d.years.map((y, i) => (y !== d.partial && d.place[i] != null ? i : -1)).filter((i) => i >= 0);
  const avg = (xs: (number | null)[]) => {
    const v = full.map((i) => xs[i]).filter((x): x is number => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
  };
  const k = d.city ? avg(d.place) / (avg(d.city) || 1) : 0;
  const city = d.city?.map((v) => (v == null ? null : v * k));
  const hi = Math.max(1, ...d.place.map((v) => v ?? 0), ...(city ?? []).map((v) => v ?? 0));
  const x = (i: number) => pad + (n > 1 ? (i / (n - 1)) * (w - 2 * pad) : 0);
  const y = scaleLinear()
    .domain([0, hi])
    .range([H - pad, pad])
    .nice();
  const line = (vs: (number | null)[] | undefined, only: number[]) => {
    let p = "",
      gap = true;
    for (const i of only) {
      const v = vs?.[i];
      if (v == null) {
        gap = true;
        continue;
      }
      p += `${gap ? "M" : "L"}${x(i).toFixed(1)} ${y(v).toFixed(1)} `;
      gap = false;
    }
    return p;
  };
  const last = full[full.length - 1]!;
  const sh = d.shift;
  const si = sh ? d.years.indexOf(sh.year) : -1;
  const unit = d.label;
  const set = (i: number | null) => setHot(i);
  return (
    <div {...stylex.props(s.block)}>
      <dl {...stylex.props(s.refs)}>
        <Kv k={String(d.from.year)} v={count(d.from.value)} />
        <Kv k={String(d.to.year)} v={count(d.to.value)} sub={pct(d.change.pct, 0)} />
        {d.cityChange != null ? <Kv k="City" v={pct(d.cityChange, 0)} /> : null}
      </dl>
      <figure {...stylex.props(s.fig)}>
        <svg
          width="100%"
          height={H}
          role="img"
          {...stylex.props(s.svg, s.scatter)}
          ref={(el) => {
            if (el && Math.abs(el.clientWidth - w) > 2) setW(el.clientWidth);
          }}
          aria-label={`${d.name}: ${unit} each year, ${d.years[0]} to ${d.years[n - 1]}. ${shiftWords(d)}`}
          onPointerMove={(e) => {
            const b = e.currentTarget.getBoundingClientRect();
            const i = Math.round(((e.clientX - b.left - pad) / Math.max(1, w - 2 * pad)) * (n - 1));
            set(i >= 0 && i < n && d.place[i] != null ? i : null);
          }}
          onPointerLeave={() => set(null)}
        >
          <line x1={pad} x2={w - pad} y1={y(0)} y2={y(0)} style={{ stroke: color.rule }} />
          {sh && si > 0 ? (
            <g>
              <line
                x1={x(si) - (x(1) - x(0)) / 2}
                x2={x(si) - (x(1) - x(0)) / 2}
                y1={pad}
                y2={H - pad}
                style={{ stroke: color.rule2 }}
                strokeDasharray="2 3"
              />
              <line
                x1={x(full[0]!)}
                x2={x(si - 1)}
                y1={y(sh.before)}
                y2={y(sh.before)}
                style={{ stroke: color.fg3 }}
                strokeWidth={1}
              />
              <line
                x1={x(si)}
                x2={x(last)}
                y1={y(sh.after)}
                y2={y(sh.after)}
                style={{ stroke: color.fg2 }}
                strokeWidth={1}
              />
            </g>
          ) : null}
          {city ? (
            <path
              d={line(city, full)}
              fill="none"
              style={{ stroke: color.fg3 }}
              strokeWidth={1}
              strokeDasharray="3 3"
            />
          ) : null}
          <path
            d={line(d.place, full)}
            fill="none"
            style={{ stroke: color.fg }}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          {[d.years.indexOf(d.from.year), d.years.indexOf(d.to.year)].map((i) => (
            <circle key={i} cx={x(i)} cy={y(d.place[i]!)} r={2.5} style={{ fill: color.fg }} />
          ))}
          {hot != null ? <line x1={x(hot)} x2={x(hot)} y1={pad} y2={H - pad} style={{ stroke: color.fg3 }} /> : null}
          {hot != null ? (
            <circle
              cx={x(hot)}
              cy={y(d.place[hot]!)}
              r={3.5}
              style={{ fill: color.fg, stroke: color.panel }}
              strokeWidth={1.5}
            />
          ) : null}
        </svg>
        <figcaption {...stylex.props(s.axis)}>
          <span>{d.years[0]}</span>
          <span {...stylex.props(s.axisMid)}>
            {city ? "Line: here · dashed: the city, scaled to match" : `${unit}, each year`}
          </span>
          <span>{d.years[n - 1]}</span>
        </figcaption>
      </figure>
      <p {...stylex.props(s.readout, s.readoutShort)}>
        {hot != null ? (
          <>
            <b {...stylex.props(s.v)}>{d.years[hot]}</b> · <b {...stylex.props(s.v)}>{count(d.place[hot]!)}</b> {unit}
            {d.city?.[hot] != null ? <> · city {count(d.city[hot]!)}</> : null}
          </>
        ) : (
          <>
            {d.change.clear
              ? `The change since ${d.from.year} is larger than chance alone gives.`
              : `The change since ${d.from.year} is within what chance alone gives.`}
          </>
        )}
      </p>
      <p {...stylex.props(s.note)}>{shiftWords(d)}</p>
    </div>
  );
}

/**
 * The typical tract here (solid) and in the city (dashed) every survey year, with the two ends of the
 * asked change marked and the years between them on a faint band. Hover reads one year.
 */
function DeltaLine({ d }: { d: DeltaData }) {
  const se = d.series!;
  const [w, setW] = useState(320);
  const [hot, setHot] = useState<number | null>(null);
  const H = 84,
    pad = 6,
    right = 56;
  const n = se.years.length;
  const vals = [...se.place, ...se.city].filter((v): v is number => v != null);
  const y = scaleLinear()
    .domain([Math.min(...vals), Math.max(...vals)])
    .range([H - pad, pad])
    .nice();
  const x = (i: number) => pad + (n > 1 ? (i / (n - 1)) * (w - pad - right) : 0);
  const path = (vs: (number | null)[]) => {
    let p = "",
      gap = true;
    vs.forEach((v, i) => {
      if (v == null) {
        gap = true;
        return;
      }
      p += `${gap ? "M" : "L"}${x(i).toFixed(1)} ${y(v).toFixed(1)} `;
      gap = false;
    });
    return p;
  };
  const fi = se.years.indexOf(se.from),
    ti = se.years.indexOf(se.to);
  const lastOf = (vs: (number | null)[]) => {
    for (let i = vs.length - 1; i >= 0; i--) if (vs[i] != null) return i;
    return -1;
  };
  const lp = lastOf(se.place),
    lc = lastOf(se.city);
  // The two end labels never overlap: when the lines end close together, they part 12 px.
  const ly = { here: lp >= 0 ? y(se.place[lp]!) : 0, city: lc >= 0 ? y(se.city[lc]!) : 0 };
  if (lp >= 0 && lc >= 0 && Math.abs(ly.here - ly.city) < 12) {
    const mid = (ly.here + ly.city) / 2,
      up = ly.here <= ly.city ? -6 : 6;
    ly.here = mid + up;
    ly.city = mid - up;
  }
  return (
    <figure {...stylex.props(s.fig)}>
      <svg
        width="100%"
        height={H}
        role="img"
        {...stylex.props(s.svg, s.scatter)}
        ref={(el) => {
          if (el && Math.abs(el.clientWidth - w) > 2) setW(el.clientWidth);
        }}
        aria-label={`Typical tract each survey year, ${d.place.name} against the city: ${pct(d.place.change)} from ${d.from} to ${d.to}${d.city ? `; the city ${pct(d.city.change)}` : ""}.`}
        onPointerMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          const i = Math.round(((e.clientX - b.left - pad) / Math.max(1, w - pad - right)) * (n - 1));
          setHot(i >= 0 && i < n && se.place[i] != null ? i : null);
        }}
        onPointerLeave={() => setHot(null)}
      >
        {fi >= 0 && ti > fi ? (
          <rect
            x={x(fi)}
            width={x(ti) - x(fi)}
            y={pad}
            height={H - 2 * pad}
            style={{ fill: color.rule }}
            fillOpacity={0.5}
          />
        ) : null}
        <path d={path(se.city)} fill="none" style={{ stroke: color.fg3 }} strokeWidth={1.25} strokeDasharray="4 3" />
        <path d={path(se.place)} fill="none" style={{ stroke: color.fg }} strokeWidth={1.5} strokeLinejoin="round" />
        {[fi, ti]
          .filter((i) => i >= 0 && se.place[i] != null)
          .map((i) => (
            <circle key={i} cx={x(i)} cy={y(se.place[i]!)} r={2.5} style={{ fill: color.fg }} />
          ))}
        {lp >= 0 ? (
          <text x={x(n - 1) + 8} y={ly.here + 4} {...stylex.props(s.slopeLabel, s.slopeStrong)}>
            here
          </text>
        ) : null}
        {lc >= 0 ? (
          <text x={x(n - 1) + 8} y={ly.city + 4} {...stylex.props(s.slopeLabel)}>
            city
          </text>
        ) : null}
        {hot != null ? <line x1={x(hot)} x2={x(hot)} y1={pad} y2={H - pad} style={{ stroke: color.fg3 }} /> : null}
      </svg>
      <figcaption {...stylex.props(s.axis)}>
        {hot != null ? (
          <span>
            <b {...stylex.props(s.v)}>{se.years[hot]}</b> · here {usd(se.place[hot]!)}
            {se.city[hot] != null ? ` · city ${usd(se.city[hot]!)}` : ""}
          </span>
        ) : (
          <>
            <span>{se.years[0]}</span>
            <span {...stylex.props(s.axisMid)}>
              Band: {d.from} to {d.to}
            </span>
            <span>{se.years[n - 1]}</span>
          </>
        )}
      </figcaption>
    </figure>
  );
}

/** Places side by side in the order asked: hover finds one on the map, click selects it. */
function Compare({
  d,
  onHover,
  onPick,
}: {
  d: CompareData;
  onHover: (id: string | null) => void;
  onPick: (id: string) => void;
}) {
  const max = Math.max(...d.rows.map((x) => Math.abs(x.value)), 1e-9);
  const top = Math.max(...d.rows.map((x) => x.value));
  return (
    <div {...stylex.props(s.block)}>
      {d.city != null ? (
        <dl {...stylex.props(s.refs)}>
          <Kv k={d.unit === "count" ? "City total" : "City, typical tract"} v={fmt(d.unit, d.city)} />
        </dl>
      ) : null}
      <ul {...stylex.props(s.rows)}>
        {d.rows.map((x) => (
          <li key={x.id}>
            <button
              type="button"
              onPointerEnter={() => onHover(x.id)}
              onPointerLeave={() => onHover(null)}
              onFocus={() => onHover(x.id)}
              onBlur={() => onHover(null)}
              onClick={() => onPick(x.id)}
              {...stylex.props(s.row, s.rowFlush)}
            >
              <span {...stylex.props(s.who)}>
                <span {...stylex.props(s.name, x.value === top && s.first)}>{x.name}</span>
                {x.n > 1 ? (
                  <span {...stylex.props(s.whoSub)}>
                    {count(x.n)} {d.areaWord}
                  </span>
                ) : null}
              </span>
              <span {...stylex.props(s.val, x.value === top && s.first)}>{fmt(d.unit, x.value)}</span>
              <span {...stylex.props(s.track, s.trackFlush)} aria-hidden="true">
                <i
                  {...stylex.props(s.bar, x.value === top && s.barFirst)}
                  style={{ inlineSize: `${(Math.abs(x.value) / max) * 100}%` }}
                />
              </span>
            </button>
          </li>
        ))}
      </ul>
      {d.missing?.length ? <p {...stylex.props(s.note)}>{missingWords(d)}</p> : null}
      {gapWords(d) ? <p {...stylex.props(s.note)}>{gapWords(d)}</p> : null}
    </div>
  );
}

/** A place with no estimate is said by name, with where to look instead (QA-168). */
function missingWords(d: CompareData): string {
  const who = d.missing!.join(" and ");
  if (d.unit === "count") return `No records counted for ${who}.`;
  return `No census median rent for ${who} (too few samples, or above the cap). Recent-mover rent by district is below.`;
}

function Split({ d }: { d: SplitData }) {
  const max = Math.max(...d.groups.map((g) => Math.abs(g.value)), 1e-9);
  const [a, b] = d.groups;
  return (
    <div {...stylex.props(s.block)}>
      <ul {...stylex.props(s.rows)}>
        {d.groups.map((g, i) => (
          <li key={g.label} {...stylex.props(s.row, s.rowStatic)}>
            <span {...stylex.props(s.n)} />
            <span {...stylex.props(s.who)}>
              <span {...stylex.props(s.name, i === 0 && s.first)}>{g.label}</span>
              <span {...stylex.props(s.whoSub)}>{count(g.n)} tracts</span>
            </span>
            <span {...stylex.props(s.val, i === 0 && s.first)}>{fmt(d.unit, g.value)}</span>
            <span {...stylex.props(s.track)} aria-hidden="true">
              <i
                {...stylex.props(s.bar, i === 0 && s.barFirst)}
                style={{ inlineSize: `${(Math.abs(g.value) / max) * 100}%` }}
              />
            </span>
          </li>
        ))}
      </ul>
      {a && b ? (
        <p {...stylex.props(s.note)}>
          The typical tract {a.label.replace(/^\w/, (c) => c.toLowerCase())} is{" "}
          {diff(d.unit, a.value - b.value)
            .replace(/^\+/, "")
            .replace(/^−/, "")}{" "}
          {a.value >= b.value ? "higher" : "lower"} than {b.label.replace(/^\w/, (c) => c.toLowerCase())}.
        </p>
      ) : null}
    </div>
  );
}

const AREA: Record<ScatterData["level"], [string, string]> = {
  tract: ["tract", "tracts"],
  nta: ["neighborhood", "neighborhoods"],
  zip: ["ZIP code", "ZIP codes"],
};

/**
 * Two measures area by area, each placed by its rank (so a few extreme areas don't flatten the
 * rest), which is what the rank correlation measures. Hover finds the nearest area on the map.
 */
function Scatter({
  d,
  onHover,
  onPick,
}: {
  d: ScatterData;
  onHover: (id: string | null) => void;
  onPick: (id: string) => void;
}) {
  const [w, setW] = useState(320);
  const [hot, setHot] = useState<ScatterData["points"][number] | null>(null);
  const H = 132,
    pad = 6;
  const x = (v: number) => pad + v * (w - 2 * pad),
    y = (v: number) => H - pad - v * (H - 2 * pad);
  const near = (px: number, py: number) => {
    let best = d.points[0]!,
      e = Infinity;
    for (const p of d.points) {
      const q = (x(p.x) - px) ** 2 + (y(p.y) - py) ** 2;
      if (q < e) {
        e = q;
        best = p;
      }
    }
    return e < 144 ? best : null;
  };
  const [one, many] = AREA[d.level];
  const link =
    d.rho == null
      ? "Too few areas to measure a link"
      : `${corrWords(d.rho).replace(/^\w/, (c) => c.toUpperCase())} rank correlation`;
  const set = (p: typeof hot) => {
    setHot(p);
    onHover(p?.id ?? null);
  };
  const ci = d.rho == null ? undefined : rhoInterval(d.rho, d.points.length);
  const off = offPattern(d.points, 2);
  return (
    <div {...stylex.props(s.block)}>
      <figure {...stylex.props(s.fig)}>
        <svg
          width="100%"
          height={H}
          role="img"
          {...stylex.props(s.svg, s.scatter)}
          ref={(el) => {
            if (el && Math.abs(el.clientWidth - w) > 2) setW(el.clientWidth);
          }}
          aria-label={`${count(d.points.length)} ${many}: ${d.yLabel} against ${d.xLabel}. ${link}.`}
          onPointerMove={(e) => {
            const b = e.currentTarget.getBoundingClientRect();
            set(near(e.clientX - b.left, e.clientY - b.top));
          }}
          onPointerLeave={() => set(null)}
          onClick={() => hot && onPick(hot.id)}
        >
          <rect
            x={pad}
            y={pad}
            width={Math.max(0, w - 2 * pad)}
            height={H - 2 * pad}
            style={{ fill: "none", stroke: color.rule }}
          />
          <line x1={x(0.5)} x2={x(0.5)} y1={pad} y2={H - pad} style={{ stroke: color.rule }} />
          <line x1={pad} x2={w - pad} y1={y(0.5)} y2={y(0.5)} style={{ stroke: color.rule }} />
          {d.points.map((p) => (
            <circle key={p.id} cx={x(p.x)} cy={y(p.y)} r={1.6} style={{ fill: color.fg2 }} opacity={0.45} />
          ))}
          {hot ? (
            <circle
              cx={x(hot.x)}
              cy={y(hot.y)}
              r={3.5}
              style={{ fill: color.fg, stroke: color.panel }}
              strokeWidth={1.5}
            />
          ) : null}
        </svg>
        <figcaption {...stylex.props(s.axis)}>
          <span>← lower</span>
          <span {...stylex.props(s.axisMid)}>{d.xLabel}, by rank</span>
          <span>higher →</span>
        </figcaption>
      </figure>
      <p {...stylex.props(s.readout)}>
        {hot ? (
          <>
            <span {...stylex.props(s.name, s.first)}>{hot.name}</span> ·{" "}
            <b {...stylex.props(s.v)}>{fmt(d.yUnit, hot.a)}</b> {d.yLabel} ·{" "}
            <b {...stylex.props(s.v)}>{fmt(d.xUnit, hot.b)}</b> {d.xLabel}
          </>
        ) : (
          <>
            Up: higher {d.yLabel}. Right: higher {d.xLabel}. One dot per {one}.
          </>
        )}
      </p>
      <p {...stylex.props(s.note)}>
        {link} across {count(d.points.length)} {many}
        {ci
          ? ` (95% interval ${ci[0].toFixed(2)} to ${ci[1].toFixed(2)}${ci[0] < 0 && ci[1] > 0 ? ", which includes no link at all" : ""})`
          : ""}
        .
        {d.rho != null && Math.abs(d.rho) >= 0.1 ? " That says they move together, not that one causes the other." : ""}
      </p>
      {off.upLeft.length || off.downRight.length ? (
        <p {...stylex.props(s.note)}>
          Off the pattern:{" "}
          {[
            [off.upLeft, `high ${d.yLabel}, low ${d.xLabel}`],
            [off.downRight, `low ${d.yLabel}, high ${d.xLabel}`],
          ]
            .filter(([ps]) => (ps as typeof d.points).length)
            .map(([ps, what], k) => (
              <span key={k}>
                {k ? "; " : ""}
                {(ps as typeof d.points).map((p, i) => (
                  <span key={p.id}>
                    {i ? ", " : ""}
                    <button
                      type="button"
                      {...stylex.props(s.pick)}
                      onClick={() => onPick(p.id)}
                      onPointerEnter={() => onHover(p.id)}
                      onPointerLeave={() => onHover(null)}
                    >
                      {p.name}
                    </button>
                  </span>
                ))}{" "}
                ({what as string})
              </span>
            ))}
          .
        </p>
      ) : null}
    </div>
  );
}

/** One part of the answer entering after the one before it (opacity and 4 px; opacity only under reduced motion). */
export function Enter({ i, children }: { i: number; children: ReactNode }) {
  return (
    <div {...stylex.props(s.enter)} style={{ animationDelay: `calc(${motion.stagger} * ${i})` }}>
      {children}
    </div>
  );
}

const fadeIn = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });
const rise = stylex.keyframes({
  from: { opacity: 0, transform: "translateY(4px)" },
  to: { opacity: 1, transform: "none" },
});

const s = stylex.create({
  enter: {
    animationName: { default: rise, "@media (prefers-reduced-motion: reduce)": fadeIn },
    animationDuration: motion.fade,
    animationTimingFunction: motion.easeOut,
    animationFillMode: "both",
  },
  block: { marginBottom: "10px" },
  skel: { display: "grid", gap: "8px", paddingBlock: "6px", marginBottom: "10px", minHeight: "54px" },
  skelLine: { display: "block", height: "1px", backgroundColor: color.rule2, inlineSize: "100%" },
  skelShort: { inlineSize: "62%" },
  refs: { margin: "0 0 8px", display: "flex", flexWrap: "wrap", columnGap: "20px", rowGap: "6px" },
  kv: { display: "grid", gap: "1px" },
  k: { fontSize: t.sm, color: color.fg3 },
  v: { margin: 0, fontSize: t.md, color: color.fg, fontVariantNumeric: "tabular-nums", fontWeight: t.w500 },
  sub: { fontWeight: t.w400, color: color.fg3 },
  fig: { margin: 0 },
  svg: { display: "block", overflow: "visible" },
  axis: {
    display: "flex",
    justifyContent: "space-between",
    gap: "8px",
    fontSize: t.xs,
    color: color.fg3,
    fontVariantNumeric: "tabular-nums",
    marginTop: "2px",
  },
  axisMid: { textAlign: "center", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  rows: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
  pick: {
    font: "inherit",
    color: color.fg2,
    backgroundColor: "transparent",
    borderWidth: 0,
    padding: 0,
    cursor: "pointer",
    textDecorationLine: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "2px",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  row: {
    display: "grid",
    gridTemplateColumns: "16px minmax(0,1fr) auto",
    gridTemplateRows: "auto auto",
    columnGap: "8px",
    alignItems: "baseline",
    width: "100%",
    borderWidth: 0,
    borderTop: `1px solid ${color.rule}`,
    backgroundColor: { default: "transparent", ":hover": color.raise },
    textAlign: "left",
    cursor: "pointer",
    paddingBlock: "7px 6px",
    paddingInline: "2px",
    minHeight: layout.hit,
    color: color.fg2,
    transitionProperty: "background-color",
    transitionDuration: motion.press,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  rowFlush: { gridTemplateColumns: "minmax(0,1fr) auto" },
  trackFlush: { gridColumn: "1 / 3" },
  rowStatic: { cursor: "default", backgroundColor: "transparent" },
  n: { fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  who: { display: "flex", alignItems: "baseline", gap: "6px", minWidth: 0 },
  name: { fontSize: t.md, color: color.fg2, whiteSpace: "nowrap" },
  whoSub: { fontSize: t.sm, color: color.fg3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  mix: { gridColumn: "2 / -1", fontSize: t.sm, color: color.fg3, textAlign: "start", whiteSpace: "normal" },
  first: { color: color.fg, fontWeight: t.w500 },
  val: { fontSize: t.md, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  track: { gridColumn: "2 / 4", display: "block", height: "2px", marginTop: "5px", backgroundColor: color.rule },
  bar: { display: "block", height: "100%", backgroundColor: color.fg3 },
  barFirst: { backgroundColor: color.fg },
  note: { margin: "6px 0 0", fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  scatter: { cursor: "crosshair", touchAction: "none" },
  readoutShort: { minHeight: "1.45em" },
  readout: {
    margin: "4px 0 0",
    minHeight: "2.9em",
    fontSize: t.sm,
    lineHeight: t.lh,
    color: color.fg3,
    fontVariantNumeric: "tabular-nums",
  },
  slopeLabel: { fontSize: t.sm, fill: color.fg3, fontVariantNumeric: "tabular-nums" },
  slopeStrong: { fill: color.fg, fontWeight: t.w500 },
});
