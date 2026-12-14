import { describe, expect, test } from "bun:test";
import { toSiteOrigin } from "../src/lib/siteOrigin";

const SITE = "https://example.org";
const to = (u: string) => toSiteOrigin(new URL(u), SITE);

describe("toSiteOrigin", () => {
  test("the site itself over https stays put", () => {
    expect(to("https://example.org/s/a?x=1")).toBeUndefined();
  });

  test("plain http on the site's host moves to https, path and query kept", () => {
    expect(to("http://example.org/s/a?x=1")).toBe("https://example.org/s/a?x=1");
  });

  test("another hostname moves to the site", () => {
    expect(to("https://www.example.org/b/1")).toBe("https://example.org/b/1");
  });

  test("local hosts and an unset origin are left alone", () => {
    expect(to("http://localhost:5180/")).toBeUndefined();
    expect(to("http://127.0.0.1:5180/")).toBeUndefined();
    expect(toSiteOrigin(new URL("http://example.org/"), undefined)).toBeUndefined();
  });
});
