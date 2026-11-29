// /catalog: every live dataset with its coverage, source, cadence and licence.
import * as stylex from "@stylexjs/stylex";
import { createFileRoute } from "@tanstack/react-router";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { indexEntry } from "@bludhaven/catalog";
import { useDetails } from "../lib/data";
import { getBoot } from "../lib/boot";
import { BootError } from "../lib/BootError";
import { graph, seoHead, siteOf } from "../features/seo/head";

export const Route = createFileRoute("/catalog")({
  loader: () => getBoot(),
  head: ({ matches, loaderData }) => {
    const site = siteOf(matches);
    const o = site?.origin ?? "";
    const n = loaderData?.ok
      ? Object.keys(loaderData.boot.root.datasets).filter(
          (d) => d !== "geo" && d !== "around",
        ).length
      : 0;
    return seoHead(site, {
      title: "Catalog of New York City datasets",
      description: `${n ? `${n} live datasets` : "Every live dataset"}: rent, housing code violations, building permits, sales, evictions, 311 and crime, with coverage, source, cadence and licence.`,
      path: "/catalog",
      ld: graph([
        {
          "@type": "DataCatalog",
          "@id": `${o}/catalog`,
          name: "bludhaven catalog",
          url: `${o}/catalog`,
          description:
            "New York City public datasets with their coverage by year, source, refresh cadence and licence.",
        },
      ]),
    });
  },
  component: Catalog,
});

const AXIS0 = 2000;
const NOW = 2026;

function Catalog() {
  const res = Route.useLoaderData();
  if (!res.ok) return <BootError error={res.error} missing={res.missing} />;
  const details = useDetails();
  const ds = Object.values(res.boot.datasets).filter(
    (d) => d.dataset !== "geo" && d.dataset !== "around",
  );
  return (
    <div {...stylex.props(s.page)}>
      <header {...stylex.props(s.top)}>
        <a href="/" {...stylex.props(s.brand)}>
          <i aria-hidden="true" {...stylex.props(s.mark)} />
          bludhaven
        </a>
        <span {...stylex.props(s.crumb)}>Catalog</span>
      </header>
      <main {...stylex.props(s.main)}>
        <h1 {...stylex.props(s.h1)}>Catalog</h1>
        <p {...stylex.props(s.lede)}>
          {ds.length} live datasets. Each bar shows the years with data; the
          current year is partial.
        </p>
        <div {...stylex.props(s.axis)} aria-hidden="true">
          <span />
          <div {...stylex.props(s.ticks)}>
            {[2000, 2005, 2010, 2015, 2020, 2025].map((y) => (
              <span
                key={y}
                {...stylex.props(s.tick)}
                style={{ left: `${((y - AXIS0) / (NOW - AXIS0 + 1)) * 100}%` }}
              >
                {y}
              </span>
            ))}
          </div>
        </div>
        {ds.map((d) => {
          const info = details?.[d.dataset];
          const name = indexEntry(d.dataset)?.name;
          const years = [...new Set(Object.values(d.years).flat())].sort(
            (a, b) => a - b,
          );
          return (
            <section key={d.dataset} id={d.dataset} {...stylex.props(s.row)}>
              <div>
                <h2 {...stylex.props(s.h2)}>
                  <a
                    href={
                      d.dataset === "rent"
                        ? "/"
                        : `/?rail=1&layers=rent,${d.dataset},boro`
                    }
                    {...stylex.props(s.a)}
                  >
                    {name ?? info?.name ?? d.dataset}
                  </a>
                </h2>
                <div {...stylex.props(s.sub)}>
                  {info?.geography} · {info?.cadence}
                </div>
              </div>
              <div
                {...stylex.props(s.bar)}
                aria-label={`Years: ${years.join(", ")}`}
              >
                {years.map((y) => (
                  <span
                    key={y}
                    {...stylex.props(s.yr, y === NOW && s.partial)}
                    style={{
                      left: `${((y - AXIS0) / (NOW - AXIS0 + 1)) * 100}%`,
                      width: `${100 / (NOW - AXIS0 + 1)}%`,
                    }}
                  />
                ))}
              </div>
              <div {...stylex.props(s.src)}>
                <a
                  href={info?.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  {...stylex.props(s.a)}
                >
                  {info?.source}
                </a>
                <div {...stylex.props(s.sub)}>
                  {info?.licence} · refreshed{" "}
                  {new Date(d.refreshed_at).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  })}
                </div>
              </div>
            </section>
          );
        })}
        <p {...stylex.props(s.lede, s.later)}>
          Next from the city's inventory: DOB permits and violations, PLUTO
          lots, ACRIS sales, NYPD complaints, business licenses and subway
          ridership.
        </p>
      </main>
    </div>
  );
}

const s = stylex.create({
  page: { height: "100%", overflow: "auto", backgroundColor: color.panel },
  top: {
    height: "62px",
    display: "flex",
    alignItems: "center",
    gap: "24px",
    paddingInline: "16px",
    borderBottom: `1px solid ${color.rule}`,
    position: "sticky",
    top: 0,
    backgroundColor: color.panel,
    zIndex: 1,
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
  main: {
    maxWidth: "1040px",
    marginInline: "auto",
    paddingInline: "20px",
    paddingBlock: "32px 64px",
  },
  h1: {
    fontSize: t.xl,
    fontWeight: t.w600,
    letterSpacing: t.trackTitle,
    marginBlock: "0 6px",
  },
  lede: {
    color: color.fg2,
    fontSize: t.lg,
    lineHeight: t.lhLede,
    marginBlock: "0 20px",
  },
  later: { marginTop: "28px", fontSize: t.md, color: color.fg3 },
  axis: {
    display: { default: "grid", [media.phone]: "none" },
    gridTemplateColumns: "260px minmax(0,1fr) 300px",
    gap: "24px",
    height: "20px",
  },
  ticks: {
    position: "relative",
    fontSize: t.sm,
    color: color.fg3,
    fontVariantNumeric: "tabular-nums",
  },
  tick: { position: "absolute", transform: "translateX(-50%)" },
  row: {
    display: "grid",
    gridTemplateColumns: {
      default: "260px minmax(0,1fr) 300px",
      [media.phone]: "1fr",
    },
    gap: { default: "24px", [media.phone]: "8px" },
    alignItems: "center",
    paddingBlock: "16px",
    borderTop: `1px solid ${color.rule}`,
  },
  h2: { fontSize: t.lg, fontWeight: t.w500, margin: 0 },
  sub: { fontSize: t.sm, color: color.fg3, marginTop: "2px" },
  a: {
    color: color.fg,
    textDecoration: "none",
    ":hover": {
      textDecoration: "underline",
      textDecorationColor: color.rule2,
      textUnderlineOffset: "3px",
    },
  },
  bar: { position: "relative", height: "8px", backgroundColor: color.raise },
  yr: {
    position: "absolute",
    top: 0,
    bottom: 0,
    backgroundColor: color.fg2,
    borderRight: `1px solid ${color.panel}`,
  },
  partial: {
    backgroundColor: "transparent",
    backgroundImage: `repeating-linear-gradient(-45deg, ${color.fg3} 0 1px, transparent 1px 4px)`,
  },
  src: { fontSize: t.md, color: color.fg2 },
});
