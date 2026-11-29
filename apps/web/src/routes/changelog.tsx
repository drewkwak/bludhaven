// /changelog: what changed and when, newest first. App releases come from the CHANGELOG.md bundled
// with this deploy, data publishes from pub/changelog.json (C4); a day's data publishes fold into
// one refresh. Server-rendered with no map and no client data fetch. Atom at /changelog.xml.
import * as stylex from "@stylexjs/stylex";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import type { ChangelogEntry } from "@bludhaven/schema";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { indexEntry } from "@bludhaven/catalog";
import { seoHead, siteOf } from "../features/seo/head";
import { codeRuns, timeLabel, toDays, valuesLabel, type Item } from "../features/changelog/view";

const getChangelog = createServerFn({ method: "GET" }).handler(async () => (await import("../features/changelog/load.server")).loadChangelog());

type Kind = "all" | "data" | "app";

export const Route = createFileRoute("/changelog")({
  validateSearch: (s: Record<string, unknown>): { kind?: Kind; ds?: string } => ({
    ...(s.kind === "data" || s.kind === "app" ? { kind: s.kind } : {}),
    ...(typeof s.ds === "string" && /^[a-z0-9-]{1,32}$/.test(s.ds) ? { ds: s.ds } : {}),
  }),
  loader: () => getChangelog(),
  head: ({ matches, match }) => {
    const h = seoHead(siteOf(matches), {
      title: "What changed",
      description: "Every app release and every data refresh, newest first: what changed in bludhaven, which New York City datasets were updated, when, and how many values changed.",
      path: "/changelog",
      // A filtered list is a view of this page, not a page of its own.
      noindex: Object.keys(match.search ?? {}).length > 0,
    });
    return { ...h, links: [...h.links, { rel: "alternate", type: "application/atom+xml", title: "bludhaven: what changed", href: "/changelog.xml" }] };
  },
  component: Changelog,
});

const dsName = (id: string | undefined) => (id ? (indexEntry(id)?.name ?? id) : "Data");
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" });
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

