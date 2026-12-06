// Numbers as the dossier panels say them.
import { intlLocale } from "./i18n";

/** A signed whole percent with a true minus sign: "+12%", "−4%". */
export const signedPct = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`;
/** Whole dollars in the reader's locale: "$2,450". */
export const usd = (v: number) => `$${Math.round(v).toLocaleString(intlLocale())}`;
