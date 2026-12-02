// The days the sun view offers (ADR 0023), in New York time. Small and dependency-free: the building
// page holds this state before the 3D chunk loads.
import { m } from "../../../../paraglide/messages.js";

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
    { key: "today", label: m.bld_day_today(), note: "", day: today },
    { key: "dec", label: m.bld_day_dec(), note: m.bld_day_dec_note(), day: `${y}-12-21` },
    { key: "mar", label: m.bld_day_mar(), note: m.bld_day_mar_note(), day: `${y}-03-20` },
    { key: "jun", label: m.bld_day_jun(), note: m.bld_day_jun_note(), day: `${y}-06-21` },
  ];
}

/**
 * The clock minute that tells a day's story: with "loss", the middle of the stretch where the planned
 * buildings take sun from the most floors; with "sun" (or when they take none), the middle of the stretch
 * with the most floors in sun.
 */
export function telling(d: { minutes: readonly number[]; floors: readonly (readonly number[])[]; kept: readonly (readonly number[])[] | null }, aim: "sun" | "loss"): number {
  const at = (k: number) => d.floors.reduce((n, f, i) => n + (aim === "loss" && d.kept ? (f[k] ?? 0) - (d.kept[i]?.[k] ?? 0) : (f[k] ?? 0)), 0);
  const score = d.minutes.map((_, k) => at(k));
  const best = Math.max(0, ...score);
  if (best === 0) return aim === "loss" ? telling(d, "sun") : Math.round((d.minutes[0]! + d.minutes[d.minutes.length - 1]!) / 20) * 10;
  const ks = score.flatMap((v, k) => (v === best ? [k] : []));
  return d.minutes[ks[Math.floor(ks.length / 2)]!]!;
}

/**
 * A plain call on the winter sun (QA-117, "is 8 hours good?"): the share of the hours the sun is up that
 * the top and ground floors get, on average.
 */
/**
 * How sunny a home is on the shortest day, the one grading that the Sunlight box and the home report's
 * headline both use, so they never disagree (QA-183).
 */
export type SunLevel = "sunny" | "upper" | "fair" | "little" | "none";
export function sunLevel(top: number, ground: number, up: number): SunLevel {
  if (top < 0.5) return "none";
  if (top < 2) return "little";
  if (top >= up * 0.75) return ground >= up * 0.5 ? "sunny" : "upper";
  return "fair";
}
const VERDICT: Record<SunLevel, () => string> = {
  sunny: m.bld_sun_v_sunny,
  upper: m.bld_sun_v_upper,
  fair: m.bld_sun_v_fair,
  little: m.bld_sun_v_little,
  none: m.bld_sun_v_none,
};
export const sunVerdict = (top: number, ground: number, up: number): string => VERDICT[sunLevel(top, ground, up)]();

/** On a lot with several buildings, the hours are its sunniest wall on each floor: say so (QA-184). */
export const acrossWords = (buildings: number) => (buildings > 1 ? m.bld_sun_across({ n: buildings }) : "");

/**
 * What the planned buildings take, the one answer the page's Sunlight box and the 3D view's label both
 * say (QA-115): hours of direct sun on each floor without and with them, and the floor that loses the
 * most (the lowest within ten minutes of the most). Null when they take none.
 */
export function planLoss(hours: readonly number[], kept: readonly number[]): { floor: number; from: number; to: number; lost: number; every: boolean } | null {
  const lost = hours.map((h, i) => Math.max(0, h - (kept[i] ?? h)));
  const most = Math.max(0, ...lost);
  if (most < 1 / 120) return null;
  const i = lost.findIndex((x) => x >= most - 1 / 6 + 1e-9);
  return { floor: i + 1, from: hours[i]!, to: kept[i]!, lost: lost[i]!, every: hours.length > 1 && lost.every((x) => x > 0) };
}

/** "the ground floor" or "floor 4", the same on the page and in the 3D view. */
export const floorWords = (f: number) => (f === 1 ? m.bld_floor_ground() : m.bld_floor_n({ n: f }));

/** Sun lost, said the same on the page and in the 3D view: "about 20 minutes", "about 1½ hours". */
export function lossWords(h: number): string {
  if (h < 0.75) return m.bld_loss_minutes({ n: Math.max(10, Math.round((h * 60) / 10) * 10) });
  const r = Math.round(h * 2) / 2;
  return m.bld_sun_about_hours({ count: r, x: r % 1 ? `${Math.floor(r)}½` : String(r) });
}

/** DOB's own page for a job: BIS jobs (nine digits) have one; DOB NOW jobs are looked up on its public portal. */
export const dobJobUrl = (job: string) =>
  /^\d{9}$/.test(job) ? `https://a810-bisweb.nyc.gov/bisweb/JobsQueryByNumberServlet?passjobnumber=${job}` : /^[A-Z]\d{8}$/.test(job) ? "https://a810-dobnow.nyc.gov/publish/Index.html#!/" : null;

/**
 * Hours of daylight to the quarter hour ("9¼"): sunrise to sunset is a clock span the sun view shows
 * to the minute, so a half-hour rounding read wrong beside it (QA r67b: 7:17 AM to 4:32 PM said "9½").
 */
export function daylightHours(up: number): string {
  const q = Math.round(up * 4) / 4;
  const whole = Math.floor(q);
  const part = ["", "¼", "½", "¾"][Math.round((q - whole) * 4)]!;
  return `${whole || (part ? "" : "0")}${part}`;
}

/** "~7½ h", "<½ h", "none": hours of sun rounded to the half hour, short. */
export function sunHoursShort(h: number): string {
  const r = Math.round(h * 2) / 2;
  if (r <= 0) return h > 0 ? "<½ h" : m.bld_sun_short_none();
  const whole = Math.floor(r);
  return `~${r % 1 ? `${whole || ""}½` : whole} h`;
}

/** When in the day a floor's sun comes: "mostly afternoon", or null with too little sun to say. */
export function sunWhen(hours: number, pm: number | undefined, up: number): string | null {
  if (pm == null || hours < 0.5) return null;
  const share = pm / hours;
  // "All day" only within 45 minutes of sunrise to sunset; a balanced day shorter than that says nothing.
  if (hours >= up - 0.75) return m.bld_sun_all_day();
  if (share >= 0.6) return m.bld_sun_afternoon();
  if (share <= 0.4) return m.bld_sun_morning();
  return null;
}

/**
 * The home report's short line on winter sun: "~9 h top floor, mostly afternoon · ~7½ h ground", or
 * "~2 h, mostly afternoon" for one floor. When the sun comes is the top floor's, where most of it is.
 */
export function winterSunLine(b: { hours: number[]; pm?: number[]; up: number }): string {
  const n = b.hours.length;
  const top = b.hours[n - 1] ?? 0,
    ground = b.hours[0] ?? 0;
  if (top < 0.25) return m.bld_sun_almost_none();
  // When the sun comes sits next to the floor it describes, not at the end where it reads as the whole building's.
  const when = sunWhen(top, b.pm?.[n - 1], b.up);
  const tail = when ? `, ${when}` : "";
  if (n <= 1) return `${sunHoursShort(top)}${tail}`;
  // "Every floor" only when the two round the same, so it never contradicts the floor bars.
  if (sunHoursShort(top) === sunHoursShort(ground)) return m.bld_sun_line_every({ h: sunHoursShort(top), when: tail });
  return m.bld_sun_line_floors({ top: sunHoursShort(top), when: tail, ground: sunHoursShort(ground) });
}
