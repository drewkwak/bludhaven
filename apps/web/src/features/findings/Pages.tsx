// /findings and /f/{id}: what the nightly scan found, with how sure we are and what it does not
// show. Server-rendered lists with no map; each finding has a page of its own, to link and share.
import * as stylex from "@stylexjs/stylex";
import { findingPath, type Finding } from "@bludhaven/schema/finding";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { Figure } from "./Figure";
import type { PublicFindings } from "./data.server";
import { certainty, KIND_WORDS, mapHref, shortMonth, times } from "./words";

function Top({ crumb }: { crumb: string }) {
  return (
    <header {...stylex.props(s.top)}>
      <a href="/" {...stylex.props(s.brand)}><i aria-hidden="true" {...stylex.props(s.mark)} />bludhaven</a>
      <a href="/findings" {...stylex.props(s.crumb)}>Findings</a>
      {crumb ? <span {...stylex.props(s.crumb)}>{crumb}</span> : null}
    </header>
  );
}

const Method = ({ fdr }: { fdr: number }) => (
  <p {...stylex.props(s.note)}>
    Each night every neighborhood's monthly records are compared with its own earlier share of the city, so citywide swings cancel out. A pattern is searched for in alternate months
    and must then hold in the other months. Each kind of finding is held to a {Math.round(fdr * 100)}% false-discovery rate. A finding that stops holding is retired here, not deleted.
  </p>
);

export function FindingsPage({ v, error }: { v: PublicFindings | null; error?: string }) {
  const live = v?.findings.filter((f) => f.status === "published" && f.kind !== "data_change") ?? [];
  const changes = v?.findings.filter((f) => f.status === "published" && f.kind === "data_change") ?? [];
  const retired = v?.findings.filter((f) => f.status === "retired") ?? [];
  return (
    <div {...stylex.props(s.page)}>
      <Top crumb="" />
      <main {...stylex.props(s.main)}>
        <h1 {...stylex.props(s.h1)}>What the data shows that nobody asked about</h1>
        <p {...stylex.props(s.lede)}>Patterns the nightly scan found in the city's records, each one tested on months it was not found in.</p>
        {error ? <p {...stylex.props(s.lede)}>The findings could not be read: {error}</p> : null}
        {!error && !live.length ? <p {...stylex.props(s.lede)}>Nothing is published yet.</p> : null}
        <List items={live} />
        {changes.length ? <><h2 {...stylex.props(s.h2)}>Changes in the records</h2><List items={changes} /></> : null}
        {retired.length ? <><h2 {...stylex.props(s.h2)}>Retired</h2><List items={retired} /></> : null}
        {v ? <Method fdr={v.fdr} /> : null}
      </main>
    </div>
  );
}

