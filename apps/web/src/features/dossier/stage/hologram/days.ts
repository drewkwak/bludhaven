// The days the sun view offers (ADR 0023), in New York time. Small and dependency-free: the building
// page holds this state before the 3D chunk loads.
export type SunKey = "dec" | "mar" | "jun" | "today";
export interface SunDayChoice {
  key: SunKey;
  label: string;
  note: string;
  day: string;
}

const NY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const NY_HM = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Today in New York, YYYY-MM-DD. */
export const nyToday = (now = new Date()) => NY.format(now);
/** The New York clock now, minutes after midnight. */
export function nyMinuteNow(now = new Date()) {
  const [h, m] = NY_HM.format(now).split(":").map(Number);
  return (h ?? 12) * 60 + (m ?? 0);
}

export function sunDays(now = new Date()): SunDayChoice[] {
  const today = nyToday(now),
    y = today.slice(0, 4);
  return [
    { key: "today", label: "Today", note: "", day: today },
    { key: "dec", label: "Dec 21", note: "shortest day", day: `${y}-12-21` },
    { key: "mar", label: "Mar 20", note: "equinox", day: `${y}-03-20` },
    { key: "jun", label: "Jun 21", note: "longest day", day: `${y}-06-21` },
  ];
}
