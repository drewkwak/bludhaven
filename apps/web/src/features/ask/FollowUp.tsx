// Asking on from an answer, so a follow-up needs no retyping. The questions asked
// before stay above as a short thread, each one a click back to its answer.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout as size } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count } from "@bludhaven/schema";
import { m } from "../../paraglide/messages.js";

/** A question asked earlier in this thread, and the first line of its answer when it had one. */
export interface Asked {
  q: string;
  /** The words typed, when a follow-up was read with the question before it. */
  typed?: string;
  said?: string;
}

/**
 * The questions before this one, folded to one line so the answer stays the first thing read (QA-86):
 * the last one shows, and the rest open under it. Each opens its answer again.
 */
export function Thread({ trail, onOpen }: { trail: readonly Asked[]; onOpen: (i: number) => void }) {
  const last = trail.length - 1;
  if (last < 0) return null;
  const row = (a: Asked, i: number) => (
    <li key={`${i}:${a.q}`} {...stylex.props(s.was)}>
      <button type="button" onClick={() => onOpen(i)} {...stylex.props(s.wasBtn)}>
        <span {...stylex.props(s.wasQ)}>{a.typed ?? a.q}</span>
        {a.said ? <span {...stylex.props(s.wasSaid)}>{a.said}</span> : null}
      </button>
    </li>
  );
  return (
    <div {...stylex.props(s.trail)}>
      <p aria-hidden="true" {...stylex.props(s.cap)}>
        {m.tpl_ask_asked_before()}
      </p>
      {last > 0 ? (
        <details>
          <summary {...stylex.props(s.more)}>{m.tpl_ask_earlier({ count: last, n: count(last) })}</summary>
          <ol aria-label={m.tpl_ask_asked_earlier()} {...stylex.props(s.list)}>
            {trail.slice(0, last).map(row)}
          </ol>
        </details>
      ) : null}
      <ol aria-label={m.tpl_ask_asked_before()} {...stylex.props(s.list)}>
        {row(trail[last]!, last)}
      </ol>
    </div>
  );
}

const s = stylex.create({
  trail: { paddingInline: "20px", paddingTop: "8px", paddingBottom: "4px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  // Said on screen too, so the gray line reads as the question before, not a stray caption (QA re-test 58).
  cap: { margin: 0, fontSize: t.sm, color: color.fg3, "::first-letter": { textTransform: "uppercase" } },
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "2px" },
  more: { fontSize: t.sm, color: color.fg3, cursor: "pointer", minHeight: size.hit },
  was: { margin: 0 },
  wasBtn: {
    display: "grid",
    width: "100%",
    minHeight: size.hit,
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: "4px 0",
    textAlign: "left",
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  wasQ: { fontSize: t.sm, color: { default: color.fg3, ":hover": color.fg2 } },
  wasSaid: {
    fontSize: t.sm,
    color: color.fg3,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    minWidth: 0,
  },
});
