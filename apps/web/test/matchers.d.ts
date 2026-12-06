// Paraglide's messages return a branded LocalizedString. Tests compare them with plain strings, so
// the matchers also accept the same shape with each LocalizedString read as a string.
import type { LocalizedString } from "../src/paraglide/runtime";

type Plain<T> = T extends LocalizedString
  ? string
  : T extends readonly unknown[]
    ? { [K in keyof T]: Plain<T[K]> }
    : T extends object
      ? { [K in keyof T]: Plain<T[K]> }
      : T;

declare module "bun:test" {
  interface Matchers<T> {
    toBe(expected: Plain<T>): void;
    toEqual(expected: Plain<T>): void;
  }
}
