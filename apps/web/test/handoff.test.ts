import { expect, test } from "bun:test";
import { asksHere, handoffHref, hereOf, readHandoff } from "../src/lib/handoff";

test("a page's place comes from its path", () => {
  expect(hereOf("/b/1009720001")).toBe("bbl:1009720001");
  expect(hereOf("/z/11216")).toBe("zip:11216");
  expect(hereOf("/t/36047028100")).toBe("tract:36047028100");
  expect(hereOf("/n/BK0302")).toBe("nta:BK0302");
  expect(hereOf("/compare")).toBeUndefined();
});

test("a page in another language is the same place", () => {
  expect(hereOf("/es/b/1009720001")).toBe("bbl:1009720001");
  expect(hereOf("/es/n/BK0302")).toBe("nta:BK0302");
  expect(hereOf("/es/compare")).toBeUndefined();
});

test("a question round-trips through the hash with its place", () => {
  const href = handoffHref("Are there bedbug reports at this address?", {
    ref: "bbl:1009720001",
    label: "350 5th Avenue",
  });
  // `via=page` tells the server-drawn page to say "Searching…", not show home; the question stays in the hash.
  expect(href.startsWith("/?via=page#ask=")).toBe(true);
  expect(href.split("#")[0]).not.toContain("bedbug");
  expect(readHandoff(href.slice(href.indexOf("#")))).toEqual({
    q: "Are there bedbug reports at this address?",
    here: { ref: "bbl:1009720001", label: "350 5th Avenue" },
  });
  const h2 = handoffHref("rent in bushwick");
  expect(readHandoff(h2.slice(h2.indexOf("#")))).toEqual({ q: "rent in bushwick" });
});

test("a malformed hash hands over nothing, and a bad place is dropped", () => {
  expect(readHandoff("#lane-hpdcomp")).toBeUndefined();
  expect(readHandoff("#ask=")).toBeUndefined();
  expect(readHandoff("#ask=hi&on=javascript:alert(1)")).toEqual({ q: "hi" });
});

test("questions about the page's own place", () => {
  for (const q of [
    "Are there bedbug reports at this address?",
    "Does this landlord have a lot of violations?",
    "Has this building had heat complaints in winter?",
    "Is it safe around here?",
    "who owns this building",
    "Are there rats on this block?",
    "what's the rent in this zip code",
    "is this a good building to rent in?",
    "should I rent here",
    // On a page, "it" is the place on screen (QA-193).
    "is it noisy",
    "does it flood",
  ])
    expect(asksHere(q)).toBe(true);
  for (const q of ["rent in bushwick", "where are the most rat complaints", "350 5th Ave"])
    expect(asksHere(q)).toBe(false);
});
