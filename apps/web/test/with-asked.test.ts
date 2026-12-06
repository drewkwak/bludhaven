import { expect, test } from "bun:test";
import { withAsked } from "../src/lib/viewState";

test("a workspace view a question opened keeps the question in its link", () => {
  const href = withAsked("/?layers=help,boro&z=15.5/40.7359/-73.9911", "Free help near Union Square");
  const u = new URL(href, "https://x.test");
  expect(u.pathname).toBe("/");
  expect(u.searchParams.get("q")).toBe("Free help near Union Square");
  expect(u.searchParams.get("layers")).toBe("help,boro");
  expect(u.searchParams.get("z")).toBe("15.5/40.7359/-73.9911");
});

test("a hash and an existing question are kept as they are", () => {
  expect(withAsked("/?layers=asp#spot", "street cleaning on Broadway")).toMatch(
    /^\/\?layers=asp&q=street\+cleaning\+on\+Broadway#spot$/,
  );
  expect(withAsked("/?q=rent+in+astoria", "something else")).toBe("/?q=rent+in+astoria");
});

test("pages outside the workspace and empty words are left alone", () => {
  expect(withAsked("/b/1008350041#home-report", "350 5th Ave")).toBe("/b/1008350041#home-report");
  expect(withAsked("/s/the-building-not-the-block", "heat complaints in my building")).toBe("/s/the-building-not-the-block");
  expect(withAsked("/?layers=help", "  ")).toBe("/?layers=help");
});
