import { expect, test } from "bun:test";
import { inBoroughNamed } from "../src/lib/askLocal";

// QA-221: a borough typed after an address is the one meant, always.
test("the borough typed after the address goes with it", () => {
  expect(inBoroughNamed("350 5th Ave", "is it safe at 350 5th Ave, Manhattan")).toBe("350 5th Ave, Manhattan");
  expect(inBoroughNamed("350 5th Ave", "who owns 350 5th Ave in Manhattan?")).toBe("350 5th Ave, Manhattan");
  expect(inBoroughNamed("1 Centre St", "who owns 1 Centre St, manhattan")).toBe("1 Centre St, manhattan");
});
test("an address that names its own borough or ZIP, or no borough typed, is left alone", () => {
  expect(inBoroughNamed("350 5th Ave, Manhattan", "who owns 350 5th Ave, Manhattan")).toBe("350 5th Ave, Manhattan");
  expect(inBoroughNamed("350 5th Ave 10118", "who owns 350 5th Ave 10118, Brooklyn")).toBe("350 5th Ave 10118");
  expect(inBoroughNamed("350 5th Ave", "who owns 350 5th Ave")).toBe("350 5th Ave");
  // A borough elsewhere in the question is not the address's.
  expect(inBoroughNamed("1 Centre St", "compare Brooklyn rents with 1 Centre St")).toBe("1 Centre St");
});
