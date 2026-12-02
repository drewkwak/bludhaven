// Messages with markup (ADR 0037): a sentence keeps its bold numbers and inline links in one message,
// so a translation can move them, and is never glued from pieces. The message marks spans as
// {#b}…{/b} or {#a}…{/a}; the page decides how each tag draws.
import { Fragment, type ReactNode } from "react";
import type { MessagePart } from "../paraglide/runtime.js";

export type Tags = Record<string, (children: ReactNode) => ReactNode>;

/**
 * Draws a message's parts (`m.key.parts({ … })`) with each markup span rendered by its tag. A tag the
 * page does not give renders its text unwrapped, so a missing tag never hides words. A plain string
 * (a message without markup, picked beside ones with it) draws as itself.
 */
export function Rich({ parts, tags }: { parts: MessagePart[] | string; tags: Tags }) {
  if (typeof parts === "string") return <>{parts}</>;
  const root: ReactNode[] = [];
  const stack: { name: string; kids: ReactNode[] }[] = [];
  const top = () => stack.at(-1)?.kids ?? root;
  parts.forEach((p, i) => {
    if (p.type === "text") top().push(<Fragment key={i}>{p.value}</Fragment>);
    else if (p.type === "markup-start") stack.push({ name: p.name, kids: [] });
    else if (p.type === "markup-end") {
      const open = stack.pop();
      if (!open) return;
      const draw = tags[open.name];
      top().push(<Fragment key={i}>{draw ? draw(open.kids) : open.kids}</Fragment>);
    } else top().push(<Fragment key={i}>{tags[p.name]?.(null) ?? null}</Fragment>);
  });
  // An unclosed span still shows its words.
  while (stack.length) {
    const open = stack.pop()!;
    top().push(<Fragment key={`u${stack.length}`}>{open.kids}</Fragment>);
  }
  return <>{root}</>;
}
