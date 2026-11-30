/**
 * Placeholders DOF writes when there is no owner on file ("NAME NOT ON FILE", "OWNER NAME UNAVAILABLE",
 * "UNKNOWN OWNER"). Matched by phrase, not exact string, so a new wording of the same placeholder never
 * becomes a landlord with hundreds of lots. Written for both JavaScript and DuckDB (RE2); match on upper case.
 */
export const NO_OWNER_RE = String.raw`\bNOT ON FILE\b|\bUNAVAILABLE\b|^\s*((OWNER )?UNKNOWN( OWNER)?|N/?A|NONE)?\s*$`;
export const NO_OWNER = new RegExp(NO_OWNER_RE);
/** The same test as SQL, for a column. */
export const sqlNoOwner = (c: string) => `regexp_matches(upper(${c}), '${NO_OWNER_RE}')`;
