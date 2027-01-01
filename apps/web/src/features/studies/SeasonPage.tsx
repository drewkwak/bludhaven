// /s/{slug} for a seasonal study: the gap as the display figure, the claim in a sentence, the year as a
// curve against its own trend, then the splits, the catch (fewer listings), the neighborhoods, how sure,
// what it does not show, and how. Same frame and type as the event study.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { Share } from "../share/Share";
import type { SeasonStudy } from "./season.server";
import { s, Top } from "./ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const pct = (v: number, d = 1) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}%`;
const argmin = (a: number[]) => a.reduce((b, v, i) => (v < a[b]! ? i : b), 0);
const argmax = (a: number[]) => a.reduce((b, v, i) => (v > a[b]! ? i : b), 0);

const W = 1100,
  H = 300,
  PAD = 24;

/** Rent against its trend by calendar month: the long run solid, recent years dashed, zero is the trend. */
export function SeasonChart({ rent }: { rent: SeasonStudy["rent"] }) {
  const { long, recent } = rent;
  const lim = Math.ceil(Math.max(...long.map(Math.abs), ...recent.map(Math.abs)));
  const X = (i: number) => PAD + (i * (W - 2 * PAD)) / 11;
  const Y = (v: number) => H / 2 - (v / lim) * (H / 2 - 16);
  const path = (a: number[]) => a.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(" ");
  const lo = argmin(long),
    hi = argmax(long);
  const grid: number[] = [];
  for (let v = -lim + 1; v < lim; v++) if (v !== 0 && v % 2 === 0) grid.push(v);
  return (
    <svg
      viewBox={`0 -10 ${W} ${H + 40}`}
      width="100%"
      role="img"
      {...stylex.props(s.svg)}
      aria-label={`Asking rent against its trend by month. From ${rent.longLabel}, lowest in ${MONTH_NAMES[lo]} at ${pct(long[lo]!)} and highest in ${MONTH_NAMES[hi]} at ${pct(long[hi]!)}. From ${rent.recentLabel}, lowest in ${MONTH_NAMES[argmin(recent)]} at ${pct(recent[argmin(recent)]!)} and highest in ${MONTH_NAMES[argmax(recent)]} at ${pct(recent[argmax(recent)]!)}.`}
    >
      {grid.map((v) => (
        <g key={v}>
          <line x1={0} x2={W} y1={Y(v)} y2={Y(v)} stroke={color.rule} />
          <text x={0} y={Y(v) - 8} fill={color.fg3} {...stylex.props(s.tick)}>
            {pct(v, 0)}
          </text>
        </g>
      ))}
      <line x1={0} x2={W} y1={Y(0)} y2={Y(0)} stroke={color.rule2} />
      <text x={0} y={Y(0) - 8} fill={color.fg3} {...stylex.props(s.tick)}>
        The year's trend
      </text>
      <path d={path(recent)} fill="none" stroke={color.fg3} strokeWidth={1.5} strokeDasharray="3 4" />
      <path d={path(long)} fill="none" stroke={color.fg} strokeWidth={2} {...stylex.props(s.rise)} />
      {long.map((v, i) => (
        <circle key={i} cx={X(i)} cy={Y(v)} r={i === lo || i === hi ? 5 : 3} fill={i === lo ? color.ice : color.fg} />
      ))}
      <text x={X(lo)} y={Y(long[lo]!) + 26} textAnchor="middle" fill={color.ice} {...stylex.props(s.note, s.strong)}>
        Cheapest {pct(long[lo]!)}
      </text>
      <text x={X(hi)} y={Y(long[hi]!) - 16} textAnchor="middle" fill={color.fg} {...stylex.props(s.note, s.strong)}>
        Priciest {pct(long[hi]!)}
      </text>
      <text x={W - 4} y={Y(long[11]!) - 14} textAnchor="end" fill={color.fg} {...stylex.props(s.note)}>
        {rent.longLabel}
      </text>
      <text x={W - 4} y={Y(recent[11]!) + 22} textAnchor="end" fill={color.fg3} {...stylex.props(s.note)}>
        {rent.recentLabel}
      </text>
      {MONTHS.map((m, i) => (
        <text key={m} x={X(i)} y={H + 22} textAnchor="middle" fill={color.fg3} {...stylex.props(s.tick)}>
          {m}
        </text>
      ))}
    </svg>
  );
}

