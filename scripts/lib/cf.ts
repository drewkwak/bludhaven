// Shared Cloudflare REST, GraphQL, Analytics Engine SQL and Workers AI client for ops/perf/analytics scripts.
export const CF_API = "https://api.cloudflare.com/client/v4";

export interface RestResult<T = unknown> {
  ok: boolean;
  status: number;
  result?: T;
  errors?: unknown;
}

export interface GqlResult<T> {
  data?: T;
  errors?: { message: string }[];
}

export interface SqlResult<T> {
  ok: boolean;
  status: number;
  data: T[];
  rows?: number;
  error?: string;
}

export interface ZoneInfo {
  id: string;
  plan?: { name?: string };
}

export interface CfClient {
  account: string;
  rest: <T = unknown>(path: string) => Promise<RestResult<T>>;
  gql: <T>(query: string, variables: Record<string, unknown>) => Promise<GqlResult<T>>;
  sql: <T = Record<string, unknown>>(query: string, allowMissing?: boolean) => Promise<SqlResult<T>>;
  zone: (name: string) => Promise<ZoneInfo | undefined>;
  ai: <T>(model: string, body: unknown) => Promise<T>;
}

export const aeDataset = (worker: string, kind: string): string =>
  `${worker}_${kind}`.replace(/[^a-z0-9_]/gi, "_");

export function cfEnv(tokenVar = "CLOUDFLARE_API_TOKEN"): { account: string; token: string } | undefined {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env[tokenVar];
  if (!account || !token) return undefined;
  return { account, token };
}

export function createCfClient(account: string, token: string): CfClient {
  const auth = { authorization: `Bearer ${token}` };

  async function rest<T = unknown>(path: string): Promise<RestResult<T>> {
    const r = await fetch(`${CF_API}${path}`, { headers: auth }).catch(() => undefined);
    if (!r) return { ok: false, status: 0 };
    const j = await r
      .json<{ success?: boolean; result?: T; errors?: unknown }>()
      .catch((): { success?: boolean; result?: T; errors?: unknown } => ({}));
    return {
      ok: r.ok && j.success !== false,
      status: r.status,
      result: j.result,
      errors: j.errors,
    };
  }

  async function gql<T>(query: string, variables: Record<string, unknown>): Promise<GqlResult<T>> {
    const r = await fetch(`${CF_API}/graphql`, {
      method: "POST",
      headers: { ...auth, "content-type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    return r
      .json<GqlResult<T>>()
      .catch((): GqlResult<T> => ({ errors: [{ message: `HTTP ${r.status}` }] }));
  }

  async function sql<T = Record<string, unknown>>(query: string, allowMissing = false): Promise<SqlResult<T>> {
    const r = await fetch(`${CF_API}/accounts/${account}/analytics_engine/sql`, {
      method: "POST",
      headers: auth,
      body: query,
    });
    if (!r.ok) {
      const text = await r.text();
      if (allowMissing && /unknown table|does not exist|not found/i.test(text))
        return { ok: true, status: r.status, data: [], rows: 0 };
      return { ok: false, status: r.status, data: [], error: text.slice(0, 400) };
    }
    const j = await r
      .json<{ data?: T[]; rows?: number }>()
      .catch((): { data?: T[]; rows?: number } => ({}));
    return { ok: true, status: r.status, data: j.data ?? [], rows: j.rows };
  }

  async function zone(name: string): Promise<ZoneInfo | undefined> {
    const res = await rest<ZoneInfo[]>(`/zones?name=${encodeURIComponent(name)}`);
    if (!res.ok || !Array.isArray(res.result)) return undefined;
    return res.result[0];
  }

  async function ai<T>(model: string, body: unknown): Promise<T> {
    const r = await fetch(`${CF_API}/accounts/${account}/ai/run/${model}`, {
      method: "POST",
      headers: { ...auth, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(`Workers AI answered ${r.status}`);
    const j = await r.json<{ result: T }>();
    return j.result;
  }

  return { account, rest, gql, sql, zone, ai };
}
