import * as stylex from "@stylexjs/stylex";
import { HeadContent, Outlet, Scripts, createRootRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type } from "@bludhaven/ui/tokens/type.stylex";
import appCss from "../app.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "color-scheme", content: "dark" },
      { title: "bludhaven: New York City rent, block by block" },
      { name: "description", content: "Median gross rent by census tract since 2000, after inflation, with every margin of error shown." },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "data:," },
      { rel: "preload", href: "/fonts/inter-sub.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
    ],
  }),
  component: () => (
    <Doc>
      <Outlet />
    </Doc>
  ),
  // A crash shows what happened and one way out, in the app's own style.
  errorComponent: ({ error }) => (
    <div {...stylex.props(s.nf)} role="alert">
      <p>Something broke while drawing this view.</p>
      <code {...stylex.props(s.code)}>{error instanceof Error ? error.message : String(error)}</code>
      <button type="button" onClick={() => location.reload()} {...stylex.props(s.btn)}>Reload</button>
    </div>
  ),
  notFoundComponent: () => (
    <div {...stylex.props(s.nf)}>
      <p>Nothing lives at this address.</p>
      <a href="/" {...stylex.props(s.link)}>Back to the city</a>
    </div>
  ),
});

function Doc({ children }: { children: ReactNode }) {
  return (
    <html lang="en" {...stylex.props(s.html)}>
      <head>
        <HeadContent />
        {import.meta.env.DEV ? <link rel="stylesheet" href="/virtual:stylex.css" /> : null}
      </head>
      <body {...stylex.props(s.body)}>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

const s = stylex.create({
  html: { colorScheme: "dark", backgroundColor: color.void },
  body: { backgroundColor: color.void, color: color.fg, fontFamily: type.family, fontSize: type.md, lineHeight: type.lh },
  nf: { display: "grid", placeContent: "center", gap: "12px", height: "100%", color: color.fg2 },
  link: { color: color.fg },
  code: { color: color.fg3, fontSize: "12px", maxWidth: "60ch" },
  btn: { justifySelf: "start", borderWidth: 0, backgroundColor: "transparent", padding: 0, color: color.fg, borderBottom: `1px solid ${color.rule2}`, minHeight: "24px" },
});
