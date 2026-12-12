import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { m } from "../src/paraglide/messages.js";
import type { MessagePart } from "../src/paraglide/runtime.js";
import { Rich } from "../src/lib/rich";

const text = (value: string): MessagePart => ({ type: "text", value });
const open = (name: string): MessagePart => ({ type: "markup-start", name, options: {}, attributes: {} });
const shut = (name: string): MessagePart => ({ type: "markup-end", name, options: {}, attributes: {} });
const tags = { b: (c: React.ReactNode) => <b>{c}</b>, a: (c: React.ReactNode) => <a href="/x">{c}</a> };
const html = (parts: MessagePart[] | string) => renderToStaticMarkup(<Rich parts={parts} tags={tags} />);

describe("Rich", () => {
  test("draws each span with its tag", () => {
    expect(
      html([
        text("Worst: "),
        open("a"),
        text("the building"),
        shut("a"),
        text(", "),
        open("b"),
        text("12"),
        shut("b"),
        text(" violations."),
      ]),
    ).toBe('Worst: <a href="/x">the building</a>, <b>12</b> violations.');
  });
  test("a translation can put the spans in another order", () => {
    expect(
      html([
        open("b"),
        text("12"),
        shut("b"),
        text(" infracciones en "),
        open("a"),
        text("el edificio"),
        shut("a"),
        text("."),
      ]),
    ).toBe('<b>12</b> infracciones en <a href="/x">el edificio</a>.');
  });
  test("spans nest", () => {
    expect(html([open("a"), text("see "), open("b"), text("all"), shut("b"), shut("a")])).toBe(
      '<a href="/x">see <b>all</b></a>',
    );
  });
  test("a tag without a renderer, or left open, still shows its words", () => {
    expect(html([open("i"), text("plain"), shut("i"), text(" "), open("b"), text("open")])).toBe("plain open");
  });
  test("a standalone tag draws its renderer with no children", () => {
    const parts: MessagePart[] = [
      text("Take the "),
      { type: "markup-standalone", name: "bullet", options: {}, attributes: {} },
      text(" train"),
    ];
    expect(renderToStaticMarkup(<Rich parts={parts} tags={{ bullet: () => <i>L</i> }} />)).toBe(
      "Take the <i>L</i> train",
    );
  });
  test("a plain string draws as itself", () => {
    expect(html("No markup here.")).toBe("No markup here.");
  });
});

// Type checks for Rich (merged from lib/rich.check.tsx), run by the typecheck gate: a message's
// tags are read from its compiled markup, so a page that forgets a renderer, or passes the wrong
// inputs, fails to build instead of showing a span unstyled in one language.
export const _richTypeChecks = () => [
  <Rich message={m.side_help_src_both} inputs={{ agencies: "", date: "" }} tags={{ a: (c) => <a>{c}</a> }} />,
  // @ts-expect-error the message's {#a} span has no renderer
  <Rich message={m.side_help_src_both} inputs={{ agencies: "", date: "" }} tags={{}} />,
  // @ts-expect-error the message needs a date
  <Rich message={m.side_help_src_both} inputs={{ agencies: "" }} tags={{ a: (c) => <a>{c}</a> }} />,
  <Rich message={m.side_help_src_lists} inputs={{ agencies: "" }} tags={{}} />,
];
