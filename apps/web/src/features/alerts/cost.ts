// What a day of use costs at Cloudflare, as a month at that pace. Cloudflare's own budget email comes
// once the money is spent; this reads the last 24 hours, so a climb shows within a day. Also used by
// scripts/ops/capacity.ts.

/** A month's pace, in dollars with the plan, that earns an alert. */
export const COST_ALERT = 30;

/** The alert also needs these last hours to be as costly, so a climb that is already over sends nothing. */
export const COST_STILL_HOURS = 6;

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

const QUERY = `query($acc: String!, $since: Time!, $until: Time!) { viewer { accounts(filter: {accountTag: $acc}) {
  w: workersInvocationsAdaptive(limit: 1, filter: {datetime_geq: $since, datetime_leq: $until}) { sum { requests cpuTimeUs } }
  r: r2OperationsAdaptiveGroups(limit: 100, filter: {datetime_geq: $since, datetime_leq: $until}) { sum { requests } dimensions { actionType } } } } }`;
interface Answer {
  data?: {
    viewer?: {
      accounts?: {
        w: { sum: { requests: number; cpuTimeUs: number } }[];
        r: { sum: { requests: number }; dimensions: { actionType: string } }[];
      }[];
    };
  } | null;
  errors?: { message: string }[] | null;
}
/** R2's cheap operations (Class B); deletes are free, and everything else is billed as a write. */
const READ = /^(Get|Head)|^UsageSummary$/;
const FREE = /^(Delete|AbortMultipart)/;

/**
 * The `hours` before `at` as a day's use, from Cloudflare's analytics. Throws when it can't be read,
 * without naming the account.
 */
export async function dayUse(c: { token: string; account: string }, at: number, hours = 24): Promise<DayUse> {
  const r = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { authorization: `Bearer ${c.token}`, "content-type": "application/json" },
    body: JSON.stringify({
      query: QUERY,
      variables: {
        acc: c.account,
        since: new Date(at - hours * 3_600_000).toISOString(),
        until: new Date(at).toISOString(),
      },
    }),
  });
  const body: Answer = await r.json();
  const a = body.data?.viewer?.accounts?.[0];
  if (!a)
    throw new Error(
      `usage ${r.status} ${(body.errors?.[0]?.message ?? "no data").replaceAll(c.account, "account").slice(0, 200)}`,
    );
  const perDay = 24 / hours;
  const ops = (want: (kind: string) => boolean) =>
    a.r.filter((o) => want(o.dimensions.actionType)).reduce((sum, o) => sum + o.sum.requests, 0) * perDay;
  return {
    requests: (a.w[0]?.sum.requests ?? 0) * perDay,
    cpuMs: ((a.w[0]?.sum.cpuTimeUs ?? 0) / 1000) * perDay,
    reads: ops((k) => READ.test(k)),
    writes: ops((k) => !READ.test(k) && !FREE.test(k)),
  };
}
