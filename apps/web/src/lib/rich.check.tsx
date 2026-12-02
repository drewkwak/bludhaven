// Type checks for Rich (lib/rich.tsx), run by the typecheck gate; nothing imports this file. A message's
// tags are read from its compiled markup, so a page that forgets a renderer, or passes the wrong
// inputs, fails to build instead of showing a span unstyled in one language.
import { m } from "../paraglide/messages.js";
import { Rich } from "./rich";

export const named = (
  <Rich message={m.side_help_src_both} inputs={{ agencies: "", date: "" }} tags={{ a: (c) => <a>{c}</a> }} />
);
// @ts-expect-error the message's {#a} span has no renderer
export const missing = <Rich message={m.side_help_src_both} inputs={{ agencies: "", date: "" }} tags={{}} />;
// @ts-expect-error the message needs a date
export const short = <Rich message={m.side_help_src_both} inputs={{ agencies: "" }} tags={{ a: (c) => <a>{c}</a> }} />;
export const plain = <Rich message={m.side_help_src_lists} inputs={{ agencies: "" }} tags={{}} />;
