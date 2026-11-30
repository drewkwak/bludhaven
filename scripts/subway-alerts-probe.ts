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
