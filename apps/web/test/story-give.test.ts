// The donation line at the end of a story (features/stories/give.ts): filled only when the site takes
// gifts, gone without a trace when it doesn't, and with Checkout only when the Worker holds a Stripe key.
import { expect, test } from "bun:test";
import { GIVE_MARK, GIVE_TEXT, withGive } from "../src/features/stories/give";

const page = `<main><p>Last paragraph.</p>${GIVE_MARK}<section class="methods"></section></main>`;

test("no donations: the empty mark is taken out and nothing else changes", () => {
  expect(withGive(page, undefined)).toBe(page.replace(GIVE_MARK, ""));
});

test("with Checkout: the line, its $5 gift and the script that opens Checkout", () => {
  const html = withGive(page, "checkout");
  expect(html).toContain(GIVE_TEXT);
  expect(html).toContain('data-cents="500"');
  expect(html).toContain('fetch("/api/v1/donate"');
  expect(html).not.toContain(GIVE_MARK);
  expect(html.indexOf(GIVE_TEXT)).toBeLessThan(html.indexOf('<section class="methods"'));
});

test("with only a payment link: both links open the donate page, no script", () => {
  const html = withGive(page, "link");
  expect(html).toContain(GIVE_TEXT);
  expect(html).not.toContain("data-cents");
  expect(html).not.toContain("<script>");
  expect(html.match(/href="\/donate"/g)?.length).toBe(2);
});
