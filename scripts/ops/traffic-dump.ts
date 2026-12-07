// Dumps recent production traffic (the app's own events, the question log, Web Analytics groups)
// as one JSON document on stdout, for a one-off private read. The workflow encrypts it before it
// leaves the runner; never print it to a log.
//
//   CLOUDFLARE_ACCOUNT_ID=… ANALYTICS_READ_TOKEN=… CLOUDFLARE_API_TOKEN=… bun scripts/ops/traffic-dump.ts <host> <hours>
const API = "https://api.cloudflare.com/client/v4";
const account = process.env.CLOUDFLARE_ACCOUNT_ID ?? "";
const read = process.env.ANALYTICS_READ_TOKEN ?? "";
const zoneToken = process.env.CLOUDFLARE_API_TOKEN ?? "";
const host = process.argv[2] ?? "";
const hours = Number(process.argv[3] ?? "96");

async function sql(body: string): Promise<unknown> {
  const r = await fetch(`${API}/accounts/${account}/analytics_engine/sql`, {
    method: "POST",
    headers: { authorization: `Bearer ${read}` },
    body,
  });
  return r.ok ? r.json() : { error: r.status, text: (await r.text()).slice(0, 300) };
}

async function graphql(token: string, query: string, variables: Record<string, unknown>): Promise<unknown> {
  const r = await fetch(`${API}/graphql`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  return r.ok ? r.json() : { error: r.status, text: (await r.text()).slice(0, 300) };
}

const since = new Date(Date.now() - hours * 3_600_000).toISOString();
const window = `timestamp > NOW() - INTERVAL '${hours}' HOUR`;
const rum = `query($acc: String!, $since: Time!, $host: String!) { viewer { accounts(filter: {accountTag: $acc}) {
  byHour: rumPageloadEventsAdaptiveGroups(limit: 2000, filter: {datetime_geq: $since, requestHost: $host}) {
    count sum { visits } dimensions { datetimeHour refererHost deviceType requestPath countryName } } } } }`;

const out = {
  at: new Date().toISOString(),
  hours,
  events: await sql(
    `SELECT timestamp AS t, blob1 AS k, blob2 AS r, blob3 AS d, blob4 AS x, blob5 AS v, double2 AS i, _sample_interval AS w FROM bludhaven_web_events WHERE ${window} ORDER BY t LIMIT 100000 FORMAT JSON`,
  ),
  questions: await sql(
    `SELECT timestamp AS t, blob14 AS q, blob2 AS outcome, blob3 AS route, blob5 AS template, blob7 AS place, blob11 AS via, _sample_interval AS w FROM bludhaven_web_questions WHERE ${window} ORDER BY t LIMIT 20000 FORMAT JSON`,
  ),
  rumAccount: await graphql(read, rum, { acc: account, since, host }),
  rumZone: zoneToken ? await graphql(zoneToken, rum, { acc: account, since, host }) : null,
};
process.stdout.write(JSON.stringify(out));