function Changelog() {
  const { entries: all, data } = Route.useLoaderData();
  const { kind = "all", ds } = Route.useSearch();
  const nav = Route.useNavigate();
  const releases = all.filter((e) => e.kind === "app");
  const publishes = all.filter((e) => e.kind === "data");
  const entries = all.filter((e) => (kind === "all" || e.kind === kind) && (!ds || e.dataset === ds));
  const days = toDays(entries);
  const datasets = [...new Set(publishes.map((e) => e.dataset).filter((d): d is string => !!d))].sort((a, b) => dsName(a).localeCompare(dsName(b)));
  const latest = all[0];
  return (
    <div {...stylex.props(s.page)}>
      <header {...stylex.props(s.top)}>
        <a href="/" {...stylex.props(s.brand)}><i aria-hidden="true" {...stylex.props(s.mark)} />bludhaven</a>
        <span {...stylex.props(s.crumb)}>What changed</span>
        <a href="/changelog.xml" {...stylex.props(s.feed)}>Atom feed</a>
      </header>
      <main {...stylex.props(s.main)}>
        <h1 {...stylex.props(s.h1)}>What changed</h1>
        <p {...stylex.props(s.lede)}>Every app release and every data refresh, newest first. A day's data publishes are folded into one refresh. Times are New York time.</p>
        <dl {...stylex.props(s.stats)}>
          <div><dt {...stylex.props(s.dt)}>Releases</dt><dd {...stylex.props(s.dd)}>{releases.length.toLocaleString("en-US")}</dd></div>
          <div><dt {...stylex.props(s.dt)}>Data publishes</dt><dd {...stylex.props(s.dd)}>{data === "ok" ? publishes.length.toLocaleString("en-US") : "None yet"}</dd></div>
          <div><dt {...stylex.props(s.dt)}>Datasets refreshed</dt><dd {...stylex.props(s.dd)}>{datasets.length ? datasets.length.toLocaleString("en-US") : "—"}</dd></div>
          <div><dt {...stylex.props(s.dt)}>Latest</dt><dd {...stylex.props(s.dd)}>{latest ? <time dateTime={latest.at}>{shortDate(latest.at)}</time> : "—"}</dd></div>
        </dl>
        <div {...stylex.props(s.filters)} role="group" aria-label="Show">
          {(["all", "app", "data"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => nav({ search: (p) => ({ ...p, kind: k === "all" ? undefined : k, ...(k === "app" ? { ds: undefined } : {}) }) })}
              {...stylex.props(s.tab, kind === k && s.tabOn)}>{k === "all" ? "Everything" : k === "app" ? "App" : "Data"}</button>
          ))}
          {datasets.length && kind !== "app" ? (
            <>
              <span aria-hidden="true" {...stylex.props(s.sep)} />
              <label {...stylex.props(s.pick)}>
                <span {...stylex.props(s.pickLabel)}>Dataset</span>
                <select value={ds ?? ""} onChange={(ev) => nav({ search: (p) => ({ ...p, ds: ev.target.value || undefined }) })} {...stylex.props(s.select)}>
                  <option value="">All datasets</option>
                  {datasets.map((d) => <option key={d} value={d}>{dsName(d)}</option>)}
                </select>
              </label>
            </>
          ) : null}
        </div>
        {typeof data === "object" && kind !== "app" ? <p {...stylex.props(s.note)}>Data publishes could not be read ({data.error}). App releases are shown.</p> : null}
        {data === "none" && kind === "data" ? <p {...stylex.props(s.note)}>No data has been published to this deployment yet.</p> : null}
        {days.length === 0 && !(data === "none" && kind === "data") ? <p {...stylex.props(s.note)}>Nothing matches this filter.</p> : null}
        {days.map((d) => (
          <section key={d.day} aria-labelledby={`day-${d.day}`} {...stylex.props(s.day)}>
            <h2 id={`day-${d.day}`} {...stylex.props(s.dayHead)}>
              <span>{d.label}</span>
              <span {...stylex.props(s.dayCount)}>{dayCount(d.items)}</span>
            </h2>
            <ol {...stylex.props(s.list)}>
              {d.items.map((i) => <li key={i.id} id={i.id} {...stylex.props(s.item)}><Entry item={i} single={!!ds} /></li>)}
            </ol>
          </section>
        ))}
      </main>
    </div>
  );
}

function dayCount(items: Item[]) {
  const r = items.filter((i) => i.kind === "app").length;
  const d = items.find((i) => i.kind === "data");
  return [r ? plural(r, "release") : "", d ? plural(new Set(d.entries.map((e) => e.dataset)).size, "dataset") + " refreshed" : ""].filter(Boolean).join(" · ");
}

