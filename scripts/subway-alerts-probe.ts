// Prints the shape of the MTA service alerts table (its columns and types, the agencies in it, the
// latest dates and a sample row), to see why the subway set's weekend-work query finds nothing.
import { config } from "../packages/pipeline/src/config";

const ID = "7kct-peq7";
const base = config.socrata.nysDomain;
const get = async (path: string, q: Record<string, string> = {}) => {
  const u = new URL(`${base}${path}`);
  for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  const r = await fetch(u, { signal: AbortSignal.timeout(120_000) });
  return r.ok ? ((await r.json()) as unknown) : `HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`;
};
const show = (label: string, v: unknown) => console.log(`\n## ${label}\n${JSON.stringify(v, null, 1).slice(0, 3000)}`);

const meta = (await get(`/api/views/${ID}.json`)) as { columns?: { fieldName: string; dataTypeName: string }[] };
show("columns", meta.columns?.map((c) => `${c.fieldName}: ${c.dataTypeName}`) ?? meta);
const r = `/resource/${ID}.json`;
show("agencies", await get(r, { $select: "agency, count(*) AS n", $group: "agency", $order: "n DESC", $limit: "20" }));
show("max date", await get(r, { $select: "max(date) AS m, min(date) AS lo" }));
show("latest rows", await get(r, { $order: "date DESC", $limit: "3" }));
show(
  "status labels",
  await get(r, { $select: "status_label, count(*) AS n", $group: "status_label", $order: "n DESC", $limit: "30" }),
);

const sub = "agency = 'NYCT Subway' AND date >= '2025-08-13T00:00:00'";
show(
  "subway statuses, last year",
  await get(r, {
    $select: "status_label, count(*) AS n",
    $where: sub,
    $group: "status_label",
    $order: "n DESC",
    $limit: "40",
  }),
);
const wk = `${sub} AND (upper(header) like '%WEEKEND%' OR upper(header) like '%SAT%' OR upper(description) like '%WEEKEND%')`;
show(
  "subway weekend-word statuses",
  await get(r, {
    $select: "status_label, count(*) AS n, count(distinct event_id) AS ev",
    $where: wk,
    $group: "status_label",
    $order: "n DESC",
    $limit: "40",
  }),
);
show(
  "subway weekend-word samples",
  await get(r, {
    $select: "event_id, update_number, date, status_label, affected, header",
    $where: wk,
    $order: "date DESC",
    $limit: "12",
  }),
);
