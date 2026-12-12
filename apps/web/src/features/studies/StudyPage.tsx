// /s/{slug}: seasonal study page built on DocPage chrome + charts and comparison splits.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { ReactNode } from "react";
import { Logo } from "../brand/Logo";
import { Share } from "../share/Share";
import { doc } from "../shell/DocPage";
import { ThemeSwitch } from "../shell/ThemeSwitch";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import type { SeasonStudy, Study } from "./data.server";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FULL_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pct = (v: number, d = 1) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}%`;
const argExt = (a: number[], cmp: (v: number, best: number) => boolean) => a.reduce((b, v, i) => (cmp(v, a[b]!) ? i : b), 0);

function Frame({ crumb, children }: { crumb: string; children: ReactNode }) {
  return (
    <div {...stylex.props(doc.page, doc.voidBg, s.page, part.docPage)}>
      <header {...stylex.props(doc.top, doc.sticky, s.top, part.docTop)}>
        <a href={localHref("/")} {...stylex.props(doc.brand)}><Logo /></a>
        <a href={localHref("/stories")} {...stylex.props(doc.crumb, s.crumbLink)}>{m.side_study_crumb()}</a>
        <span {...stylex.props(doc.crumb)}>{crumb}</span>
        <ThemeSwitch corner />
      </header>
      <main {...stylex.props(part.doc, s.wide)}>{children}</main>
    </div>
  );
}

function Split({ id, title, body, children }: { id?: string; title: string; body?: string; children: ReactNode }) {
  return (
    <section id={id} {...stylex.props(s.split)}>
      <div {...stylex.props(s.side)}>
        <h2 {...stylex.props(s.label)}>{title}</h2>
        {body ? <p {...stylex.props(s.body)}>{body}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function SeasonChart({ rent }: { rent: SeasonStudy["rent"] }) {
  const { long, recent } = rent;
  const W = 1100, H = 300, PAD = 24;
  const lim = Math.ceil(Math.max(...long.map(Math.abs), ...recent.map(Math.abs)));
  const X = (i: number) => PAD + (i * (W - 2 * PAD)) / 11;
  const Y = (v: number) => H / 2 - (v / lim) * (H / 2 - 16);
  const path = (a: number[]) => a.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(" ");
  const lo = argExt(long, (v, b) => v < b), hi = argExt(long, (v, b) => v > b);
  const grid = Array.from({ length: 2 * lim - 1 }, (_, i) => i - lim + 1).filter((v) => v !== 0 && v % 2 === 0);
  const summary = (lbl: string, a: number[]) => {
    const aLo = argExt(a, (v, b) => v < b), aHi = argExt(a, (v, b) => v > b);
    return `From ${lbl}, low ${FULL_MONTHS[aLo]} ${pct(a[aLo]!)}, high ${FULL_MONTHS[aHi]} ${pct(a[aHi]!)}.`;
  };
  return (
    <svg
      viewBox={`0 -10 ${W} ${H + 40}`}
      width="100%"
      role="img"
      {...stylex.props(s.svg)}
      aria-label={`Asking rent vs trend by month. ${summary(rent.longLabel, long)} ${summary(rent.recentLabel, recent)}`}
    >
      {grid.map((v) => (
        <g key={v}>
          <line x1={0} x2={W} y1={Y(v)} y2={Y(v)} stroke={color.rule} />
          <text x={0} y={Y(v) - 8} fill={color.fg3} {...stylex.props(s.tick)}>{pct(v, 0)}</text>
        </g>
      ))}
      <line x1={0} x2={W} y1={Y(0)} y2={Y(0)} stroke={color.rule2} />
      <text x={0} y={Y(0) - 8} fill={color.fg3} {...stylex.props(s.tick)}>The year&apos;s trend</text>
      <path d={path(recent)} fill="none" stroke={color.fg3} strokeWidth={1.5} strokeDasharray="3 4" />
      <path d={path(long)} fill="none" stroke={color.fg} strokeWidth={2} {...stylex.props(s.rise)} />
      {long.map((v, i) => (
        <circle key={i} cx={X(i)} cy={Y(v)} r={i === lo || i === hi ? 5 : 3} fill={i === lo ? color.ice : color.fg} />
      ))}
      <text x={X(lo)} y={Y(long[lo]!) + 26} textAnchor="middle" fill={color.ice} {...stylex.props(s.note, s.strong)}>Cheapest {pct(long[lo]!)}</text>
      <text x={X(hi)} y={Y(long[hi]!) - 16} textAnchor="middle" fill={color.fg} {...stylex.props(s.note, s.strong)}>Priciest {pct(long[hi]!)}</text>
      <text x={W - 4} y={Y(long[11]!) - 14} textAnchor="end" fill={color.fg} {...stylex.props(s.note)}>{rent.longLabel}</text>
      <text x={W - 4} y={Y(recent[11]!) + 22} textAnchor="end" fill={color.fg3} {...stylex.props(s.note)}>{rent.recentLabel}</text>
      {MONTHS.map((mo, i) => (
        <text key={mo} x={X(i)} y={H + 22} textAnchor="middle" fill={color.fg3} {...stylex.props(s.tick)}>{mo}</text>
      ))}
    </svg>
  );
}

function MonthBars({ values, zero, label, fmt }: { values: number[]; zero: boolean; label: string; fmt: (v: number) => string }) {
  const BW = 560, BH = 120, gap = 8, w = (BW - gap * 11) / 12;
  const max = Math.max(...values.map(Math.abs)), top = Math.max(...values);
  const base = zero ? BH / 2 : BH, scale = (zero ? BH / 2 - 4 : BH - 4) / max;
  return (
    <svg viewBox={`0 0 ${BW} ${BH + 24}`} width="100%" role="img" {...stylex.props(s.svg)}
      aria-label={`${label}: ${values.map((v, i) => `${FULL_MONTHS[i]} ${fmt(v)}`).join(", ")}`}>
      {values.map((v, i) => {
        const h = Math.abs(v) * scale;
        return (
          <g key={i}>
            <rect x={i * (w + gap)} y={zero && v < 0 ? base : base - h} width={w} height={Math.max(h, 1)} fill={v === top ? color.fg : color.fg3} />
            <text x={i * (w + gap) + w / 2} y={BH + 18} textAnchor="middle" fill={color.fg3} {...stylex.props(s.tick)}>{MONTHS[i]![0]}</text>
          </g>
        );
      })}
      {zero ? <line x1={0} x2={BW} y1={base} y2={base} stroke={color.rule2} /> : null}
    </svg>
  );
}

export function StudyPage({ st }: { st: Study | null }) {
  if (!st) {
    return (
      <Frame crumb={m.side_study_not_found()}>
        <h1 {...stylex.props(s.claim)}>{m.side_study_none()}</h1>
        <p {...stylex.props(doc.lede, s.lede0)}>{m.side_study_none_sub()}</p>
      </Frame>
    );
  }
  const top = Math.max(...st.splits.flatMap((g) => g.rows.map((r) => r.gap)));
  const far = Math.max(...st.places.rows.map((r) => Math.abs(r.gap)));
  return (
    <Frame crumb="Cheapest month to rent">
      {st.approved ? null : <p role="note" {...stylex.props(s.draft)}>Draft for review. Not listed or indexed until it is approved.</p>}
      <section {...stylex.props(s.hero)}>
        <div {...stylex.props(s.heroL)}>
          <p {...stylex.props(s.label)}>{st.kicker}</p>
          <p {...stylex.props(s.display)} aria-hidden="true">{st.figure}<span {...stylex.props(s.dim)}>%</span></p>
        </div>
        <div {...stylex.props(s.heroR)}>
          <h1 {...stylex.props(s.claim)}>{st.title}</h1>
          <p {...stylex.props(doc.lede, s.lede0)}>{st.lede}</p>
        </div>
      </section>
      <figure {...stylex.props(s.fig)}>
        <div {...stylex.props(s.scroll)}><div {...stylex.props(s.chart)}><SeasonChart rent={st.rent} /></div></div>
        <figcaption {...stylex.props(s.cap)}>{st.caption}</figcaption>
      </figure>
      <section {...stylex.props(s.stack)}>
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
        <Split key={g.title} title={g.title} body={g.body}>
          <ol {...stylex.props(s.main8, s.list)}>
            {g.rows.map((r) => (
              <li key={r.label} {...stylex.props(s.bar)}>
                <span>{r.label} <span {...stylex.props(s.dim)}>· {r.note}</span></span>
                <span aria-hidden="true" {...stylex.props(s.track)}>
                  <span {...stylex.props(s.fill)} style={{ width: `${(r.gap / top) * 100}%` }} />
                </span>
                <span {...stylex.props(s.num)}>{r.gap.toFixed(1)}%</span>
              </li>
            ))}
          </ol>
        </Split>
      ))}
      <Split title={st.tradeoff.title} body={st.tradeoff.body}>
        <div {...stylex.props(s.main8, s.pair)}>
          <figure {...stylex.props(s.fig)}>
            <figcaption {...stylex.props(s.small2)}>Apartments listed, against the trend</figcaption>
            <MonthBars values={st.listings} zero label="Apartments listed against the trend" fmt={(v) => pct(v, 0)} />
          </figure>
          <figure {...stylex.props(s.fig)}>
            <figcaption {...stylex.props(s.small2)}>Listings with a price cut</figcaption>
            <MonthBars values={st.cuts} zero={false} label="Share of listings with a price cut" fmt={(v) => `${v.toFixed(0)}%`} />
          </figure>
        </div>
      </Split>
      <Split title={st.places.title} body={st.places.body}>
        <ol {...stylex.props(s.main8, s.list)}>
          <li aria-hidden="true" {...stylex.props(s.place, s.head)}>
            <span>Neighborhood</span>
            <span {...stylex.props(s.ends)}><span>← Winter cheaper</span><span>Summer cheaper →</span></span>
            <span {...stylex.props(s.num)}>Gap</span>
            <span {...stylex.props(s.num)}>Winters</span>
          </li>
          {st.places.rows.map((r) => {
            const w = (Math.abs(r.gap) / far) * 50;
            return (
              <li key={r.name} {...stylex.props(s.place, r.gap >= 0 && s.dim)}>
                <span>{r.name} <span {...stylex.props(s.dim)}>· {r.boro}</span></span>
                <span aria-hidden="true" {...stylex.props(s.axis)}>
                  <span {...stylex.props(s.mark, r.gap >= 0 && s.fillDim)} style={r.gap < 0 ? { right: "50%", width: `${w}%` } : { left: "50%", width: `${w}%` }} />
                </span>
                <span {...stylex.props(s.num)}>{pct(r.gap)}</span>
                <span {...stylex.props(s.num, s.dim)}>{r.won} of {r.years}</span>
              </li>
            );
          })}
        </ol>
      </Split>
      <section {...stylex.props(s.cols)}>
        <div {...stylex.props(s.col)}><h2 {...stylex.props(s.label)}>How sure</h2><p {...stylex.props(s.body)}>{st.sure}</p></div>
        <div {...stylex.props(s.col)}><h2 {...stylex.props(s.label)}>What this does not show</h2><p {...stylex.props(s.body)}>{st.notShown}</p></div>
        <div {...stylex.props(s.col)}>
          <h2 {...stylex.props(s.label)}>Next</h2>
          <a href="#method" {...stylex.props(s.primary)}>Read the method</a>
          <Share title={st.title} text={st.lede} />
        </div>
      </section>
      <Split id="method" title="Method">
        <div {...stylex.props(s.main8, s.stack)}>
          {st.method.map((line) => <p key={line.slice(0, 24)} {...stylex.props(s.body)}>{line}</p>)}
          {st.sources.map((d) => <p key={d.name} {...stylex.props(s.small3)}><span {...stylex.props(s.strong)}>{d.name}.</span> {d.note}</p>)}
        </div>
      </Split>
    </Frame>
  );
}

const enter = stylex.keyframes({ from: { opacity: 0, transform: "translateY(6px)" }, to: { opacity: 1, transform: "none" } });
const draw = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });
const ruleTop = { borderTopWidth: layout.hairline, borderTopStyle: "solid", borderTopColor: color.rule, paddingTop: space.s8 } as const;
const ruleBot = { borderBottomWidth: layout.hairline, borderBottomStyle: "solid", borderBottomColor: color.rule } as const;

const s = stylex.create({
  page: { color: color.fg, fontVariantNumeric: "tabular-nums" },
  top: { backgroundColor: color.instrument, backdropFilter: "blur(12px)" },
  crumbLink: { textDecoration: { default: "none", ":hover": "underline" }, color: { default: color.fg3, ":hover": color.fg } },
  wide: { maxWidth: "1120px", marginInline: "auto", paddingInline: { default: space.s8, [media.phone]: space.s4 }, paddingBlock: { default: "40px 48px", [media.phone]: "32px 48px" }, display: "flex", flexDirection: "column", gap: { default: "48px", [media.phone]: space.s8 } },
  draft: { margin: 0, alignSelf: "flex-start", fontSize: t.sm, color: color.ice, borderRadius: shape.radius, borderWidth: layout.hairline, borderStyle: "solid", borderColor: color.edge2, paddingBlock: "6px", paddingInline: "10px" },
  hero: { display: "grid", gridTemplateColumns: { default: "repeat(12, minmax(0,1fr))", [media.phone]: "1fr" }, columnGap: space.s8, rowGap: space.s4, alignItems: "end", animationName: enter, animationDuration: motion.sheet, animationTimingFunction: motion.easeOut, animationFillMode: "both" },
  heroL: { gridColumn: { default: "span 4", [media.phone]: "auto" }, display: "flex", flexDirection: "column", gap: space.s2 },
  heroR: { gridColumn: { default: "span 8", [media.phone]: "auto" }, display: "flex", flexDirection: "column", gap: space.s4, paddingBottom: space.s2 },
  label: { margin: 0, fontSize: t.xs, fontWeight: t.w500, "::first-letter": { textTransform: "uppercase" }, color: color.fg3 },
  display: { margin: 0, fontSize: "clamp(4.5rem, 10vw, 7.5rem)", lineHeight: 0.9, fontWeight: 300, letterSpacing: "-0.05em", color: color.fg },
  claim: { margin: 0, fontSize: { default: "1.75rem", [media.phone]: "1.375rem" }, lineHeight: 1.25, fontWeight: t.w500, letterSpacing: "-0.02em", textWrap: "balance" },
  lede0: { marginBlock: 0 },
  fig: { margin: 0, display: "flex", flexDirection: "column", gap: space.s3 },
  scroll: { overflowX: { default: "visible", [media.phone]: "auto" } },
  chart: { minWidth: { default: 0, [media.phone]: "640px" } },
  cap: { color: color.fg3, fontSize: t.sm, lineHeight: t.lhLede, maxWidth: "90ch" },
  svg: { display: "block", overflow: "visible" },
  rise: { animationName: draw, animationDuration: motion.sheet, animationTimingFunction: motion.easeOut, animationFillMode: "both" },
  note: { fontSize: t.xs, paintOrder: "stroke", stroke: color.void, strokeWidth: 4, strokeLinejoin: "round" },
  strong: { fontWeight: t.w500 },
  tick: { fontSize: t.xs },
  cuts: { display: "grid", gridTemplateColumns: { default: "repeat(4, minmax(0,1fr))", [media.phone]: "repeat(2, minmax(0,1fr))" }, gap: space.s8 },
  cut: { display: "flex", flexDirection: "column", gap: "6px" },
  small2: { margin: 0, color: color.fg2, fontSize: t.sm },
  small3: { margin: 0, color: color.fg3, fontSize: t.sm, lineHeight: t.lhLede },
  big: { margin: 0, fontSize: t.lg, fontWeight: t.w500 },
  split: { display: "grid", gridTemplateColumns: { default: "repeat(12, minmax(0,1fr))", [media.phone]: "1fr" }, columnGap: space.s8, rowGap: space.s4, ...ruleTop },
  side: { gridColumn: { default: "span 4", [media.phone]: "auto" }, display: "flex", flexDirection: "column", gap: space.s3 },
  main8: { gridColumn: { default: "span 8", [media.phone]: "auto" } },
  stack: { display: "flex", flexDirection: "column", gap: space.s3 },
  list: { listStyle: "none", padding: 0, margin: 0 },
  bar: { display: "grid", gridTemplateColumns: { default: "240px minmax(0,1fr) 56px", [media.phone]: "minmax(0,1fr) 56px" }, gap: space.s4, alignItems: "center", minHeight: "40px", ...ruleBot, fontSize: t.sm },
  dim: { color: color.fg3 },
  track: { display: { default: "block", [media.phone]: "none" }, height: space.s2 },
  fill: { display: "block", height: "100%", backgroundColor: color.fg },
  fillDim: { backgroundColor: color.rule2 },
  num: { textAlign: "right" },
  cols: { display: "grid", gridTemplateColumns: { default: "repeat(3, minmax(0,1fr))", [media.phone]: "1fr" }, gap: space.s8, ...ruleTop },
  col: { display: "flex", flexDirection: "column", gap: space.s3, alignItems: "flex-start" },
  body: { margin: 0, color: color.fg2, lineHeight: t.lhLede, maxWidth: "60ch" },
  primary: { display: "inline-flex", alignItems: "center", minHeight: layout.touch, paddingInline: "18px", backgroundColor: { default: color.fg, ":hover": color.ice }, color: color.void, fontWeight: t.w500, textDecoration: "none", transitionProperty: "background-color, transform", transitionDuration: motion.press, transitionTimingFunction: motion.easeOut, transform: { default: null, ":active": `scale(${motion.pressScale})` }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "2px" },
  pair: { display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0,1fr))", [media.phone]: "1fr" }, gap: space.s8 },
  place: { display: "grid", gridTemplateColumns: { default: "260px minmax(0,1fr) 64px 72px", [media.phone]: "minmax(0,1fr) 64px 72px" }, gap: space.s4, alignItems: "center", minHeight: "36px", ...ruleBot, fontSize: t.sm },
  axis: { display: { default: "block", [media.phone]: "none" }, position: "relative", height: space.s2, backgroundImage: `linear-gradient(${color.rule2}, ${color.rule2})`, backgroundSize: "1px 100%", backgroundPosition: "center", backgroundRepeat: "no-repeat" },
  head: { color: color.fg3, fontSize: t.xs, minHeight: "28px" },
  ends: { display: { default: "flex", [media.phone]: "none" }, justifyContent: "space-between" },
  mark: { position: "absolute", top: 0, bottom: 0, display: "block", backgroundColor: color.fg },
});