/** Twelve small bars, one a month; `zero` draws them from a middle line for values against a trend. */
function MonthBars({
  values,
  zero,
  label,
  fmt,
}: {
  values: number[];
  zero: boolean;
  label: string;
  fmt: (v: number) => string;
}) {
  const BW = 560,
    BH = 120,
    gap = 8;
  const w = (BW - gap * 11) / 12;
  const max = Math.max(...values.map(Math.abs));
  const base = zero ? BH / 2 : BH;
  const scale = (zero ? BH / 2 - 4 : BH - 4) / max;
  return (
    <svg
      viewBox={`0 0 ${BW} ${BH + 24}`}
      width="100%"
      role="img"
      {...stylex.props(s.svg)}
      aria-label={`${label}: ${values.map((v, i) => `${MONTH_NAMES[i]} ${fmt(v)}`).join(", ")}`}
    >
      {values.map((v, i) => {
        const h = Math.abs(v) * scale;
        const y = zero && v < 0 ? base : base - h;
        const top = v === Math.max(...values);
        return (
          <g key={i}>
            <rect x={i * (w + gap)} y={y} width={w} height={Math.max(h, 1)} fill={top ? color.fg : color.fg3} />
            <text x={i * (w + gap) + w / 2} y={BH + 18} textAnchor="middle" fill={color.fg3} {...stylex.props(s.tick)}>
              {MONTHS[i]![0]}
            </text>
          </g>
        );
      })}
      {zero ? <line x1={0} x2={BW} y1={base} y2={base} stroke={color.rule2} /> : null}
    </svg>
  );
}

