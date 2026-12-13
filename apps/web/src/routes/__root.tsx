import "../lib/trusted-types"; // first: the page enforces Trusted Types
import * as stylex from "@stylexjs/stylex";
import { HeadContent, Outlet, Scripts, createRootRoute, useRouter, useRouterState } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { Logo } from "../features/brand/Logo";
import { type } from "@bludhaven/ui/tokens/type.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import appCss from "../app.css?url";
// Content-hashed by Vite, so it is served from /assets/ with immutable caching, and the preload
// below and the @font-face in app.css name the same URL.
import fontUrl from "../fonts/hanken-sub.woff2?url";
import { getSite } from "../features/seo/site";
import { getMoney } from "../features/money/money";
import { getAskFlags } from "../features/ask/flags";
import { startFieldVitals } from "../features/perf/field";
import { trackFrom, trackView } from "../features/analytics/lazy";
import { homeDescription, homeTitle, SITE_NAME } from "../features/seo/head";
import { isChunkError, reloadOnce, watchStaleChunks } from "../lib/staleChunk";
import { instantLinks, type LinkRouter } from "../lib/instantLinks";
import { NavLine } from "../features/shell/NavLine";
import { getLocale, localHref } from "../lib/i18n";
import { answered, offerFor, QUIET_PATH, type Offered } from "../lib/langOffer";
import { m } from "../paraglide/messages.js";
import { getThemePick, ThemeProvider, type ThemePick } from "../lib/theme";

export const Route = createRootRoute({
  // The deployment's origin and indexing switch, read once on the server and hydrated with the
  // page; client navigations never refetch it.
  // The money config (ADR 0030) rides along the same way: what is switched on, never per visitor.
  // The theme pick (lib/theme) too: the cookie is read once, and the switch takes over in the page.
  loader: async () => ({ site: await getSite(), money: await getMoney(), ask: await getAskFlags(), theme: await getThemePick() }),
  staleTime: Infinity,
  shouldReload: false,
  // Defaults; every route sets its own title, description, canonical and cards (features/seo).
  head: ({ loaderData }) => ({
    meta: [
      { charSet: "utf-8" },
      // Ownership-check tags (SITE_VERIFY) are written by the server as the first thing in <head>
      // (server.ts), since some verifiers read only the first meta tag.
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "color-scheme", content: loaderData?.theme ?? "light dark" },
      { title: `${homeTitle()} · ${SITE_NAME}` },
      { name: "description", content: homeDescription() },
      { name: "robots", content: loaderData?.site.index ? "index, follow" : "noindex, follow" },
      { property: "og:site_name", content: SITE_NAME },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/site.webmanifest" },
      { rel: "preload", href: fontUrl, as: "font", type: "font/woff2", crossOrigin: "anonymous" },
    ],
  }),
  component: () => (
    <Doc>
      <Outlet />
    </Doc>
  ),
  // A crash shows what happened and one way out, in the app's own style.
  errorComponent: ({ error }) => (isChunkError(error) && typeof window !== "undefined" && reloadOnce() ? null : (
    <main {...stylex.props(s.nf)}>
      <a href={localHref("/")} {...stylex.props(s.home)}><Logo /></a>
      <h1 {...stylex.props(s.h1)} role="alert">{m.root_error_title()}</h1>
      <code {...stylex.props(s.code)}>{error instanceof Error ? error.message : String(error)}</code>
      <button type="button" onClick={() => location.reload()} {...stylex.props(s.btn)}>{m.root_error_reload()}</button>
    </main>
  )),
  notFoundComponent: () => (
    <main {...stylex.props(s.nf)}>
      <a href={localHref("/")} {...stylex.props(s.home)}><Logo /></a>
      <h1 {...stylex.props(s.h1)}>{m.root_not_found_title()}</h1>
      <a href={localHref("/")} {...stylex.props(s.link)}>{m.root_not_found_back()}</a>
    </main>
  ),
});

// The one-time language offer is fetched only for a browser that would see it.
const LangOffer = lazy(() => import("../features/shell/LangOffer"));

