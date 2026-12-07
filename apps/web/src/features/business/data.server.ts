// Server-only read for /biz/{id} (ADR 0024): the business from its detail file, the violation and
// action texts it cites, and the names of the same business in the other agency's records.
import { businessKind, businessShard, type Business, type BusinessIndex } from "@bludhaven/schema/businesses";
import { immutable, json, manifest } from "../dossier/data.server";
import type { BusinessView } from "./types";

type Detail = Record<string, Business>;

export async function loadBusiness(id: string): Promise<BusinessView | { missing: "data" | "business" }> {
  const m = await manifest("businesses");
  const f = m?.files;
  if (!m || !f?.index || !f.detail) return { missing: "data" };
  if (!businessKind(id)) return { missing: "business" };
  const shard = (x: string) =>
    immutable(`${f.detail}${businessShard(x)}.json`, () => json<Detail>(`${f.detail}${businessShard(x)}.json`));
  const [idx, d] = await Promise.all([immutable(f.index, () => json<BusinessIndex>(f.index!)), shard(id)]);
  const b = d?.[id];
  if (!b || !idx) return { missing: "business" };
  const codes = new Set((b.inspections ?? []).flatMap((i) => i[5]));
  const violations = Object.fromEntries([...codes].flatMap((c) => (idx.violations[c] ? [[c, idx.violations[c]]] : [])));
  const actions = Object.fromEntries((b.inspections ?? []).map((i) => [i[4], idx.actions[i[4]] ?? ""]));
  const same = (
    await Promise.all(
      (b.same ?? []).slice(0, 6).map(async (x) => {
        const o = (await shard(x))?.[x];
        return o
          ? [
              {
                id: o.id,
                name: o.name,
                what: o.what,
                licenses: o.licenses?.length ?? 0,
                complaints: o.complaints?.length ?? 0,
                inspections: (o.inspections ?? o.dcwp_inspections ?? []).length,
              },
            ]
          : [];
      }),
    )
  ).flat();
  return { b, violations, actions, same, as_of: idx.as_of, refreshed: m.refreshed_at };
}

/** A business's name from its detail file alone, for lists that name many (the visitors report). */
export async function businessName(id: string): Promise<string | undefined> {
  const f = (await manifest("businesses"))?.files;
  if (!f?.detail || !businessKind(id)) return undefined;
  const file = `${f.detail}${businessShard(id)}.json`;
  return (await immutable(file, () => json<Detail>(file)))?.[id]?.name;
}
