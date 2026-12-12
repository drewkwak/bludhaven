import { describe, expect, test } from "bun:test";
import { pageUrl } from "../src/sets/projects";

describe("pageUrl", () => {
  const cols = { id: "violationid", cls: "class" };
  test("the first page selects :id and the aliased columns in :id order, with no offset", () => {
    const u = pageUrl("https://data.example.org", "abcd-1234", cols, "violationstatus = 'Open'");
    expect(u.pathname).toBe("/resource/abcd-1234.json");
    expect(u.searchParams.get("$select")).toBe(":id, violationid AS f_id, class AS f_cls");
    expect(u.searchParams.get("$where")).toBe("violationstatus = 'Open'");
    expect(u.searchParams.get("$order")).toBe(":id");
    expect(u.searchParams.get("$limit")).toBe("50000");
    expect(u.searchParams.has("$offset")).toBe(false);
  });
  test("later pages start after the last :id, quoted safely", () => {
    const u = pageUrl("https://data.example.org", "abcd-1234", cols, { where: "a = 1 OR b = 2", after: "row-ab'c" });
    expect(u.searchParams.get("$where")).toBe("(a = 1 OR b = 2) AND :id > 'row-ab''c'");
  });
});
