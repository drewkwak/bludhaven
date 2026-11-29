// /changelog: what changed and when. Data publishes, corrections, rollbacks and app releases, newest
// first, read only from pub/changelog.json (C4). A plain server-rendered list with no map.
import * as stylex from "@stylexjs/stylex";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { decodeChangelog, type ChangelogEntry } from "@bludhaven/schema";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { indexEntry } from "@bludhaven/catalog";
import { NotPublished, serverPubJson } from "../lib/pub.server";
import { seoHead, siteOf } from "../features/seo/head";

const getChangelog = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return {
      ok: true as const,
      entries: decodeChangelog(
        await serverPubJson("changelog.json"),
      ) as ChangelogEntry[],
    };
  } catch (e) {
    return {
      ok: false as const,
      error:
        e instanceof NotPublished ? "nothing is published yet." : String(e),
    };
  }
});

type Kind = "all" | "data" | "app";

export const Route = createFileRoute("/changelog")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { kind?: Kind; ds?: string } => ({
    ...(s.kind === "data" || s.kind === "app" ? { kind: s.kind } : {}),
    ...(typeof s.ds === "string" && /^[a-z0-9-]{1,20}$/.test(s.ds)
      ? { ds: s.ds }
      : {}),
  }),
  loader: () => getChangelog(),
  head: ({ matches, match }) =>
    seoHead(siteOf(matches), {
      title: "What changed",
      description:
        "Every data refresh, correction, rollback and app release, newest first: which New York City datasets were updated, when, and how many rows changed.",
      path: "/changelog",
      // A filtered list is a view of this page, not a page of its own.
      noindex: Object.keys(match.search ?? {}).length > 0,
    }),
  component: Changelog,
});

const NY = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

function Changelog() {
  const res = Route.useLoaderData();
  const { kind = "all", ds } = Route.useSearch();
  const nav = Route.useNavigate();
  const entries = res.ok
    ? res.entries.filter(
        (e) => (kind === "all" || e.kind === kind) && (!ds || e.dataset === ds),
      )
    : [];
  const datasets = res.ok
    ? [
        ...new Set(
          res.entries.map((e) => e.dataset).filter((d): d is string => !!d),
        ),
      ]
    : [];
  return (
    <div {...stylex.props(s.page)}>
      <header {...stylex.props(s.top)}>
        <a href="/" {...stylex.props(s.brand)}>
          <i aria-hidden="true" {...stylex.props(s.mark)} />
          bludhaven
        </a>
        <span {...stylex.props(s.crumb)}>What changed</span>
      </header>
      <main {...stylex.props(s.main)}>
        <h1 {...stylex.props(s.h1)}>What changed and when</h1>
        <p {...stylex.props(s.lede)}>
          Every data refresh, correction and rollback, and every app release,
          newest first. Times are New York time.
        </p>
        <div {...stylex.props(s.filters)} role="group" aria-label="Filter">
          {(["all", "data", "app"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() =>
                nav({
                  search: (p) => ({ ...p, kind: k === "all" ? undefined : k }),
                })
              }
              {...stylex.props(s.tab, kind === k && s.tabOn)}
            >
              {k === "all" ? "Everything" : k === "data" ? "Data" : "App"}
            </button>
          ))}
          <span {...stylex.props(s.sep)} />
          {datasets.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={ds === d}
              onClick={() =>
                nav({ search: (p) => ({ ...p, ds: ds === d ? undefined : d }) })
              }
              {...stylex.props(s.tab, ds === d && s.tabOn)}
            >
              {indexEntry(d)?.name ?? d}
            </button>
          ))}
        </div>
        {!res.ok ? (
          <p {...stylex.props(s.lede)}>
            The changelog could not be read: {res.error}
          </p>
        ) : null}
        <ol {...stylex.props(s.list)}>
          {entries.map((e, i) => (
            <li key={`${e.at}-${i}`} {...stylex.props(s.item)}>
              <div {...stylex.props(s.meta)}>
                <time dateTime={e.at}>{NY(e.at)}</time>
                <span {...stylex.props(s.kind)}>
                  {e.kind === "app"
                    ? "App"
                    : (indexEntry(e.dataset ?? "")?.name ?? e.dataset)}
                </span>
              </div>
              <div>
                <h2 {...stylex.props(s.h2)}>
                  {e.kind === "app" ? e.title : e.summary}
                </h2>
                {e.kind === "app" ? (
                  <ul {...stylex.props(s.bul)}>
                    {e.summary.split("\n").map((b) => (
                      <li key={b} {...stylex.props(s.bi)}>
                        {b}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p {...stylex.props(s.p)}>
                    {e.rows
                      ? `${e.rows.added.toLocaleString("en-US")} values published`
                      : null}
                    {e.version ? (
                      <span {...stylex.props(s.ver)}>
                        {" "}
                        · version {e.version}
                      </span>
                    ) : null}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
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
    maxWidth: "760px",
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
  filters: {
    display: "flex",
    flexWrap: "wrap",
    gap: "18px",
    alignItems: "center",
    borderBottom: `1px solid ${color.rule}`,
    paddingBottom: "8px",
  },
  tab: {
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    minHeight: "24px",
    color: { default: color.fg3, ":hover": color.fg2 },
    position: "relative",
    fontSize: t.md,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  tabOn: {
    color: { default: color.fg, ":hover": color.fg },
    "::after": {
      content: '""',
      position: "absolute",
      left: 0,
      right: 0,
      bottom: "-9px",
      height: "1px",
      backgroundColor: color.fg,
    },
  },
  sep: { width: "1px", height: "14px", backgroundColor: color.rule2 },
  list: { listStyle: "none", padding: 0, margin: 0 },
  item: {
    display: "grid",
    gridTemplateColumns: {
      default: "176px minmax(0,1fr)",
      [media.phone]: "1fr",
    },
    gap: { default: "20px", [media.phone]: "4px" },
    paddingBlock: "16px",
    borderBottom: `1px solid ${color.rule}`,
  },
  meta: {
    display: "flex",
    flexDirection: "column",
    gap: "2px",
    fontSize: t.sm,
    color: color.fg3,
    fontVariantNumeric: "tabular-nums",
  },
  kind: { color: color.fg2 },
  h2: {
    fontSize: t.lg,
    fontWeight: t.w500,
    marginBlock: "0 6px",
    color: color.fg,
  },
  bul: {
    margin: 0,
    paddingLeft: "16px",
    color: color.fg2,
    lineHeight: t.lhLede,
  },
  bi: { marginBottom: "4px" },
  p: { margin: 0, color: color.fg2 },
  ver: { color: color.fg3, fontSize: t.sm },
});