function List({ items }: { items: Finding[] }) {
  return (
    <ol {...stylex.props(s.list)}>
      {items.map((f) => (
        <li key={f.id} {...stylex.props(s.item)}>
          <div {...stylex.props(s.meta)}>
            <span>{KIND_WORDS[f.kind]}</span>
            <span {...stylex.props(s.num)}>{times(f.ratio)}</span>
          </div>
          <div>
            <a href={findingPath(f.id)} {...stylex.props(s.link)}>{f.text}</a>
            {f.retired_reason ? <p {...stylex.props(s.p)}>{f.retired_reason}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function FindingPage({ f }: { f: Finding | null }) {
  if (!f) {
    return (
      <div {...stylex.props(s.page)}>
        <Top crumb="Not found" />
        <main {...stylex.props(s.main)}><h1 {...stylex.props(s.h1)}>No such finding</h1><p {...stylex.props(s.lede)}>It may still be waiting for review, or the link is wrong.</p></main>
      </div>
    );
  }
  return (
    <div {...stylex.props(s.page)}>
      <Top crumb={f.place} />
      <main {...stylex.props(s.main)}>
        <p {...stylex.props(s.kicker)}>{KIND_WORDS[f.kind]} · {f.place}{f.status === "retired" ? " · retired" : ""}</p>
        <h1 {...stylex.props(s.h1)}>{f.text}</h1>
        <figure {...stylex.props(s.fig)}>
          <Figure f={f} />
          <figcaption {...stylex.props(s.cap)}>{f.label}, by month. {f.kind === "data_change" ? "Citywide." : "The dotted line is the level the earlier share of the city implies."}</figcaption>
        </figure>
        <dl {...stylex.props(s.facts)}>
          <div><dt {...stylex.props(s.dt)}>Ratio</dt><dd {...stylex.props(s.dd)}>{times(f.ratio)}{f.kind === "data_change" ? "" : ` (90% interval ${times(f.ratio_lo)} to ${times(f.ratio_hi)})`}</dd></div>
          <div><dt {...stylex.props(s.dt)}>Records</dt><dd {...stylex.props(s.dd)}>{f.observed.toLocaleString("en-US")} against {Math.round(f.expected).toLocaleString("en-US")} {f.kind === "data_change" ? "in the six months before" : "expected"}</dd></div>
          <div><dt {...stylex.props(s.dt)}>Months</dt><dd {...stylex.props(s.dd)}>{shortMonth(f.from)} to {shortMonth(f.to)}</dd></div>
          <div><dt {...stylex.props(s.dt)}>How sure</dt><dd {...stylex.props(s.dd)}>{certainty(f)}</dd></div>
        </dl>
        <p {...stylex.props(s.caveat)}><strong {...stylex.props(s.strong)}>What this does not show. </strong>{f.caveat}</p>
        {f.retired_reason ? <p {...stylex.props(s.p)}>{f.retired_reason}</p> : null}
        <p {...stylex.props(s.p)}><a href={mapHref(f)} {...stylex.props(s.link)}>Open the data on the map</a> · first found {f.first_seen}, last checked {f.last_seen}</p>
      </main>
    </div>
  );
}

const s = stylex.create({
  page: { height: "100%", overflow: "auto", backgroundColor: color.panel },
  top: { height: "62px", display: "flex", alignItems: "center", gap: "24px", paddingInline: "16px", borderBottom: `1px solid ${color.rule}`, position: "sticky", top: 0, backgroundColor: color.panel },
  brand: { display: "flex", alignItems: "center", gap: "10px", fontWeight: t.w600, fontSize: "15px", color: color.fg, textDecoration: "none" },
  mark: { width: "10px", height: "10px", backgroundColor: color.fg, display: "block", boxShadow: `4px 4px 0 ${color.fg3}` },
  crumb: { color: color.fg3, fontSize: t.sm, textDecoration: "none" },
  main: { maxWidth: "760px", marginInline: "auto", paddingInline: "20px", paddingBlock: "32px 64px" },
  kicker: { color: color.fg3, fontSize: t.sm, marginBlock: "0 8px" },
  h1: { fontSize: t.xl, fontWeight: t.w600, letterSpacing: t.trackTitle, marginBlock: "0 12px", textWrap: "pretty" },
  h2: { fontSize: t.lg, fontWeight: t.w500, marginBlock: "32px 4px", color: color.fg2 },
  lede: { color: color.fg2, fontSize: t.lg, lineHeight: t.lhLede, marginBlock: "0 20px" },
  list: { listStyle: "none", padding: 0, margin: 0 },
  item: { display: "grid", gridTemplateColumns: { default: "140px minmax(0,1fr)", [media.phone]: "1fr" }, gap: { default: "20px", [media.phone]: "4px" },
    paddingBlock: "14px", borderBottom: `1px solid ${color.rule}` },
  meta: { display: "flex", flexDirection: "column", gap: "2px", fontSize: t.sm, color: color.fg3 },
  num: { color: color.fg2, fontVariantNumeric: "tabular-nums" },
  link: { color: { default: color.fg, ":hover": color.ice }, textDecoration: "none", lineHeight: t.lhLede, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  p: { color: color.fg3, fontSize: t.sm, marginBlock: "6px 0" },
  note: { color: color.fg3, fontSize: t.sm, lineHeight: t.lhLede, marginTop: "32px" },
  fig: { margin: "8px 0 20px" },
  cap: { color: color.fg3, fontSize: t.sm, marginTop: "6px" },
  facts: { display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0,1fr))", [media.phone]: "1fr" }, gap: "12px 24px", margin: "0 0 20px" },
  dt: { color: color.fg3, fontSize: t.sm },
  dd: { margin: 0, color: color.fg, fontVariantNumeric: "tabular-nums" },
  caveat: { color: color.fg2, lineHeight: t.lhLede, borderTop: `1px solid ${color.rule}`, paddingTop: "12px" },
  strong: { fontWeight: t.w500, color: color.fg },
});
