// The spend cap's arithmetic (Ask plan, "A hard cap keeps the bill fixed"), kept pure so it is
// tested without a Durable Object. Each day may spend its even share of what is left in the month;
// one session at most 20% of that share (and 20 questions), one IP at most 30% (and 40). A question
// reserves its worst case before it runs and settles to its real cost after.

export interface Limits {
  monthCap: number;
  sessionShare: number;
  ipShare: number;
  sessionQuestions: number;
  ipQuestions: number;
  /** The most one question can cost (6 small-model calls at 1,500 output tokens each). */
  ceiling: number;
}

export const LIMITS: Limits = { monthCap: 15, sessionShare: 0.2, ipShare: 0.3, sessionQuestions: 20, ipQuestions: 40, ceiling: 0.01 };

export interface Usage {
  month: number;
  /** Spent before today, this month. */
  monthBeforeToday: number;
  day: number;
  session: { spent: number; questions: number };
  ip: { spent: number; questions: number };
}

/** New York calendar parts for a timestamp. */
export function nyDay(t: number): { month: string; day: string; daysLeft: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(t)).map((x) => [x.type, x.value]),
  );
  const y = Number(p.year), m = Number(p.month), d = Number(p.day);
  const inMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { month: `${p.year}-${p.month}`, day: `${p.year}-${p.month}-${p.day}`, daysLeft: inMonth - d + 1 };
}

export const dayShare = (l: Limits, monthBeforeToday: number, daysLeft: number) => Math.max(0, l.monthCap - monthBeforeToday) / Math.max(1, daysLeft);

export type Verdict = { ok: true } | { ok: false; reason: "month" | "day" | "session" | "ip" };

export function admit(l: Limits, u: Usage, daysLeft: number, cost = l.ceiling): Verdict {
  if (u.month + cost > l.monthCap) return { ok: false, reason: "month" };
  const share = dayShare(l, u.monthBeforeToday, daysLeft);
  if (u.day + cost > share) return { ok: false, reason: "day" };
  if (u.session.questions >= l.sessionQuestions || u.session.spent + cost > share * l.sessionShare) return { ok: false, reason: "session" };
  if (u.ip.questions >= l.ipQuestions || u.ip.spent + cost > share * l.ipShare) return { ok: false, reason: "ip" };
  return { ok: true };
}

/** Prices in US dollars per million tokens (Cloudflare model pages, Nov 2026). */
export const PRICES: Record<string, { in: number; cached?: number; out: number }> = {
  "@cf/cloudflare/clef-flash": { in: 0.038, out: 0 },
  "meta/muse-ember-1.0": { in: 0.1, cached: 0.004, out: 0.5 },
  "@cf/zai-org/glm-4.7-flash": { in: 0.0605, out: 0.4 },
};

export function costOf(model: string, u: { in: number; cached?: number; out: number }): number {
  const p = PRICES[model];
  if (!p) return 0;
  const cached = u.cached ?? 0;
  return ((u.in - cached) * p.in + cached * (p.cached ?? p.in) + u.out * p.out) / 1e6;
}
