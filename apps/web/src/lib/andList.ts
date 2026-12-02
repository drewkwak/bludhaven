// A list joined with "and" in the page's language. English keeps the app's own form, with no serial
// comma ("a, b and c"); other languages use Intl's, which knows their rules (Spanish writes
// "ratas e infracciones", with "e" before an "i" sound).
import { getLocale, intlLocale } from "./i18n";

export function andList(xs: readonly string[]): string {
  if (getLocale() === "en")
    return xs.length < 3 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
  return new Intl.ListFormat(intlLocale(), { type: "conjunction" }).format(xs);
}
