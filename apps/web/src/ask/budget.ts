// The spend cap's arithmetic (Ask plan, "A hard cap keeps the bill fixed"), kept pure so it is
// tested without a Durable Object. Each day may spend its even share of what is left in the month;
// one session at most 20% of that share (and 100 questions), one IP at most 30% (and 500, since a
// whole office shares one network address). A question reserves its worst case before it runs and
// settles to its real cost after.

export interface Limits {
  monthCap: number;
  sessionShare: number;
  ipShare: number;
  sessionQuestions: number;
  ipQuestions: number;
  /** What one question reserves: the meter (ask/meter.ts) stops its model calls there. */
  ceiling: number;
  /** What one deep analysis reserves (up to 6 calls of 2,500 output tokens over a long prompt). */
  deepCeiling: number;
}

export const LIMITS: Limits = { monthCap: 15, sessionShare: 0.2, ipShare: 0.3, sessionQuestions: 100, ipQuestions: 500, ceiling: 0.01, deepCeiling: 0.03 };

export interface Usage {
  month: number;
  /** Spent before today, this month. */
  monthBeforeToday: number;
  day: number;
  session: { spent: number; questions: number };
  ip: { spent: number; questions: number };
  /** Questions left in the shared pool. */
  pool?: number;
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

export type Verdict = { ok: true } | { ok: false; reason: "empty" | "month" | "day" | "session" | "ip" };

/**
 * Admit one question. The shared pool comes first (it is what visitors see), then the dollar caps,
 * which mirror the AI Gateway's own spend limit and stop a burst from taking a day's share at once.
 * `pass` is the owner's or QA's pass: the session and network limits don't apply to it.
 */
export function admit(l: Limits, u: Usage, daysLeft: number, cost = l.ceiling, pass = false): Verdict {
  // The pool must cover the question's worst case, which is what reserve() holds from it, so
  // questions running at once can never draw it below zero between them.
  if (u.pool !== undefined && u.pool < Math.max(1, unitsFor(cost))) return { ok: false, reason: "empty" };
  if (u.month + cost > l.monthCap) return { ok: false, reason: "month" };
  const share = dayShare(l, u.monthBeforeToday, daysLeft);
  if (u.day + cost > share) return { ok: false, reason: "day" };
  // A pass (ask/pass.ts) skips the per-visitor limits, never the month or the day.
  if (pass) return { ok: true };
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

// The shared question pool (ADR 0016). Everyone draws from one count of model-answered questions.
// It starts at POOL.start, and contributions through Stripe top it up. Cached answers, refusals
// the decision model makes for free, views opened from follow-ups, the map and building pages
// never draw from it.

export const POOL = {
  /** Questions the pool starts with, before anyone contributes. */
  start: 10_000,
  /**
   * What one pool question is budgeted at, in US dollars. A typical answer costs about $0.0003;
   * pricing a question a little higher keeps the pool honest when a question takes the small model
   * several turns. A deep analysis draws as many questions as its cost covers.
   */
  question: 0.0005,
  /** The share of each contribution kept to run the site (hosting, data, upkeep). */
  margin: 0.25,
  /** Stripe's standard US card fee, used to show the split before paying and to credit after. */
  feePct: 0.029,
  feeFixed: 0.3,
  /** A visitor may ask this many questions a day before a Turnstile check (when one is set up). */
  freeBeforeCheck: 3,
} as const;

export type PoolTerms = Pick<typeof POOL, "question" | "margin" | "feePct" | "feeFixed">;

/** How many pool questions one answer draws: none if no model ran, else at least one. */
export function unitsFor(cost: number, question: number = POOL.question): number {
  return cost > 0 ? Math.max(1, Math.ceil(cost / question - 1e-9)) : 0;
}

/** Where a contribution of `usd` goes, in dollars, and how many questions it adds. */
export function split(usd: number, t: PoolTerms = POOL) {
  const fee = Math.min(usd, Math.round((usd * t.feePct + t.feeFixed) * 100) / 100);
  const site = Math.round((usd - fee) * t.margin * 100) / 100;
  const questionsUsd = Math.max(0, Math.round((usd - fee - site) * 100) / 100);
  return { usd, fee, site, questionsUsd, questions: Math.floor(questionsUsd / t.question + 1e-9) };
}
