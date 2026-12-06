// Reads the owner-network inputs: PLUTO's lot facts and HPD's current registration contacts.
import { readdir } from "node:fs/promises";
import type { Duck} from "../duck";
import { q } from "../duck";
import { lotRaw } from "../buildings/pull";
import { paths } from "../config";
import { sqlNoOwner } from "./placeholder";
import { RULES, type Contact, type LotFact } from "./resolve";

export const ownersRaw = (...p: string[]) => paths.raw("owners", ...p);
const bbl10 = (c: string) => `CAST(TRY_CAST(TRY_CAST(${c} AS DOUBLE) AS BIGINT) AS VARCHAR)`;

export async function plutoFile() {
  const dir = lotRaw("pluto");
  const f = (await readdir(dir).catch(() => [] as string[])).filter((x) => /^\d{4}-\d{2}-\d{2}\.csv$/.test(x)).sort().pop();
  return f ? { file: `${dir}/${f}`, asOf: f.slice(0, 10) } : undefined;
}

export async function loadFacts(d: Duck, file: string) {
  const rows = await d.all<LotFact>(`SELECT ${bbl10("bbl")} bbl, nullif(upper(trim(address)), '') a, nullif(trim(zipcode), '') z,
      CASE WHEN NOT ${sqlNoOwner("ownername")} THEN upper(trim(ownername)) END o, TRY_CAST(unitsres AS INT) u, CAST(TRY_CAST(landuse AS INT) AS VARCHAR) lu,
      nullif(upper(trim(bldgclass)), '') c, TRY_CAST(longitude AS DOUBLE) lon, TRY_CAST(latitude AS DOUBLE) lat
    FROM read_csv(${q(file)}, header=true, all_varchar=true)
    QUALIFY row_number() OVER (PARTITION BY bbl ORDER BY address NULLS LAST) = 1`);
  return new Map(rows.filter((r) => /^[1-5]\d{9}$/.test(r.bbl)).map((r) => [r.bbl, r]));
}

/** Contacts on registrations that are current: ended less than RULES.currentDays ago. */
export async function loadContacts(d: Duck, regs: string, contacts: string) {
  const asOf = await d.one<{ d: string | null }>(`SELECT max(TRY_CAST(lastregistrationdate AS DATE))::VARCHAR d FROM read_csv(${q(regs)}, header=true, all_varchar=true)`);
  const rows = await d.all<Contact>(`
    WITH r AS (
      SELECT registrationid reg, trim(boroid) || lpad(CAST(TRY_CAST(block AS INT) AS VARCHAR), 5, '0') || lpad(CAST(TRY_CAST(lot AS INT) AS VARCHAR), 4, '0') bbl
      FROM read_csv(${q(regs)}, header=true, all_varchar=true)
      WHERE TRY_CAST(registrationenddate AS DATE) >= current_date - INTERVAL ${RULES.currentDays} DAY
    )
    SELECT r.bbl, r.reg, c.type, nullif(trim(c.corporationname), '') corp, nullif(trim(c.firstname), '') first, nullif(trim(c.lastname), '') last,
      nullif(trim(c.businesshousenumber), '') house, nullif(trim(c.businessstreetname), '') street, nullif(trim(c.businesszip), '') zip
    FROM read_csv(${q(contacts)}, header=true, all_varchar=true) c JOIN r ON r.reg = c.registrationid
    WHERE c.type IN ('HeadOfficer', 'IndividualOwner', 'CorporateOwner', 'JointOwner') AND regexp_matches(r.bbl, '^[1-5]\\d{9}$')`);
  return { rows, asOf: asOf?.d ?? null };
}
