// Reading published JSON whose shape isn't checked by a schema, without trusting it.

/** A JSON file's value, or undefined when there is no file. */
export const parsed = (b: Uint8Array | string | undefined): unknown =>
  b === undefined ? undefined : JSON.parse(typeof b === "string" ? b : new TextDecoder().decode(b));

/** The value's own keys when it is an object, else none. */
export const fieldsOf = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null ? Object.fromEntries(Object.entries(v)) : {};

/** The value when it is a list, else an empty one. */
export const listOf = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
