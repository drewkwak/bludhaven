// Checks production's suggestion inbox (features/suggest) from outside: the Durable Object
// namespaces and objects behind it, the requests that reached the form and endpoint, the inbox's
// counts by status, and one marked test send that is then filed as spam.
// Read-only apart from that one test row. Prints counts, statuses and HTTP codes only, never what
// a visitor wrote, an address, an id or a key: CI logs are public.
//
//   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… OWNER_KEY=… bun scripts/ops/inbox-check.ts <zone name> <app Worker> [--send]
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
const ownerKey = process.env.OWNER_KEY;
const [zoneName = "", worker = "", flag] = process.argv.slice(2);
if (!account || !token || !zoneName || !worker) {
  console.log(
    "usage: CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… OWNER_KEY=… bun scripts/ops/inbox-check.ts <zone name> <app Worker> [--send]",
  );
  process.exit(2);
}
export {};
const API = "https://api.cloudflare.com/client/v4";
const auth = { authorization: `Bearer ${token}` };
const site = `https://${zoneName}`;
const UA = "Mozilla/5.0 PierInternal inbox-check";
type Envelope<T> = {
  success?: boolean;
  result?: T;
  errors?: { message: string }[];
};
const cf = async <T>(path: string) => {
  const r = await fetch(`${API}${path}`, { headers: auth });
  return r.json<Envelope<T>>().catch((): Envelope<T> => ({ errors: [{ message: `HTTP ${r.status}` }] }));
};

// 1. Durable Object namespaces of the account's SuggestionInbox class, and their objects.
{
  type Ns = {
    id: string;
    name?: string;
    script?: string;
    class?: string;
    use_sqlite?: boolean;
  };
  const r = await cf<Ns[]>(`/accounts/${account}/workers/durable_objects/namespaces?per_page=100`);
  if (!r.result) console.log(`Namespaces: unavailable (${JSON.stringify(r.errors).slice(0, 300)})`);
  else {
    const all = r.result;
    console.log(`Durable Object namespaces in the account: ${all.length}`);
    for (const n of all)
      console.log(`  script=${n.script ?? "?"} class=${n.class ?? "?"} sqlite=${n.use_sqlite ?? "?"}`);
    for (const n of all.filter((x) => x.class === "SuggestionInbox")) {
      type Obj = { id: string; hasStoredData?: boolean };
      const o = await cf<Obj[]>(`/accounts/${account}/workers/durable_objects/namespaces/${n.id}/objects?limit=1000`);
      const objs = o.result ?? [];
      console.log(
        `  SuggestionInbox on ${n.script}: ${o.result ? objs.length : "?"} object(s), ${objs.filter((x) => x.hasStoredData).length} with stored data`,
      );
    }
  }
  console.log("");
}

// 2. Requests the zone saw for the form, the endpoint and the inbox page (as far back as the plan keeps).
{
  const z = await cf<{ id: string }[]>(`/zones?name=${encodeURIComponent(zoneName)}`);
  const zone = z.result?.[0]?.id;
  for (const days of [30, 7, 3, 1]) {
    if (!zone) break;
    const until = new Date();
    const since = new Date(until.getTime() - days * 86400e3);
    const q = `query($zone: String!, $since: Time!, $until: Time!) { viewer { zones(filter: {zoneTag: $zone}) {
      rows: httpRequestsAdaptiveGroups(limit: 1000, orderBy: [date_ASC], filter: {datetime_geq: $since, datetime_leq: $until,
        clientRequestPath_in: ["/suggest", "/es/suggest", "/api/v1/suggest", "/ops/inbox"]}) {
        count dimensions { date clientRequestPath clientRequestHTTPMethodName edgeResponseStatus } } } } }`;
    const res = await fetch(`${API}/graphql`, {
      method: "POST",
      headers: { ...auth, "content-type": "application/json" },
      body: JSON.stringify({
        query: q,
        variables: {
          zone,
          since: since.toISOString(),
          until: until.toISOString(),
        },
      }),
    });
    type Row = { count: number; dimensions: Record<string, string | number> };
    const j = await res.json<{
      data?: { viewer?: { zones?: { rows: Row[] }[] } };
      errors?: { message: string }[];
    }>();
    const rows = j.data?.viewer?.zones?.[0]?.rows;
    if (!rows) {
      console.log(`Zone requests, ${days} days: unavailable (${JSON.stringify(j.errors).slice(0, 200)})`);
      continue;
    }
    console.log(`Zone requests, last ${days} days (date UTC, path, method, status, count):`);
    if (!rows.length) console.log("  (none)");
    for (const x of rows) {
      const d = x.dimensions;
      console.log(
        `  ${d.date}  ${String(d.clientRequestPath).padEnd(16)} ${String(d.clientRequestHTTPMethodName).padEnd(5)} ${d.edgeResponseStatus}  ${x.count}`,
      );
    }
    break;
  }
  console.log("");
}

