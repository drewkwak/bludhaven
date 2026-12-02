// Day and month names in the page's language, from Intl (English gives "Tue", "Jan", "January";
// Spanish "mar", "ene", "enero"). Dates are fixed UTC days, so the time zone never shifts a name.
import { intlLocale } from "./i18n";

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(intlLocale(), { ...o, timeZone: "UTC" });

/** Sunday is 0. 2026-01-04 was a Sunday. */
export const shortDay = (dow: number) => fmt({ weekday: "short" }).format(new Date(Date.UTC(2026, 0, 4 + dow)));
/** January is 0. */
export const shortMonth = (m: number) => fmt({ month: "short" }).format(new Date(Date.UTC(2026, m, 1)));
/** January is 0. */
export const longMonth = (m: number) => fmt({ month: "long" }).format(new Date(Date.UTC(2026, m, 1)));
