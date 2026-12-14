import { describe, expect, test } from "bun:test";
import { toSiteOrigin } from "./siteOrigin";

const SITE = "https://example.org";
const to = (u: string, site: string | undefined = SITE) => toSiteOrigin(new URL(u), site);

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

  test("workers.dev, local hosts and an unset origin are left alone", () => {
    expect(to("http://app.example.workers.dev/")).toBeUndefined();
    expect(to("http://localhost:5180/")).toBeUndefined();
    expect(to("http://127.0.0.1:5180/")).toBeUndefined();
    expect(to("http://example.org/", undefined)).toBeUndefined();
  });
});
