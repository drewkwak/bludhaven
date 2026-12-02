import { expect, test } from "bun:test";
import { serverFnLocale } from "../src/lib/serverFnLocale";
import { paraglideMiddleware } from "../src/paraglide/server.js";
import { getLocale } from "../src/paraglide/runtime.js";

const call = (referer?: string, path = "/_serverFn/abc", method = "POST") =>
  new Request(`https://example.org${path}`, { method, headers: referer ? { referer } : {} });
/** What the app sees for a request: the language and the path, after the middleware. */
const seen = async (req: Request) => {
  const res = await paraglideMiddleware(
    req,
    ({ request }) => new Response(`${getLocale()} ${new URL(request.url).pathname}`),
  );
  return { status: res.status, body: await res.text(), location: res.headers.get("location") };
};

test("a server function call answers in the language of the page that made it", async () => {
  expect(serverFnLocale(call("https://example.org/es/b/1009720001"))).toBe("es");
  expect(serverFnLocale(call("https://example.org/b/1009720001"))).toBe("en");
  expect(await seen(call("https://example.org/es/n/BK0101"))).toEqual({
    status: 200,
    body: "es /_serverFn/abc",
    location: null,
  });
  expect(await seen(call("https://example.org/n/BK0101", "/_serverFn/abc", "GET"))).toEqual({
    status: 200,
    body: "en /_serverFn/abc",
    location: null,
  });
});

test("pages, other sites and calls without a Referer keep the URL's own language", async () => {
  expect(serverFnLocale(call("https://example.org/es/b/1", "/b/1"))).toBeUndefined();
  expect(serverFnLocale(call("https://elsewhere.example/es/b/1"))).toBeUndefined();
  expect(serverFnLocale(call())).toBeUndefined();
  expect((await seen(call())).body).toBe("en /_serverFn/abc");
  expect((await seen(call("https://elsewhere.example/es/b/1"))).body).toBe("en /_serverFn/abc");
  expect(await seen(new Request("https://example.org/es/b/1"))).toEqual({
    status: 200,
    body: "es /b/1",
    location: null,
  });
  expect(await seen(new Request("https://example.org/b/1"))).toEqual({ status: 200, body: "en /b/1", location: null });
});