export function SeasonPage({ st }: { st: SeasonStudy }) {
  const top = Math.max(...st.splits.flatMap((g) => g.rows.map((r) => r.gap)));
  const far = Math.max(...st.places.rows.map((r) => Math.abs(r.gap)));
  return (
    <div data-scroll="page" {...stylex.props(s.page, part.docPage)}>
      <Top crumb="Cheapest month to rent" />
      <main {...stylex.props(part.doc, s.wide)}>
        {st.approved ? null : (
          <p role="note" {...stylex.props(s.draft)}>
            Draft for review. Not listed or indexed until it is approved.
          </p>
        )}
        <section {...stylex.props(s.hero)}>
          <div {...stylex.props(s.heroL)}>
            <p {...stylex.props(s.label)}>{st.kicker}</p>
            <p {...stylex.props(s.display)} aria-hidden="true">
              {st.figure}
              <span {...stylex.props(s.x)}>%</span>
            </p>
          </div>
          <div {...stylex.props(s.heroR)}>
            <h1 {...stylex.props(s.claim)}>{st.title}</h1>
            <p {...stylex.props(s.lede)}>{st.lede}</p>
          </div>
        </section>
        <figure {...stylex.props(s.fig)}>
          <div {...stylex.props(s.scroll)}>
            <div {...stylex.props(s.chart)}>
              <SeasonChart rent={st.rent} />
            </div>
          </div>
          <figcaption {...stylex.props(s.cap)}>{st.caption}</figcaption>
        </figure>
        <section {...stylex.props(s.block)}>
          <h2 {...stylex.props(s.label)}>It shows up year after year</h2>
          <div {...stylex.props(s.cuts)}>
            {st.facts.map((c) => (
              <div key={c.label} {...stylex.props(s.cut)}>
                <p {...stylex.props(s.small2)}>{c.label}</p>
                <p {...stylex.props(s.big)}>{c.range}</p>
                <p {...stylex.props(s.small3)}>{c.note}</p>
              </div>
            ))}
          </div>
        </section>
        {st.splits.map((g) => (
          <section key={g.title} {...stylex.props(s.split)}>
            <div {...stylex.props(s.side)}>
              <h2 {...stylex.props(s.label)}>{g.title}</h2>
              <p {...stylex.props(s.body)}>{g.body}</p>
            </div>
            <ol {...stylex.props(s.main8, s.list)}>
              {g.rows.map((r) => (
                <li key={r.label} {...stylex.props(s.bar)}>
                  <span>
                    {r.label} <span {...stylex.props(s.dim)}>· {r.note}</span>
                  </span>
                  <span aria-hidden="true" {...stylex.props(s.track)}>
                    <span {...stylex.props(s.fill)} style={{ width: `${(r.gap / top) * 100}%` }} />
                  </span>
                  <span {...stylex.props(s.num)}>{r.gap.toFixed(1)}%</span>
                </li>
              ))}
            </ol>
          </section>
        ))}
        <section {...stylex.props(s.split)}>
          <div {...stylex.props(s.side)}>
            <h2 {...stylex.props(s.label)}>{st.tradeoff.title}</h2>
            <p {...stylex.props(s.body)}>{st.tradeoff.body}</p>
          </div>
          <div {...stylex.props(s.main8, x.pair)}>
            <figure {...stylex.props(x.small)}>
              <figcaption {...stylex.props(s.small2)}>Apartments listed, against the trend</figcaption>
              <MonthBars values={st.listings} zero label="Apartments listed against the trend" fmt={(v) => pct(v, 0)} />
            </figure>
            <figure {...stylex.props(x.small)}>
              <figcaption {...stylex.props(s.small2)}>Listings with a price cut</figcaption>
              <MonthBars
                values={st.cuts}
                zero={false}
                label="Share of listings with a price cut"
                fmt={(v) => `${v.toFixed(0)}%`}
              />
            </figure>
          </div>
        </section>
        <section {...stylex.props(s.split)}>
          <div {...stylex.props(s.side)}>
            <h2 {...stylex.props(s.label)}>{st.places.title}</h2>
            <p {...stylex.props(s.body)}>{st.places.body}</p>
          </div>
          <ol {...stylex.props(s.main8, s.list)}>
            <li aria-hidden="true" {...stylex.props(x.place, x.head)}>
              <span>Neighborhood</span>
              <span {...stylex.props(x.ends)}>
                <span>← Winter cheaper</span>
                <span>Summer cheaper →</span>
              </span>
              <span {...stylex.props(s.num)}>Gap</span>
              <span {...stylex.props(s.num)}>Winters</span>
            </li>
            {st.places.rows.map((r) => {
              const w = (Math.abs(r.gap) / far) * 50;
              return (
                <li key={r.name} {...stylex.props(x.place, r.gap >= 0 && s.dim)}>
                  <span>
                    {r.name} <span {...stylex.props(s.dim)}>· {r.boro}</span>
                  </span>
                  <span aria-hidden="true" {...stylex.props(x.axis)}>
                    <span
                      {...stylex.props(x.mark, r.gap >= 0 && s.fillDim)}
                      style={r.gap < 0 ? { right: "50%", width: `${w}%` } : { left: "50%", width: `${w}%` }}
                    />
                  </span>
                  <span {...stylex.props(s.num)}>{pct(r.gap)}</span>
                  <span {...stylex.props(s.num, s.dim)}>
                    {r.won} of {r.years}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
        <section {...stylex.props(s.cols)}>
          <div {...stylex.props(s.col)}>
            <h2 {...stylex.props(s.label)}>How sure</h2>
            <p {...stylex.props(s.body)}>{st.sure}</p>
          </div>
          <div {...stylex.props(s.col)}>
            <h2 {...stylex.props(s.label)}>What this does not show</h2>
            <p {...stylex.props(s.body)}>{st.notShown}</p>
          </div>
          <div {...stylex.props(s.col)}>
            <h2 {...stylex.props(s.label)}>Next</h2>
            <a href="#method" {...stylex.props(s.primary)}>
              Read the method
            </a>
            <Share title={st.title} text={st.lede} />
          </div>
        </section>
        <section id="method" {...stylex.props(s.split)}>
          <div {...stylex.props(s.side)}>
            <h2 {...stylex.props(s.label)}>Method</h2>
          </div>
          <div {...stylex.props(s.main8, s.stack)}>
            {st.method.map((m) => (
              <p key={m.slice(0, 24)} {...stylex.props(s.body)}>
                {m}
              </p>
            ))}
            {st.sources.map((d) => (
              <p key={d.name} {...stylex.props(s.small3)}>
                <span {...stylex.props(s.strong)}>{d.name}.</span> {d.note}
              </p>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

const x = stylex.create({
  pair: {
    display: "grid",
    gridTemplateColumns: { default: "repeat(2, minmax(0,1fr))", [media.phone]: "1fr" },
    gap: "32px",
  },
  small: { margin: 0, display: "flex", flexDirection: "column", gap: "12px" },
  place: {
    display: "grid",
    gridTemplateColumns: { default: "260px minmax(0,1fr) 64px 72px", [media.phone]: "minmax(0,1fr) 64px 72px" },
    gap: "16px",
    alignItems: "center",
    minHeight: "36px",
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule,
    fontSize: t.sm,
  },
  axis: {
    display: { default: "block", [media.phone]: "none" },
    position: "relative",
    height: "8px",
    borderLeft: "none",
    backgroundImage: `linear-gradient(${color.rule2}, ${color.rule2})`,
    backgroundSize: "1px 100%",
    backgroundPosition: "center",
    backgroundRepeat: "no-repeat",
  },
  head: { color: color.fg3, fontSize: t.xs, minHeight: "28px" },
  ends: { display: { default: "flex", [media.phone]: "none" }, justifyContent: "space-between" },
  mark: { position: "absolute", top: 0, bottom: 0, display: "block", backgroundColor: color.fg },
});
