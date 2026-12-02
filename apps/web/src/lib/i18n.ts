// The page's language (ADR 0037). Paraglide reads it from the URL: English at the bare path, other
// languages under their prefix (/es/…). Every per-language table here is keyed by Locale, so adding
// a language to project.inlang/settings.json fails the type check until each one has its entry.
import { getLocale, localizeHref, locales, type Locale } from "../paraglide/runtime.js";

export { getLocale, locales, type Locale };

/**
 * The tag Intl formatters get. New York conventions for every language: es-US writes 1,234.5 and
 * $1,234 the way New Yorkers read them, where es-ES would write 1.234,5 €.
 */
const INTL: Record<Locale, string> = { en: "en-US", es: "es-US" };
/** Open Graph's locale format. */
const OG: Record<Locale, string> = { en: "en_US", es: "es_US" };
/** Each language's name in itself, for a language picker. */
export const NATIVE_NAME: Record<Locale, string> = { en: "English", es: "Español" };

/**
 * Languages search engines may index. A language joins once its pages are translated end to end;
 * until then its pages are noindex and stay out of the sitemap, so a half-translated page never
 * becomes a search result.
 */
export const INDEXED: readonly Locale[] = ["en"];

export const intlLocale = (l: Locale = getLocale()) => INTL[l];
export const ogLocale = (l: Locale = getLocale()) => OG[l];
export const isIndexed = (l: Locale = getLocale()) => INDEXED.includes(l);

/** The same page in each indexed language, for hreflang links; x-default is the English page. */
export function alternates(path: string, abs: (p: string) => string) {
  const links = INDEXED.map((l) => ({ rel: "alternate", hrefLang: l, href: abs(localizeHref(path, { locale: l })) }));
  return links.length > 1
    ? [...links, { rel: "alternate", hrefLang: "x-default", href: abs(localizeHref(path, { locale: "en" })) }]
    : [];
}

/** A path in the current page's language, for links built outside the router (share links, canonical). */
export const localPath = (path: string, l: Locale = getLocale()) => localizeHref(path, { locale: l });
