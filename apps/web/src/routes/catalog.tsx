// /catalog: every live dataset with its coverage, source, cadence and licence.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { ThemeSwitch } from "../features/shell/ThemeSwitch";
import { Logo } from "../features/brand/Logo";
import { createFileRoute } from "@tanstack/react-router";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { geoCadence, LAYER_INFO } from "@bludhaven/catalog";
import { getCatalog, PINNED } from "../lib/boot";
import { BootError } from "../lib/BootError";
import { freshText, licenceText } from "../lib/freshness";
import { graph, seoHead, siteOf } from "../features/seo/head";
import { getLocale, intlLocale, localHref } from "../lib/i18n";
import { nyYear } from "../lib/calendar";
import { m } from "../paraglide/messages.js";
import { listSep } from "../lib/andList";

export const Route = createFileRoute("/catalog")({
  loader: () => getCatalog(),
  head: ({ matches, loaderData }) => {
    const site = siteOf(matches);
    const o = site?.origin ?? "";
    const n = loaderData?.ok ? loaderData.rows.length : 0;
    return seoHead(site, {
      title: m.app_seo_catalog(),
      description: n ? m.app_seo_catalog_desc_n({ count: n, n: n.toLocaleString(intlLocale()) }) : m.app_seo_catalog_desc(),
      path: "/catalog",
      ld: graph([{ "@type": "DataCatalog", "@id": `${o}/catalog`, name: "Pier catalog", url: `${o}/catalog`, description: "New York City public datasets with their coverage by year, source, refresh cadence and licence." }]),
    });
  },
  component: Catalog,
});


/** Years in a row as one [first, how many]: a bar per run, not per year, keeps the page half the size. */
function runs(years: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const y of years) {
    const last = out.at(-1);
    if (last && last[0] + last[1] === y) last[1]++;
    else out.push([y, 1]);
  }
  return out;
}

/** The years a dataset covers on an axis from `from` to this year, hatched as partial. */
function YearBars({ years, from, now }: { years: readonly number[]; from: number; now: number }) {
  const pct = (n: number) => `${(n / (now - from + 1)) * 100}%`;
  return (
    <>
      {runs(years.filter((y) => y >= from && y < now)).map(([y, n]) => (
        <span key={y} {...stylex.props(s.yr)} style={{ left: pct(y - from), width: pct(n), backgroundSize: `${100 / n}% 100%` }} />
      ))}
      {years.includes(now) ? <span {...stylex.props(s.yr, s.partial)} style={{ left: pct(now - from), width: pct(1) }} /> : null}
    </>
  );
}

