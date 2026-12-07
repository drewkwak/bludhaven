// The site's contact address (Site.contact): press, partnerships, ads and other business. Bug reports
// and ideas go to /suggest instead.
//
// The server page carries the address as split text and no mailto; the link is added after the page
// loads. That keeps it out of the reach of simple address scrapers and of edge rewriting of
// addresses in HTML, which would otherwise make the server page and the hydrated page differ.
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ComponentProps } from "react";
import { siteOf } from "../seo/head";

/** The deployment's contact address, or undefined where none is configured. */
export const useContact = (): string | undefined => useRouterState({ select: (s) => siteOf(s.matches)?.contact });

/** The address as a mailto link. Renders nothing where none is configured. */
export function ContactLink(props: Omit<ComponentProps<"a">, "href" | "children">) {
  const to = useContact();
  const [live, setLive] = useState(false);
  useEffect(() => setLive(true), []);
  if (!to) return null;
  const at = to.indexOf("@");
  return (
    <a {...props} {...(live ? { href: `mailto:${to}` } : {})}>
      {to.slice(0, at)}
      {"@"}
      {to.slice(at + 1)}
    </a>
  );
}
