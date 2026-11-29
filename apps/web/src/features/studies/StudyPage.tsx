// /s/{slug}: a study (design direction A, "the month it sells"): the ratio as the display figure,
// the claim in a sentence, the event-time chart at full width with its notes on it, then the cuts it
// holds on, what follows the event across other records, how sure, what it does not show, and how.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { Share } from "../findings/Share";
import type { Cut, Study } from "./data.server";

const W = 1100,
  H = 300,
  TOP = 20;
const times = (v: number) => `×${v >= 10 ? v.toFixed(0) : v.toFixed(1)}`;

/** Monthly rate per 1,000 buildings from a year before the event to a year after, both groups. */
export function EventChart({
  st,
}: {
  st: Pick<Study, "months" | "eventLabel" | "peakNote" | "soldLabel" | "controlLabel">;
}) {
  const { sold, control } = st.months;
  const n = sold.length,
    mid = (n - 1) / 2;
  const max = Math.ceil(Math.max(...sold, ...control) / 10) * 10 || 10;
  const X = (i: number) => (i * W) / (n - 1);
  const Y = (v: number) => H - (v / max) * (H - TOP);
  const path = (a: number[]) => a.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(" ");
  const peak = sold.reduce((b, v, i) => (v > sold[b]! ? i : b), 0);
  const grid = [];
  for (let v = 10; v < max; v += 10) grid.push(v);
  return (
    <svg
      viewBox={`0 -10 ${W} ${H + 40}`}
      width="100%"
      role="img"
      {...stylex.props(s.svg)}
      aria-label={`${st.soldLabel} and ${st.controlLabel.toLowerCase()}, per 1,000 buildings each month from a year before to a year after. ${st.soldLabel} go from about ${sold[mid - 1]!.toFixed(0)} the month before to ${sold[peak]!.toFixed(0)} at the peak; the others stay near ${control[mid]!.toFixed(0)}.`}
    >
      {grid.map((v, i) => (
        <g key={v}>
          <line x1={0} x2={W} y1={Y(v)} y2={Y(v)} stroke={color.rule} />
          <text x={0} y={Y(v) - 8} fill={color.fg3} {...stylex.props(s.tick)}>
            {i === grid.length - 1 ? `${v} a month per 1,000 buildings` : v}
          </text>
        </g>
      ))}
      <path d={`${path(sold)} L${W} ${H} L0 ${H} Z`} fill={color.fg} fillOpacity={0.06} {...stylex.props(s.rise)} />
      <path d={path(control)} fill="none" stroke={color.fg3} strokeWidth={1.5} strokeDasharray="3 4" />
      <path d={path(sold)} fill="none" stroke={color.fg} strokeWidth={2} {...stylex.props(s.rise)} />
      <line x1={X(mid)} x2={X(mid)} y1={-10} y2={H} stroke={color.ice} />
      <text x={X(mid) + 10} y={4} fill={color.ice} {...stylex.props(s.note, s.strong)}>
        {st.eventLabel}
      </text>
      <text x={X(peak) + 10} y={Y(sold[peak]!) - 6} fill={color.fg2} {...stylex.props(s.note)}>
        {st.peakNote}
      </text>
      <text
        x={W - 4}
        y={Y(Math.max(...sold.slice(-3))) - 14}
        textAnchor="end"
        fill={color.fg}
        {...stylex.props(s.note)}
      >
        {st.soldLabel}
      </text>
      <text x={W - 4} y={Y(control.at(-1)!) + 20} textAnchor="end" fill={color.fg3} {...stylex.props(s.note)}>
        {st.controlLabel}
      </text>
      <line x1={0} x2={W} y1={H + 0.5} y2={H + 0.5} stroke={color.rule2} />
      <text x={0} y={H + 22} fill={color.fg3} {...stylex.props(s.tick)}>
        A year before
      </text>
      <text x={X(mid)} y={H + 22} textAnchor="middle" fill={color.fg3} {...stylex.props(s.tick)}>
        Month of the sale
      </text>
      <text x={W} y={H + 22} textAnchor="end" fill={color.fg3} {...stylex.props(s.tick)}>
        A year after
      </text>
    </svg>
  );
}

