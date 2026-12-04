// /s/{slug}: a study (design direction A, "the month it sells"): the ratio as the display figure,
// the claim in a sentence, the event-time chart at full width with its notes on it, then the cuts it
// holds on, what follows the event across other records, how sure, what it does not show, and how.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { Share } from "../findings/Share";
import type { Cut, EventStudy, Study } from "./data.server";
import { m } from "../../paraglide/messages.js";
import { MythPage } from "./MythPage";
import { SeasonPage } from "./SeasonPage";
import { FloodPage } from "./FloodPage";
import { s, Top } from "./ui";

const W = 1100,
  H = 300,
  TOP = 20;
const times = (v: number) => `×${v >= 10 ? v.toFixed(0) : v.toFixed(1)}`;

/** Monthly rate per 1,000 buildings from a year before the event to a year after, both groups. */
export function EventChart({
  st,
}: {
  st: Pick<EventStudy, "months" | "eventLabel" | "peakNote" | "soldLabel" | "controlLabel">;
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
      <div {...stylex.props(s.page, part.docPage)}>
        <Top crumb={m.side_study_not_found()} />
        <main {...stylex.props(part.doc, s.wide)}>
          <h1 {...stylex.props(s.claim)}>{m.side_study_none()}</h1>
          <p {...stylex.props(s.lede)}>{m.side_study_none_sub()}</p>
        </main>
      </div>
    );
  }
  if (st.kind === "season") return <SeasonPage st={st} />;
  if (st.kind === "flood") return <FloodPage st={st} />;
  if (st.kind === "myth") return <MythPage st={st} />;
  const top = Math.max(...st.categories.map((c) => c.sold));
  return (
    <div {...stylex.props(s.page, part.docPage)}>
      <Top crumb="Building sales" />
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
            {st.method.map((p) => (
              <p key={p.slice(0, 24)} {...stylex.props(s.body)}>
                {p}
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

function Leads({ l }: { l: NonNullable<EventStudy["leads"]> }) {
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

