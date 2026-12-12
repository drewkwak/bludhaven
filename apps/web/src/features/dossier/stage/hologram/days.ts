// The days and summaries the sun view offers (ADR 0023), in New York time.
import { m } from "../../../../paraglide/messages.js";

export type SunKey = "dec" | "mar" | "jun" | "today";
export interface SunDayChoice {
  key: SunKey;
  label: string;
  note: string;
  day: string;
}

const NY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const NY_HM = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export const nyToday = (now = new Date()) => NY.format(now);
export function nyMinuteNow(now = new Date()) {
  const [h, min] = NY_HM.format(now).split(":").map(Number);
  return (h ?? 12) * 60 + (min ?? 0);
}

export function sunDays(now = new Date()): SunDayChoice[] {
  const today = nyToday(now), y = today.slice(0, 4);
  return [
    { key: "today", label: m.bld_day_today(), note: "", day: today },
    { key: "dec", label: m.bld_day_dec(), note: m.bld_day_dec_note(), day: `${y}-12-21` },
    { key: "mar", label: m.bld_day_mar(), note: m.bld_day_mar_note(), day: `${y}-03-20` },
    { key: "jun", label: m.bld_day_jun(), note: m.bld_day_jun_note(), day: `${y}-06-21` },
  ];
}

export function telling(d: { minutes: readonly number[]; floors: readonly (readonly number[])[]; kept: readonly (readonly number[])[] | null }, aim: "sun" | "loss"): number {
  const score = d.minutes.map((_, k) =>
    d.floors.reduce((n, f, i) => n + (aim === "loss" && d.kept ? (f[k] ?? 0) - (d.kept[i]?.[k] ?? 0) : (f[k] ?? 0)), 0),
  );
  const best = Math.max(0, ...score);
  if (best === 0) return aim === "loss" ? telling(d, "sun") : Math.round((d.minutes[0]! + d.minutes.at(-1)!) / 20) * 10;
  const ks = score.flatMap((v, k) => (v === best ? [k] : []));
  return d.minutes[ks[Math.floor(ks.length / 2)]!]!;
}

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
export const acrossWords = (buildings: number) => (buildings > 1 ? m.bld_sun_across({ n: buildings }) : "");

export function planLoss(hours: readonly number[], kept: readonly number[]): { floor: number; from: number; to: number; lost: number; every: boolean } | null {
  const lost = hours.map((h, i) => Math.max(0, h - (kept[i] ?? h)));
  const most = Math.max(0, ...lost);
  if (most < 1 / 120) return null;
  const i = lost.findIndex((x) => x >= most - 1 / 6 + 1e-9);
  return { floor: i + 1, from: hours[i]!, to: kept[i]!, lost: lost[i]!, every: hours.length > 1 && lost.every((x) => x > 0) };
}

export const floorWords = (f: number) => (f === 1 ? m.bld_floor_ground() : m.bld_floor_n({ n: f }));
export function lossWords(h: number): string {
  if (h < 0.75) return m.bld_loss_minutes({ n: Math.max(10, Math.round((h * 60) / 10) * 10) });
  const r = Math.round(h * 2) / 2;
  return m.bld_sun_about_hours({ count: r, x: r % 1 ? `${Math.floor(r)}½` : String(r) });
}

export const dobJobUrl = (job: string) =>
  /^\d{9}$/.test(job)
    ? `https://a810-bisweb.nyc.gov/bisweb/JobsQueryByNumberServlet?passjobnumber=${job}`
    : /^[A-Z]\d{8}$/.test(job)
      ? "https://a810-dobnow.nyc.gov/publish/Index.html#!/"
      : null;

export function daylightHours(up: number): string {
  const q = Math.round(up * 4) / 4, whole = Math.floor(q);
  const part = ["", "¼", "½", "¾"][Math.round((q - whole) * 4)]!;
  return `${whole || (part ? "" : "0")}${part}`;
}

export function sunHoursShort(h: number): string {
  const r = Math.round(h * 2) / 2;
  if (r <= 0) return h > 0 ? "<½ h" : m.bld_sun_short_none();
  const whole = Math.floor(r);
  return `~${r % 1 ? `${whole || ""}½` : whole} h`;
}

export function sunWhen(hours: number, pm: number | undefined, up: number): string | null {
  if (pm == null || hours < 0.5) return null;
  if (hours >= up - 0.75) return m.bld_sun_all_day();
  const share = pm / hours;
  return share >= 0.6 ? m.bld_sun_afternoon() : share <= 0.4 ? m.bld_sun_morning() : null;
}

export function winterSunLine(b: { hours: number[]; pm?: number[]; up: number }): string {
  const n = b.hours.length, top = b.hours[n - 1] ?? 0, ground = b.hours[0] ?? 0;
  if (top < 0.25) return m.bld_sun_almost_none();
  const when = sunWhen(top, b.pm?.[n - 1], b.up);
  const tail = when ? `, ${when}` : "";
  if (n <= 1) return `${sunHoursShort(top)}${tail}`;
  if (sunHoursShort(top) === sunHoursShort(ground)) return m.bld_sun_line_every({ h: sunHoursShort(top), when: tail });
  return m.bld_sun_line_floors({ top: sunHoursShort(top), when: tail, ground: sunHoursShort(ground) });
}
