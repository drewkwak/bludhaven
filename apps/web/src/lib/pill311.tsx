// The 311 badge, set wherever "311" names the service (lib/mark311 finds where).
import * as stylex from "@stylexjs/stylex";
import { Children, cloneElement, Fragment, isValidElement, type ReactElement, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { serviceSpans } from "./mark311";

/** The 311 badge. */
export function Pill311() {
  return (
    <span {...stylex.props(s.pill)} aria-label="311">
      311
    </span>
  );
}

/** A string with each service "311" set as the badge; the string itself when there is none. */
export function mark311Text(text: string): ReactNode {
  const spans = serviceSpans(text);
  if (!spans.length) return text;
  const out: ReactNode[] = [];
  let at = 0;
  spans.forEach(([a, b], i) => {
    if (a > at) out.push(text.slice(at, a));
    out.push(<Pill311 key={`p${i}`} />);
    at = b;
  });
  if (at < text.length) out.push(text.slice(at));
  return out;
}

/** Text anywhere inside a node, badges set: strings are marked, elements keep their props and get their children marked. */
export function mark311(node: ReactNode): ReactNode {
  if (typeof node === "string") return mark311Text(node);
  if (Array.isArray(node)) return Children.map(node, (c) => mark311(c));
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (el.props.children === undefined || (typeof el.type !== "string" && el.type !== Fragment)) return el;
    return cloneElement(el, undefined, mark311(el.props.children));
  }
  return node;
}

const s = stylex.create({
  pill: {
    display: "inline-block",
    paddingInline: space.s1,
    marginInline: space.s0,
    fontSize: t.xs,
    fontWeight: t.w600,
    lineHeight: 1.35,
    letterSpacing: "0.02em",
    fontVariantNumeric: "tabular-nums",
    color: color.fg,
    backgroundColor: color.raise,
    borderRadius: shape.radius, borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
    verticalAlign: "0.08em",
    whiteSpace: "nowrap",
  },
});