/** Year after over year before on a doubling scale: bright dot for the treated group, ring for the comparison. */
function Chain({ rows }: { rows: Cut[] }) {
  const CW = 700,
    L = 220,
    PER = 100,
    RH = 44;
  const x = (v: number) => L + PER * Math.log2(v);
  const h = rows.length * RH;
  return (
    <svg
      viewBox={`0 0 ${CW} ${h + 24}`}
      width="100%"
      role="img"
      {...stylex.props(s.svg)}
      aria-label={rows
        .map((r) => `${r.label}: ${times(r.sold)}${r.control ? ` against ${times(r.control)}` : ""}`)
        .join("; ")}
    >
      <line x1={L} x2={L} y1={0} y2={h} stroke={color.rule2} />
      {[1, 2, 4].map((v) => (
        <text key={v} x={x(v)} y={h + 18} textAnchor="middle" fill={color.fg3} {...stylex.props(s.tick)}>
          ×{v}
        </text>
      ))}
      {rows.map((r, i) => {
        const y = i * RH + 20,
          big = r.sold >= 1.5,
          ink = big ? color.fg : color.fg3;
        return (
          <g key={r.label}>
            <text x={0} y={y + 4} fill={ink} {...stylex.props(s.row)}>
              {r.label}
            </text>
            {r.control ? (
              <circle cx={x(r.control)} cy={y} r={5} fill="none" stroke={color.fg3} strokeWidth={1.5} />
            ) : null}
            <circle cx={x(r.sold)} cy={y} r={6} fill={ink} />
            <text
              x={Math.max(x(r.sold), r.control ? x(r.control) : 0) + 13}
              y={y + 4}
              fill={ink}
              {...stylex.props(s.row)}
            >
              {times(r.sold)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function StudyPage({ st }: { st: Study | null }) {
  if (!st) {
    return (
      <div {...stylex.props(s.page)}>
        <Top crumb="Not found" />
        <main {...stylex.props(s.wide)}>
          <h1 {...stylex.props(s.claim)}>No such study</h1>
          <p {...stylex.props(s.lede)}>The link may be wrong.</p>
        </main>
      </div>
    );
  }
  const top = Math.max(...st.categories.map((c) => c.sold));
  return (
    <div {...stylex.props(s.page)}>
      <Top crumb="Building sales" />
      <main {...stylex.props(s.wide)}>
        {st.approved ? null : (
          <p role="note" {...stylex.props(s.draft)}>
            Draft for review. Not listed or indexed until it is approved.
          </p>
        )}
        <section {...stylex.props(s.hero)}>
          <div {...stylex.props(s.heroL)}>
            <p {...stylex.props(s.label)}>{st.kicker}</p>
            <p {...stylex.props(s.display)} aria-hidden="true">
              {st.ratio.toFixed(1)}
              <span {...stylex.props(s.x)}>×</span>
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
              <EventChart st={st} />
            </div>
          </div>
          <figcaption {...stylex.props(s.cap)}>{st.caption}</figcaption>
        </figure>
        <section {...stylex.props(s.block)}>
          <h2 {...stylex.props(s.label)}>It holds every way we cut it</h2>
          <div {...stylex.props(s.cuts)}>
            {st.cuts.map((c) => (
              <div key={c.label} {...stylex.props(s.cut)}>
                <p {...stylex.props(s.small2)}>{c.label}</p>
                <p {...stylex.props(s.big)}>{c.range}</p>
                <p {...stylex.props(s.small3)}>{c.note}</p>
              </div>
            ))}
          </div>
        </section>
        <section {...stylex.props(s.split)}>
          <div {...stylex.props(s.side)}>
            <h2 {...stylex.props(s.label)}>What else moves after a sale</h2>
            <p {...stylex.props(s.body)}>
              The year after against the year before, in other city records. The bright dot is bought buildings; the
              ring is buildings that sold later. Permits rise, but the homes' own records barely move.
            </p>
          </div>
          <div {...stylex.props(s.main8)}>
            <Chain rows={st.chain} />
          </div>
        </section>
        <section {...stylex.props(s.split)}>
          <div {...stylex.props(s.side)}>
            <h2 {...stylex.props(s.label)}>Inside the building complaints</h2>
            <p {...stylex.props(s.body)}>
              How much more each kind of complaint rose than the comparison buildings would predict. The rise is in work
              done without approval.
            </p>
          </div>
          <ol {...stylex.props(s.main8, s.list)}>
            {st.categories.map((c) => (
              <li key={c.label} {...stylex.props(s.bar, c.sold < 3 && s.dim)}>
                <span>{c.label}</span>
                <span aria-hidden="true" {...stylex.props(s.track)}>
                  <span
                    {...stylex.props(s.fill, c.sold < 3 && s.fillDim)}
                    style={{ width: `${(c.sold / top) * 100}%` }}
                  />
                </span>
                <span {...stylex.props(s.num)}>{times(c.sold)}</span>
              </li>
            ))}
          </ol>
        </section>
        {st.leads ? <Leads l={st.leads} /> : null}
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
            <p {...stylex.props(s.small3)}>
              Open Data sets: {st.datasets.map((d) => `${d.name} (${d.id})`).join(" · ")}
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}

function Leads({ l }: { l: NonNullable<Study["leads"]> }) {
  const top = Math.max(...l.rows.map((r) => r.share));
  return (
    <section {...stylex.props(s.split)}>
      <div {...stylex.props(s.side)}>
        <h2 {...stylex.props(s.label)}>{l.title}</h2>
        <p {...stylex.props(s.body)}>{l.body}</p>
      </div>
      <div {...stylex.props(s.main8, s.stack)}>
        <ol {...stylex.props(s.list)}>
          {l.rows.map((r, i) => (
            <li key={r.label} {...stylex.props(s.bar, i === 0 && s.dim)}>
              <span>
                {r.label} <span {...stylex.props(s.dim)}>({r.n.toLocaleString("en-US")})</span>
              </span>
              <span aria-hidden="true" {...stylex.props(s.track)}>
                <span {...stylex.props(s.fill, i === 0 && s.fillDim)} style={{ width: `${(r.share / top) * 100}%` }} />
              </span>
              <span {...stylex.props(s.num)}>{Math.round(r.share * 100)}%</span>
            </li>
          ))}
        </ol>
        <p {...stylex.props(s.small2)}>{l.before}</p>
        <p {...stylex.props(s.small3)}>{l.caveat}</p>
        {l.routes ? (
          <div {...stylex.props(s.stack)}>
            <h3 {...stylex.props(s.label)}>{l.routes.title}</h3>
            <dl {...stylex.props(s.list, s.stack)}>
              {l.routes.items.map((r) => (
                <div key={r.name}>
                  <dt {...stylex.props(s.body)}>{r.name}</dt>
                  <dd {...stylex.props(s.small2, s.dd)}>{r.body}</dd>
                </div>
              ))}
            </dl>
            <p {...stylex.props(s.small3)}>{l.routes.limits}</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Top({ crumb }: { crumb: string }) {
  return (
    <header {...stylex.props(s.top)}>
      <a href="/" {...stylex.props(s.brand)}>
        <i aria-hidden="true" {...stylex.props(s.mark)} />
        bludhaven
      </a>
      <span {...stylex.props(s.crumb)}>Studies</span>
      <span {...stylex.props(s.crumb)}>{crumb}</span>
    </header>
  );
}

const enter = stylex.keyframes({
  from: { opacity: 0, transform: "translateY(6px)" },
  to: { opacity: 1, transform: "none" },
});
const draw = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });
const s = stylex.create({
  page: {
    height: "100%",
    overflow: "auto",
    backgroundColor: color.void,
    color: color.fg,
    fontVariantNumeric: "tabular-nums",
  },
  top: {
    height: "62px",
    display: "flex",
    alignItems: "center",
    gap: "24px",
    paddingInline: "16px",
    borderBottom: `1px solid ${color.rule}`,
    position: "sticky",
    top: 0,
    zIndex: 1,
    backgroundColor: color.instrument,
    backdropFilter: "blur(12px)",
  },
  brand: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    fontWeight: t.w600,
    fontSize: "15px",
    color: color.fg,
    textDecoration: "none",
  },
  mark: {
    width: "10px",
    height: "10px",
    backgroundColor: color.fg,
    display: "block",
    boxShadow: `4px 4px 0 ${color.fg3}`,
  },
  crumb: { color: color.fg3, fontSize: t.sm },
  wide: {
    maxWidth: "1120px",
    marginInline: "auto",
    paddingInline: { default: "32px", [media.phone]: "16px" },
    paddingBlock: { default: "56px 64px", [media.phone]: "32px 48px" },
    display: "flex",
    flexDirection: "column",
    gap: { default: "48px", [media.phone]: "32px" },
  },
  draft: {
    margin: 0,
    alignSelf: "flex-start",
    fontSize: t.sm,
    color: color.ice,
    border: `1px solid ${color.rule2}`,
    paddingBlock: "6px",
    paddingInline: "10px",
  },
  hero: {
    display: "grid",
    gridTemplateColumns: { default: "repeat(12, minmax(0,1fr))", [media.phone]: "1fr" },
    columnGap: "32px",
    rowGap: "16px",
    alignItems: "end",
    animationName: enter,
    animationDuration: motion.sheet,
    animationTimingFunction: motion.easeOut,
    animationFillMode: "both",
  },
  heroL: {
    gridColumn: { default: "span 4", [media.phone]: "auto" },
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  heroR: {
    gridColumn: { default: "span 8", [media.phone]: "auto" },
    display: "flex",
    flexDirection: "column",
    gap: "16px",
    paddingBottom: "8px",
  },
  label: {
    margin: 0,
    fontSize: t.xs,
    fontWeight: t.w500,
    letterSpacing: "0.14em",
    textTransform: "uppercase",
    color: color.fg3,
  },
  display: {
    margin: 0,
    fontSize: "clamp(4.5rem, 10vw, 7.5rem)",
    lineHeight: 0.9,
    fontWeight: 300,
    letterSpacing: "-0.05em",
    color: color.fg,
  },
  x: { color: color.fg3 },
  claim: {
    margin: 0,
    fontSize: { default: "1.75rem", [media.phone]: "1.375rem" },
    lineHeight: 1.25,
    fontWeight: t.w500,
    letterSpacing: "-0.02em",
    textWrap: "balance",
  },
  lede: { margin: 0, color: color.fg2, fontSize: t.lg, lineHeight: t.lhLede },
  fig: { margin: 0, display: "flex", flexDirection: "column", gap: "12px" },
  scroll: { overflowX: { default: "visible", [media.phone]: "auto" } },
  chart: { minWidth: { default: 0, [media.phone]: "640px" } },
  cap: { color: color.fg3, fontSize: t.sm, lineHeight: t.lhLede, maxWidth: "90ch" },
  svg: { display: "block", overflow: "visible" },
  rise: {
    animationName: draw,
    animationDuration: motion.sheet,
    animationTimingFunction: motion.easeOut,
    animationFillMode: "both",
  },
  note: { fontSize: t.xs, paintOrder: "stroke", stroke: color.void, strokeWidth: 4, strokeLinejoin: "round" },
  strong: { fontWeight: t.w500 },
  tick: { fontSize: t.xs },
  row: { fontSize: t.sm },
  block: { display: "flex", flexDirection: "column", gap: "12px" },
  cuts: {
    display: "grid",
    gridTemplateColumns: { default: "repeat(4, minmax(0,1fr))", [media.phone]: "repeat(2, minmax(0,1fr))" },
    gap: "32px",
  },
  cut: { display: "flex", flexDirection: "column", gap: "6px" },
  small2: { margin: 0, color: color.fg2, fontSize: t.sm },
  dd: { marginInlineStart: 0 },
  small3: { margin: 0, color: color.fg3, fontSize: t.sm, lineHeight: t.lhLede },
  big: { margin: 0, fontSize: t.lg, fontWeight: t.w500 },
  split: {
    display: "grid",
    gridTemplateColumns: { default: "repeat(12, minmax(0,1fr))", [media.phone]: "1fr" },
    columnGap: "32px",
    rowGap: "16px",
    borderTop: `1px solid ${color.rule}`,
    paddingTop: "32px",
  },
  side: {
    gridColumn: { default: "span 4", [media.phone]: "auto" },
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  },
  main8: { gridColumn: { default: "span 8", [media.phone]: "auto" } },
  stack: { display: "flex", flexDirection: "column", gap: "12px" },
  list: { listStyle: "none", padding: 0, margin: 0 },
  bar: {
    display: "grid",
    gridTemplateColumns: { default: "240px minmax(0,1fr) 56px", [media.phone]: "minmax(0,1fr) 56px" },
    gap: "16px",
    alignItems: "center",
    minHeight: "40px",
    borderBottom: `1px solid ${color.rule}`,
    fontSize: t.sm,
  },
  dim: { color: color.fg3 },
  track: { display: { default: "block", [media.phone]: "none" }, height: "8px" },
  fill: { display: "block", height: "100%", backgroundColor: color.fg },
  fillDim: { backgroundColor: color.rule2 },
  num: { textAlign: "right" },
  cols: {
    display: "grid",
    gridTemplateColumns: { default: "repeat(3, minmax(0,1fr))", [media.phone]: "1fr" },
    gap: "32px",
    borderTop: `1px solid ${color.rule}`,
    paddingTop: "32px",
  },
  col: { display: "flex", flexDirection: "column", gap: "12px", alignItems: "flex-start" },
  body: { margin: 0, color: color.fg2, lineHeight: t.lhLede, maxWidth: "60ch" },
  primary: {
    display: "inline-flex",
    alignItems: "center",
    minHeight: "44px",
    paddingInline: "18px",
    backgroundColor: { default: color.fg, ":hover": color.ice },
    color: color.void,
    fontWeight: t.w500,
    textDecoration: "none",
    transitionProperty: "background-color, transform",
    transitionDuration: motion.press,
    transitionTimingFunction: motion.easeOut,
    transform: { default: null, ":active": `scale(${motion.pressScale})` },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    outlineOffset: "2px",
  },
});
