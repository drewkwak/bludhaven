// bun pipeline owners:pull. HPD's multiple dwelling registrations and their contacts, whole tables
// (about 190,000 and 750,000 rows). An unchanged table (rowsUpdatedAt) costs one request.
//
// The contacts table holds people's names. They are pulled because ADR 0013 uses them as hashed
// join keys; they stay in raw/owners, are never published, and owners:build never writes them out.
import { mkdir } from "node:fs/promises";
import { log } from "../log";
import { pullCsv, rowsUpdatedAt } from "../buildings/pull";
import { ownersRaw } from "./load";

export const HPD_REGISTRATIONS = {
  id: "tesw-yqqr",
  file: "registrations.csv",
  select:
    "registrationid, buildingid, boroid, block, lot, bin, housenumber, streetname, zip, lastregistrationdate, registrationenddate",
  order: "registrationid",
} as const;

/** No title, no apartment-level detail beyond the business address's unit, which the build drops. */
export const HPD_CONTACTS = {
  id: "feu5-w2e2",
  file: "contacts.csv",
  select:
    "registrationcontactid, registrationid, type, contactdescription, corporationname, firstname, middleinitial, lastname, businesshousenumber, businessstreetname, businessapartment, businesscity, businessstate, businesszip",
  order: "registrationcontactid",
} as const;

export async function pullOwners(opts: { force?: boolean } = {}) {
  await mkdir(ownersRaw(), { recursive: true });
  for (const t of [HPD_REGISTRATIONS, HPD_CONTACTS]) {
    try {
      const stamp = await rowsUpdatedAt(t.id);
      const meta = ownersRaw(`${t.id}.meta.json`);
      const prev = (await Bun.file(meta).exists())
        ? ((await Bun.file(meta).json()) as { rowsUpdatedAt: number })
        : undefined;
      if (
        !opts.force &&
        prev?.rowsUpdatedAt === stamp &&
        (await Bun.file(ownersRaw(t.file)).exists())
      ) {
        log(`owners/${t.id}: unchanged, skipped`);
        continue;
      }
      const t0 = performance.now();
      const n = await pullCsv(
        t.id,
        [{ $select: t.select, $order: t.order }],
        ownersRaw(t.file),
      );
      await Bun.write(
        meta,
        JSON.stringify({
          rowsUpdatedAt: stamp,
          pulledAt: new Date().toISOString(),
        }),
      );
      log(
        `owners/${t.id}: ${n.toLocaleString()} rows in ${((performance.now() - t0) / 1000).toFixed(0)} s`,
      );
    } catch (e) {
      log(`owners/${t.id}: pull failed, skipped (${String(e).slice(0, 300)})`);
    }
  }
}
