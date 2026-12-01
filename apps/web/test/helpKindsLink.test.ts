import { afterAll, expect, test } from "bun:test";
import { HELP_KINDS } from "@bludhaven/schema/help";

const had = Object.getOwnPropertyDescriptor(globalThis, "location");
const at = { hash: "", pathname: "/", search: "" };
Object.defineProperty(globalThis, "location", { value: at, configurable: true });
afterAll(() => {
  if (had) Object.defineProperty(globalThis, "location", had);
  else delete (globalThis as { location?: unknown }).location;
});

test("a link's kinds win over the kinds read before it", async () => {
  const { currentHelpKinds } = await import("../src/features/help/kinds");
  at.hash = "#hk=shelter";
  expect([...currentHelpKinds()]).toEqual([HELP_KINDS.indexOf("shelter")]);
  at.hash = "#hk=legal";
  expect([...currentHelpKinds()]).toEqual([HELP_KINDS.indexOf("legal")]);
  // Unchanged, the same set comes back, as React's store needs.
  expect(currentHelpKinds()).toBe(currentHelpKinds());
});
