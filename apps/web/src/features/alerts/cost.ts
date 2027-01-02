// What a day of use costs at Cloudflare, as a month at that pace. Cloudflare's own budget email comes
// once the money is spent; this reads the last 24 hours, so a climb shows within a day. Also used by
// scripts/ops/capacity.ts.

/** A month's pace, in dollars with the plan, that earns an alert. */
export const COST_ALERT = 30;

/** A day's metered use of the whole account. */
export interface DayUse {
  requests: number;
  cpuMs: number;
  reads: number;
  writes: number;
}

/** Workers Paid and R2 list prices (December 2026): what the plan includes each month, and dollars per million after it. */
const PLAN = 5;
const PRICES: Record<keyof DayUse, { name: string; included: number; perMillion: number }> = {
  reads: { name: "storage reads", included: 10e6, perMillion: 0.36 },
  cpuMs: { name: "computing", included: 30e6, perMillion: 0.02 },
  requests: { name: "requests", included: 10e6, perMillion: 0.3 },
  writes: { name: "storage writes", included: 1e6, perMillion: 4.5 },
};
const MONTH_DAYS = 30.4;

/** The month this day's pace comes to, and its parts, largest first. Leaves out stored data, which moves slowly. */
export function monthAtPace(day: DayUse): { total: number; parts: { name: string; dollars: number }[] } {
  const parts = (["reads", "cpuMs", "requests", "writes"] as const)
    .map((k) => {
      const { name, included, perMillion } = PRICES[k];
      return { name, dollars: (Math.max(0, day[k] * MONTH_DAYS - included) / 1e6) * perMillion };
    })
    .sort((a, b) => b.dollars - a.dollars);
  return { total: PLAN + parts.reduce((sum, p) => sum + p.dollars, 0), parts };
}

const QUERY = `query($acc: String!, $since: Time!, $week: Time!, $until: Time!) { viewer { accounts(filter: {accountTag: $acc}) {
  w: workersInvocationsAdaptive(limit: 1, filter: {datetime_geq: $since, datetime_leq: $until}) { sum { requests cpuTimeUs } }
  r: r2OperationsAdaptiveGroups(limit: 100, filter: {datetime_geq: $since, datetime_leq: $until}) { sum { requests } dimensions { actionType } }
  week: r2OperationsAdaptiveGroups(limit: 100, filter: {datetime_geq: $week, datetime_leq: $until}) { sum { requests } dimensions { actionType } } } } }`;
interface Ops {
  sum: { requests: number };
  dimensions: { actionType: string };
}
interface Answer {
  data?: {
    viewer?: {
      accounts?: {
        w: { sum: { requests: number; cpuTimeUs: number } }[];
        r: Ops[];
        week: Ops[];
      }[];
    };
  } | null;
  errors?: { message: string }[] | null;
}
/** R2's cheap operations (Class B); deletes are free, and everything else is billed as a write. */
const READ = /^(Get|Head)|^UsageSummary$/;
const FREE = /^(Delete|AbortMultipart)/;

/**
 * The 24 hours before `at`, from Cloudflare's analytics. Writes are the week's daily average: the
 * morning refresh makes nearly all of them, three times as many on some days as on others. Throws when
 * it can't be read, without naming the account.
 */
export async function dayUse(c: { token: string; account: string }, at: number): Promise<DayUse> {
  const back = (days: number) => new Date(at - days * 24 * 3_600_000).toISOString();
  const r = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { authorization: `Bearer ${c.token}`, "content-type": "application/json" },
    body: JSON.stringify({
      query: QUERY,
      variables: {
        acc: c.account,
        since: back(1), week: back(7),
        until: back(0),
      },
    }),
  });
  const body: Answer = await r.json();
  const a = body.data?.viewer?.accounts?.[0];
  if (!a)
    throw new Error(
      `usage ${r.status} ${(body.errors?.[0]?.message ?? "no data").replaceAll(c.account, "account").slice(0, 200)}`,
    );
  const ops = (rows: Ops[], want: (kind: string) => boolean) =>
    rows.filter((o) => want(o.dimensions.actionType)).reduce((sum, o) => sum + o.sum.requests, 0);
  return {
    requests: a.w[0]?.sum.requests ?? 0,
    cpuMs: (a.w[0]?.sum.cpuTimeUs ?? 0) / 1000,
    reads: ops(a.r, (k) => READ.test(k)),
    writes: ops(a.week, (k) => !READ.test(k) && !FREE.test(k)) / 7,
  };
}
