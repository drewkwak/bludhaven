// Asking on from an answer, so a follow-up needs no retyping. The questions asked
// before stay above as a short thread, each one a click back to its answer, and a box under the
// answer asks the next question about the same place. The place a follow-up was read for is shown
// under the box, so nothing is added to a question out of sight (lib/followup).
import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout as size } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count } from "@bludhaven/schema";
import { titleCase } from "../place/failing";
import { andList } from "../../lib/andList";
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

/**
 * A follow-up answered in words, not with a search: a measure the listed places don't have ("smoke
 * shops aren't graded"), or words that couldn't be read. Searches that can answer are offered under it.
 */
export interface Reply {
  typed: string;
  note: string;
  offers: string[];
  /** Places of the list that are also inspected restaurants, once looked up (lib/alsoInspected). */
  also?: { list: number; inspected: number; hits: { name: string; grade: string | null; failed: boolean }[] };
}

/** How many of the list are also on the inspected restaurants list, and which of them were asked for. */
function alsoLine(a: NonNullable<Reply["also"]>): string {
  if (!a.inspected) return m.tpl_ask_also_none({ list: count(a.list) });
  const v = { count: a.inspected, inspected: count(a.inspected), list: count(a.list) };
  if (!a.hits.length) return m.tpl_ask_also_no_match(v);
  const names = a.hits.slice(0, 5).map((h) => {
    const name = titleCase(h.name);
    return h.grade ? m.tpl_ask_also_grade({ name, grade: h.grade }) : h.failed ? m.tpl_ask_also_failing({ name }) : name;
  });
  // Five names, then how many more: "A, B, C, D, E and 3 more" ("y 3 más").
  const shown = a.hits.length > 5 ? andList([names.join(", "), m.tpl_ask_also_more({ n: count(a.hits.length - 5) })]) : names.join(", ");
  return m.tpl_ask_also_match({ ...v, hits: count(a.hits.length), names: shown });
}

/** The box for the next question, about the place named under it. */
export function FollowUpBox({
  about,
  onAsk,
  onOffer,
  reply,
  busy,
}: {
  about?: string;
  onAsk: (text: string) => void;
  onOffer?: (q: string) => void;
  reply?: Reply;
  busy?: boolean;
}) {
  const [text, setText] = useState("");
  return (
    <form
      aria-label={m.tpl_ask_follow_up()}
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
        <span {...stylex.props(s.labelText)}>{m.tpl_ask_follow_up()}</span>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={about ? m.tpl_ask_follow_up_hint() : m.tpl_ask_another()}
          enterKeyHint="send"
          autoComplete="off"
          {...stylex.props(s.input)}
        />
      </label>
      <button type="submit" aria-label={m.tpl_ask_send()} disabled={busy || !text.trim()} {...stylex.props(s.go)}>
        {m.tpl_ask_hint()}
      </button>
      {about ? <p {...stylex.props(s.about)}>{m.tpl_ask_about({ place: andList(about.split(" vs ")) })}</p> : null}
      {reply ? (
        <div role="status" {...stylex.props(s.reply)}>
          <p {...stylex.props(s.replyQ)}>{reply.typed}</p>
          <p {...stylex.props(s.replyNote)}>{reply.note}</p>
          {reply.also ? <p {...stylex.props(s.replyNote)}>{alsoLine(reply.also)}</p> : null}
          {reply.offers.length && onOffer ? (
            <ul aria-label={m.tpl_ask_try_instead()} {...stylex.props(s.offers)}>
              {reply.offers.map((o) => (
                <li key={o}>
                  <button type="button" onClick={() => onOffer(o)} {...stylex.props(s.offer)}>
                    {o}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </form>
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
  wasQ: { fontSize: t.sm, color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg2 } } },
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
    borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule,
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
    borderColor: { default: color.edge2, ":focus": color.ice },
    backgroundColor: color.well,
    color: color.fg,
    fontSize: t.md,
    outline: "none",
  },
  go: { borderRadius: shape.round, cornerShape: "round",
    minHeight: size.touch,
    paddingInline: "14px",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: color.edge2,
    backgroundColor: "transparent",
    color: color.fg,
    fontSize: t.md,
    cursor: "pointer",
    ":disabled": { color: color.fg3, cursor: "default" },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  about: { gridColumn: "1 / -1", margin: 0, fontSize: t.sm, color: color.fg3 },
  reply: { gridColumn: "1 / -1", display: "grid", gap: "4px", paddingTop: "4px" },
  replyQ: { margin: 0, fontSize: t.sm, color: color.fg3 },
  replyNote: { margin: 0, fontSize: t.md, color: color.fg },
  offers: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", gap: "6px" },
  offer: { borderRadius: shape.round, cornerShape: "round",
    minHeight: size.hit,
    paddingInline: "10px",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: { default: color.edge2, [media.hover]: { default: color.edge2, ":hover": color.ice } },
    backgroundColor: "transparent",
    color: color.fg,
    fontSize: t.sm,
    textAlign: "left",
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
});
