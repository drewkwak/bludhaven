// Messages with markup (ADR 0037): a sentence keeps its bold numbers and inline links in one message,
// so a translation can move them, and is never glued from pieces. The message marks spans as
// {#b}…{/b} or {#a}…{/a}; the page decides how each tag draws.
import { Fragment, type ReactNode } from "react";
import type { MessageMetadata, MessagePart } from "../paraglide/runtime.js";

type Draw = (children: ReactNode) => ReactNode;
/** A compiled message: callable, with `.parts()` when it has markup. */
type Message = ((inputs: never) => string) & { parts?: (inputs: never) => MessagePart[] };
type InputsOf<M> = M extends (inputs: infer I, ...rest: never[]) => string ? I : never;
type MarkupOf<M> = M extends MessageMetadata<unknown, unknown, infer K> ? K : Record<never, never>;
/** One renderer for each tag the message uses, read from its compiled metadata: a missing one is a type error. */
export type TagsOf<M> = { [N in keyof MarkupOf<M>]: Draw };

/** Untyped renderers, for parts picked at run time. */
export type Tags = Record<string, Draw>;

/**
 * Draws a message with each markup span rendered by its tag:
 * `<Rich message={m.key} inputs={{ … }} tags={{ b: (c) => <b>{c}</b> }} />`.
 * `tags` must name every tag the message uses, in every language.
 */
export function Rich<M extends Message>(props: { message: M; inputs: InputsOf<M>; tags: TagsOf<M> }): ReactNode;
/** Parts already made (`m.key.parts({ … })`), or a plain string. A tag without a renderer shows its words unwrapped. */
export function Rich(props: { parts: MessagePart[] | string; tags: Tags }): ReactNode;
export function Rich(props: { message?: Message; inputs?: unknown; parts?: MessagePart[] | string; tags: Tags }) {
  const { message, tags } = props;
  const parts = message
    ? message.parts
      ? message.parts(props.inputs as never)
      : message(props.inputs as never)
    : props.parts!;
  return draw(parts, tags);
}

function draw(parts: MessagePart[] | string, tags: Tags) {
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
      const render = tags[open.name];
      top().push(<Fragment key={i}>{render ? render(open.kids) : open.kids}</Fragment>);
    } else top().push(<Fragment key={i}>{tags[p.name]?.(null) ?? null}</Fragment>);
  });
  // An unclosed span still shows its words.
  while (stack.length) {
    const open = stack.pop()!;
    top().push(<Fragment key={`u${stack.length}`}>{open.kids}</Fragment>);
  }
  return <>{root}</>;
}