function Entry({ item, single }: { item: Item; single: boolean }) {
  if (item.kind === "app") {
    const e = item.entry;
    return (
      <>
        <div {...stylex.props(s.meta)}>
          <time dateTime={e.at}>{timeLabel(e.at)}</time>
          <span {...stylex.props(s.tag)}>Release</span>
        </div>
        <div {...stylex.props(s.body)}>
          <h3 {...stylex.props(s.h3)}>
            <a href={`#${item.id}`} {...stylex.props(s.perma)}>{e.title}<span aria-hidden="true" {...stylex.props(s.hash)}>#</span></a>
          </h3>
          <ul {...stylex.props(s.bul)}>
            {e.summary.split("\n").filter(Boolean).map((b, k) => <li key={k} {...stylex.props(s.bi)}><Inline text={b} /></li>)}
          </ul>
        </div>
      </>
    );
  }
  const names = new Set(item.entries.map((e) => e.dataset));
  return (
    <>
      <div {...stylex.props(s.meta)}>
        <time dateTime={item.at}>{timeLabel(item.at)}</time>
        <span {...stylex.props(s.tag, s.tagData)}>Data</span>
      </div>
      <div {...stylex.props(s.body)}>
        <h3 {...stylex.props(s.h3)}>
          <a href={`#${item.id}`} {...stylex.props(s.perma)}>
            {single ? dsName(item.entries[0]?.dataset) : `Data refresh: ${plural(names.size, "dataset")}`}<span aria-hidden="true" {...stylex.props(s.hash)}>#</span>
          </a>
        </h3>
        <table {...stylex.props(s.table)}>
          <tbody>
            {item.entries.map((e: ChangelogEntry, k) => (
              <tr key={`${e.dataset}-${e.version}-${k}`} {...stylex.props(s.tr)}>
                <th scope="row" {...stylex.props(s.th)}><a href={`/catalog#${e.dataset}`} {...stylex.props(s.a)}>{dsName(e.dataset)}</a></th>
                <td {...stylex.props(s.td)}>{e.summary}</td>
                <td {...stylex.props(s.td, s.num)}>{valuesLabel(e)}</td>
                <td {...stylex.props(s.td, s.ver)}>{e.version ? <code {...stylex.props(s.code, s.codeDim)}>{e.version}</code> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const Inline = ({ text }: { text: string }) => (
  <>{codeRuns(text).map((r, i) => (r.code ? <code key={i} {...stylex.props(s.code)}>{r.text}</code> : <span key={i}>{r.text}</span>))}</>
);

const s = stylex.create({
  page: { height: "100%", overflow: "auto", backgroundColor: color.panel, color: color.fg },
  top: { height: layout.cmd, display: "flex", alignItems: "center", gap: space.s6, paddingInline: space.s4, borderBottom: `1px solid ${color.rule}`, position: "sticky", top: 0, backgroundColor: color.panel, zIndex: 2 },
  brand: { display: "flex", alignItems: "center", gap: "10px", fontWeight: t.w600, fontSize: "15px", color: color.fg, textDecoration: "none" },
  mark: { width: "10px", height: "10px", backgroundColor: color.fg, display: "block", boxShadow: `4px 4px 0 ${color.fg3}` },
  crumb: { color: color.fg3, fontSize: t.sm },
  feed: { marginLeft: "auto", fontSize: t.sm, color: { default: color.fg3, ":hover": color.fg }, textDecoration: "none",
    transitionProperty: "color", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "2px" },
  main: { maxWidth: "880px", marginInline: "auto", paddingInline: space.s5, paddingBlock: `${space.s8} 96px` },
  h1: { fontSize: t.xl, fontWeight: t.w600, letterSpacing: t.trackTitle, marginBlock: `0 ${space.s1}` },
  lede: { color: color.fg2, fontSize: t.lg, lineHeight: t.lhLede, marginBlock: `0 ${space.s6}`, maxWidth: "60ch" },
  stats: { display: "grid", gridTemplateColumns: { default: "repeat(4, minmax(0, 1fr))", [media.phone]: "repeat(2, minmax(0, 1fr))" }, margin: `0 0 ${space.s6}`,
    borderTop: `1px solid ${color.rule}`, borderBottom: `1px solid ${color.rule}` },
  dt: { fontSize: t.xs, color: color.fg3, textTransform: "uppercase", letterSpacing: "0.08em", paddingTop: space.s3 },
  dd: { margin: 0, fontSize: t.lg, fontWeight: t.w500, fontVariantNumeric: "tabular-nums", paddingBlock: `${space.s1} ${space.s3}` },
  filters: { display: "flex", flexWrap: "wrap", gap: space.s5, alignItems: "center", borderBottom: `1px solid ${color.rule}`, paddingBottom: space.s2, minHeight: layout.row },
  tab: { borderWidth: 0, backgroundColor: "transparent", padding: 0, minHeight: layout.hit, color: { default: color.fg3, ":hover": color.fg2 }, position: "relative", fontSize: t.md, cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  tabOn: { color: { default: color.fg, ":hover": color.fg }, "::after": { content: '""', position: "absolute", left: 0, right: 0, bottom: "-9px", height: "1px", backgroundColor: color.fg } },
  sep: { width: "1px", height: "14px", backgroundColor: color.rule2 },
  pick: { display: "flex", alignItems: "center", gap: space.s2 },
  pickLabel: { fontSize: t.sm, color: color.fg3 },
  select: { backgroundColor: color.raise, color: color.fg, borderWidth: "1px", borderStyle: "solid", borderColor: { default: color.rule2, ":hover": color.fg3 }, borderRadius: 0,
    fontSize: t.md, fontFamily: t.family, minHeight: layout.hit, paddingInline: space.s2, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "2px" },
  note: { color: color.fg3, fontSize: t.md, marginBlock: space.s5 },
  day: { marginTop: space.s2 },
  dayHead: { position: "sticky", top: layout.cmd, zIndex: 1, backgroundColor: color.panel, display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: space.s4,
    margin: 0, paddingBlock: `${space.s5} ${space.s2}`, borderBottom: `1px solid ${color.rule2}`, fontSize: t.sm, fontWeight: t.w500, color: color.fg2, letterSpacing: "0.01em" },
  dayCount: { color: color.fg3, fontWeight: t.w400, fontVariantNumeric: "tabular-nums" },
  list: { listStyle: "none", padding: 0, margin: 0 },
  item: { display: "grid", gridTemplateColumns: { default: "112px minmax(0, 1fr)", [media.phone]: "1fr" }, gap: { default: space.s5, [media.phone]: space.s1 },
    paddingBlock: space.s4, borderBottom: `1px solid ${color.rule}`, scrollMarginTop: "120px",
    backgroundColor: { default: "transparent", ":target": color.raise }, marginInline: { default: 0, ":target": `calc(-1 * ${space.s3})` }, paddingInline: { default: 0, ":target": space.s3 } },
  meta: { display: "flex", flexDirection: { default: "column", [media.phone]: "row" }, gap: space.s1, alignItems: "flex-start", fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums", paddingTop: "2px" },
  tag: { fontSize: t.xs, textTransform: "uppercase", letterSpacing: "0.08em", color: color.fg2, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2, paddingInline: space.s1, lineHeight: "16px" },
  tagData: { color: color.ice, borderColor: color.rule2 },
  body: { minWidth: 0 },
  h3: { fontSize: t.lg, fontWeight: t.w500, lineHeight: t.lhTight, marginBlock: `0 ${space.s2}` },
  perma: { color: color.fg, textDecoration: "none", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "2px" },
  hash: { marginLeft: space.s2, color: color.rule2, fontWeight: t.w400 },
  bul: { margin: 0, paddingLeft: space.s4, color: color.fg2, fontSize: t.md, lineHeight: t.lhLede },
  bi: { marginBottom: space.s1, "::marker": { color: color.fg3 } },
  code: { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "0.92em", color: color.fg, backgroundColor: color.raise, paddingInline: "3px" },
  codeDim: { color: color.fg3, backgroundColor: "transparent", paddingInline: 0 },
  table: { width: "100%", borderCollapse: "collapse", fontSize: t.md },
  tr: { borderTop: `1px solid ${color.rule}` },
  th: { textAlign: "left", fontWeight: t.w500, paddingBlock: space.s2, paddingRight: space.s4, whiteSpace: "nowrap", verticalAlign: "top" },
  td: { color: color.fg2, paddingBlock: space.s2, paddingRight: space.s4, verticalAlign: "top" },
  num: { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", color: color.fg3 },
  ver: { textAlign: "right", paddingRight: 0, display: { default: "table-cell", [media.phone]: "none" } },
  a: { color: color.fg, textDecoration: "none", ":hover": { textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" } },
});
