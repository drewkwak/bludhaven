// Asking on from an answer, so a follow-up needs no retyping. The questions asked
// before stay above as a short thread, each one a click back to its answer, and a box under the
// answer asks the next question about the same place. The place a follow-up was read for is shown
// under the box, so nothing is added to a question out of sight (lib/followup).
import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout as size } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";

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
        Asked before
      </p>
      {last > 0 ? (
        <details>
          <summary {...stylex.props(s.more)}>{last === 1 ? "1 earlier question" : `${last} earlier questions`}</summary>
          <ol aria-label="Asked earlier" {...stylex.props(s.list)}>
            {trail.slice(0, last).map(row)}
          </ol>
        </details>
      ) : null}
      <ol aria-label="Asked before" {...stylex.props(s.list)}>
        {row(trail[last]!, last)}
      </ol>
    </div>
  );
}

/** "Williamsburg vs Bushwick" reads as "Williamsburg and Bushwick" under the box: a follow-up asks of both. */
const aboutWords = (about: string) => about.split(" vs ").join(", ").replace(/, ([^,]*)$/, " and $1");

/** The box for the next question, about the place named under it. */
export function FollowUpBox({ about, onAsk, busy }: { about?: string; onAsk: (text: string) => void; busy?: boolean }) {
  const [text, setText] = useState("");
  return (
    <form
      aria-label="Ask a follow-up"
      {...stylex.props(s.box)}
      onSubmit={(e) => {
        e.preventDefault();
        const q = text.trim();
        if (!q || busy) return;
        setText("");
        onAsk(q);
      }}
    >
      <label {...stylex.props(s.label)}>
        <span {...stylex.props(s.labelText)}>Ask a follow-up</span>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={about ? "e.g. what kinds? where exactly?" : "Ask another question"}
          enterKeyHint="send"
          autoComplete="off"
          {...stylex.props(s.input)}
        />
      </label>
      <button type="submit" aria-label="Send the follow-up" disabled={busy || !text.trim()} {...stylex.props(s.go)}>
        Ask
      </button>
      {about ? <p {...stylex.props(s.about)}>About {aboutWords(about)}.</p> : null}
    </form>
  );
}

const s = stylex.create({
  trail: { paddingInline: "20px", paddingTop: "8px", paddingBottom: "4px", borderBottom: `1px solid ${color.rule}` },
  // Said on screen too, so the gray line reads as the question before, not a stray caption (QA re-test 58).
  cap: { margin: 0, fontSize: t.sm, color: color.fg3, letterSpacing: "0.04em", textTransform: "uppercase" },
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
  // Held at the foot of the sheet as it scrolls, the way a chat's box is.
  box: {
    position: "sticky",
    bottom: 0,
    zIndex: 1,
    backgroundColor: color.panel,
    borderTop: `1px solid ${color.rule}`,
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr) auto",
    alignItems: "end",
    columnGap: "8px",
    rowGap: "4px",
    paddingInline: "20px",
    paddingTop: "10px",
    paddingBottom: "12px",
  },
  label: { display: "grid", gap: "4px", minWidth: 0 },
  labelText: { fontSize: t.sm, color: color.fg2 },
  input: {
    minWidth: 0,
    minHeight: size.touch,
    paddingInline: "10px",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: { default: color.rule2, ":focus": color.ice },
    backgroundColor: color.raise,
    color: color.fg,
    fontSize: t.md,
    outline: "none",
  },
  go: {
    minHeight: size.touch,
    paddingInline: "14px",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: color.rule2,
    backgroundColor: "transparent",
    color: color.fg,
    fontSize: t.md,
    cursor: "pointer",
    ":disabled": { color: color.fg3, cursor: "default" },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  about: { gridColumn: "1 / -1", margin: 0, fontSize: t.sm, color: color.fg3 },
});
