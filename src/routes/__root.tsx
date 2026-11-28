import type { ReactNode } from "react";
import appCss from "../app.css?url";
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
} from "@tanstack/react-router";

const FONT_CSS = `@font-face{font-family:InterSub;src:url(/fonts/inter-sub.woff2) format("woff2");font-weight:400 600;font-display:swap}
@font-face{font-family:InterFallback;src:local("Arial");size-adjust:107%;ascent-override:90%;descent-override:22%;line-gap-override:0%}
html{font-family:InterSub,InterFallback,system-ui,sans-serif}`;

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "NYC rent change since 2010" },
      {
        name: "description",
        content: "Inflation-adjusted rent change by census tract.",
      },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "data:," },
      {
        rel: "preload",
        href: "/fonts/inter-sub.woff2",
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
    ],
    styles: [{ children: FONT_CSS }],
  }),
  component: RootComponent,
});

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  );
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
        {import.meta.env.DEV ? (
          <link rel="stylesheet" href="/virtual:stylex.css" />
        ) : null}
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
