// /catalog: every live dataset with its coverage, source, cadence and licence.
import * as stylex from "@stylexjs/stylex";
import { createFileRoute } from "@tanstack/react-router";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { geoCadence, LAYER_INFO } from "@bludhaven/catalog";
import { getCatalog, PINNED } from "../lib/boot";
import { BootError } from "../lib/BootError";
import { freshText, licenceText } from "../lib/freshness";
import { graph, seoHead, siteOf } from "../features/seo/head";
import { DocFrame, DocTitle, doc } from "../features/shell/DocPage";
import { getLocale, intlLocale, localHref } from "../lib/i18n";
import { nyYear } from "../lib/calendar";
import { m } from "../paraglide/messages.js";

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

function Catalog() {
  const res = Route.useLoaderData();
  if (!res.ok) return <BootError error={res.error} missing={res.missing} />;
  const rank = (id: string) => (id === "rent" ? -1 : PINNED.includes(id) ? PINNED.indexOf(id) : PINNED.length);
  const ds = [...res.rows].sort((a, b) => rank(a.dataset) - rank(b.dataset) || a.name.localeCompare(b.name));
  const NOW = nyYear();
  const first = Math.min(...ds.flatMap((d) => d.years.filter((y) => y <= NOW)));
  const AXIS0 = Math.min(2000, Math.floor((Number.isFinite(first) ? first : 2000) / 5) * 5);
  const span = NOW - AXIS0 + 1;
  const ticks = Array.from({ length: Math.floor((NOW - AXIS0) / 5) + 1 }, (_, i) => AXIS0 + i * 5);
  return (
    <DocFrame crumb={m.app_catalog()} width="wide">
      <DocTitle title={m.app_catalog()} lede={m.app_catalog_lede({ count: ds.length, n: ds.length.toLocaleString(intlLocale()) })} />
      <div {...stylex.props(s.axis)} aria-hidden="true">
        <span />
        <div {...stylex.props(s.ticks)}>
          {ticks.map((y) => (
            <span key={y} {...stylex.props(s.tick)} style={{ left: `${((y - AXIS0) / span) * 100}%` }}>{y}</span>
          ))}
        </div>
      </div>
      {ds.map((d) => {
        const layer = getLocale() === "en" ? undefined : LAYER_INFO[d.dataset];
        const href = d.dataset === "rent" ? "/" : LAYER_INFO[d.dataset] ? `/?rail=1&layers=rent,${d.dataset},boro` : null;
        return (
          <section key={d.dataset} id={d.dataset} {...stylex.props(s.row)}>
            <div>
              <h2 {...stylex.props(s.h2)}>{href ? <a href={localHref(href)} {...stylex.props(s.a)}>{layer?.name ?? d.name}</a> : (layer?.name ?? d.name)}</h2>
              <div {...stylex.props(s.sub)}>{layer?.sub || geoCadence(d.geography ?? "", d.cadence ?? "")}</div>
            </div>
            <div {...stylex.props(s.bar)} role="img" aria-label={m.app_catalog_years({ years: d.years.join(", ") })}>
              {d.years.filter((y) => y >= AXIS0 && y <= NOW).map((y) => (
                <span key={y} {...stylex.props(s.yr, y === NOW && s.partial)} style={{ left: `${((y - AXIS0) / span) * 100}%`, width: `${100 / span}%` }} />
              ))}
            </div>
            <div {...stylex.props(s.src)}>
              {d.sourceUrl ? <a href={localHref(d.sourceUrl)} target="_blank" rel="noreferrer" {...stylex.props(doc.a, s.srcA)}>{d.source}</a> : <span>{d.source}</span>}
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
          {...stylex.props(doc.a, s.srcA)}
        >
          Statue Of Liberty Bronze Model
        </a>{" "}
        · jerryfisher ·{" "}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="license noreferrer" {...stylex.props(doc.a, s.srcA)}>
          CC BY 4.0
        </a>
      </p>
    </DocFrame>
  );
}

const s = stylex.create({
  axis: { display: { default: "grid", [media.phone]: "none" }, gridTemplateColumns: "260px minmax(0,1fr) 300px", gap: "24px", height: "20px" },
  ticks: { position: "relative", fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  tick: { position: "absolute", transform: "translateX(-50%)" },
  row: { display: "grid", gridTemplateColumns: { default: "260px minmax(0,1fr) 300px", [media.phone]: "1fr" }, gap: { default: "24px", [media.phone]: "8px" }, alignItems: "center", paddingBlock: "16px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  h2: { fontSize: t.lg, fontWeight: t.w500, margin: 0 },
  sub: { fontSize: t.sm, color: color.fg3, marginTop: "2px" },
  a: { color: color.fg, textDecoration: "none", ":hover": { textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" } },
  bar: { position: "relative", height: "8px", backgroundColor: color.raise },
  yr: { position: "absolute", top: 0, bottom: 0, backgroundColor: color.fg2, borderRightWidth: "1px", borderRightStyle: "solid", borderRightColor: color.panel },
  partial: { backgroundColor: "transparent", backgroundImage: `repeating-linear-gradient(-45deg, ${color.fg3} 0 1px, transparent 1px 4px)` },
  src: { fontSize: t.md, color: color.fg2 },
  credit: { fontSize: t.sm, color: color.fg3, marginBlock: "32px 0", paddingTop: "16px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  srcA: { color: color.fg, textDecorationColor: { default: color.rule2, ":hover": color.fg2 } },
});