function Doc({ children }: { children: ReactNode }) {
  const theme = Route.useLoaderData({ select: (d) => d.theme });
  return <ThemeProvider initial={theme ?? null}>{(pick) => <Page pick={pick}>{children}</Page>}</ThemeProvider>;
}

function Page({ pick, children }: { pick: ThemePick; children: ReactNode }) {
  useEffect(startFieldVitals, []);
  useEffect(watchStaleChunks, []);
  // Hover hints stay inside the window (lib/tips): every title on the page is drawn by it. Loaded
  // after the page draws, so it costs the first load nothing.
  useEffect(() => {
    let stop: (() => void) | undefined;
    let gone = false;
    void import("../lib/tips").then((mod) => {
      if (!gone) stop = mod.installTips();
    });
    return () => {
      gone = true;
      stop?.();
    };
  }, []);
  // Links between pages open in place, fetched while the pointer rests on them (lib/instantLinks).
  const router = useRouter();
  // The router takes { href } for these at run time; its types ask for { to }.
  useEffect(() => instantLinks(router as unknown as LinkRouter), [router]);
  // A page opened at a section stays on it while the rest of the page draws (QA-281).
  useEffect(() => {
    if (!location.hash) return;
    let stop: (() => void) | undefined;
    let gone = false;
    void import("../lib/hashLanding").then((mod) => {
      if (!gone) stop = mod.holdHashTarget();
    });
    return () => {
      gone = true;
      stop?.();
    };
  }, []);
  // One page view per route (ADR 0017): queued in memory, sent with the page's one beacon when hidden.
  const path = useRouterState({ select: (x) => x.location.pathname });
  useEffect(() => trackView(path), [path]);
  // Where the visit came from, once (C12 "from"): the pier.nyc/ig link or another site's host.
  useEffect(() => trackFrom(), []);
  // The page in the browser's own language, offered once (lib/langOffer), after the page has drawn.
  const [offer, setOffer] = useState<Offered>();
  useEffect(() => {
    if (QUIET_PATH.test(path)) return;
    let store: Storage | undefined;
    try {
      store = localStorage;
    } catch {
      return;
    }
    if (answered(store)) return;
    const to = offerFor(navigator.languages ?? [navigator.language], getLocale());
    if (!to) return;
    const wait = setTimeout(() => setOffer(to), 600);
    return () => clearTimeout(wait);
    // Decided on the first page of the visit; later route changes keep that answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <html lang={getLocale()} data-theme={pick ?? undefined} {...stylex.props(s.html, pick === "light" && s.light, pick === "dark" && s.dark)}>
      <head>
        <HeadContent />
        {import.meta.env.DEV ? <link rel="stylesheet" href="/virtual:stylex.css" /> : null}
      </head>
      <body {...stylex.props(s.body)}>
        <NavLine />
        {children}
        {offer ? (
          <Suspense fallback={null}>
            <LangOffer to={offer} />
          </Suspense>
        ) : null}
        <Scripts />
      </body>
    </html>
  );
}

const s = stylex.create({
  // Follows the device unless the reader picked a theme (lib/theme): every color token is a
  // light-dark() pair resolved by this.
  html: { colorScheme: "light dark", backgroundColor: color.window, "--bh-focus": color.ice, "--bh-touch": layout.touch, "--bh-radius": shape.radius,
    "--bh-press": motion.press, "--bh-press-scale": motion.pressScale, "--bh-ease-out": motion.easeOut, "--bh-page": motion.sheet, "--bh-nudge": motion.nudge },
  light: { colorScheme: "light" },
  dark: { colorScheme: "dark" },
  body: { backgroundColor: color.window, color: color.fg, fontFamily: type.family, fontSize: type.md, lineHeight: type.lh },
  nf: { display: "grid", placeContent: "center", gap: "12px", height: "100%", color: color.fg2 },
  home: { justifySelf: "start", marginBottom: "12px" },
  h1: { margin: 0, fontSize: "inherit", fontWeight: "inherit" },
  link: { color: color.fg },
  code: { color: color.fg3, fontSize: type.xs, maxWidth: "60ch" },
  btn: { justifySelf: "start", borderWidth: 0, backgroundColor: "transparent", padding: 0, color: color.fg, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2, minHeight: "24px" },
});
