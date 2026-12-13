// The one-time offer to read Pier in the browser's own language. The page's language still comes from
// the URL alone (ADR 0037): nothing redirects, crawlers see every page as linked, and the offer is
// drawn in the browser after load, so the cached HTML never varies by visitor. Pure, so it is tested
// without a browser; the answer lives in the visitor's own localStorage and never leaves it.
import type { Locale } from "./i18n";

/** Where the answer is kept: a language the visitor chose, or "no". */
export const LANG_KEY = "pier.lang";

/** Pier's language for one browser tag, if Pier has it: es-*, Chinese by script or region, en-*. */
export function supported(tag: string): Locale | undefined {
  const t = tag.toLowerCase();
  const [lang, ...rest] = t.split(/[-_]/);
  if (lang === "es") return "es";
  if (lang === "en") return "en";
  if (lang !== "zh") return undefined;
  if (rest.includes("hant")) return "zh-hant";
  if (rest.includes("hans")) return "zh-hans";
  // Taiwan, Hong Kong and Macau write Traditional; the mainland, Singapore and a bare "zh" Simplified.
  return rest.some((r) => r === "tw" || r === "hk" || r === "mo") ? "zh-hant" : "zh-hans";
}

/**
 * The language to offer, or undefined: the first language Pier has in the browser's list, when the
 * page is in another one. English is never offered: many New Yorkers who read Spanish or Chinese keep
 * their phone in English, and a reader on /es chose it.
 */
export function offerFor(langs: readonly string[], page: Locale): Offered | undefined {
  const first = langs.map(supported).find((l) => l !== undefined);
  return first && first !== page && first !== "en" ? first : undefined;
}

/** A language the offer can name. */
export type Offered = Exclude<Locale, "en">;

/** Pages where the offer stays away: stories (mostly English only) and the private ops pages. */
export const QUIET_PATH = /^\/(?:s|ops|internal)(?:\/|$)/;

/** The offer's words, each in the language it offers, so a reader who can't read the page can read it. */
export const OFFER_TEXT: Record<Offered, { ask: string; yes: string; no: string }> = {
  es: { ask: "¿Ver Pier en español?", yes: "Cambiar a español", no: "No, gracias" },
  "zh-hans": { ask: "用中文浏览 Pier？", yes: "切换到中文", no: "不用了" },
  "zh-hant": { ask: "用中文瀏覽 Pier？", yes: "切換到中文", no: "不用了" },
};

/** Whether the visitor has answered (or picked a language from the menu) already. */
export function answered(store: Pick<Storage, "getItem"> | undefined): boolean {
  try {
    return !!store?.getItem(LANG_KEY);
  } catch {
    return true;
  }
}

/** Keeps the answer: the language chosen, or "no". Storage turned off just means the offer may return. */
export function remember(answer: Locale | "no") {
  try {
    localStorage.setItem(LANG_KEY, answer);
  } catch {
    /* storage off */
  }
}
