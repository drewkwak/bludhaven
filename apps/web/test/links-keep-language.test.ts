// Every link the app writes itself stays in the page's language (ADR 0037): an <a href> or a full
// page load goes through localHref, which leaves English, other sites and file paths as they are.
// A link to the page in another language names that language with localPath.
// Router <Link>s and navigate() get the prefix from the router's rewrite instead.
import { expect, test } from "bun:test";
import { Glob } from "bun";

const SRC = `${import.meta.dir}/../src`;
const files = [...new Glob("**/*.{ts,tsx}").scanSync(SRC)].filter((f) => !f.startsWith("paraglide/"));

test("every <a href> the app writes goes through localHref, or names another site or a #fragment", async () => {
  const bad: string[] = [];
  for (const f of files.filter((x) => x.endsWith(".tsx"))) {
    const src = await Bun.file(`${SRC}/${f}`).text();
    for (const m of src.matchAll(/(?<![\w.-])href=(\{|")/g)) {
      // The element this attribute belongs to: <link> in the head and router <Link>s are exempt.
      const tag = /^<\s*([A-Za-z][\w.]*)/.exec(src.slice(src.lastIndexOf("<", m.index)))?.[1];
      if (tag === "link" || tag === "Link") continue;
      const rest = src.slice(m.index + m[0].length, m.index + m[0].length + 40);
      const ok = m[1] === '"' ? !rest.startsWith("/") : /^local(?:Href|Path)\(|^["'`](#|https?:|mailto:|tel:)/.test(rest);
      if (!ok) bad.push(`${f}:${src.slice(0, m.index).split("\n").length}`);
    }
  }
  expect(bad).toEqual([]);
});

test("every full page load the app starts goes through localHref", async () => {
  const bad: string[] = [];
  for (const f of files) {
    // The opening page asks again for the very address it was asked for, language and all.
    if (f.endsWith("seo/opened.server.ts")) continue;
    const src = await Bun.file(`${SRC}/${f}`).text();
    for (const m of src.matchAll(/location\.(?:assign|replace)\(([^)]{0,40})/g))
      if (!m[1]!.startsWith("localHref(")) bad.push(`${f}:${src.slice(0, m.index).split("\n").length}`);
  }
  expect(bad).toEqual([]);
});
