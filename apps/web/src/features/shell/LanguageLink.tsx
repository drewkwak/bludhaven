// The same page in each other language the site offers, by the language's own name ("Español" on an
// English page, "English" on a Spanish one). A link in another language loads the page anew, since
// the language is read from the URL at load (lib/instantLinks leaves it to the browser).
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { useRouterState } from "@tanstack/react-router";
import { getLocale, INDEXED, localPath, NATIVE_NAME } from "../../lib/i18n";
import { deLocalizeHref } from "../../paraglide/runtime.js";

export function LanguageLink({ sx }: { sx?: StyleXStyles }) {
  const here = useRouterState({ select: (x) => x.location.href });
  const now = getLocale();
  const path = deLocalizeHref(here);
  return INDEXED.filter((l) => l !== now).map((l) => (
    <a key={l} href={localPath(path, l)} hrefLang={l} lang={l} rel="alternate" {...stylex.props(sx)}>
      {NATIVE_NAME[l]}
    </a>
  ));
}