function Catalog() {
  const res = Route.useLoaderData();
  if (!res.ok) return <BootError error={res.error} missing={res.missing} />;
  // Rent first, then the datasets people ask about most, then the rest by name.
  const rank = (id: string) => (id === "rent" ? -1 : PINNED.includes(id) ? PINNED.indexOf(id) : PINNED.length);
  const ds = [...res.rows].sort((a, b) => rank(a.dataset) - rank(b.dataset) || a.name.localeCompare(b.name));
  // The axis ends this year in New York, hatched as partial (read per render: a Worker outlives New Year's).
  const NOW = nyYear();
  // The axis starts in 2000, or earlier at a five-year mark when a dataset reaches back further, so
  // no year is drawn outside its bar.
  const first = Math.min(...ds.flatMap((d) => d.years.filter((y) => y <= NOW)));
  const AXIS0 = Math.min(2000, Math.floor((Number.isFinite(first) ? first : 2000) / 5) * 5);
  const ticks = Array.from({ length: Math.floor((NOW - AXIS0) / 5) + 1 }, (_, i) => AXIS0 + i * 5);
  return (
    <div data-scroll="page" {...stylex.props(s.page, part.docPage)}>
      <header {...stylex.props(s.top, part.docTop)}>
        <a href={localHref("/")} {...stylex.props(s.brand)}><Logo /></a>
        <span {...stylex.props(s.crumb)}>{m.app_catalog()}</span>
        <ThemeSwitch corner />
      </header>
      <main {...stylex.props(part.doc, s.main)}>
        <h1 {...stylex.props(s.h1)}>{m.app_catalog()}</h1>
        <p {...stylex.props(s.lede)}>{m.app_catalog_lede({ count: ds.length, n: ds.length.toLocaleString(intlLocale()) })}</p>
        <div {...stylex.props(s.axis)} aria-hidden="true">
          <span />
          <div {...stylex.props(s.ticks)}>
            {ticks.map((y) => (
              <span key={y} {...stylex.props(s.tick)} style={{ left: `${((y - AXIS0) / (NOW - AXIS0 + 1)) * 100}%` }}>{y}</span>
            ))}
          </div>
        </div>
        {ds.map((d) => {
          const years = d.years;
          // The rows carry the publisher's English; another language takes the layer's own name and note.
          const layer = getLocale() === "en" ? undefined : LAYER_INFO[d.dataset];
          const href = d.dataset === "rent" ? "/" : LAYER_INFO[d.dataset] ? `/?rail=1&layers=rent,${d.dataset},boro` : null;
          return (
            <section key={d.dataset} id={d.dataset} {...stylex.props(s.row)}>
              <div>
                <h2 {...stylex.props(s.h2)}>{href ? <a href={localHref(href)} {...stylex.props(s.a)}>{layer?.name ?? d.name}</a> : (layer?.name ?? d.name)}</h2>
                <div {...stylex.props(s.sub)}>{layer?.sub || geoCadence(d.geography ?? "", d.cadence ?? "")}</div>
              </div>
              <div {...stylex.props(s.bar)} role="img" aria-label={m.app_catalog_years({ years: years.join(listSep()) })}>
                <YearBars years={years} from={AXIS0} now={NOW} />
              </div>
              <div {...stylex.props(s.src)}>
                {d.sourceUrl ? <a href={localHref(d.sourceUrl)} target="_blank" rel="noreferrer" {...stylex.props(s.srcA)}>{d.source}</a> : <span>{d.source}</span>}
                <div {...stylex.props(s.sub)}>{d.licence ? `${licenceText(d.licence)} · ` : ""}{freshText(d.refreshed_at, d.source_at).text}</div>
              </div>
            </section>
          );
        })}
        <p {...stylex.props(s.credit)}>
          {m.app_catalog_scan_credit()}{" "}
          <a
            href="https://sketchfab.com/3d-models/statue-of-liberty-bronze-model-5b9aa58d51624f01b9009b52379bf18a" // secrets-allow
            target="_blank"
            rel="noreferrer"
            {...stylex.props(s.srcA)}
          >
            Statue Of Liberty Bronze Model
          </a>{" "}
          · jerryfisher ·{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="license noreferrer" {...stylex.props(s.srcA)}>
            CC BY 4.0
          </a>
        </p>
      </main>
    </div>
  );
}

const s = stylex.create({
  page: { backgroundColor: color.panel },
  top: { height: layout.cmd, display: "flex", alignItems: "center", gap: "24px", paddingInline: "16px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, position: "sticky", top: 0, backgroundColor: color.panel, zIndex: 1 },
  brand: { display: "flex", alignItems: "center", gap: "10px", fontWeight: t.w600, fontSize: "15px", color: color.fg, textDecoration: "none" },
  crumb: { color: color.fg3, fontSize: t.sm },
  main: { maxWidth: "1040px", marginInline: "auto", paddingInline: "20px", paddingBlock: "32px 64px" },
  h1: { fontSize: t.xl, fontWeight: t.w600, letterSpacing: t.trackTitle, marginBlock: "0 6px" },
  lede: { color: color.fg2, fontSize: t.lg, lineHeight: t.lhLede, marginBlock: "0 20px" },
  axis: { display: { default: "grid", [media.phone]: "none" }, gridTemplateColumns: "260px minmax(0,1fr) 300px", gap: "24px", height: "20px" },
  ticks: { position: "relative", fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  tick: { position: "absolute", transform: "translateX(-50%)" },
  row: { display: "grid", gridTemplateColumns: { default: "260px minmax(0,1fr) 300px", [media.phone]: "1fr" }, gap: { default: "24px", [media.phone]: "8px" },
    alignItems: "center", paddingBlock: "16px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  h2: { fontSize: t.lg, fontWeight: t.w500, margin: 0 },
  sub: { fontSize: t.sm, color: color.fg3, marginTop: "2px" },
  a: { color: color.fg, textDecoration: { default: "none", [media.hover]: { default: "none", ":hover": "underline" } }, textDecorationColor: { default: null, [media.hover]: { default: null, ":hover": color.rule2 } }, textUnderlineOffset: { default: null, [media.hover]: { default: null, ":hover": "3px" } } },
  bar: { position: "relative", height: "8px", backgroundColor: color.raise },
  // One tile a year (backgroundSize), its last pixel left clear so the years read apart.
  yr: { position: "absolute", top: 0, bottom: 0, backgroundImage: `linear-gradient(to left, transparent 1px, ${color.fg2} 1px)` },
  partial: { backgroundImage: `repeating-linear-gradient(-45deg, ${color.fg3} 0 1px, transparent 1px 4px)` },
  src: { fontSize: t.md, color: color.fg2 },
  credit: { fontSize: t.sm, color: color.fg3, marginBlock: "32px 0", paddingTop: "16px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  // Set in running text, so it carries a quiet underline, not color alone (WCAG 1.4.1).
  srcA: { color: color.fg, textDecoration: "underline", textDecorationColor: { default: color.rule2, [media.hover]: { default: color.rule2, ":hover": color.fg2 } }, textUnderlineOffset: "3px" },
});