// 3. The inbox's own counts, read the way the owner's browser reads them.
const pass = async (): Promise<string | undefined> => {
  if (!ownerKey) return undefined;
  const r = await fetch(`${site}/owner?key=${encodeURIComponent(ownerKey)}`, {
    redirect: "manual",
    headers: { "user-agent": UA },
  });
  return r.headers.get("set-cookie")?.split(";")[0];
};
const cookie = await pass();
const inbox = async (view: string) => {
  const r = await fetch(`${site}/ops/inbox?s=${view}`, {
    headers: { cookie: cookie ?? "", "user-agent": UA },
  });
  return { status: r.status, html: await r.text() };
};
const counts = (html: string): Record<string, number> =>
  Object.fromEntries(
    [...html.matchAll(/<a href="\/ops\/inbox\?s=(\w+)"[^>]*>\w+ (\d+)<\/a>/g)].map((m): [string, number] => [
      m[1] ?? "",
      Number(m[2]),
    ]),
  );
if (!cookie) console.log("Inbox counts: no owner pass (OWNER_KEY missing or refused)");
else {
  const page = await inbox("open");
  console.log(`Inbox page: HTTP ${page.status}; counts ${JSON.stringify(counts(page.html))}`);
  // Kinds, languages and days of the rows, never their text.
  const all: string[] = [];
  for (const s of ["new", "planned", "done", "declined", "spam"]) all.push((await inbox(s)).html);
  const metas = all.flatMap((h) => [
    ...h.matchAll(/<div class="meta"><span>([^<]+)<\/span><span>(\w+)<\/span><span>([\w-]+)<\/span>/g),
  ]);
  const tally = new Map<string, number>();
  for (const m of metas) {
    const k = `${m[1]?.replace(/,? \d+:\d+ [AP]M ET/, "")} ${m[2]} ${m[3]}`;
    tally.set(k, (tally.get(k) ?? 0) + 1);
  }
  console.log(`Rows listed: ${metas.length}`);
  for (const [k, n] of tally) console.log(`  ${k}: ${n}`);
}
console.log("");

// 4. One marked test send, as the form sends it, then filed as spam with a note.
if (flag === "--send") {
  const marker = `TEST from an automated check ${Date.now()}, please ignore`;
  const post = (body: unknown, origin = site) =>
    fetch(`${site}/api/v1/suggest`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        referer: `${site}/suggest`,
        "user-agent": UA,
      },
      body: JSON.stringify(body),
    }).then(async (r) => `HTTP ${r.status} ${await r.text()}`);
  const form = {
    kind: "problem",
    text: marker,
    contact: "",
    website: "",
    page: "/suggest",
    lang: "en",
    ms: 6000,
  };
  console.log(`Form page: HTTP ${(await fetch(`${site}/suggest`, { headers: { "user-agent": UA } })).status}`);
  console.log(`Cross-site send (expect 403): ${await post(form, "https://example.com")}`);
  console.log(`Too-short send (expect 400 short): ${await post({ ...form, text: "x" })}`);
  console.log(`Real send: ${await post(form)}`);
  if (cookie) {
    const html = (await inbox("new")).html;
    const id = html
      .split("<article>")
      .find((a) => a.includes(marker))
      ?.match(/name="id" value="([^"]+)"/)?.[1];
    console.log(`Test row found in inbox: ${Boolean(id)}`);
    if (id) {
      const r = await fetch(`${site}/ops/inbox?s=new`, {
        method: "POST",
        redirect: "manual",
        headers: {
          cookie,
          origin: site,
          "user-agent": UA,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          id,
          status: "spam",
          note: "Automated test send",
        }),
      });
      console.log(`Filed test row as spam: HTTP ${r.status}`);
      console.log(`Counts after: ${JSON.stringify(counts((await inbox("open")).html))}`);
    }
  }
}
