// /findings and /f/{id}: what the nightly scan found, with how sure we are and what it does not
// show. Server-rendered lists with no map; each finding has a page of its own, to link and share.
import { GlideGroup, part } from "@bludhaven/ui";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import * as stylex from "@stylexjs/stylex";
import { ThemeSwitch } from "../shell/ThemeSwitch";
import { Logo } from "../brand/Logo";
import { findingPath, type Finding } from "@bludhaven/schema/finding";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { Evidence, Mini } from "./Evidence";
import { Share } from "./Share";
import type { PublicFindings } from "./data.server";
import { byStrength, certainty, headline, KIND_WORDS, mapHref, shortMonth, times } from "./words";
import { lede, longDate } from "./page-words";
import { STUDY_CARDS, studyHref } from "../studies/cards";
import { cardLine, cardTitle } from "../studies/cardWords";
import { intlLocale, localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

function Top({ crumb }: { crumb: string }) {
  return (
    <header {...stylex.props(s.top, part.docTop)}>
      <a href={localHref("/")} {...stylex.props(s.brand)}><Logo /></a>
      <a href={localHref("/findings")} {...stylex.props(s.crumb)}>{m.side_find_title()}</a>
      {crumb ? <span {...stylex.props(s.crumb)}>{crumb}</span> : null}
      <ThemeSwitch corner />
    </header>
  );
}

const Method = ({ fdr }: { fdr: number }) => (
  <p {...stylex.props(s.note)}>
    {m.side_find_method({ pct: String(Math.round(fdr * 100)) })}
  </p>
);

export function FindingsPage({ v, error }: { v: PublicFindings | null; error?: string }) {
  const live = v?.findings.filter((f) => f.status === "published" && f.kind !== "data_change").sort(byStrength) ?? [];
  const changes = v?.findings.filter((f) => f.status === "published" && f.kind === "data_change") ?? [];
  const retired = v?.findings.filter((f) => f.status === "retired") ?? [];
  return (
    <div {...stylex.props(s.page, part.docPage)}>
      <Top crumb="" />
      <main {...stylex.props(part.doc, s.wide)}>
        <section {...stylex.props(s.hero)}>
          <div {...stylex.props(s.heroL)}>
            <p {...stylex.props(s.label)}>{m.side_find_title()}</p>
            <p {...stylex.props(s.display)} aria-hidden="true">{live.length}</p>
          </div>
          <div {...stylex.props(s.heroR)}>
            <h1 {...stylex.props(s.claim)}>{m.side_find_claim()}</h1>
            <p {...stylex.props(s.lede)}>{m.side_find_intro()}</p>
          </div>
        </section>
        {error ? <p {...stylex.props(s.lede)}>{m.side_find_error({ error })}</p> : null}
        {!error && !live.length ? <p {...stylex.props(s.lede)}>{m.side_find_none()}</p> : null}
        <List items={live} />
        {STUDY_CARDS.length ? (
          <section id="studies" {...stylex.props(s.related)}>
            <h2 {...stylex.props(s.label)}>{m.side_find_studies()}</h2>
            <GlideGroup as="ol" sx={[s.list, s.rows]}>
              {STUDY_CARDS.map((c) => (
                <li key={c.slug}>
                  <a href={localHref(studyHref(c.slug))} {...stylex.props(s.item, s.itemStudy)}>
                    <span {...stylex.props(s.what)}>
                      <span {...stylex.props(s.text)}>{cardTitle(c)}</span>
                      <span {...stylex.props(s.p)}>{cardLine(c)}</span>
                    </span>
                  </a>
                </li>
              ))}
            </GlideGroup>
          </section>
        ) : null}
        {changes.length ? <section {...stylex.props(s.related)}><h2 {...stylex.props(s.label)}>{m.side_find_changes()}</h2><List items={changes} /></section> : null}
        {retired.length ? <section {...stylex.props(s.related)}><h2 {...stylex.props(s.label)}>{m.side_find_retired()}</h2><List items={retired} /></section> : null}
        {v ? <Method fdr={v.fdr} /> : null}
      </main>
    </div>
  );
}

function List({ items }: { items: Finding[] }) {
  return (
    <GlideGroup as="ol" sx={[s.list, s.rows]}>
      {items.map((f) => (
        <li key={f.id}>
          <a href={localHref(findingPath(f.id))} {...stylex.props(s.item)}>
            <span {...stylex.props(s.ratio)}>{times(f.ratio)}</span>
            <span {...stylex.props(s.what)}>
              <span {...stylex.props(s.label)}>{KIND_WORDS[f.kind]} · {f.place} · {f.since ? m.side_find_since({ month: shortMonth(f.since) }) : shortMonth(f.from)}</span>
              <span {...stylex.props(s.text)}>{f.text}</span>
              {f.retired_reason ? <span {...stylex.props(s.p)}>{f.retired_reason}</span> : null}
            </span>
            <span {...stylex.props(s.mini)}><Mini f={f} /></span>
          </a>
        </li>
      ))}
    </GlideGroup>
  );
}

type PageData = { f: Finding; related: Finding[]; tested?: number; fdr: number };

/** The finding's own page (design direction B, "the chart is the headline"): the ratio as the
 * display figure, the claim in a sentence, the evidence at full width with its notes on it, then
 * how sure, what it does not show, and where to go next. */
export function FindingPage({ page }: { page: PageData | null }) {
  if (!page) {
    return (
      <div {...stylex.props(s.page, part.docPage)}>
        <Top crumb={m.side_find_not_found()} />
        <main {...stylex.props(part.doc, s.main)}><h1 {...stylex.props(s.h1)}>{m.side_find_missing()}</h1><p {...stylex.props(s.lede)}>{m.side_find_missing_body()}</p></main>
      </div>
    );
  }
  const { f, related, tested, fdr } = page;
  const when = f.kind === "changepoint" ? m.side_find_since({ month: shortMonth(f.since ?? f.from) }) : f.kind === "anomaly" ? m.side_find_span({ from: shortMonth(f.from), to: shortMonth(f.to) }) : shortMonth(f.from);
  return (
    <div {...stylex.props(s.page, part.docPage)}>
      <Top crumb={f.place} />
      <main {...stylex.props(part.doc, s.wide)}>
        <section {...stylex.props(s.hero)}>
          <div {...stylex.props(s.heroL)}>
            <p {...stylex.props(s.label)}>{KIND_WORDS[f.kind]} · {f.place} · {when}{f.status === "retired" ? m.side_find_retired_tag() : ""}</p>
            <p {...stylex.props(s.display)} aria-hidden="true">{times(f.ratio).replace("×", "")}<span {...stylex.props(s.x)}>×</span></p>
          </div>
          <div {...stylex.props(s.heroR)}>
            <h1 {...stylex.props(s.claim)}>{f.text}</h1>
            <p {...stylex.props(s.lede)}>{lede(f)}</p>
          </div>
        </section>
        <figure {...stylex.props(s.fig)}>
          <div {...stylex.props(s.scroll)}><div {...stylex.props(s.chart)}><Evidence f={f} /></div></div>
          <figcaption {...stylex.props(s.cap)}>{f.kind === "data_change" ? m.side_find_cap_city({ label: f.label }) : m.side_find_cap_place({ label: f.label, place: f.place })}</figcaption>
        </figure>
        <section {...stylex.props(s.cols)}>
          <div {...stylex.props(s.col)}>
            <h2 {...stylex.props(s.label)}>{m.side_find_how_sure()}</h2>
            <p {...stylex.props(s.body)}>{certainty(f)}{tested && f.kind !== "data_change" ? ` ${m.side_find_kept({ n: tested.toLocaleString(intlLocale()), pct: String(Math.round(fdr * 100)) })}` : ""}{f.kind !== "data_change" ? ` ${m.side_find_range({ lo: times(f.ratio_lo), hi: times(f.ratio_hi) })}` : ""}</p>
          </div>
          <div {...stylex.props(s.col)}>
            <h2 {...stylex.props(s.label)}>{m.side_find_not_show()}</h2>
            <p {...stylex.props(s.body)}>{f.caveat}</p>
          </div>
          <div {...stylex.props(s.col)}>
            <h2 {...stylex.props(s.label)}>{m.side_find_next()}</h2>
            <a href={localHref(mapHref(f))} {...stylex.props(s.primary)}>{f.level === "network" ? m.side_find_open_network() : m.side_find_open_map()}</a>
            <Share title={headline(f)} text={f.text} />
          </div>
        </section>
        {related.length ? (
          <section {...stylex.props(s.related)}>
            <h2 {...stylex.props(s.label)}>{m.side_find_also({ place: f.place })}</h2>
            <ul {...stylex.props(s.list)}>
              {related.map((r) => (
                <li key={r.id}><a href={localHref(findingPath(r.id))} {...stylex.props(s.row)}><span>{r.label}</span><span {...stylex.props(s.num)}>{times(r.ratio)}</span></a></li>
              ))}
            </ul>
          </section>
        ) : null}
        {f.retired_reason ? <p {...stylex.props(s.p)}>{f.retired_reason}</p> : null}
        <p {...stylex.props(s.p)}>{m.side_find_dates({ first: longDate(f.first_seen), last: longDate(f.last_seen) })} <a href={localHref("/findings")} {...stylex.props(s.link)}>{m.side_find_all()}</a></p>
      </main>
    </div>
  );
}

const enter = stylex.keyframes({ from: { opacity: 0, transform: "translateY(6px)" }, to: { opacity: 1, transform: "none" } });
const s = stylex.create({
  page: { height: "100%", overflow: "auto", backgroundColor: color.void, fontVariantNumeric: "tabular-nums" },
  top: { height: layout.cmd, display: "flex", alignItems: "center", gap: "24px", paddingInline: "16px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, position: "sticky", top: 0, zIndex: 1, backgroundColor: color.instrument, backdropFilter: "blur(12px)" },
  brand: { display: "flex", alignItems: "center", gap: "10px", fontWeight: t.w600, fontSize: "15px", color: color.fg, textDecoration: "none" },
  crumb: { color: color.fg3, fontSize: t.sm, textDecoration: "none" },
  main: { maxWidth: "760px", marginInline: "auto", paddingInline: "20px", paddingBlock: "32px 64px" },
  h1: { fontSize: t.xl, fontWeight: t.w600, letterSpacing: t.trackTitle, marginBlock: "0 12px", textWrap: "pretty" },
  lede: { color: color.fg2, fontSize: t.lg, lineHeight: t.lhLede, marginBlock: "0 20px" },
  list: { listStyle: "none", padding: 0, margin: 0 },
  item: { display: "grid", gridTemplateColumns: { default: "120px minmax(0,1fr) 120px", [media.phone]: "72px minmax(0,1fr)" }, columnGap: { default: "32px", [media.phone]: "16px" }, alignItems: "center",
    paddingBlock: "16px", paddingInline: "12px", borderRadius: shape.radiusMd, color: color.fg, textDecoration: "none",
    outline: { default: null, ":focus-visible": `${shape.focus} solid ${color.ice}` } },
  // The study list has no figure column: the section's own label already says what they are.
  itemStudy: { gridTemplateColumns: "minmax(0,1fr)" },
  rows: { display: "grid", gap: "4px", marginInline: "-12px" },
  ratio: { fontSize: { default: "2.5rem", [media.phone]: "1.5rem" }, fontWeight: 300, letterSpacing: "-0.04em", lineHeight: 1, color: color.fg },
  what: { display: "flex", flexDirection: "column", gap: "6px", minWidth: 0 },
  text: { fontSize: t.lg, lineHeight: t.lhLede, textWrap: "pretty" },
  mini: { display: { default: "block", [media.phone]: "none" }, justifySelf: "end" },
  num: { color: color.fg2, fontVariantNumeric: "tabular-nums" },
  link: { color: { default: color.fg, ":hover": color.ice }, textDecoration: "none", lineHeight: t.lhLede, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  p: { color: color.fg3, fontSize: t.sm, marginBlock: "6px 0" },
  note: { color: color.fg3, fontSize: t.sm, lineHeight: t.lhLede, marginTop: "32px" },
  fig: { margin: 0, display: "flex", flexDirection: "column", gap: "12px" },
  // On a phone the chart keeps its type size and scrolls sideways, opening on the latest months.
  scroll: { overflowX: { default: "visible", [media.phone]: "auto" }, direction: { default: null, [media.phone]: "rtl" } },
  chart: { direction: "ltr", minWidth: { default: 0, [media.phone]: "640px" } },
  wide: { maxWidth: "1120px", marginInline: "auto", paddingInline: { default: "32px", [media.phone]: "16px" }, paddingBlock: { default: "40px 48px", [media.phone]: "32px 48px" }, display: "flex", flexDirection: "column", gap: { default: "48px", [media.phone]: "32px" } },
  hero: { display: "grid", gridTemplateColumns: { default: "repeat(12, minmax(0,1fr))", [media.phone]: "1fr" }, columnGap: "32px", rowGap: "16px", alignItems: "end",
    animationName: enter, animationDuration: motion.sheet, animationTimingFunction: motion.easeOut, animationFillMode: "both" },
  heroL: { gridColumn: { default: "span 4", [media.phone]: "auto" }, display: "flex", flexDirection: "column", gap: "8px" },
  heroR: { gridColumn: { default: "span 8", [media.phone]: "auto" }, display: "flex", flexDirection: "column", gap: "16px", paddingBottom: "8px" },
  label: { margin: 0, fontSize: t.xs, fontWeight: t.w500, color: color.fg3, "::first-letter": { textTransform: "uppercase" } },
  display: { margin: 0, fontSize: "clamp(4.5rem, 10vw, 7.5rem)", lineHeight: 0.9, fontWeight: 300, letterSpacing: "-0.05em", fontVariantNumeric: "tabular-nums", color: color.fg },
  x: { color: color.fg3 },
  claim: { margin: 0, fontSize: { default: "1.75rem", [media.phone]: "1.375rem" }, lineHeight: 1.25, fontWeight: t.w500, letterSpacing: "-0.02em", textWrap: "balance" },
  cols: { display: "grid", gridTemplateColumns: { default: "repeat(3, minmax(0,1fr))", [media.phone]: "1fr" }, gap: "32px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, paddingTop: "32px" },
  col: { display: "flex", flexDirection: "column", gap: "12px", alignItems: "flex-start" },
  body: { margin: 0, color: color.fg2, lineHeight: t.lhLede, maxWidth: "48ch" },
  primary: { display: "inline-flex", alignItems: "center", minHeight: "44px", paddingInline: "18px", backgroundColor: { default: color.fg, ":hover": color.ice }, color: color.void, fontWeight: t.w500, textDecoration: "none",
    transitionProperty: "background-color, transform", transitionDuration: motion.press, transitionTimingFunction: motion.easeOut, transform: { default: null, ":active": `scale(${motion.pressScale})` },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "2px" },
  related: { display: "flex", flexDirection: "column", gap: "8px" },
  row: { display: "flex", justifyContent: "space-between", gap: "16px", alignItems: "center", minHeight: "44px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, color: { default: color.fg, ":hover": color.ice }, textDecoration: "none",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  cap: { color: color.fg3, fontSize: t.sm, marginTop: "6px" },
});
