import { expect, test } from "bun:test";
import { notFoundHeaders, STATUS_HEADER, withPageStatus } from "../src/features/seo/status";

test("a missing record marks the page 404; unpublished data and errors do not", () => {
  expect(notFoundHeaders({ ok: true, v: { missing: "lot" } })).toEqual({ [STATUS_HEADER]: "404" });
  expect(notFoundHeaders({ ok: true, v: { missing: true } })).toEqual({ [STATUS_HEADER]: "404" });
  expect(notFoundHeaders({ ok: true, v: { missing: "data" } })).toEqual({});
  expect(notFoundHeaders({ ok: true, v: { lot: {} } })).toEqual({});
  expect(notFoundHeaders({ ok: false })).toEqual({});
  expect(notFoundHeaders(undefined)).toEqual({});
  expect(notFoundHeaders({ ok: true, v: { f: null } }, true)).toEqual({ [STATUS_HEADER]: "404" });
});

test("the server sets the status and drops the marker", async () => {
  const page = new Response("<html></html>", { headers: { "content-type": "text/html", [STATUS_HEADER]: "404" } });
  const out = withPageStatus(page);
  expect(out.status).toBe(404);
  expect(out.headers.has(STATUS_HEADER)).toBe(false);
  expect(await out.text()).toBe("<html></html>");
  const ok = new Response("x");
  expect(withPageStatus(ok)).toBe(ok);
  const redirect = new Response(null, { status: 301, headers: { [STATUS_HEADER]: "404" } });
  expect(withPageStatus(redirect).status).toBe(301);
});
