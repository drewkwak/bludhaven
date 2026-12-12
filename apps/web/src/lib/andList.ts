// A list joined with "and" in the page's language. English keeps the app's own form, with no serial
// comma ("a, b and c"); other languages use Intl's, which knows their rules (Spanish writes
// "ratas e infracciones", with "e" before an "i" sound).
import { getLocale, intlLocale } from "./i18n";

export function andList(xs: readonly string[]): string {
  if (getLocale() === "en")
    return xs.length < 3 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
  return new Intl.ListFormat(intlLocale(), { type: "conjunction" }).format(xs);
}

const chinese = () => getLocale().startsWith("zh");
/** The separator between list items: "、" in Chinese, ", " otherwise. */
export const listSep = () => (chinese() ? "、" : ", ");
/** The separator between facts or clauses: "，" in Chinese, ", " otherwise. */
export const clauseSep = () => (chinese() ? "，" : ", ");
/** A sentence's closing stop: "。" in Chinese, "." otherwise. */
export const fullStop = () => (chinese() ? "。" : ".");
/** The space between sentences: none after Chinese "。", one otherwise. */
export const sentenceGap = () => (chinese() ? "" : " ");
